// Fila offline, catálogo e dias em cache. Formato dos itens e do Day no CONTRACT.md.
// Datas são 'YYYY-MM-DD' locais: comparar como string dá a ordem certa.
import { localStorage } from '@zos/storage'
import { hhmm } from './time'

const MAX_DAYS = 15
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k, '')) ?? d } catch (e) { return d } }
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v))
const pad = (n) => String(n).padStart(2, '0')
const loadDays = () => { const d = read('days', {}); return d && typeof d === 'object' && !Array.isArray(d) ? d : {} }
const sameDose = (a, b) => a.medication_id === b.medication_id && a.schedule_id === b.schedule_id && a.scheduled_for === b.scheduled_for

export const localDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const todayStr = (now = new Date()) => localDate(now)
// Aritmética de calendário, não de milissegundos: 24 h somadas erram no dia da troca de horário.
export function shiftDate(date, n) {
  const [y, m, d] = date.split('-').map(Number)
  return localDate(new Date(y, m - 1, d + n))
}
export function dayRelation(date, now = new Date()) {
  const t = todayStr(now)
  return date === t ? 'today' : date < t ? 'past' : 'future'
}

export const load = () => { const q = read('queue', []); return Array.isArray(q) ? q : [] }
export function remove(ids) { write('queue', load().filter((e) => !ids.includes(e.id))) }

// O tamanho da fila e o sorteio tornam o id único mesmo quando dois itens saem no mesmo ms.
export function push(type, data, date = selectedDate(), now = new Date()) {
  const q = load()
  q.push({ id: `${now.getTime()}-${q.length}-${Math.random().toString(36).slice(2, 8)}`, type, data, ts: now.toISOString(),
    date, time: `${pad(now.getHours())}:${pad(now.getMinutes())}`, today: date === todayStr(now) })
  write('queue', q)
  return q.length
}

export const loadCatalog = () => read('catalog', null)
export const saveCatalog = (c) => write('catalog', c)

export const loadDay = (date) => loadDays()[date] ?? null
export function saveDay(day) {
  const days = loadDays()
  days[day.date] = day
  const keep = new Set([selectedDate(), todayStr()])
  while (Object.keys(days).length > MAX_DAYS) {
    // Dia sem fetched_at (dado antigo) conta como o mais antigo.
    const oldest = Object.keys(days).filter((k) => !keep.has(k))
      .reduce((a, b) => ((days[b]?.fetched_at ?? '') < (days[a]?.fetched_at ?? '') ? b : a))
    delete days[oldest]
  }
  write('days', days)
}

export const getSel = () => { const s = read('sel', null); return typeof s === 'string' ? s : null }
export const setSel = (date) => write('sel', date)
export const selectedDate = (now = new Date()) => getSel() ?? todayStr(now)

// Atualiza a água do dia escolhido na hora, antes do sync confirmar.
export function addWater(container, change, date = selectedDate()) {
  const day = loadDay(date)
  if (day?.water) {
    day.water.ml = Math.max(0, (Number(day.water.ml) || 0) + change * (Number(container.volume_ml) || 0))
    saveDay(day)
  }
  return push('water', { container_id: container.id, change }, date)
}

// Peso do dia no cache na hora; o valor sai arredondado como o servidor guarda.
export function addWeight(kg, date = selectedDate()) {
  const value = Math.round(Number(kg) * 10) / 10
  const day = loadDay(date)
  if (day) {
    day.weight = { value, date, last: value }
    saveDay(day)
  }
  return push('weight', { weight_kg: value, unit: 'kg' }, date)
}

// Escovação concluída: `completed_at` é ISO; o cartão mostra a hora local. Grava também a sessão.
export function addOral(durationSeconds, completedAt = new Date().toISOString(), date = selectedDate()) {
  const day = loadDay(date)
  const session = { type: 'brushing', at: hhmm(completedAt), duration: Math.round(Number(durationSeconds) || 0) }
  if (day) {
    day.oral = day.oral || { count: 0, last_at: null, sessions: [] }
    day.oral.count = (Number(day.oral.count) || 0) + 1
    day.oral.last_at = session.at
    day.oral.sessions = [...(day.oral.sessions || []), session]
    saveDay(day)
  }
  return push('oral', { kind: 'brushing', duration_seconds: durationSeconds, completed_at: completedAt }, date)
}

// Complemento (fio dental, enxaguante, língua): entrada `oral` própria, sem duração, não mexe na contagem.
export function addOralExtra(kind, completedAt = new Date().toISOString(), date = selectedDate()) {
  const day = loadDay(date)
  if (day) {
    day.oral = day.oral || { count: 0, last_at: null, sessions: [] }
    day.oral.sessions = [...(day.oral.sessions || []), { type: kind, at: hhmm(completedAt), duration: null }]
    saveDay(day)
  }
  return push('oral', { kind, completed_at: completedAt }, date)
}

// Marca a dose no cache do dia. Não enfileira: quem registra a tomada chama push('meds', ...).
export function markDone(dose, date = selectedDate()) {
  const day = loadDay(date)
  const d = day?.doses?.find((x) => sameDose(x, dose))
  if (!d) return
  d.done = true
  saveDay(day)
}

// Reaplica sobre um Day recém-baixado o que ainda está na fila. Chamar depois de remove(synced).
// Água usa o volume do recipiente no catálogo (o item guarda só o id).
export function applyPending(day, queue = load()) {
  const out = JSON.parse(JSON.stringify(day))
  const isToday = day.date === todayStr()
  const containers = loadCatalog()?.containers ?? []
  for (const e of queue) {
    if (e.date !== day.date) continue
    const { data } = e
    switch (e.type) {
      case 'water': {
        const c = containers.find((x) => x.id === data.container_id)
        if (out.water) out.water.ml = Math.max(0, out.water.ml + data.change * (c?.volume_ml ?? 0))
        break
      }
      case 'meds': {
        const d = (data.status === 'taken' || data.status === 'skipped') && out.doses?.find((x) => sameDose(x, data))
        if (d) d.done = true
        break
      }
      case 'cycle': if (out.cycle) out.cycle.flow = data.flow_level; break
      case 'mood': out.mood = data.mood_value; break
      case 'symptom':
        out.symptoms = out.symptoms ?? []
        if (!out.symptoms.some((s) => s.id === data.symptom_id)) out.symptoms.push({ id: data.symptom_id, name: data.name })
        break
      case 'weight': out.weight = { value: Number(data.weight_kg), date: day.date, last: Number(data.weight_kg) }; break
      case 'oral': {
        const kind = data.kind || 'brushing'
        const session = { type: kind, at: hhmm(data.completed_at), duration: kind === 'brushing' ? (Number(data.duration_seconds) || null) : null }
        out.oral = out.oral || { count: 0, last_at: null, sessions: [] }
        out.oral.sessions = [...(out.oral.sessions || []), session]
        if (kind === 'brushing') { out.oral.count = (Number(out.oral.count) || 0) + 1; out.oral.last_at = session.at }
        break
      }
      case 'fast_start':
        if (isToday) out.fasting = { start_time: e.ts, target_end_time: data.target_end_time, fasting_type: data.fasting_type, status: 'active' }
        break
      case 'fast_end': if (isToday) out.fasting = null; break
    }
  }
  return out
}
