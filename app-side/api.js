// Cliente da API SparkyFitness — os mesmos endpoints que o app Android oficial usa.
import { settingsLib } from '@zeppos/zml/base-side'
import { dueDoses, dayStr } from './doses'

const SOURCE = 'zepp'
const FLOW_LEVELS = ['none', 'spotting', 'light', 'medium', 'heavy'] // enum do servidor (cycleSchemas.ts)
const MAX_FOODS = 30 // shortcut: a lista cabe no relógio, ampliar se a memória permitir
const DAY = /^\d{4}-\d{2}-\d{2}$/
const MEDS_PATH = '/api/v2/medications?activeOnly=true'
const MOOD_V2 = { 'X-Mood-Model-Version': '2' } // sem o header o servidor devolve só um humor por dia

export async function call(method, path, body, headers = {}) {
  const server = (settingsLib.getItem('server') || '').replace(/\/+$/, '')
  const key = settingsLib.getItem('apiKey') || ''
  if (!server || !key) throw new Error('configure servidor e API key no app Zepp')
  const res = await fetch({ url: server + path, method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, ...headers },
    body: body ? JSON.stringify(body) : undefined })
  if (res.status < 200 || res.status >= 300) throw new Error(`${method} ${path}: HTTP ${res.status}`)
  return typeof res.body === 'string' && res.body ? JSON.parse(res.body) : res.body
}

// Endpoints opcionais (ciclo, jejum, sintomas...) podem estar desligados no servidor.
const opt = (p, fallback) => p.catch(() => fallback)

// Mesma conta do app: valor * quantidade / porção.
const macro = (entries, k) => Math.round((entries || []).reduce((s, e) => s + (e[k] || 0) * e.quantity / (e.serving_size || 1), 0))

const fastingOf = (f) => (f ? { start_time: f.start_time, target_end_time: f.target_end_time, fasting_type: f.fasting_type, status: f.status } : null)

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
    containers: containers.map(({ id, name, volume, unit, volume_ml, is_primary }) => ({ id, name, volume, unit, volume_ml, is_primary })),
    medications: meds.map(({ id, name, dose_amount, dose_unit }) => ({ id, name, dose_amount, dose_unit })),
    mealTypes: mealTypes.filter((m) => m.is_visible !== false).map(({ id, name }) => ({ id, name })),
    foods: foodList,
    symptoms: symptoms.filter((s) => !s.is_archived).map((s) => ({ id: s.id, name: s.display_name || s.name })),
    flowLevels: FLOW_LEVELS,
    fastingPrefs: prefs ? { fasting_type: prefs.default_protocol, hours: prefs.target_fasting_hours } : null,
    sensorMode: settingsLib.getItem('sensorMode') || 'health-connect'
  }
}

// Um dia só. "Hoje" é o relógio do aparelho; os outros dias são lidos pela data pedida.
export async function fetchDay(date) {
  if (!DAY.test(date)) throw new Error('data inválida')
  const today = dayStr(new Date())
  const isToday = date === today
  const [summary, meds, entries, cycle, mood, symptoms, fast] = await Promise.all([
    call('GET', `/api/daily-summary?date=${date}`),
    opt(call('GET', MEDS_PATH), []),
    opt(call('GET', `/api/v2/medications/entries?fromDate=${date}&toDate=${date}`), []),
    opt(call('GET', `/api/v2/cycle/overview?date=${date}`), null),
    opt(call('GET', `/api/mood?startDate=${date}&endDate=${date}`, undefined, MOOD_V2), []),
    opt(call('GET', `/api/v2/symptoms/entries?fromDate=${date}&toDate=${date}`), []),
    isToday
      ? opt(call('GET', '/api/fasting/current'), null)
      : opt(call('GET', `/api/fasting/history/range/${date}/${date}`), []).then((logs) => logs[0] || null)
  ])
  const goals = summary.goals || {}
  const adj = summary.adjustedGoals || {} // a meta que o app mostra: ajustada pelo exercício quando existe
  const cb = summary.calorieBalance || {}
  const fe = summary.foodEntries
  const cur = mood.find((m) => m.mood_value != null) // lista do mais novo para o mais antigo
  const symMap = new Map() // um sintoma por id: vários registros no dia viram um
  for (const s of symptoms) symMap.set(s.symptom_id ?? s.symptom_name_snapshot, { id: s.symptom_id, name: s.symptom_name_snapshot })
  return {
    date,
    fetched_at: new Date().toISOString(),
    calories: { eaten: cb.eaten ?? 0, burned: cb.burned ?? 0, goal: adj.calories ?? goals.calories ?? 0,
      // O servidor calcula 'remaining' contra a meta-base; com meta ajustada recalcula como o app (meta - líquido).
      remaining: summary.adjustedGoals?.calories != null ? Math.round(adj.calories - ((cb.eaten ?? 0) - (cb.burned ?? 0))) : cb.remaining ?? 0 },
    macros: {
      protein: { value: macro(fe, 'protein'), goal: adj.protein ?? goals.protein ?? 0 },
      carbs: { value: macro(fe, 'carbs'), goal: adj.carbs ?? goals.carbs ?? 0 },
      fat: { value: macro(fe, 'fat'), goal: adj.fat ?? goals.fat ?? 0 },
      fiber: { value: macro(fe, 'dietary_fiber'), goal: goals.dietary_fiber ?? 0 }
    },
    water: { ml: summary.waterIntake ?? 0, goal_ml: adj.water_goal_ml ?? goals.water_goal_ml ?? 0 },
    doses: dueDoses(meds, entries, date),
    cycle: cycle && cycle.settings ? { phase: cycle.phase, cycleDay: cycle.cycleDay,
      flow: (cycle.log && cycle.log.flow_level) || null, isLate: isToday && !!(cycle.late && cycle.late.isLate) } : null,
    // Servidor 10-100 -> app 1..5 (inverso de v * 20 - 10).
    mood: cur ? Math.min(5, Math.max(1, Math.round((Number(cur.mood_value) + 10) / 20))) : null,
    symptoms: [...symMap.values()],
    fasting: fastingOf(fast)
  }
}

// Lembretes: doses de hoje e amanhã, independentes do dia que está na tela.
export async function fetchAlarms(now = new Date()) {
  const today = dayStr(now)
  const tomorrow = dayStr(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))
  const [meds, entries] = await Promise.all([
    opt(call('GET', MEDS_PATH), []),
    opt(call('GET', `/api/v2/medications/entries?fromDate=${today}&toDate=${tomorrow}`), [])
  ])
  return [...dueDoses(meds, entries, today), ...dueDoses(meds, entries, tomorrow)]
}

// Hora do toque só vale quando o registro é de hoje; em outro dia o servidor usa o padrão dele.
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
  symptom: (e) => call('POST', '/api/v2/symptoms/entries', { symptom_id: e.data.symptom_id,
    symptom_name_snapshot: e.data.name, entry_date: e.date, logged_at: e.today ? e.ts : noon(e.date), source: SOURCE }),
  fast_start: (e) => call('POST', '/api/fasting/start',
    { start_time: e.ts, target_end_time: e.data.target_end_time, fasting_type: e.data.fasting_type }),
  // O servidor exige o id do jejum; sem jejum ativo ele já terminou (ex.: encerrado no app).
  fast_end: async (e) => {
    const cur = await call('GET', '/api/fasting/current')
    if (cur) await call('POST', '/api/fasting/end', { id: cur.id, start_time: cur.start_time, end_time: e.ts })
  },
  health: (e) => call('POST', '/api/health-data', [{ ...e.data, date: e.date, source: SOURCE }])
}

export const sendEntry = (e) => (SENDERS[e.type] ? SENDERS[e.type](e) : Promise.resolve())
