// Lembretes de remédio: um alarme por dose futura não tomada (hoje+amanhã), recriados a cada sync.
// shortcut: cobre só hoje+amanhã, ampliar se o usuário ficar dias sem sincronizar.
import { localStorage } from '@zos/storage'
import { set, cancel } from '@zos/alarm'

export const SNOOZE_MINUTES = 10

// "Adiar lembrete por" do app SparkyFitness no celular (config em localStorage['config']).
// Fora de 1..60 ou ausente → 10, o mesmo comportamento do PR #8.
const clampSnooze = (v) => {
  const n = Math.round(Number(v))
  return n >= 1 && n <= 60 ? n : SNOOZE_MINUTES
}

export function configuredSnoozeMinutes() {
  try {
    const cfg = JSON.parse(localStorage.getItem('config', '')) || {}
    return clampSnooze(cfg.snoozeMinutes)
  } catch (e) { return SNOOZE_MINUTES }
}

export const pickReminders = (doses, now = new Date()) =>
  (doses || []).filter((d) => !d.done && new Date(d.scheduled_for) > now)

// Cache corrompido: nada a cancelar.
const readAlarms = () => {
  try { return JSON.parse(localStorage.getItem('alarms', '')) || [] } catch (e) { return [] }
}

export function scheduleReminders(doses, now = new Date()) {
  readAlarms().forEach((id) => cancel(id))
  // set() devolve 0 quando falha; esses ids não vão para a lista
  const ids = pickReminders(doses, now)
    .map((d) => set({ url: 'app-service/med_reminder', time: Math.floor(new Date(d.scheduled_for).getTime() / 1000),
      store: true, param: JSON.stringify(d) }))
    .filter(Boolean)
  localStorage.setItem('alarms', JSON.stringify(ids))
  return ids
}

// Adiar (o "Remind in" do app Android): alarme novo para a mesma dose, sem tocar na fila.
// O id entra na lista de lembretes, então o próximo scheduleReminders cancela o adiado —
// não sobra aviso fantasma depois de tomar/pular a dose.
export function snoozeReminder(dose, minutes = configuredSnoozeMinutes(), now = new Date()) {
  if (!dose || dose.done) return 0
  const id = set({ url: 'app-service/med_reminder', time: Math.floor(now.getTime() / 1000) + minutes * 60,
    store: true, param: JSON.stringify(dose) })
  if (!id) return 0
  localStorage.setItem('alarms', JSON.stringify([...readAlarms(), id]))
  return id
}
