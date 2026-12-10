// Respostas do servidor por dia. `routes(d)` monta as rotas datadas para o dia `d`; `sendRoutes(d)` as de escrita.
import { readFileSync } from 'node:fs'
const j = (n) => JSON.parse(readFileSync(new URL(`./${n}.json`, import.meta.url)))
export const DAY = '2026-10-24'
export const addDays = (d, n) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8) + n)).toISOString().slice(0, 10)
export const next = (d) => addDays(d, 1)

export const routes = (d = DAY) => ({
  [`/api/daily-summary?date=${d}`]: j('summary'),
  '/api/water-containers': j('containers'),
  '/api/v2/medications?activeOnly=true': j('medications'),
  [`/api/v2/medications/entries?fromDate=${d}&toDate=${d}`]: [{ id: 'e1', medication_id: 'm1', schedule_id: 's1', status: 'taken', entry_date: d }],
  [`/api/v2/medications/entries?fromDate=${d}&toDate=${addDays(d, 6)}`]: [{ id: 'e1', medication_id: 'm1', schedule_id: 's1', status: 'taken', entry_date: d }],
  [`/api/v2/cycle/overview?date=${d}`]: { settings: { id: 1 }, date: d, phase: 'luteal', cycleDay: 20, log: { flow_level: 'light' }, late: { isLate: false, daysLate: 0 } },
  // envelopado: o fake de fetch confunde `status` do corpo com o HTTP
  '/api/fasting/current': { status: 200, body: JSON.stringify({ id: 'f1', start_time: '2026-10-23T20:00:00Z', target_end_time: '2026-10-24T12:00:00Z', fasting_type: '16:8', status: 'ACTIVE' }) },
  [`/api/fasting/history/range/${d}/${d}`]: [{ id: 'h1', start_time: `${d}T06:00:00Z`, target_end_time: `${d}T18:00:00Z`, end_time: `${d}T18:00:00Z`, fasting_type: '16:8', status: 'COMPLETED' }],
  '/api/fasting/preferences': { default_protocol: '16:8', target_fasting_hours: 16 },
  // mais novo primeiro; o de cima só tem energia (sem humor)
  [`/api/mood?startDate=${d}&endDate=${d}`]: [
    { id: 'm3', mood_value: null, energy_value: 3, entry_date: d },
    { id: 'm2', mood_value: 70, entry_date: d },
    { id: 'm1', mood_value: 30, entry_date: d }],
  [`/api/v2/symptoms/entries?fromDate=${d}&toDate=${d}`]: [
    { id: 'x1', symptom_id: 'sy1', symptom_name_snapshot: 'headache', entry_date: d },
    { id: 'x2', symptom_id: 'sy1', symptom_name_snapshot: 'headache', entry_date: d }],
  '/api/v2/symptoms/custom': [{ id: 'sy1', name: 'headache', display_name: 'Dor de cabeça', is_archived: false }, { id: 'sy2', name: 'old', display_name: null, is_archived: true }],
  '/api/favorites': { favoriteFoods: [{ id: 'f1', name: 'Arroz', default_variant: { id: 'v1', serving_size: 100, serving_unit: 'g' } }], favoriteMeals: [] },
  '/api/foods': { recentFoods: [{ id: 'f1', name: 'Arroz', default_variant: { id: 'v1', serving_size: 100, serving_unit: 'g' } },
    { id: 'f2', name: 'Sem variante' }], topFoods: [{ id: 'f3', name: 'Ovo', default_variant: { id: 'v3', serving_size: 1, serving_unit: 'un' } }] },
  '/api/meal-types': [{ id: 'b', name: 'Breakfast', is_visible: true }, { id: 'x', name: 'Oculta', is_visible: false }],
  [`/api/generic-health/samples?metric=blood_glucose&startDate=${d}&endDate=${d}`]: { data: [
    { entry_date: d, source_provider: 'cgm', samples: [{ t: `${d}T09:00:00Z`, mmol_l: 5.5 }, { t: `${d}T12:00:00Z`, mmol_l: 6.7 }] }] },
  '/api/user-preferences': { default_glucose_unit: 'mg/dL' },
  [`/api/measurements/check-in/latest-on-or-before-date?date=${d}`]: { entry_date: d, weight: 68.4 },
  [`/api/v2/oral-care/day-summary?date=${d}`]: { settings: { id: 1 }, brushing_count: 2,
    sessions: [{ start_time: `${d}T07:00:00Z` }, { end_time: `${d}T21:05:00Z` }] }
})

// Respostas das escritas (POST/PUT) e do GET de jejum que o envio de fast_end usa.
export const sendRoutes = (d = DAY) => ({
  '/api/v2/measurements/water-intake': {},
  '/api/v2/medications/entries': {},
  '/api/mood': {},
  '/api/v2/symptoms/entries': {},
  '/api/fasting/start': {},
  '/api/fasting/end': {},
  '/api/health-data': {},
  '/api/food-entries/': {},
  '/api/measurements/check-in': {},
  '/api/v2/oral-care/entries': {},
  [`/api/v2/oral-care/day-summary?date=${d}`]: { settings: { id: 1 }, brushing_count: 0, sessions: [] },
  [`/api/v2/cycle/logs/${d}`]: {},
  '/api/fasting/current': { id: 'f1', start_time: 'S' }
})
