// Respostas "reais" de todos os endpoints lidos por fetchToday.
import { readFileSync } from 'node:fs'
const j = (n) => JSON.parse(readFileSync(new URL(`./${n}.json`, import.meta.url)))
export const routes = () => ({
  '/api/daily-summary?date=2026-10-24': j('summary'),
  '/api/water-containers': j('containers'),
  '/api/v2/medications?activeOnly=true': j('medications'),
  '/api/v2/medications/entries?fromDate=2026-10-24&toDate=2026-10-25': [
    { id: 'e1', medication_id: 'm1', schedule_id: 's1', status: 'taken', entry_date: '2026-10-24', entry_type: 'medication' }],
  '/api/v2/cycle/overview?date=2026-10-24': { settings: { id: 1 }, date: '2026-10-24', phase: 'luteal', cycleDay: 20, late: { isLate: false, daysLate: 0 } },
  // envelopado: o fake de fetch confunde `status` do corpo com o HTTP
  '/api/fasting/current': { status: 200, body: JSON.stringify({ id: 'f1', start_time: '2026-10-23T20:00:00Z', target_end_time: '2026-10-24T12:00:00Z', fasting_type: '16:8', status: 'ACTIVE' }) },
  '/api/fasting/preferences': { default_protocol: '16:8', target_fasting_hours: 16 },
  '/api/v2/symptoms/custom': [{ id: 'sy1', name: 'headache', display_name: 'Dor de cabeça', is_archived: false }, { id: 'sy2', name: 'old', display_name: null, is_archived: true }],
  '/api/favorites': { favoriteFoods: [{ id: 'f1', name: 'Arroz', default_variant: { id: 'v1', serving_size: 100, serving_unit: 'g' } }], favoriteMeals: [] },
  '/api/foods': { recentFoods: [{ id: 'f1', name: 'Arroz', default_variant: { id: 'v1', serving_size: 100, serving_unit: 'g' } },
    { id: 'f2', name: 'Sem variante' }], topFoods: [{ id: 'f3', name: 'Ovo', default_variant: { id: 'v3', serving_size: 1, serving_unit: 'un' } }] },
  '/api/meal-types': [{ id: 'b', name: 'Breakfast', is_visible: true }, { id: 'x', name: 'Oculta', is_visible: false }],
  '/api/generic-health/samples?metric=blood_glucose&startDate=2026-10-24&endDate=2026-10-24': {
    data: [{ entry_date: '2026-10-24', source_provider: 'manual', samples: [
      { t: '2026-10-24T09:00:00Z', mmol_l: 6.2 }, { t: '2026-10-24T11:00:00Z', mmol_l: 7.04 }] }]
  },
  '/api/user-preferences': { default_glucose_unit: 'mmol/L' },
  '/api/measurements/check-in/latest-on-or-before-date?date=2026-10-24': { entry_date: '2026-10-24', weight: 72.5 },
  // 2ª sessão só com start_time: exercita o fallback do horário no cartão
  '/api/v2/oral-care/day-summary?date=2026-10-24': { settings: { id: 1 }, brushing_count: 2,
    sessions: [{ id: 'o1', end_time: '2026-10-24T07:30:00Z' }, { id: 'o2', start_time: '2026-10-24T21:00:00Z' }] }
})
