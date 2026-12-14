import { readFileSync, writeFileSync } from '../shared/fs'
import { pad, localDate } from './time'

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
export const loadToday = () => read('today', null)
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
