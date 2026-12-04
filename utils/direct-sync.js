import { localStorage } from '@zos/storage'
import { dueDoses } from '../app-side/doses'

const FLOW_LEVELS = ['none', 'spotting', 'light', 'medium', 'heavy']

const hhmmOf = (iso) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null
    : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
const MAX_FOODS = 30

// GET /generic-health/samples devolve uma linha por dia/fonte com `samples`; a
// última leitura é a de maior `t`. O servidor guarda em mmol/L e a unidade
// exibida vem de `default_glucose_unit` (GET /api/user-preferences).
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

export function saveConfig(cfg) {
  if (!cfg) return
  try {
    localStorage.setItem('config', JSON.stringify(cfg))
  } catch (e) {}
}

export function loadConfig() {
  try {
    return JSON.parse(localStorage.getItem('config', '')) || {}
  } catch (e) {
    return {}
  }
}

export function canDirectSync() {
  if (typeof globalThis.fetch !== 'function') return false
  const cfg = loadConfig()
  return !!(cfg && cfg.server && cfg.apiKey)
}

function calcVolumeMl(volume, unit, volume_ml) {
  const v = Number(volume) || 0
  const u = (unit || '').toLowerCase().trim()
  if (u === 'l') return Math.round(v * 1000)
  if (u === 'oz' || u === 'fl oz') return Math.round(v * 29.5735)
  if (u === 'cup') return Math.round(v * 240)
  return Math.round(Number(volume_ml ?? volume) || 0)
}

export async function directSync(entries = []) {
  const cfg = loadConfig()
  const server = (cfg.server || '').replace(/\/+$/, '')
  const key = cfg.apiKey || ''
  if (!server || !key) throw new Error('config ausente')

  const call = async (method, path, body) => {
    const res = await globalThis.fetch({
      url: server + path,
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
        'x-api-key': key
      },
      body: body ? JSON.stringify(body) : undefined
    })
    if (res.status < 200 || res.status >= 300) {
      let msg = ''
      try {
        const b = typeof res.body === 'string' && res.body ? JSON.parse(res.body) : res.body
        msg = (b && (b.message || b.error || (typeof b === 'string' ? b : ''))) || ''
      } catch {}
      throw new Error(`HTTP ${res.status}${msg ? ` - ${msg}` : ''}`)
    }
    return typeof res.body === 'string' && res.body ? JSON.parse(res.body) : res.body
  }

  const synced = []
  const sensorMode = cfg.sensorMode || 'health-connect'

  for (const e of entries) {
    if (e.type !== 'health' || sensorMode === 'direct') {
      if (e.type === 'water') {
        await call('POST', '/api/v2/measurements/water-intake', {
          entry_date: e.date,
          change_drinks: e.data.change,
          container_id: e.data.container_id
        })
      } else if (e.type === 'meds') {
        const d = e.data
        const scheduled = d.schedule_id && d.scheduled_for && d.status !== 'prn_taken'
        await call('POST', '/api/v2/medications/entries', {
          medication_id: d.medication_id,
          status: scheduled ? d.status : 'prn_taken',
          schedule_id: scheduled ? d.schedule_id : null,
          scheduled_for: scheduled ? d.scheduled_for : null,
          taken_at: e.ts,
          entry_date: e.date,
          dose_amount_snapshot: d.dose_amount ?? null,
          dose_unit_snapshot: d.dose_unit ?? null,
          source: 'zepp'
        })
      } else if (e.type === 'cycle') {
        await call('PUT', `/api/v2/cycle/logs/${e.date}`, { flow_level: e.data.flow_level })
      } else if (e.type === 'food') {
        const { name, ...d } = e.data
        await call('POST', '/api/food-entries/', { ...d, entry_date: e.date, entry_time: e.time })
      } else if (e.type === 'mood') {
        await call('POST', '/api/mood', { mood_value: e.data.mood_value, entry_date: e.date })
      } else if (e.type === 'weight') {
        await call('POST', '/api/measurements/check-in', { entry_date: e.date, weight: e.data.weight_kg })
      } else if (e.type === 'oral') {
        await call('POST', '/api/v2/oral-care/entries', {
          entry_date: e.date,
          care_type: 'brushing',
          duration_seconds: Math.min(3600, Math.max(1, Math.round(Number(e.data.duration_seconds) || 0))),
          end_time: e.data.completed_at || null
        })
      } else if (e.type === 'symptom') {
        await call('POST', '/api/v2/symptoms/entries', {
          symptom_id: e.data.symptom_id,
          symptom_name_snapshot: e.data.name,
          entry_date: e.date,
          logged_at: e.ts,
          source: 'zepp',
          ...(e.data.severity != null ? { severity: e.data.severity } : {})
        })
      } else if (e.type === 'fast_start') {
        await call('POST', '/api/fasting/start', {
          start_time: e.ts,
          target_end_time: e.data.target_end_time,
          fasting_type: e.data.fasting_type
        })
      } else if (e.type === 'fast_end') {
        const cur = await call('GET', '/api/fasting/current').catch(() => null)
        if (cur) await call('POST', '/api/fasting/end', { id: cur.id, start_time: cur.start_time, end_time: e.ts })
      } else if (e.type === 'health') {
        await call('POST', '/api/health-data', [{ ...e.data, date: e.date, source: 'zepp' }])
      }
    }
    synced.push(e.id)
  }

  const now = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  const nextDate = `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`

  const opt = (p, fallback) => p.catch(() => fallback)

  // Mesmos endpoints do app-side (app-side/api.js): o cache gravado pelo sync Wi-Fi
  // precisa da mesma resposta, senão doses/ciclo/alimentos somem e os alarmes são cancelados.
  const [summary, containers, meds, medEntries, cycle, fastingCurrent, fastingPrefs, symptoms, favs, foods, mealTypes, glucose, userPrefs, weight, oral] = await Promise.all([
    call('GET', `/api/daily-summary?date=${date}`),
    call('GET', '/api/water-containers'),
    opt(call('GET', '/api/v2/medications?activeOnly=true'), []),
    opt(call('GET', `/api/v2/medications/entries?fromDate=${date}&toDate=${nextDate}`), []),
    opt(call('GET', `/api/v2/cycle/overview?date=${date}`), null),
    opt(call('GET', '/api/fasting/current'), null),
    opt(call('GET', '/api/fasting/preferences'), null),
    opt(call('GET', '/api/v2/symptoms/custom'), []),
    opt(call('GET', '/api/favorites'), {}),
    opt(call('GET', '/api/foods'), {}),
    opt(call('GET', '/api/meal-types'), []),
    opt(call('GET', `/api/generic-health/samples?metric=blood_glucose&startDate=${date}&endDate=${date}`), null),
    opt(call('GET', '/api/user-preferences'), null),
    opt(call('GET', `/api/measurements/check-in/latest-on-or-before-date?date=${date}`), null),
    opt(call('GET', `/api/v2/oral-care/day-summary?date=${date}`), null)
  ])

  const goals = summary.goals || {}
  const cb = summary.calorieBalance || {}
  const fe = summary.foodEntries || []
  const macro = (k) => Math.round(fe.reduce((s, x) => s + (x[k] || 0) * x.quantity / (x.serving_size || 1), 0))
  const seen = new Set()
  const foodList = [...((favs || {}).favoriteFoods || []), ...((foods || {}).recentFoods || []), ...((foods || {}).topFoods || [])]
    .filter((f) => f.default_variant && !seen.has(f.id) && seen.add(f.id)).slice(0, MAX_FOODS)
    .map((f) => ({ food_id: f.id, name: f.name, variant_id: f.default_variant.id,
      quantity: f.default_variant.serving_size, unit: f.default_variant.serving_unit }))

  const today = {
    date,
    sensorMode,
    calories: {
      eaten: Math.round(Number(cb.eaten) || 0),
      burned: Math.round(Number(cb.burned) || 0),
      remaining: Math.round(Number(cb.remaining) || 0),
      goal: Math.round(Number(cb.goal ?? goals.calories) || 0)
    },
    macros: {
      protein: { value: macro('protein'), goal: Math.round(Number(goals.protein) || 0) },
      carbs: { value: macro('carbs'), goal: Math.round(Number(goals.carbs) || 0) },
      fat: { value: macro('fat'), goal: Math.round(Number(goals.fat) || 0) },
      fiber: { value: macro('dietary_fiber'), goal: Math.round(Number(goals.dietary_fiber) || 0) }
    },
    water: {
      ml: Math.round(Number(summary.waterIntake) || 0),
      goal_ml: Math.round(Number(goals.water_goal_ml) || 0)
    },
    containers: (containers || []).map((c) => ({
      id: c.id,
      name: c.name,
      volume: Number(c.volume),
      unit: c.unit,
      volume_ml: calcVolumeMl(c.volume, c.unit, c.volume_ml),
      is_primary: c.is_primary
    })),
    doses: dueDoses(meds || [], medEntries || [], now),
    medications: (meds || []).map((m) => ({
      id: m.id,
      name: m.name,
      dose_amount: m.dose_amount ?? m.strength_value ?? null,
      dose_unit: m.dose_unit ?? m.strength_unit ?? null
    })),
    cycle: cycle && cycle.settings ? { phase: cycle.phase, cycleDay: cycle.cycleDay, isLate: !!(cycle.late && cycle.late.isLate) } : null,
    flowLevels: FLOW_LEVELS,
    fasting: fastingCurrent ? {
      start_time: fastingCurrent.start_time,
      target_end_time: fastingCurrent.target_end_time,
      fasting_type: fastingCurrent.fasting_type,
      status: fastingCurrent.status
    } : null,
    fastingPrefs: fastingPrefs ? {
      fasting_type: (fastingPrefs.default_protocol || '16:8').replace('-', ':'),
      hours: Number(fastingPrefs.target_fasting_hours) || Number(String(fastingPrefs.default_protocol || '').split(/[-:]/)[0]) || 16
    } : null,
    symptoms: (symptoms || []).filter((s) => !s.is_archived).map((s) => ({ id: s.id, name: s.display_name || s.name })),
    foods: foodList,
    mealTypes: (mealTypes || []).filter((m) => m.is_visible !== false).map(({ id, name }) => ({ id, name })),
    weight: (() => {
      const w = Array.isArray(weight) ? weight[0] : weight
      if (!w || w.weight == null) return null
      const value = Number(w.weight)
      return { value: w.entry_date === date ? value : null, date: w.entry_date || null, last: value }
    })(),
    glucose: lastGlucose(glucose, userPrefs && userPrefs.default_glucose_unit),
    oral: oral && oral.settings ? {
      count: Number(oral.brushing_count) || 0,
      last_at: oral.sessions && oral.sessions.length
        ? hhmmOf(oral.sessions[oral.sessions.length - 1].end_time || oral.sessions[oral.sessions.length - 1].start_time)
        : null
    } : null
  }

  return { synced, today, sensorMode, config: cfg }
}
