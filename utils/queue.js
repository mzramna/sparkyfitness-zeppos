// Fila offline, catálogo e dias em cache. Formato dos itens e do Day no CONTRACT.md.
// Datas são 'YYYY-MM-DD' locais: comparar como string dá a ordem certa.
import { localStorage } from '@zos/storage'
import { hhmm } from './time'
import { clampOralSeconds } from './oral-goal'
import { dueDoses } from '../app-side/doses'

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

const FLOW_LEVELS = ['none', 'spotting', 'light', 'medium', 'heavy']
const doseKey = (d) => `${d.medication_id}|${d.schedule_id}|${d.scheduled_for}`

// Catálogo em cache; o que não depende do servidor vale mesmo antes do primeiro sync.
export const catalogOrEmpty = () => ({ containers: [], medications: [], mealTypes: [], foods: [], symptoms: [],
  flowLevels: FLOW_LEVELS, fastingPrefs: null, ...loadCatalog() })

// Dose do horário pelo catálogo; "feita" vem da última janela de alarmes do servidor (a fila entra no applyPending).
function scheduledDoses(date) {
  const done = new Set(read('serverDoses', []).filter((d) => d?.done).map(doseKey))
  try {
    return dueDoses(loadCatalog()?.medications ?? [], [], date).map((d) => ({ ...d, done: done.has(doseKey(d)) }))
  } catch (e) { return [] } // horário inválido no catálogo não pode travar o registro
}

// Dia a mostrar e a editar. Sem cache é um dia `local`: só o que o relógio sabe (nada de calorias, macros,
// meta de água ou glicemia). Vira cache quando algo é registrado nele e o dia do servidor o substitui.
export function viewDay(date = selectedDate()) {
  const cached = loadDay(date)
  if (cached) return cached
  const days = loadDays()
  const past = Object.keys(days).filter((k) => k <= todayStr()).sort().reverse().map((k) => days[k])
  const last = past.find((d) => d.weight?.last != null)?.weight.last // só ponto de partida do editor
  const day = { date, local: true, water: { ml: 0, goal_ml: null }, doses: scheduledDoses(date), cycle: null,
    symptoms: [], units: past.find((d) => d.units)?.units, weight: last == null ? null : { value: null, date: null, last },
    oral: null, glucose: null }
  // Jejum em curso atravessa a meia-noite: sem ele não daria para encerrar antes do próximo sync.
  if (date === todayStr()) {
    const f = past.find((d) => 'fasting' in d)?.fasting
    day.fasting = f?.status?.toLowerCase() === 'active' ? f : null
  }
  return applyPending(day)
}

// Atualiza a água do dia escolhido na hora, antes do sync confirmar.
export function addWater(container, change, date = selectedDate()) {
  const day = viewDay(date)
  if (day.water) {
    day.water.ml = Math.max(0, (Number(day.water.ml) || 0) + change * (Number(container.volume_ml) || 0))
    saveDay(day)
  }
  return push('water', { container_id: container.id, change }, date)
}

// Peso do dia no cache na hora; 0,01 kg para que 0,1 lb vá e volte sem deslizar (utils/units.js).
export function addWeight(kg, date = selectedDate()) {
  const value = Math.round(Number(kg) * 100) / 100
  const day = viewDay(date)
  day.weight = { value, date, last: value }
  saveDay(day)
  return push('weight', { weight_kg: value, unit: 'kg' }, date)
}

// Escovação concluída: `completed_at` é ISO; o cartão mostra a hora local. Grava também a sessão.
export function addOral(durationSeconds, completedAt = new Date().toISOString(), date = selectedDate()) {
  const day = viewDay(date)
  const duration = clampOralSeconds(durationSeconds)
  const session = { type: 'brushing', at: hhmm(completedAt), duration, ts: completedAt }
  day.oral = day.oral || { count: 0, last_at: null, sessions: [] }
  day.oral.count = (Number(day.oral.count) || 0) + 1
  day.oral.last_at = session.at
  day.oral.sessions = [...(day.oral.sessions || []), session]
  saveDay(day)
  return push('oral', { kind: 'brushing', duration_seconds: duration, completed_at: completedAt }, date)
}

// Complemento (fio dental, enxaguante, língua): entrada `oral` própria, sem duração, não mexe na contagem.
export function addOralExtra(kind, completedAt = new Date().toISOString(), date = selectedDate()) {
  const day = viewDay(date)
  day.oral = day.oral || { count: 0, last_at: null, sessions: [] }
  day.oral.sessions = [...(day.oral.sessions || []), { type: kind, at: hhmm(completedAt), duration: null, ts: completedAt }]
  saveDay(day)
  return push('oral', { kind, completed_at: completedAt }, date)
}

// Histórico: escovação + complementos do mesmo instante (ms), sessão individual por identidade
// (date, kind, ts) ou id. A fila guarda no máximo um item por identidade (efeito líquido).
const sameTs = (a, b) => !!a && !!b && Date.parse(a) === Date.parse(b)
const oralItem = (q, date, kind, ts) => q.find((e) => e.type === 'oral' && e.date === date && (e.data.kind || 'brushing') === kind && sameTs(e.data.completed_at, ts))
const writeOral = (date, fn) => { const day = loadDay(date); if (day?.oral) { fn(day.oral); saveDay(day) } }

function dropSession(oral, pred) {
  const i = (oral.sessions || []).findIndex(pred)
  if (i < 0) return null
  const [gone] = oral.sessions.splice(i, 1)
  if (gone.type === 'brushing') {
    oral.count = Math.max(0, (Number(oral.count) || 0) - 1)
    oral.last_at = [...oral.sessions].reverse().find((o) => o.type === 'brushing')?.at ?? null
  }
  return gone
}

// Uma linha por escovação (com seus complementos) e uma por complemento solto, na ordem das sessões.
// Complemento só é adotado quando exatamente uma escovação tem o mesmo instante.
export function oralGroups(sessions = []) {
  const brushes = sessions.filter((s) => s.type === 'brushing')
  const owner = (s) => { const m = brushes.filter((b) => sameTs(b.ts, s.ts)); return m.length === 1 ? m[0] : null }
  const rows = []
  for (const s of sessions) {
    if (s.type === 'brushing') rows.push({ session: s, extras: sessions.filter((x) => x.type !== 'brushing' && owner(x) === s) })
    else if (!owner(s)) rows.push({ session: s, extras: [] })
  }
  return rows
}

// Exclui a sessão no cache e na fila (ou enfileira oral_delete se já está no servidor). false = sem como identificar.
export function deleteOralSession(date, session) {
  const q = load()
  const item = oralItem(q, date, session.type, session.ts)
  const del = session.id != null && q.find((e) => e.type === 'oral_delete' && e.data.id === session.id)
  if (!item && session.id == null && !del) return false
  const match = (o) => (session.id != null ? o.id === session.id : o.type === session.type && sameTs(o.ts, session.ts))
  writeOral(date, (oral) => dropSession(oral, match))
  // Com id, o servidor já tem a sessão (mesmo que o item `oral` siga na fila): tira o item e manda o DELETE.
  if (item) remove([item.id])
  if (session.id == null || del) return true
  remove(q.filter((e) => e.type === 'oral_edit' && e.data.id === session.id).map((e) => e.id))
  push('oral_delete', { id: session.id, kind: session.type, ts: session.ts, duration: session.duration ?? null }, date)
  return true
}

// Ajusta a duração da escovação (1..3600 s) no cache e na fila (muda o item, ou um único oral_edit).
export function setOralDuration(date, session, seconds) {
  if (session.type !== 'brushing' || session.ext) return false
  const q = load()
  const item = oralItem(q, date, 'brushing', session.ts)
  if (!item && session.id == null) return false
  const value = clampOralSeconds(seconds)
  writeOral(date, (oral) => { const x = oral.sessions?.find((o) => (session.id != null ? o.id === session.id : o.type === 'brushing' && sameTs(o.ts, session.ts))); if (x) x.duration = value })
  if (item && session.id == null) { item.data.duration_seconds = value; write('queue', q); return true }
  // Com id, o servidor já tem a sessão: a conferência pularia o POST do item, então a mudança vai no PUT.
  remove(q.filter((e) => e === item || (e.type === 'oral_edit' && e.data.id === session.id)).map((e) => e.id))
  push('oral_edit', { id: session.id, duration_seconds: value }, date)
  return true
}

// Liga/desliga um complemento da escovação (mesmo instante), sem nunca deixar dois itens da mesma identidade.
export function setOralExtra(date, brushing, kind, on) {
  const q = load()
  const found = loadDay(date)?.oral?.sessions?.find((s) => s.type === kind && sameTs(s.ts, brushing.ts))
  if (!on) return deleteOralSession(date, found || { type: kind, ts: brushing.ts })
  if (found || oralItem(q, date, kind, brushing.ts)) return true
  const del = q.find((e) => e.type === 'oral_delete' && e.date === date && e.data.kind === kind && sameTs(e.data.ts, brushing.ts))
  if (!del) { addOralExtra(kind, brushing.ts, date); return true }
  remove([del.id])
  const { id, ts, duration } = del.data
  writeOral(date, (oral) => { oral.sessions = [...(oral.sessions || []), { type: kind, at: hhmm(ts), duration, ts, id }] })
  return true
}

// Marca a dose no cache do dia. Não enfileira: quem registra a tomada chama push('meds', ...).
export function markDone(dose, date = selectedDate()) {
  const day = viewDay(date)
  const d = day.doses?.find((x) => sameDose(x, dose))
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
        // Sessão já no dia do servidor (POST chegou, resposta perdida): não mostra duas vezes.
        if (out.oral?.sessions?.some((o) => o.type === kind && o.ts && sameTs(o.ts, data.completed_at))) break
        const session = { type: kind, at: hhmm(data.completed_at), duration: kind === 'brushing' ? (Number(data.duration_seconds) || null) : null, ts: data.completed_at }
        out.oral = out.oral || { count: 0, last_at: null, sessions: [] }
        out.oral.sessions = [...(out.oral.sessions || []), session]
        if (kind === 'brushing') { out.oral.count = (Number(out.oral.count) || 0) + 1; out.oral.last_at = session.at }
        break
      }
      case 'oral_edit': {
        const x = out.oral?.sessions?.find((o) => o.id === data.id)
        if (x) x.duration = data.duration_seconds
        break
      }
      case 'oral_delete': if (out.oral) dropSession(out.oral, (o) => o.id === data.id); break
      case 'fast_start':
        if (isToday) out.fasting = { start_time: e.ts, target_end_time: data.target_end_time, fasting_type: data.fasting_type, status: 'active' }
        break
      case 'fast_end': if (isToday) out.fasting = null; break
    }
  }
  return out
}
