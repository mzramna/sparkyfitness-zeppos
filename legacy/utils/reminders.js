import { readFileSync, writeFileSync } from '../shared/fs'

export const pickReminders = (doses, now = new Date()) =>
  (doses || []).filter((d) => !d.done && new Date(d.scheduled_for) > now)

// Armazenamento de ids/doses: SysProGetChars quando existe, senão arquivo.
const readJson = (key, file) => {
  try {
    if (typeof hmFS !== 'undefined' && hmFS.SysProGetChars) return JSON.parse(hmFS.SysProGetChars(key) || '[]') || []
    if (typeof hmFS !== 'undefined') {
      const raw = readFileSync(file)
      if (raw) return JSON.parse(raw) || []
    }
  } catch (e) {}
  return []
}
const writeJson = (key, file, v) => {
  try {
    if (typeof hmFS !== 'undefined' && hmFS.SysProSetChars) hmFS.SysProSetChars(key, JSON.stringify(v))
    else if (typeof hmFS !== 'undefined') writeFileSync(file, JSON.stringify(v))
  } catch (e) {}
}

// shortcut: o teto de alarmes do API 1.0 e a listagem de todos os alarmes (como getAllAlarms) NÃO foram
// verificados; aqui só cancela os ids guardados e usa o mesmo teto conservador do modern.
export const MAX_ALARMS = 30

export function scheduleReminders(doses, now = new Date()) {
  const old = readJson('alarms', 'alarms.json')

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

  writeJson('alarms', 'alarms.json', ids)
  // Guarda a janela inteira para markReminderDone reagendar sem encolhê-la para hoje+amanhã.
  writeJson('alarm_doses', 'alarm_doses.json', Array.isArray(doses) ? doses : [])
  return ids
}

// Dose marcada como feita: reagenda a janela guardada (ou `fallback` se nunca houve sync de alarmes).
export function markReminderDone(d, fallback = [], now = new Date()) {
  const saved = readJson('alarm_doses', 'alarm_doses.json')
  const list = saved.length ? saved : fallback || []
  list.forEach((x) => {
    if (x.medication_id === d.medication_id && x.schedule_id === d.schedule_id && x.scheduled_for === d.scheduled_for) x.done = true
  })
  return scheduleReminders(list, now)
}
