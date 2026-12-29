// Cobertura de legacy/utils, legacy/lib e legacy/app-side/doses.js (gate de scripts/test.mjs, issue #51).
// Onde o legacy é cópia (ou porta) do modern, o teste compara as saídas dos dois.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { load, reset } from './helpers.mjs'
import { files, legacyGlobals } from './legacy-globals.mjs'

const Z0 = reset()
legacyGlobals(Z0)
const modern = { units: await load('utils/units.js'), i18n: await load('utils/i18n.js'), doses: await load('app-side/doses.js') }
const legacy = {
  units: await load('legacy/utils/units.js'), i18n: await load('legacy/utils/i18n.js'), doses: await load('legacy/app-side/doses.js'),
  time: await load('legacy/utils/time.js'), lib: await load('legacy/lib/i18n.js'), queue: await load('legacy/utils/queue.js'),
  config: await load('legacy/utils/direct-sync.js'), sensors: await load('legacy/utils/sensors.js'), reminders: await load('legacy/utils/reminders.js')
}
const fresh = () => { const Z = reset(); legacyGlobals(Z); return Z }
const pt = (k) => ({ 'fmt.decimal': ',', 'unit.kg': 'kg', 'unit.lb': 'lb', 'unit.ml': 'ml', 'unit.oz': 'oz', 'err.offline': 'Sem rede' })[k]

test('legacy units e i18n (cópias) dão o mesmo resultado do modern', () => {
  const same = (name, mod, args) => assert.deepEqual(legacy[mod][name](...args), modern[mod][name](...args), `${name}(${JSON.stringify(args)})`)
  for (const p of [undefined, {}, { default_weight_unit: 'lbs', water_display_unit: 'oz' }, { default_weight_unit: 'st_lbs' }]) same('normUnits', 'units', [p])
  for (const u of ['kg', 'lb', undefined]) {
    same('toDisplayWeight', 'units', [70, u]); same('fromDisplayWeight', 'units', [154.3, u]); same('weightText', 'units', [70, u, pt])
  }
  for (const u of ['ml', 'oz', undefined]) { same('waterText', 'units', [750, 2000, u, pt]); same('waterText', 'units', [750, 2000, u, pt, ' / ']) }
  same('fmt', 'i18n', ['{n} x {y}', { n: 1 }]); same('fmt', 'i18n', ['a'])
  for (const n of [5.6, 70, NaN, 1e21]) same('num', 'i18n', [n, pt])
  for (const e of ['err.offline', 'HTTP 500', undefined]) same('errText', 'i18n', [e, pt])
})

test('legacy doseText: sem rótulo, rótulo com a hora e rótulo sem a hora', () => {
  const iso = new Date(2026, 9, 24, 9, 5).toISOString()
  assert.equal(legacy.time.doseText(iso, null), '09:05')
  assert.equal(legacy.time.doseText(iso, 'Dipirona 09:05'), 'Dipirona 09:05')
  assert.equal(legacy.time.doseText(iso, ' Dipirona '), '09:05 Dipirona')
})

test('legacy t(): idioma do sistema, sem tabela cai no pt-BR, getLanguage que lança e chave desconhecida', () => {
  const { t, resetLanguage } = legacy.lib
  try {
    globalThis.hmSetting = { getLanguage: () => 2 }; resetLanguage()
    assert.equal(t('fmt.decimal'), '.')
    globalThis.hmSetting = { getLanguage: () => 9999 }; resetLanguage()
    assert.equal(t('fmt.decimal'), ',')
    globalThis.hmSetting = { getLanguage: () => { throw new Error('x') } }; resetLanguage()
    assert.equal(t('fmt.decimal'), ',')
    assert.equal(t('chave.inexistente'), 'chave.inexistente')
  } finally { delete globalThis.hmSetting; resetLanguage() }
})

test('legacy dueDoses: cada dia bate com o dueDoses do modern', () => {
  const s = (o) => ({ id: o.schedule_type_id + (o.id || ''), time_of_day: '08:00:00', ...o })
  const meds = [
    { id: 'm1', name: 'A', dose_amount: 1, dose_unit: 'cp', schedules: [s({ schedule_type_id: 'daily' }), s({ schedule_type_id: 'taper', time_of_day: null }),
      s({ schedule_type_id: 'weekly', days_of_week: [0, 6] }), s({ schedule_type_id: 'specific_days' }), s({ schedule_type_id: 'prn' }),
      s({ schedule_type_id: 'every_n_days', interval_days: 2, start_date: '2026-10-20' }), s({ schedule_type_id: 'every_n_days', id: 'z', interval_days: 0 }),
      s({ schedule_type_id: 'every_n_days', id: 'n', interval_days: 3 }),
      s({ schedule_type_id: 'monthly', day_of_month: 31 }), s({ schedule_type_id: 'monthly', id: 'z' }), s({ schedule_type_id: 'monthly', id: 'd', day_of_month: 25 }),
      s({ schedule_type_id: 'cyclic', cycle_on_days: 2, cycle_off_days: 1, start_date: '2026-10-01' }), s({ schedule_type_id: 'cyclic', id: 'z' }),
      s({ schedule_type_id: 'cyclic', id: 'n', cycle_on_days: 1 }), s({ schedule_type_id: 'outro' }),
      s({ schedule_type_id: 'daily', id: 'off', active: false }), s({ schedule_type_id: 'daily', id: 'ini', start_date: '2026-10-26' }),
      s({ schedule_type_id: 'daily', id: 'fim', end_date: '2026-10-24' }), s({ schedule_type_id: 'daily', id: 'novo', created_at: '2026-10-26T12:00:00Z' })] },
    { id: 'm2', name: 'B', strength_value: 5, strength_unit: 'mg', schedules: [s({ schedule_type_id: 'daily' })] },
    { id: 'm3', name: 'C', is_active: false, schedules: [s({ schedule_type_id: 'daily' })] },
    { id: 'm4', name: 'D' }
  ]
  const entries = [{ medication_id: 'm1', schedule_id: 'daily', status: 'taken', entry_date: '2026-10-24' },
    { medication_id: 'm2', status: 'skipped' }, { medication_id: 'm1', schedule_id: 'taper', status: 'prn_taken', entry_date: '2026-10-24' }]
  for (const day of ['2026-10-24', '2026-10-25', '2026-10-26', '2026-10-31', '2026-11-30']) {
    const [y, m, d] = day.split('-').map(Number)
    assert.deepEqual(legacy.doses.dueDoses(meds, entries, new Date(y, m - 1, d, 10), 1), modern.doses.dueDoses(meds, entries, day), day)
  }
  // Vários dias: entrada sem entry_date só vale para hoje.
  const two = legacy.doses.dueDoses([meds[1]], [{ medication_id: 'm2', status: 'taken' }], new Date(2026, 9, 24, 10))
  assert.deepEqual(two.map((x) => x.done), [true, false])
  assert.deepEqual(legacy.doses.dueDoses(null, null, new Date(2026, 9, 24, 10)), [])
})

test('legacy queue: lê e grava JSON, ignora arquivo vazio ou inválido e sem hmFS', () => {
  fresh()
  const q = legacy.queue
  assert.deepEqual(q.load(), [])
  files.set('queue.json', '{x'); assert.deepEqual(q.load(), [])
  files.set('queue.json', 'null'); assert.deepEqual(q.load(), [])
  assert.equal(q.push('mood', { mood_value: 3 }), 1)
  const [e] = q.load()
  assert.deepEqual([e.type, e.date, e.time], ['mood', '2026-10-24', '10:00'])
  q.remove([e.id]); assert.deepEqual(q.load(), [])
  assert.equal(q.addWeight('70.004'), 1)
  assert.equal(q.loadToday().local, true, 'sem today, addWeight cria o dia local')
  assert.equal(q.loadToday().weight.value, 70)
  q.saveToday({ date: '2026-10-24', water: { ml: 100 } })
  q.addWeight(71.5); assert.deepEqual(q.loadToday().weight, { value: 71.5, date: '2026-10-24', last: 71.5 })
  q.addWater({ id: 'c', volume_ml: 250 }, -1); assert.equal(q.loadToday().water.ml, 0)
  q.addWater({ id: 'c', volume: 300 }, 1); assert.equal(q.loadToday().water.ml, 300)
  q.addWater({ id: 'c' }, 1); assert.equal(q.loadToday().water.ml, 300)
  q.saveToday({ date: '2026-10-24' }); q.addWater({ id: 'c', volume_ml: 250 }, 1)
  assert.deepEqual(q.load().map((x) => x.type), ['weight', 'weight', 'water', 'water', 'water', 'water'])
  const fs = globalThis.hmFS
  try {
    delete globalThis.hmFS
    assert.deepEqual(q.load(), [])
    q.saveToday({ a: 1 })
    globalThis.hmFS = { ...fs, stat() { throw new Error('io') } }
    assert.deepEqual(q.load(), [])
    globalThis.hmFS = { ...fs, open() { throw new Error('io') } }
    q.saveToday({ a: 1 })
  } finally { globalThis.hmFS = fs }
})

test('legacy config: SysPro, arquivo quando não há SysPro, sem hmFS e canDirectSync', () => {
  fresh()
  const c = legacy.config
  c.saveConfig(null)
  assert.deepEqual(c.loadConfig(), {})
  c.saveConfig({ server: 's', apiKey: 'k' })
  assert.deepEqual(c.loadConfig(), { server: 's', apiKey: 'k' })
  assert.equal(c.canDirectSync(), true)
  const fs = globalThis.hmFS, f = globalThis.fetch
  try {
    globalThis.hmFS = { ...fs, SysProGetChars: undefined, SysProSetChars: undefined }
    assert.deepEqual(c.loadConfig(), {})
    c.saveConfig({ server: 'a' })
    assert.deepEqual(c.loadConfig(), { server: 'a' })
    assert.equal(c.canDirectSync(), false)
    globalThis.hmFS = { ...fs, SysProGetChars: () => '{x', SysProSetChars() { throw new Error('io') } }
    assert.deepEqual(c.loadConfig(), {})
    c.saveConfig({ server: 'a' })
    delete globalThis.hmFS
    assert.deepEqual(c.loadConfig(), {})
    c.saveConfig({ server: 'a' })
    delete globalThis.fetch
    assert.equal(c.canDirectSync(), false)
  } finally { globalThis.hmFS = fs; globalThis.fetch = f }
})

test('legacy collectHealth: só no modo direto, um registro por tipo e dia, sensor ausente ou com erro é ignorado', () => {
  fresh()
  const { collectHealth } = legacy.sensors, q = legacy.queue
  q.push('health', { type: 'steps', value: 1 })
  collectHealth()
  assert.deepEqual(q.load(), [], 'fora do modo direto apaga a saúde pendente')
  q.saveToday({ sensorMode: 'direct' })
  collectHealth()
  assert.deepEqual(q.load(), [], 'sem hmSensor não lê nada')
  const vals = { STEP: { current: 500 }, CALORIE: null, DISTANCE: { current: 1234.6 }, HEART: { last: 0, current: 61 } }
  globalThis.hmSensor = { id: { STEP: 'STEP', CALORIE: 'CALORIE', DISTANCE: 'DISTANCE', HEART: 'HEART' }, createSensor: (id) => vals[id] }
  try {
    collectHealth(); collectHealth()
    assert.deepEqual(q.load().map((e) => [e.data.type, e.data.value]), [['steps', 500], ['distance', 1235], ['resting_heart_rate', 61]])
    vals.STEP = null; vals.DISTANCE = null; vals.HEART = { last: 58 }
    globalThis.hmSensor.createSensor = (id) => { if (id === 'CALORIE') throw new Error('x'); return vals[id] }
    collectHealth()
    assert.deepEqual(q.load().map((e) => [e.data.type, e.data.value]), [['steps', 500], ['distance', 1235], ['resting_heart_rate', 58]])
  } finally { delete globalThis.hmSensor }
})

test('legacy reminders: sem hmFS/hmApp não lança, alarmNew que falha ou devolve 0 não guarda id, catálogo inválido cai na lista do servidor', () => {
  fresh()
  const r = legacy.reminders
  const future = { medication_id: 'm', schedule_id: 's', scheduled_for: '2099-01-01T08:00:00.000Z' }
  assert.deepEqual(r.pickReminders(null), [])
  files.set('alarms.json', '[5]')
  globalThis.hmApp.alarmCancel = () => { throw new Error('x') }
  globalThis.hmApp.alarmNew = () => 0
  assert.deepEqual(r.scheduleReminders([future]), [])
  globalThis.hmApp.alarmNew = () => { throw new Error('x') }
  assert.deepEqual(r.scheduleReminders(null), [])
  globalThis.hmFS.SysProGetChars = () => '{x'
  assert.deepEqual(r.scheduleReminders([]), [])
  // catálogo com horário que faz dueDoses lançar
  files.set('today.json', JSON.stringify({ medications: [{ id: 'm', schedules: [{ id: 's', schedule_type_id: 'daily', time_of_day: 8 }] }] }))
  assert.equal(r.localDoses(), null)
  files.set('today.json', JSON.stringify({ medications: [{ id: 'm', name: 'A', schedules: [{ id: 's', schedule_type_id: 'daily', time_of_day: '23:00' }] }],
    doses: [{ medication_id: 'm', schedule_id: 's', scheduled_for: new Date(2026, 9, 24, 23).toISOString(), done: true }] }))
  files.set('alarm_doses.json', 'null')
  legacy.queue.push('meds', { medication_id: 'm', schedule_id: 's', scheduled_for: new Date(2026, 9, 25, 23).toISOString(), status: 'taken' })
  legacy.queue.push('meds', { medication_id: 'm', status: 'prn_taken' })
  legacy.queue.push('water', null)
  assert.equal(r.localDoses().length, 5, 'hoje feito no cache e amanhã feito na fila saem dos 7 dias')
  assert.deepEqual(r.mergeDoses(null, null), [])
  assert.equal(r.markReminderDone(future, null).length, 0)
  const fs = globalThis.hmFS, app = globalThis.hmApp
  try {
    delete globalThis.hmFS; delete globalThis.hmApp
    assert.deepEqual(r.scheduleReminders([future]), [])
    assert.deepEqual(r.refreshReminders(), [])
  } finally { globalThis.hmFS = fs; globalThis.hmApp = app }
})

test('scripts/legacy-i18n.js sem --write imprime o mesmo que gen()', () => {
  const { gen } = createRequire(import.meta.url)('../scripts/legacy-i18n.js')
  assert.equal(execFileSync(process.execPath, ['scripts/legacy-i18n.js'], { encoding: 'utf8' }), gen())
})
