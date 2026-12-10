// Lembretes de remédio: um alarme por dose futura não tomada (janela de 7 dias), recriados a cada sync.
import { localStorage } from '@zos/storage'
import { set, cancel, getAllAlarms } from '@zos/alarm'
import { SNOOZE_DEFAULT, clampSnooze } from './snooze'

export const SNOOZE_MINUTES = SNOOZE_DEFAULT

// shortcut: o limite de alarmes por app não consta na doc de alarm.set (NÃO verificado); 30 é um teto conservador.
export const MAX_ALARMS = 30

// "Adiar lembrete por" do app SparkyFitness no celular (config em localStorage['config']).
// Padrão e faixa vêm de utils/snooze.js, a mesma regra usada pelo app-side.
export function configuredSnoozeMinutes() {
  try {
    const cfg = JSON.parse(localStorage.getItem('config', '')) || {}
    return clampSnooze(cfg.snoozeMinutes)
  } catch (e) { return SNOOZE_DEFAULT }
}

export const pickReminders = (doses, now = new Date()) =>
  (doses || []).filter((d) => !d.done && new Date(d.scheduled_for) > now)

// Cache corrompido: nada a cancelar.
const readAlarms = () => {
  try { return JSON.parse(localStorage.getItem('alarms', '')) || [] } catch (e) { return [] }
}

export function scheduleReminders(doses, now = new Date()) {
  // Todo alarme do app é lembrete: getAllAlarms() lista os vivos deste app (inclusive os que o storage
  // perdeu). Ids guardados só como fallback: os já disparados podem ter sido reaproveitados pelo sistema.
  let live = null
  try { live = getAllAlarms() } catch (e) {}
  ;(Array.isArray(live) ? live : readAlarms()).forEach((id) => cancel(id))
  // set() devolve 0 quando falha; esses ids não vão para a lista
  const ids = pickReminders(doses, now)
    .sort((a, b) => new Date(a.scheduled_for) - new Date(b.scheduled_for))
    .slice(0, MAX_ALARMS)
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
