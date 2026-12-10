import { readFileSync, writeFileSync } from '../shared/fs'

export const pickReminders = (doses, now = new Date()) =>
  (doses || []).filter((d) => !d.done && new Date(d.scheduled_for) > now)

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

export function scheduleReminders(doses, now = new Date()) {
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
  const picked = pickReminders(doses, now).sort((a, b) => new Date(a.scheduled_for) - new Date(b.scheduled_for)).slice(0, MAX_ALARMS)
  if (typeof hmApp !== 'undefined' && hmApp.alarmNew) {
    picked.forEach((d) => {
      try {
        const id = hmApp.alarmNew({
          file: 'page/list',
          param: JSON.stringify({ key: 'dose', dose: d, reminder: true }),
          time: Math.floor(new Date(d.scheduled_for).getTime() / 1000)
        })
        if (id) ids.push(id)
      } catch (e) {}
    })
  }

  writeJson('alarms.json', ids)
  // Guarda só o que pode virar alarme (sem o teto de 30, para markReminderDone subir a 31ª dose).
  writeJson('alarm_doses.json', pickReminders(doses, now))
  return ids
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
