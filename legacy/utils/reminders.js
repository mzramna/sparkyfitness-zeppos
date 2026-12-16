import { readFileSync, writeFileSync } from '../shared/fs'
import { dueDoses } from '../app-side/doses'
import { load, loadToday } from './queue'
import { logError, logWarn } from './log'

export const pickReminders = (doses, now = new Date()) =>
  (doses || []).filter((d) => !d.done && new Date(d.scheduled_for) > now)

// Mesma janela do modern: hoje + 6 dias.
export const REMINDER_DAYS = 7

const doseKey = (d) => `${d.medication_id}|${d.schedule_id}|${d.scheduled_for}`

// Ids e doses ficam em arquivo: SysProSetChars é "temporary string, system reboot will clear" (doc 1.0),
// e perder os ids deixaria alarmes antigos sem cancelar.
const readJson = (file) => {
  try {
    if (typeof hmFS !== 'undefined') {
      const raw = readFileSync(file)
      if (raw) return JSON.parse(raw) || []
    }
  } catch (e) {}
  return []
}
const writeJson = (file, v) => {
  try {
    if (typeof hmFS !== 'undefined') writeFileSync(file, JSON.stringify(v))
  } catch (e) {}
}

// shortcut: o teto de alarmes do API 1.0 e a listagem de todos os alarmes (como getAllAlarms) NÃO foram
// verificados; aqui só cancela os ids guardados e usa o mesmo teto conservador do modern.
export const MAX_ALARMS = 30

// Doses dos próximos `days` dias pelo catálogo em cache (`today.medications[].schedules`).
// `null` = catálogo sem horários (versão antiga): quem chama usa só a lista do servidor.
export function localDoses(now = new Date(), days = REMINDER_DAYS) {
  try {
    const today = loadToday()
    const meds = today && Array.isArray(today.medications) ? today.medications : []
    if (!meds.some((m) => Array.isArray(m.schedules) && m.schedules.length)) return null
    const done = new Set()
    readJson('alarm_doses.json').forEach((d) => { if (d && d.done) done.add(doseKey(d)) })
    ;(today.doses || []).forEach((d) => { if (d && d.done) done.add(doseKey(d)) })
    load().forEach((e) => {
      const d = e && e.data
      if (e && e.type === 'meds' && d && (d.status === 'taken' || d.status === 'skipped')) done.add(doseKey(d))
    })
    return dueDoses(meds, [], now, days).filter((d) => !done.has(doseKey(d)))
  } catch (e) {
    // Catálogo com horário inválido não pode derrubar o sync: fica só a lista do servidor.
    logWarn('reminders', e)
    return null
  }
}

// A dose do servidor vence a local: ela sabe o que foi feito noutro aparelho.
export function mergeDoses(server, local) {
  const out = new Map()
  ;(server || []).forEach((d) => out.set(doseKey(d), d))
  ;(local || []).forEach((d) => { if (!out.has(doseKey(d))) out.set(doseKey(d), d) })
  return [...out.values()]
}

export function scheduleReminders(doses, now = new Date()) {
  const local = localDoses(now)
  const list = local ? mergeDoses(doses, local) : (doses || [])
  const old = readJson('alarms.json')
  // Versões anteriores guardavam os ids em SysPro: cancela-os uma vez e limpa, senão duplicam após atualizar.
  try {
    if (typeof hmFS !== 'undefined' && hmFS.SysProGetChars) {
      old.push(...(JSON.parse(hmFS.SysProGetChars('alarms') || '[]') || []))
      hmFS.SysProSetChars('alarms', '[]')
    }
  } catch (e) {}

  if (typeof hmApp !== 'undefined' && hmApp.alarmCancel) {
    old.forEach((id) => {
      try { hmApp.alarmCancel(id) } catch (e) {}
    })
  }

  const ids = []
  let failed = null
  const picked = pickReminders(list, now).sort((a, b) => new Date(a.scheduled_for) - new Date(b.scheduled_for)).slice(0, MAX_ALARMS)
  if (typeof hmApp !== 'undefined' && hmApp.alarmNew) {
    picked.forEach((d) => {
      try {
        const id = hmApp.alarmNew({
          file: 'page/list',
          param: JSON.stringify({ key: 'dose', dose: d, reminder: true }),
          time: Math.floor(new Date(d.scheduled_for).getTime() / 1000)
        })
        if (id) ids.push(id)
      } catch (e) {
        failed = e
      }
    })
  }
  // Um registro por agendamento (não um por dose): o arquivo de log é IPC lento.
  if (failed) logError('reminders', failed)

  writeJson('alarms.json', ids)
  // Guarda só o que pode virar alarme (sem o teto de 30, para markReminderDone subir a 31ª dose).
  writeJson('alarm_doses.json', pickReminders(list, now))
  return ids
}

// Completar a janela sem sync, chamado pela página que o alarme abre (API 1.0 não tem app-service).
export function refreshReminders(now = new Date()) {
  return scheduleReminders(readJson('alarm_doses.json'), now)
}

// Dose marcada como feita: reagenda a janela guardada (ou `fallback` se nunca houve sync de alarmes).
export function markReminderDone(d, fallback = [], now = new Date()) {
  const saved = readJson('alarm_doses.json')
  const list = saved.length ? saved : fallback || []
  list.forEach((x) => {
    if (x.medication_id === d.medication_id && x.schedule_id === d.schedule_id && x.scheduled_for === d.scheduled_for) x.done = true
  })
  return scheduleReminders(list, now)
}
