// Cobertura de legacy/app-side (api.js e index.js) para o gate de scripts/test.mjs (issue #51).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { load, reset } from './helpers.mjs'
import { routes, sendRoutes, DAY } from './fixtures/full-routes.mjs'

globalThis.DeviceRuntimeCore = { HmLogger: { getLogger: () => ({ log() {} }) } }
globalThis.messaging = undefined // side sem peerSocket: listen() só resolve o handshake
const CFG = { server: 'https://sf.test/', apiKey: 'k', sensorMode: '' }
const useSettings = (cfg = CFG) => { globalThis.settings = { settingsStorage: { getItem: (k) => cfg[k] } } }
reset()
const api = await load('legacy/app-side/api.js')
const NOW = new Date(2026, 9, 24, 10)

test('legacy calcVolumeMl converte l, oz, cup e usa volume_ml nos demais', () => {
  assert.deepEqual([['1', 'L'], [8, 'fl oz'], [1, 'oz'], [1, 'cup'], [5, null, 250], [300, 'ml'], [null, undefined]].map((a) => api.calcVolumeMl(...a)),
    [1000, 237, 30, 240, 250, 300, 0])
})

test('legacy call: sem config lança err.noConfig; settingsStorage global; erro HTTP com mensagem do corpo', async () => {
  const Z = reset()
  delete globalThis.settings
  await assert.rejects(api.call('GET', '/x'), /err\.noConfig/)
  globalThis.settingsStorage = { getItem: (k) => CFG[k] }
  try {
    Z.routes = { '/a': { status: 500, body: JSON.stringify({ message: 'boom' }) }, '/b': { status: 400, body: '{x' }, '/c': { status: 401, body: '' },
      '/d': { status: 403, body: JSON.stringify('negado') }, '/e': { status: 409, body: { error: 'dup' } }, '/ok': { status: 200, body: '' } }
    await assert.rejects(api.call('GET', '/a'), { message: 'GET /a: HTTP 500 - boom' })
    await assert.rejects(api.call('GET', '/b'), { message: 'GET /b: HTTP 400' })
    await assert.rejects(api.call('GET', '/c'), { message: 'GET /c: HTTP 401' })
    await assert.rejects(api.call('GET', '/d'), { message: 'GET /d: HTTP 403 - negado' })
    await assert.rejects(api.call('POST', '/e', { a: 1 }), { message: 'POST /e: HTTP 409 - dup' })
    assert.equal(await api.call('GET', '/ok'), '')
    assert.equal(Z.fetched.at(-1).url, 'https://sf.test/ok')
    globalThis.settingsStorage = { getItem: () => null }
    await assert.rejects(api.call('GET', '/x'), /err\.noConfig/)
  } finally { delete globalThis.settingsStorage }
})

test('legacy fetchToday: dia completo do servidor (recipientes, ciclo, jejum, comidas, peso)', async () => {
  useSettings()
  reset({ routes: routes() })
  const d = await api.fetchToday(NOW)
  assert.equal(d.date, DAY)
  assert.ok(d.containers.length > 0 && d.containers.every((c) => Number.isFinite(c.volume_ml)))
  assert.deepEqual(d.cycle, { phase: 'luteal', cycleDay: 20, isLate: false })
  assert.deepEqual(d.fastingPrefs, { fasting_type: '16:8', hours: 16 })
  assert.equal(d.fasting.status, 'ACTIVE')
  assert.deepEqual(d.foods.map((f) => f.food_id), ['f1', 'f3'])
  assert.deepEqual(d.mealTypes, [{ id: 'b', name: 'Breakfast' }])
  assert.deepEqual(d.symptoms, [{ id: 'sy1', name: 'Dor de cabeça' }])
  assert.deepEqual(d.weight, { value: 68.4, date: DAY, last: 68.4 })
})

test('legacy fetchToday: opcionais ausentes viram vazios e peso antigo/lista/sem valor', async () => {
  useSettings()
  const base = routes()
  const only = { [`/api/daily-summary?date=${DAY}`]: { calorieBalance: {}, goals: {} }, '/api/water-containers': [] }
  reset({ routes: only })
  let d = await api.fetchToday(NOW)
  assert.deepEqual([d.cycle, d.fasting, d.fastingPrefs, d.weight, d.foods, d.doses], [null, null, null, null, [], []])
  assert.deepEqual(d.calories, { eaten: 0, burned: 0, remaining: 0, goal: 0 })
  const w = `/api/measurements/check-in/latest-on-or-before-date?date=${DAY}`
  const pref = (p) => ({ ...only, '/api/fasting/preferences': p })
  reset({ routes: { ...pref({ default_protocol: '18-6' }), [w]: [{ entry_date: '2026-10-20', weight: '70' }],
    [`/api/daily-summary?date=${DAY}`]: { ...base[`/api/daily-summary?date=${DAY}`], goals: { calories: 2000 } } } })
  d = await api.fetchToday(NOW)
  assert.deepEqual(d.fastingPrefs, { fasting_type: '18:6', hours: 18 })
  assert.deepEqual(d.weight, { value: null, date: '2026-10-20', last: 70 })
  assert.equal(d.calories.goal, 2000)
  reset({ routes: { ...pref({}), [w]: { weight: null } } })
  d = await api.fetchToday(NOW)
  assert.deepEqual([d.fastingPrefs, d.weight], [{ fasting_type: '16:8', hours: 16 }, null])
  reset({ routes: { ...only, [w]: { weight: 71 },
    '/api/v2/medications?activeOnly=true': [{ id: 'm', name: 'A', strength_value: 5, strength_unit: 'mg', is_active: false, schedules: [{ id: 's', schedule_type_id: 'daily', active: false }] }, { id: 'n', name: 'B' }] } })
  d = await api.fetchToday(NOW)
  assert.deepEqual(d.weight, { value: null, date: null, last: 71 })
  assert.equal(d.medications[0].dose_amount, 5)
  assert.equal(d.medications[0].is_active, false)
  assert.equal(d.medications[0].schedules[0].active, false)
  assert.deepEqual(d.medications[1].schedules, [])
})

test('legacy sendEntry: cada tipo vai para a rota certa; tipo desconhecido não chama nada', async () => {
  useSettings()
  const Z = reset({ routes: sendRoutes() })
  const e = (type, data) => ({ type, data, date: DAY, time: '10:00', ts: '2026-10-24T13:00:00.000Z' })
  const sent = [
    e('water', { change: 1, container_id: 'c' }),
    e('meds', { medication_id: 'm', schedule_id: 's', scheduled_for: 'X', status: 'taken', dose_amount: 1, dose_unit: 'cp' }),
    e('meds', { medication_id: 'm', status: 'prn_taken' }),
    e('cycle', { flow_level: 'light' }),
    e('food', { name: 'Arroz', food_id: 'f1' }),
    e('mood', { mood_value: 3 }),
    e('weight', { weight_kg: 70 }),
    e('symptom', { symptom_id: 'sy', name: 'x', severity: 2 }),
    e('symptom', { symptom_id: 'sy', name: 'x' }),
    e('fast_start', { target_end_time: 'T', fasting_type: '16:8' }),
    e('fast_end', {}),
    e('health', { type: 'steps', value: 1 }),
    e('outro', {})
  ]
  for (const x of sent) {
    // fast_start só envia sem jejum ativo; o fast_end seguinte acha o que ele criou.
    Z.routes['/api/fasting/current'] = x.type === 'fast_start' ? { status: 200, body: 'null' } : { id: 'f1', start_time: 'S' }
    await api.sendEntry(x)
  }
  assert.deepEqual(Z.fetched.map((f) => `${f.method} ${f.url.replace('https://sf.test', '')}`), [
    'POST /api/v2/measurements/water-intake', 'POST /api/v2/medications/entries', 'POST /api/v2/medications/entries',
    `PUT /api/v2/cycle/logs/${DAY}`, 'POST /api/food-entries/', 'POST /api/mood', 'POST /api/measurements/check-in',
    'POST /api/v2/symptoms/entries', 'POST /api/v2/symptoms/entries', 'GET /api/fasting/current', 'POST /api/fasting/start',
    'GET /api/fasting/current', 'POST /api/fasting/end', 'POST /api/health-data'])
  assert.equal(Z.fetched[1].body.status, 'taken')
  assert.deepEqual([Z.fetched[2].body.status, Z.fetched[2].body.schedule_id, Z.fetched[2].body.dose_amount_snapshot], ['prn_taken', null, null])
  assert.equal(Z.fetched[4].body.name, undefined)
  assert.equal(Z.fetched[7].body.severity, 2)
  assert.ok(!('severity' in Z.fetched[8].body))
  // sem jejum ativo, fast_end não chama /end
  Z.fetched.length = 0
  Z.routes['/api/fasting/current'] = { status: 200, body: '' }
  await api.sendEntry(e('fast_end', {}))
  assert.deepEqual(Z.fetched.map((f) => f.url.replace('https://sf.test', '')), ['/api/fasting/current'])
  // #83: janela de alimentação do jejum automático também não chama /end
  Z.fetched.length = 0
  Z.routes['/api/fasting/current'] = { status: 200, body: JSON.stringify({ id: 'auto-eating-window-2026-10-24', start_time: '2026-10-24T12:00:00Z', is_eating_window: true, status: 'ACTIVE' }) }
  await api.sendEntry(e('fast_end', {}))
  assert.deepEqual(Z.fetched.map((f) => f.url.replace('https://sf.test', '')), ['/api/fasting/current'])
})

test('legacy fetchToday: janela de alimentação do jejum automático não é jejum ativo (#83)', async () => {
  useSettings()
  const r = routes(); r['/api/fasting/current'] = { status: 200, body: JSON.stringify({ id: 'auto-eating-window-2026-10-24', start_time: '2026-10-24T12:00:00Z', is_eating_window: true, status: 'ACTIVE' }) }
  reset({ routes: r })
  assert.equal((await api.fetchToday(NOW)).fasting, null)
})

test('legacy app-side: sync envia a fila (saúde só no modo direto), método desconhecido e erro respondem com config', async () => {
  const { MessageBuilder } = await load('legacy/shared/message.js')
  let handler
  const on = MessageBuilder.prototype.on
  MessageBuilder.prototype.on = function (ev, fn) { if (ev === 'request') handler = fn; return on.call(this, ev, fn) }
  MessageBuilder.prototype.buf2Json = (b) => b
  const Z = reset({ routes: { ...routes(), ...sendRoutes() } })
  await load('legacy/app-side/index.js')
  const cfg = { server: 'https://sf.test', apiKey: 'k' }
  useSettings(cfg)
  Z.side.onInit(); Z.side.onRun(); Z.side.onDestroy()
  const ask = async (payload) => { let out; await handler({ request: { payload }, response: (r) => { out = r.data } }); return out }
  const entries = [{ id: 'a', type: 'health', data: { type: 'steps', value: 1 }, date: DAY }, { id: 'b', type: 'mood', data: { mood_value: 3 }, date: DAY }]
  let r = await ask({ method: 'sync', params: { entries } })
  assert.deepEqual(r.synced, ['a', 'b'])
  assert.equal(r.sensorMode, 'health-connect')
  assert.equal(r.today.sensorMode, 'health-connect')
  assert.ok(!Z.fetched.some((f) => f.url.endsWith('/api/health-data')), 'saúde fora do modo direto não vai ao servidor')
  assert.deepEqual(r.config, { server: 'https://sf.test', apiKey: 'k', sensorMode: 'health-connect' })
  cfg.sensorMode = 'direct'
  r = await ask({ method: 'sync', params: { entries } })
  assert.ok(Z.fetched.some((f) => f.url.endsWith('/api/health-data')))
  r = await ask({ method: 'sync' })
  assert.deepEqual(r.synced, [])
  assert.deepEqual(await ask({ method: 'x' }), { error: 'err.badMethod', config: { ...cfg } })
  delete globalThis.settings
  globalThis.settingsStorage = { getItem: (k) => ({ sensorMode: 'direct' })[k] }
  r = await ask({ method: 'sync', params: { entries: [] } })
  assert.deepEqual(r, { synced: [], error: 'err.noConfig', config: { server: '', apiKey: '', sensorMode: 'direct' } })
  delete globalThis.settingsStorage
  r = await ask({ method: 'sync', params: { entries: [] } })
  assert.deepEqual(r.config, { server: '', apiKey: '', sensorMode: 'health-connect' })
})
