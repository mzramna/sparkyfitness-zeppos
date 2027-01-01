// Cliente da API SparkyFitness — os mesmos endpoints que o app Android oficial usa.
import { settingsLib } from '@zeppos/zml/base-side'
import { dueDoses, dayStr } from './doses'
import { alreadyOnServer } from '../utils/oral-dedupe'
import { clampOralSeconds } from '../utils/oral-goal'
import { normUnits } from '../utils/units'

const SOURCE = 'zepp'
const FLOW_LEVELS = ['none', 'spotting', 'light', 'medium', 'heavy'] // enum do servidor (cycleSchemas.ts)
const MAX_FOODS = 30 // shortcut: a lista cabe no relógio, ampliar se a memória permitir
const DAY = /^\d{4}-\d{2}-\d{2}$/
const MEDS_PATH = '/api/v2/medications?activeOnly=true'
const MOOD_V2 = { 'X-Mood-Model-Version': '2' } // sem o header o servidor devolve só um humor por dia

export function calcVolumeMl(volume, unit, volume_ml) {
  const v = Number(volume) || 0
  const u = (unit || '').toLowerCase().trim()
  if (u === 'l') return Math.round(v * 1000)
  if (u === 'oz' || u === 'fl oz') return Math.round(v * 29.5735)
  if (u === 'cup') return Math.round(v * 240)
  return Math.round(Number(volume_ml ?? volume) || 0)
}

export async function call(method, path, body, headers = {}) {
  const server = (settingsLib.getItem('server') || '').replace(/\/+$/, '')
  const key = settingsLib.getItem('apiKey') || ''
  if (!server || !key) throw new Error('err.noConfig')
  // fetch rejeitado = celular sem rede (não é HTTP): o relógio pode tentar o Wi-Fi.
  const res = await fetch({ url: server + path, method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, 'x-api-key': key, ...headers },
    body: body ? JSON.stringify(body) : undefined }).catch((e) => { throw Object.assign(new Error((e && e.message) || 'err.offline'), { offline: true }) })
  if (res.status < 200 || res.status >= 300) {
    let msg = ''
    try {
      const b = typeof res.body === 'string' && res.body ? JSON.parse(res.body) : res.body
      msg = (b && (b.message || b.error || (typeof b === 'string' ? b : ''))) || ''
    } catch {}
    throw Object.assign(new Error(`${method} ${path}: HTTP ${res.status}${msg ? ` - ${msg}` : ''}`), { status: res.status })
  }
  return typeof res.body === 'string' && res.body ? JSON.parse(res.body) : res.body
}

// Endpoints opcionais (ciclo, jejum, sintomas...) podem estar desligados no servidor.
const opt = (p, fallback) => p.catch(() => fallback)

// Mesma conta do app: valor * quantidade / porção.
const macro = (entries, k) => Math.round((entries || []).reduce((s, e) => s + (e[k] || 0) * e.quantity / (e.serving_size || 1), 0))

// Com jejum automático ligado, /api/fasting/current pode devolver a janela de alimentação, não um jejum:
// conta como sem jejum ativo (não vai ao relógio e não se encerra; o servidor recusa com 400) (#83).
const isEatingWindow = (f) => !!f && (f.is_eating_window === true || String(f.id ?? '').startsWith('auto-eating-window-'))
// Só um jejum salvo impede outro início: o calculado pelo servidor (auto-<ISO>) não é uma linha, e o /start aceita.
const isSavedFast = (f) => !!f && !isEatingWindow(f) && !f.is_auto_calculated && !String(f.id ?? '').startsWith('auto-')
const fastingOf = (f) => (f && !isEatingWindow(f) ? { start_time: f.start_time, target_end_time: f.target_end_time, fasting_type: f.fasting_type, status: f.status } : null)

// Sessão de cuidado bucal: a última do dia vira o horário mostrado no cartão.
const hhmmOf = (iso) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null
    : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

// GET /generic-health/samples devolve uma linha por dia/fonte com `samples`; a
// última leitura é a de maior `t`, não a última da resposta. O servidor guarda
// em mmol/L e a unidade exibida vem de `default_glucose_unit`.
const lastGlucose = (res, displayUnit) => {
  const rows = res && Array.isArray(res.data) ? res.data : []
  const samples = rows.flatMap((r) => (r && Array.isArray(r.samples) ? r.samples : r && r.mmol_l != null ? [r] : []))
    .filter((s) => s && Number(s.mmol_l) > 0)
  if (!samples.length) return null
  const last = samples.reduce((a, b) => (Date.parse(b.t) > Date.parse(a.t) ? b : a))
  const mmol = Number(last.mmol_l)
  const unit = displayUnit === 'mg/dL' ? 'mg/dL' : 'mmol/L'
  return { value: unit === 'mg/dL' ? Math.round(mmol * 18.0182) : Math.round(mmol * 10) / 10,
    unit, at: last.t || null, trend: null }
}

// Catálogo: só muda no sync (recipientes, remédios ativos, alimentos, sintomas, preferências).
export async function fetchCatalog() {
  const [containers, meds, mealTypes, favs, foods, symptoms, prefs] = await Promise.all([
    call('GET', '/api/water-containers'),
    opt(call('GET', MEDS_PATH), []),
    opt(call('GET', '/api/meal-types'), []),
    opt(call('GET', '/api/favorites'), {}),
    opt(call('GET', '/api/foods'), {}),
    opt(call('GET', '/api/v2/symptoms/custom'), []),
    opt(call('GET', '/api/fasting/preferences'), null)
  ])
  const seen = new Set()
  const foodList = [...(favs.favoriteFoods || []), ...(foods.recentFoods || []), ...(foods.topFoods || [])]
    .filter((f) => f.default_variant && !seen.has(f.id) && seen.add(f.id)).slice(0, MAX_FOODS)
    .map((f) => ({ food_id: f.id, name: f.name, variant_id: f.default_variant.id,
      quantity: f.default_variant.serving_size, unit: f.default_variant.serving_unit }))
  return {
    containers: containers.map(({ id, name, volume, unit, volume_ml, is_primary }) => ({
      id, name, volume: Number(volume), unit, volume_ml: calcVolumeMl(volume, unit, volume_ml), is_primary
    })),
    // Horários junto do catálogo: o relógio completa a janela de lembretes sem sync.
    medications: meds.map(({ id, name, dose_amount, dose_unit, strength_value, strength_unit, is_active, created_at, schedules }) => ({
      id, name, dose_amount: dose_amount ?? strength_value ?? null, dose_unit: dose_unit ?? strength_unit ?? null,
      is_active: is_active !== false, created_at: created_at ?? null,
      schedules: (schedules || []).map((s) => ({ id: s.id, schedule_type_id: s.schedule_type_id,
        time_of_day: s.time_of_day ?? null, days_of_week: s.days_of_week ?? null, interval_days: s.interval_days ?? null,
        day_of_month: s.day_of_month ?? null, cycle_on_days: s.cycle_on_days ?? null, cycle_off_days: s.cycle_off_days ?? null,
        start_date: s.start_date ?? null, end_date: s.end_date ?? null, active: s.active !== false, dose_amount: s.dose_amount ?? null }))
    })),
    mealTypes: mealTypes.filter((m) => m.is_visible !== false).map(({ id, name }) => ({ id, name })),
    foods: foodList,
    symptoms: symptoms.filter((s) => !s.is_archived).map((s) => ({ id: s.id, name: s.display_name || s.name })),
    flowLevels: FLOW_LEVELS,
    fastingPrefs: prefs ? {
      fasting_type: (prefs.default_protocol || '16:8').replace('-', ':'),
      hours: Number(prefs.target_fasting_hours) || Number(String(prefs.default_protocol || '').split(/[-:]/)[0]) || 16
    } : null,
    sensorMode: settingsLib.getItem('sensorMode') || 'health-connect'
  }
}

// Um dia só. "Hoje" é o relógio do aparelho; os outros dias são lidos pela data pedida.
export async function fetchDay(date) {
  if (!DAY.test(date)) throw new Error('err.badDate')
  const isToday = date === dayStr(new Date())
  const [summary, meds, entries, cycle, mood, symptoms, fast, glucose, userPrefs, weight, oral] = await Promise.all([
    call('GET', `/api/daily-summary?date=${date}`),
    opt(call('GET', MEDS_PATH), []),
    opt(call('GET', `/api/v2/medications/entries?fromDate=${date}&toDate=${date}`), []),
    opt(call('GET', `/api/v2/cycle/overview?date=${date}`), null),
    opt(call('GET', `/api/mood?startDate=${date}&endDate=${date}`, undefined, MOOD_V2), []),
    opt(call('GET', `/api/v2/symptoms/entries?fromDate=${date}&toDate=${date}`), []),
    isToday
      ? opt(call('GET', '/api/fasting/current'), null)
      : opt(call('GET', `/api/fasting/history/range/${date}/${date}`), []).then((logs) => logs[0] || null),
    opt(call('GET', `/api/generic-health/samples?metric=blood_glucose&startDate=${date}&endDate=${date}`), null),
    opt(call('GET', '/api/user-preferences'), null),
    opt(call('GET', `/api/measurements/check-in/latest-on-or-before-date?date=${date}`), null),
    opt(call('GET', `/api/v2/oral-care/day-summary?date=${date}`), null)
  ])
  const goals = summary.goals || {}
  const adj = summary.adjustedGoals || {} // a meta que o app mostra: ajustada pelo exercício quando existe
  const cb = summary.calorieBalance || {}
  const fe = summary.foodEntries
  const cur = (Array.isArray(mood) ? mood : []).find((m) => m.mood_value != null) // lista do mais novo para o mais antigo
  const symMap = new Map() // um sintoma por id: vários registros no dia viram um
  for (const s of (Array.isArray(symptoms) ? symptoms : [])) symMap.set(s.symptom_id ?? s.symptom_name_snapshot, { id: s.symptom_id, name: s.symptom_name_snapshot })
  const w = Array.isArray(weight) ? weight[0] : weight
  return {
    date,
    fetched_at: new Date().toISOString(),
    calories: {
      eaten: Math.round(Number(cb.eaten) || 0),
      burned: Math.round(Number(cb.burned) || 0),
      goal: Math.round(Number(adj.calories ?? goals.calories) || 0),
      // O servidor calcula 'remaining' contra a meta-base; com meta ajustada recalcula como o app (meta - líquido).
      remaining: adj.calories != null
        ? Math.round(Number(adj.calories) - ((Number(cb.eaten) || 0) - (Number(cb.burned) || 0)))
        : Math.round(Number(cb.remaining) || 0)
    },
    macros: {
      protein: { value: macro(fe, 'protein'), goal: Math.round(Number(adj.protein ?? goals.protein) || 0) },
      carbs: { value: macro(fe, 'carbs'), goal: Math.round(Number(adj.carbs ?? goals.carbs) || 0) },
      fat: { value: macro(fe, 'fat'), goal: Math.round(Number(adj.fat ?? goals.fat) || 0) },
      fiber: { value: macro(fe, 'dietary_fiber'), goal: Math.round(Number(goals.dietary_fiber) || 0) }
    },
    water: { ml: Math.round(Number(summary.waterIntake) || 0), goal_ml: Math.round(Number(adj.water_goal_ml ?? goals.water_goal_ml) || 0) },
    doses: dueDoses(meds, entries, date),
    cycle: cycle && cycle.settings ? { phase: cycle.phase, cycleDay: cycle.cycleDay,
      flow: (cycle.log && cycle.log.flow_level) || null, isLate: isToday && !!(cycle.late && cycle.late.isLate) } : null,
    // Servidor 10-100 -> app 1..5 (inverso de v * 20 - 10).
    mood: cur ? Math.min(5, Math.max(1, Math.round((Number(cur.mood_value) + 10) / 20))) : null,
    symptoms: [...symMap.values()],
    fasting: fastingOf(fast),
    glucose: lastGlucose(glucose, userPrefs && userPrefs.default_glucose_unit),
    units: normUnits(userPrefs), // só exibição: o resto do Day continua em kg e ml
    weight: !w || w.weight == null ? null : (() => {
      const value = Number(w.weight)
      return { value: w.entry_date === date ? value : null, date: w.entry_date || null, last: value }
    })(),
    oral: oral && oral.settings ? {
      count: Number(oral.brushing_count) || 0,
      last_at: oral.sessions && oral.sessions.length
        ? hhmmOf(oral.sessions[oral.sessions.length - 1].end_time || oral.sessions[oral.sessions.length - 1].start_time)
        : null,
      sessions: ((oral.sessions) || []).map((x) => {
        const at = hhmmOf(x.end_time || x.start_time)
        return at ? { type: x.care_type || 'brushing', at, duration: x.duration_seconds != null ? Number(x.duration_seconds) : null,
          ts: x.end_time || x.start_time, id: x.id, ...(x.provider && x.provider !== 'manual' && x.provider !== 'timer' ? { ext: true } : {}) } : null
      }).filter(Boolean)
    } : null
  }
}

// Lembretes: doses dos próximos ALARM_DAYS dias, independentes do dia que está na tela.
// Devolve null quando a busca falha: quem chama não deve mexer nos alarmes existentes.
const ALARM_DAYS = 7
export async function fetchAlarms(now = new Date()) {
  const days = Array.from({ length: ALARM_DAYS }, (_, i) => dayStr(new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)))
  try {
    const [meds, entries] = await Promise.all([
      call('GET', MEDS_PATH),
      call('GET', `/api/v2/medications/entries?fromDate=${days[0]}&toDate=${days[ALARM_DAYS - 1]}`)
    ])
    return days.flatMap((d, i) => dueDoses(meds, i ? (entries || []).filter((e) => e.entry_date) : entries, d))
  } catch (e) { return null }
}

// Em outro dia o servidor carimbaria o instante do envio; meio-dia do dia escolhido mantém o registro no dia certo.
const noon = (day) => new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), 12).toISOString()

const SENDERS = {
  water: (e) => call('POST', '/api/v2/measurements/water-intake',
    { entry_date: e.date, change_drinks: e.data.change, container_id: e.data.container_id }),
  meds: (e) => {
    const d = e.data
    const scheduled = d.schedule_id && d.scheduled_for && d.status !== 'prn_taken'
    return call('POST', '/api/v2/medications/entries', {
      medication_id: d.medication_id, status: scheduled ? d.status : 'prn_taken',
      schedule_id: scheduled ? d.schedule_id : null, scheduled_for: scheduled ? d.scheduled_for : null,
      taken_at: e.today ? e.ts : noon(e.date), entry_date: e.date,
      dose_amount_snapshot: d.dose_amount ?? null, dose_unit_snapshot: d.dose_unit ?? null, source: SOURCE })
  },
  cycle: (e) => call('PUT', `/api/v2/cycle/logs/${e.date}`, { flow_level: e.data.flow_level }),
  food: (e) => {
    const { name, ...d } = e.data
    return call('POST', '/api/food-entries/', { ...d, entry_date: e.date, entry_time: e.today ? e.time : undefined })
  },
  // App 1..5 -> servidor 10..90 (o servidor prende o valor em 10..100, então 1..5 viraria tudo 10).
  mood: (e) => call('POST', '/api/mood', { mood_value: e.data.mood_value * 20 - 10, entry_date: e.date }),
  weight: (e) => call('POST', '/api/measurements/check-in', { entry_date: e.date, weight: e.data.weight_kg }),
  // Um GET do day-summary por data por sync (`seen`); se a sessão já está lá, o POST anterior chegou: não repete.
  oral: async (e, seen = new Map()) => {
    if (!seen.has(e.date)) seen.set(e.date, await call('GET', `/api/v2/oral-care/day-summary?date=${e.date}`))
    if (alreadyOnServer(seen.get(e.date), e.data)) return
    return call('POST', '/api/v2/oral-care/entries', {
      entry_date: e.date,
      care_type: e.data.kind || 'brushing',
      ...(e.data.kind === 'brushing' || !e.data.kind ? { duration_seconds: clampOralSeconds(e.data.duration_seconds) } : {}),
      end_time: e.data.completed_at || null
    })
  },
  // 404 = o registro já não existe: conta como enviado (senão o item travaria a fila).
  oral_edit: (e) => call('PUT', `/api/v2/oral-care/entries/${encodeURIComponent(e.data.id)}`,
    { duration_seconds: clampOralSeconds(e.data.duration_seconds) })
    .catch((err) => { if (err.status !== 404) throw err }),
  oral_delete: (e) => call('DELETE', `/api/v2/oral-care/entries/${encodeURIComponent(e.data.id)}`)
    .catch((err) => { if (err.status !== 404) throw err }),
  symptom: (e) => call('POST', '/api/v2/symptoms/entries', { symptom_id: e.data.symptom_id,
    symptom_name_snapshot: e.data.name, entry_date: e.date, logged_at: e.today ? e.ts : noon(e.date), source: SOURCE,
    ...(e.data.severity != null ? { severity: e.data.severity } : {}) }),
  // Com jejum já ativo (outro aparelho, ou a resposta deste POST se perdeu) o servidor recusa com 400 e a fila parava.
  fast_start: async (e) => {
    const cur = await call('GET', '/api/fasting/current')
    if (isSavedFast(cur)) return
    await call('POST', '/api/fasting/start',
      { start_time: e.ts, target_end_time: e.data.target_end_time, fasting_type: e.data.fasting_type })
  },
  // O servidor exige o id do jejum; sem jejum ativo ele já terminou (ex.: encerrado no app).
  fast_end: async (e) => {
    const cur = await call('GET', '/api/fasting/current')
    if (!cur || isEatingWindow(cur)) return
    if (!(Date.parse(cur.start_time) > Date.parse(e.ts))) {
      await call('POST', '/api/fasting/end', { id: cur.id, start_time: cur.start_time, end_time: e.ts })
    } else if (Date.parse(e.data.start_time) < Date.parse(e.ts)) {
      // Jejum que começou depois do fim marcado no relógio é outro (o /end daria 400): o do relógio entra
      // como jejum passado. 409 = já há um nesse intervalo; 404 = servidor < 1.14.0, sem a rota. Nos dois a fila segue.
      const { start_time, target_end_time, fasting_type } = e.data
      await call('POST', '/api/fasting/manual', { start_time, end_time: e.ts, target_end_time, fasting_type: fasting_type || undefined })
        .catch((err) => { if (err.status !== 409 && err.status !== 404) throw err })
    }
  },
  health: (e) => call('POST', '/api/health-data', [{ ...e.data, date: e.date, source: SOURCE }])
}

export const sendEntry = (e, seen) => (SENDERS[e.type] ? SENDERS[e.type](e, seen) : Promise.resolve())
