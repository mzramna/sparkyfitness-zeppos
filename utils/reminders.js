// Lembretes de remédio: um alarme por dose futura não tomada, recriados a cada sync.
// O sync traz 7 dias de doses; sem sync, a janela é completada com os horários guardados
// no catálogo (catalog.medications[].schedules), para lembrar sem rede e sem celular.
import { localStorage } from '@zos/storage'
import { set, cancel, getAllAlarms } from '@zos/alarm'
import { dueDoses } from '../app-side/doses'
import { SNOOZE_DEFAULT, clampSnooze } from './snooze'
import { load, todayStr, shiftDate } from './queue'

export const SNOOZE_MINUTES = SNOOZE_DEFAULT

// shortcut: o limite de alarmes por app não consta na doc de alarm.set (NÃO verificado); 30 é um teto conservador.
export const MAX_ALARMS = 30

// Janela dos lembretes: hoje + 6 dias. Cobre uma semana sem sync.
export const REMINDER_DAYS = 7

// O app-service tem ~600 ms por execução: completa poucos alarmes por disparo.
const SERVICE_ALARMS = 6
// A página não refaz o preenchimento local mais de uma vez a cada 6 h (storage é IPC lento).
const CHECK_MS = 6 * 3600e3
const CHECKED = 'remindersCheckedAt'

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
const readJson = (key, fallback) => { try { const v = JSON.parse(localStorage.getItem(key, '')); return v ?? fallback } catch (e) { return fallback } }
const readAlarms = (key = 'alarms') => { const v = readJson(key, []); return Array.isArray(v) ? v : [] }
const readPlan = () => readAlarms('plan').filter((p) => p && p.id != null && typeof p.key === 'string')
const sameDose = (a, b) => a.medication_id === b.medication_id && a.schedule_id === b.schedule_id && a.scheduled_for === b.scheduled_for
const doseKey = (d) => `${d.medication_id}|${d.schedule_id}|${d.scheduled_for}`
const alarmOption = (d) => ({ url: 'app-service/med_reminder', time: Math.floor(new Date(d.scheduled_for).getTime() / 1000),
  store: true, param: JSON.stringify(d) })

// Dose já respondida: servidor (último sync), cache dos dias e fila local.
function doneKeys() {
  const keys = new Set()
  readAlarms('serverDoses').forEach((d) => { if (d && d.done) keys.add(doseKey(d)) })
  const days = readJson('days', {})
  if (days && typeof days === 'object' && !Array.isArray(days)) {
    Object.values(days).forEach((day) => (day?.doses || []).forEach((d) => { if (d && d.done) keys.add(doseKey(d)) }))
  }
  load().forEach((e) => {
    const d = e && e.data
    if (e && e.type === 'meds' && d && (d.status === 'taken' || d.status === 'skipped')) keys.add(doseKey(d))
  })
  return keys
}

// Doses dos próximos `days` dias a partir do catálogo em cache. `null` = catálogo sem horários
// (versão antiga) ou sem remédios: quem chama mantém só a lista do servidor.
export function localDoses(now = new Date(), days = REMINDER_DAYS) {
  try {
    const cat = readJson('catalog', null)
    const meds = cat && Array.isArray(cat.medications) ? cat.medications : []
    if (!meds.some((m) => Array.isArray(m.schedules) && m.schedules.length)) return null
    const done = doneKeys()
    const today = todayStr(now)
    const out = []
    for (let i = 0; i < days; i++) {
      for (const d of dueDoses(meds, [], shiftDate(today, i))) {
        if (!done.has(doseKey(d))) out.push(d)
      }
    }
    return out
  } catch (e) {
    // Catálogo com horário inválido não pode derrubar o sync: fica só a lista do servidor.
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

export function scheduleReminders(doses, now = new Date(), server = true) {
  // A lista do servidor é a fonte do "done" até o próximo sync.
  if (server && Array.isArray(doses)) localStorage.setItem('serverDoses', JSON.stringify(doses))
  const local = localDoses(now)
  const list = local ? mergeDoses(doses, local) : (doses || [])
  // Adiado ainda pendente fica: a dose já passou e não ganharia alarme novo. Sai se a dose veio feita.
  const snoozes = readAlarms('snoozes').filter((s) => s && s.dose && s.time > now.getTime() / 1000 &&
    !list.some((d) => d.done && sameDose(d, s.dose)))
  const keep = new Set(snoozes.map((s) => s.id))
  // Todo alarme do app é lembrete: getAllAlarms() lista os vivos deste app (inclusive os que o storage
  // perdeu). Ids guardados só como fallback: os já disparados podem ter sido reaproveitados pelo sistema.
  let live = null
  try { live = getAllAlarms() } catch (e) {}
  ;(Array.isArray(live) ? live : readAlarms()).forEach((id) => { if (!keep.has(id)) cancel(id) })
  // set() devolve 0 quando falha; esses ids não vão para a lista
  const ids = []
  const plan = []
  pickReminders(list, now)
    .sort((a, b) => new Date(a.scheduled_for) - new Date(b.scheduled_for))
    .slice(0, MAX_ALARMS)
    .forEach((d) => {
      const id = set(alarmOption(d))
      if (id) { ids.push(id); plan.push({ id, key: doseKey(d) }) }
    })
  localStorage.setItem('alarms', JSON.stringify([...ids, ...keep]))
  localStorage.setItem('plan', JSON.stringify(plan))
  localStorage.setItem('snoozes', JSON.stringify(snoozes))
  localStorage.setItem(CHECKED, String(now.getTime()))
  return ids
}

// Completa a janela sem sync: cria só os alarmes que faltam, até `limit` por chamada.
// `force` ignora a guarda de 6 h (o serviço usa a cada disparo); `migrate` permite reagendar
// uma vez o storage antigo, sem o mapa id × dose (no serviço isso fica para a página/sync).
export function topUpReminders(now = new Date(), limit = SERVICE_ALARMS, { force = false, migrate = true } = {}) {
  const checked = Number(localStorage.getItem(CHECKED, '0')) || 0
  if (!force && checked && now.getTime() - checked >= 0 && now.getTime() - checked < CHECK_MS) return 0
  const doses = localDoses(now)
  if (!doses) return 0
  const stored = readAlarms()
  let plan = readPlan()
  if (!plan.length && stored.length) {
    if (!migrate) return 0
    return scheduleReminders(doses, now, false).length
  }
  let live = null
  try { const v = getAllAlarms(); if (Array.isArray(v)) live = new Set(v) } catch (e) {}
  if (live) plan = plan.filter((p) => live.has(p.id))
  const covered = new Set(plan.map((p) => p.key))
  readAlarms('snoozes').forEach((s) => { if (s && s.dose && s.time > now.getTime() / 1000) covered.add(doseKey(s.dose)) })
  const added = []
  pickReminders(doses, now)
    .sort((a, b) => new Date(a.scheduled_for) - new Date(b.scheduled_for))
    .filter((d) => !covered.has(doseKey(d)))
    .slice(0, limit)
    .forEach((d) => {
      const id = set(alarmOption(d))
      if (id) added.push({ id, key: doseKey(d) })
    })
  if (added.length) localStorage.setItem('alarms', JSON.stringify([...stored, ...added.map((a) => a.id)]))
  localStorage.setItem('plan', JSON.stringify([...plan, ...added]))
  localStorage.setItem(CHECKED, String(now.getTime()))
  return added.length
}

// Adiar (o "Remind in" do app Android): alarme novo para a mesma dose, sem tocar na fila.
// O próximo scheduleReminders mantém o adiado enquanto a dose não vier feita; se ela já foi
// marcada no relógio, med_reminder não notifica.
export function snoozeReminder(dose, minutes = configuredSnoozeMinutes(), now = new Date()) {
  if (!dose || dose.done) return 0
  const time = Math.floor(now.getTime() / 1000) + minutes * 60
  let alarms = readAlarms()
  // Só adiados pendentes: o id de um que já disparou pode ter sido reaproveitado pelo sistema
  // para o alarme de outra dose, então o vencido sai da lista sem cancel().
  let snoozes = readAlarms('snoozes').filter((s) => s && s.time > now.getTime() / 1000)
  // Ocupação pelos alarmes vivos (getAllAlarms); ids guardados só como reserva, como em scheduleReminders.
  let live = null
  try { live = getAllAlarms() } catch (e) {}
  const used = (Array.isArray(live) ? live : alarms).length
  // No teto, o adiado pendente mais antigo (primeiro da lista) cede lugar. Sem adiado para ceder,
  // nada é removido e set() decide (devolve 0 se o sistema recusar): o teto não é rígido, chega a
  // MAX_ALARMS + 1. scheduleReminders/topUpReminders não aplicam este teto aos adiados (issue #72).
  if (used >= MAX_ALARMS && snoozes.length) {
    const old = snoozes[0]
    cancel(old.id)
    alarms = alarms.filter((a) => a !== old.id)
    snoozes = snoozes.slice(1)
  }
  const id = set({ ...alarmOption(dose), time })
  if (!id) return 0
  localStorage.setItem('alarms', JSON.stringify([...alarms, id]))
  localStorage.setItem('snoozes', JSON.stringify([...snoozes, { id, time, dose }]))
  return id
}
