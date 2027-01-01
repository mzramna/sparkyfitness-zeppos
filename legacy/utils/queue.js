import { readFileSync, writeFileSync } from '../shared/fs'
import { pad, localDate, doseDate } from './time'
import { dueDoses } from '../app-side/doses'

export { localDate }

const read = (k, d) => {
  try {
    if (typeof hmFS === 'undefined') return d
    const raw = readFileSync(k + '.json')
    if (raw === undefined || raw === null || raw === '') return d
    return JSON.parse(raw) ?? d
  } catch (e) {
    return d
  }
}

const write = (k, v) => {
  try {
    if (typeof hmFS !== 'undefined') {
      writeFileSync(k + '.json', JSON.stringify(v))
    }
  } catch (e) {}
}

export const load = () => read('queue', [])
const FLOW_LEVELS = ['none', 'spotting', 'light', 'medium', 'heavy']
const doseKey = (d) => `${d.medication_id}|${d.schedule_id}|${d.scheduled_for}`

// Doses de hoje e amanhã: as guardadas (com o "feita" do servidor) mais as dos horários do catálogo.
function scheduledDoses(p, date, now) {
  const out = new Map()
  try {
    dueDoses(p.medications, [], now).forEach((d) => out.set(doseKey(d), d))
  } catch (e) {} // horário inválido no catálogo não pode travar o registro
  ;(p.doses || []).filter((d) => doseDate(d.scheduled_for, now) >= date).forEach((d) => out.set(doseKey(d), d))
  return [...out.values()].sort((a, b) => a.scheduled_for.localeCompare(b.scheduled_for))
}

// Sem sync hoje: dia `local` com o catálogo do último sync e o que o relógio sabe. Leituras do servidor
// (calorias, macros, total e meta de água, ciclo, peso do dia) são de outro dia e ficam de fora.
function localToday(prev, now) {
  const p = prev || {}
  const date = localDate(now)
  const last = p.weight && p.weight.last
  return applyPending({
    date,
    local: true,
    containers: p.containers || [],
    medications: p.medications || [],
    mealTypes: p.mealTypes || [],
    foods: p.foods || [],
    symptoms: p.symptoms || [],
    flowLevels: p.flowLevels || FLOW_LEVELS,
    units: p.units,
    sensorMode: p.sensorMode, // sem ele a saúde do modo direto seria descartada antes do 1º sync do dia
    // Jejum em curso atravessa a meia-noite; antes do primeiro sync vale o protocolo 16:8.
    fasting: p.fasting && String(p.fasting.status).toLowerCase() === 'active' ? p.fasting : null,
    fastingPrefs: prev ? p.fastingPrefs : { fasting_type: '16:8', hours: 16 },
    water: { ml: 0, goal_ml: null },
    doses: scheduledDoses(p, date, now),
    cycle: null,
    weight: last == null ? null : { value: null, date: p.weight.date, last }
  })
}

export function loadToday(now = new Date()) {
  const t = read('today', null)
  return t && t.date === localDate(now) ? t : localToday(t, now)
}
export const saveToday = (t) => write('today', t)

// `date` é o dia do registro; por padrão o do toque. A dose passa o dia dela (issue #73).
export function push(type, data, d = new Date(), date = localDate(d)) {
  const q = load()
  q.push({
    id: `${d.getTime()}-${q.length}-${Math.random().toString(36).slice(2, 8)}`,
    type,
    data,
    ts: d.toISOString(),
    date,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`
  })
  write('queue', q)
  return q.length
}

export function remove(ids) {
  write('queue', load().filter((e) => !ids.includes(e.id)))
}

export function addWeight(kg, d = new Date()) {
  const value = Math.round(Number(kg) * 100) / 100
  const t = loadToday()
  if (t) {
    t.weight = { value, date: localDate(d), last: value }
    saveToday(t)
  }
  return push('weight', { weight_kg: value, unit: 'kg' }, d)
}

export function addWater(container, change) {
  const t = loadToday()
  if (t && t.water) {
    const ml = Number(container.volume_ml ?? container.volume) || 0
    t.water.ml = Math.max(0, (Number(t.water.ml) || 0) + change * ml)
    saveToday(t)
  }
  return push('water', { container_id: container.id, change })
}

const sameDose = (a, b) => a.medication_id === b.medication_id && a.schedule_id === b.schedule_id && a.scheduled_for === b.scheduled_for

// Reaplica sobre o today recém-baixado o que ainda está na fila (registrado durante o sync). Chamar depois de remove(synced).
// Água usa o volume do recipiente do próprio today; recipiente desconhecido não muda nada.
export function applyPending(today, queue = load()) {
  const out = JSON.parse(JSON.stringify(today))
  for (const e of queue) {
    // A dose leva o dia da dose (#78), não o do toque: casa só por sameDose. Os demais tipos são do dia.
    if (e.type !== 'meds' && e.date !== today.date) continue
    const { data } = e
    if (e.type === 'water') {
      const c = (out.containers || []).find((x) => x.id === data.container_id)
      if (out.water && c) out.water.ml = Math.max(0, (Number(out.water.ml) || 0) + data.change * (Number(c.volume_ml ?? c.volume) || 0))
    } else if (e.type === 'meds') {
      const d = (data.status === 'taken' || data.status === 'skipped') && (out.doses || []).find((x) => sameDose(x, data))
      if (d) d.done = true
    } else if (e.type === 'weight') {
      out.weight = { value: Number(data.weight_kg), date: today.date, last: Number(data.weight_kg) }
    } else if (e.type === 'fast_start') {
      out.fasting = { start_time: e.ts, target_end_time: data.target_end_time, fasting_type: data.fasting_type, status: 'active' }
    } else if (e.type === 'fast_end') {
      out.fasting = null
    }
  }
  return out
}
