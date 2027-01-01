// Registro no relógio sem sync (dia local) e reenvio sem duplicar (sent.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { load, reset, tap } from './helpers.mjs'
import { files, legacyGlobals } from './legacy-globals.mjs'
import { routes, sendRoutes, DAY } from './fixtures/full-routes.mjs'

const json = (f) => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url)))
const TODAY = '2026-10-24', YESTERDAY = '2026-10-23'
const queue = (Z) => JSON.parse(Z.storage.getItem('queue', '[]'))
const texts = (Z) => Z.widgets.map((w) => w.props.text).filter(Boolean)
const SETTINGS = { server: 'https://sf.test', apiKey: 'K' }
const item = (id) => ({ id, type: 'mood', data: { mood_value: 3 }, ts: '2026-10-24T12:00:00.000Z', date: DAY, time: '09:00', today: true })
const moodPosts = (Z) => Z.fetched.filter((f) => f.method === 'POST' && f.url.endsWith('/api/mood')).length

const open = async (cat = json('catalog.json')) => {
  reset()
  const q = await load('utils/queue.js')
  if (cat) q.saveCatalog(cat)
  return q
}

test('dia sem sync: sem leituras do servidor, doses saem do catálogo e a marcada continua feita', async () => {
  const cat = json('catalog.json')
  cat.medications = [{ id: 'm1', name: 'A', schedules: [{ id: 's1', schedule_type_id: 'daily', time_of_day: '08:00' }] }]
  const q = await open(cat)
  const T = q.viewDay(TODAY)
  assert.deepEqual([T.local, T.calories, T.macros, T.glucose, T.water.goal_ml], [true, undefined, undefined, null, null])
  assert.equal(T.doses.length, 1)
  assert.equal(q.loadDay(TODAY), null, 'só olhar não grava')
  q.push('meds', { ...T.doses[0], status: 'taken' }, TODAY)
  q.markDone(T.doses[0], TODAY)
  q.remove(q.load().map((e) => e.id)) // enviado: a marca fica no cache
  assert.equal(q.viewDay(TODAY).doses[0].done, true)
})

test('dia sem sync: dose já feita na última janela do servidor continua feita; horário inválido não trava', async () => {
  const cat = json('catalog.json')
  cat.medications = [{ id: 'm1', name: 'A', schedules: [{ id: 's1', schedule_type_id: 'daily', time_of_day: '08:00' }] }]
  const q = await open(cat)
  const [d] = q.viewDay(TODAY).doses
  globalThis.__zos.storage.setItem('serverDoses', JSON.stringify([{ ...d, done: true }]))
  assert.equal(q.viewDay(TODAY).doses[0].done, true)
  cat.medications[0].schedules[0].time_of_day = 8
  q.saveCatalog(cat)
  assert.deepEqual(q.viewDay(TODAY).doses, [])
})

test('dia sem sync: jejum em curso atravessa a meia-noite; unidade e último peso vêm do cache', async () => {
  const q = await open()
  q.saveDay({ date: YESTERDAY, fasting: { status: 'ACTIVE', start_time: 'a', target_end_time: 'b' }, units: { weight: 'lb' }, weight: { value: 70, last: 70 } })
  const T = q.viewDay(TODAY)
  assert.equal(T.fasting.status, 'ACTIVE')
  assert.deepEqual([T.units.weight, T.weight.value, T.weight.last], ['lb', null, 70])
  q.saveDay({ date: YESTERDAY, fasting: null })
  assert.equal(q.viewDay(TODAY).fasting, null)
})

test('painel sem sync: registra água, não mostra calorias e o envio posterior substitui o dia local', async () => {
  const Z = reset()
  const q = await load('utils/queue.js')
  q.saveCatalog(json('catalog.json'))
  await load('page/index.js')
  Z.page.build()
  assert.ok(texts(Z).includes('dash.syncToDownload'))
  assert.ok(!texts(Z).some((x) => String(x).startsWith('dash.eaten')))
  tap(Z, '+')
  assert.equal(queue(Z)[0].type, 'water')
  assert.ok(q.loadDay(TODAY).water.ml > 0)
  q.saveDay(json('day.json'))
  assert.equal(q.viewDay(TODAY).local, undefined)
})

test('side: item reenviado ou em voo não vira segundo POST; falha não marca como enviado', async () => {
  const Z = reset({ settings: { ...SETTINGS }, routes: { ...routes(DAY), ...sendRoutes(DAY) } })
  await load('app-side/index.js')
  const side = Z.side
  const sync = (entries) => new Promise((resolve) => side.onRequest({ method: 'sync', params: { date: DAY, entries } }, (e, r) => resolve(r)))
  const [a, b] = await Promise.all([sync([item('x')]), sync([item('x')])])
  const c = await sync([item('x')])
  assert.deepEqual([a.synced, b.synced, c.synced], [['x'], ['x'], ['x']])
  assert.equal(moodPosts(Z), 1)
  const ok = Z.routes['POST /api/mood'] ?? Z.routes['/api/mood']
  Z.routes['POST /api/mood'] = { status: 500, body: '' }
  assert.deepEqual((await sync([item('y')])).synced, [])
  Z.routes['POST /api/mood'] = ok
  Z.settings.setItem('sentIds', '{quebrado')
  assert.deepEqual((await sync([item('y')])).synced, ['y'])
  Z.settings.setItem = () => { throw new Error('cheio') }
  assert.deepEqual((await sync([item('z')])).synced, ['z'], 'falha ao guardar o id não vira erro de envio')
})

test('legacy side: sendOnce confirma o repetido sem reenviar e libera o id que falhou', async () => {
  reset()
  const store = new Map()
  globalThis.settingsStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
  try {
    const { sendOnce } = await load('legacy/app-side/sent.js')
    let calls = 0
    const send = async () => { calls++ }
    await Promise.all([sendOnce('a', send), sendOnce('a', send)])
    await sendOnce('a', send)
    assert.equal(calls, 1)
    await assert.rejects(sendOnce('b', () => Promise.reject(new Error('x'))))
    await sendOnce('b', send)
    assert.equal(calls, 2)
    store.set('sentIds', '{}')
    await sendOnce('a', send)
    assert.equal(calls, 3)
  } finally { delete globalThis.settingsStorage }
})

test('legacy: dia anterior não aparece como hoje; catálogo, jejum e saúde direta continuam', async () => {
  const Z = reset()
  legacyGlobals(Z)
  const prev = { ...json('today.json'), date: YESTERDAY, sensorMode: 'direct', fasting: { status: 'active', start_time: 'a', target_end_time: 'b' },
    containers: [{ id: 1, name: 'Copo', volume_ml: 250 }] }
  files.set('today.json', JSON.stringify(prev))
  const q = await load('legacy/utils/queue.js')
  const T = q.loadToday()
  assert.deepEqual([T.local, T.date, T.calories, T.water.ml, T.sensorMode, T.fasting.status], [true, TODAY, undefined, 0, 'direct', 'active'])
  q.addWater(T.containers[0], 1)
  assert.equal(q.loadToday().water.ml, 250)
})

const fastStart = { id: 'f', type: 'fast_start', data: { fasting_type: '16:8', target_end_time: 'T' }, ts: '2026-10-24T12:00:00.000Z', date: DAY, time: '09:00', today: true }
const posts = (Z) => Z.fetched.filter((f) => f.method === 'POST').map((f) => f.url.replace('https://sf.test', ''))
const reply = (body) => ({ status: 200, body: JSON.stringify(body) })
const ACTIVE = reply({ id: 'f1', start_time: 'S', status: 'ACTIVE' })
const EATING = reply({ id: 'auto-eating-window-1', is_eating_window: true, status: 'ACTIVE' })

const AUTO = reply({ id: 'auto-2026-10-24T08:00:00.000Z', start_time: '2026-10-24T08:00:00.000Z', is_auto_calculated: true, status: 'ACTIVE' })
const NEWER = reply({ id: 'f2', start_time: '2026-10-24T14:00:00.000Z', status: 'ACTIVE' })
const fastEnd = { ...fastStart, id: 'e', type: 'fast_end', data: {}, ts: '2026-10-24T13:00:00.000Z' }

const fullEnd = { ...fastEnd, data: { start_time: '2026-10-24T09:00:00.000Z', target_end_time: '2026-10-25T01:00:00.000Z', fasting_type: '16:8' } }

// [nome, fila, /api/fasting/current, POSTs esperados, status do /manual]: a fila inteira sempre conta como enviada.
const FASTS = [
  ['jejum salvo ativo: não reinicia', [fastStart, item('m')], ACTIVE, ['/api/mood']],
  ['janela de alimentação: inicia', [fastStart, item('m')], EATING, ['/api/fasting/start', '/api/mood']],
  ['jejum calculado pelo servidor: inicia', [fastStart, item('m')], AUTO, ['/api/fasting/start', '/api/mood']],
  ['outro jejum começou depois, item antigo sem início: não encerra', [fastStart, fastEnd, item('m')], NEWER, ['/api/mood']],
  ['outro jejum começou depois: o do relógio entra como passado', [fastStart, fullEnd, item('m')], NEWER, ['/api/fasting/manual', '/api/mood']],
  ['intervalo já ocupado (409): a fila segue', [fastStart, fullEnd, item('m')], NEWER, ['/api/fasting/manual', '/api/mood'], 409],
  ['servidor sem a rota (404): a fila segue', [fastStart, fullEnd, item('m')], NEWER, ['/api/fasting/manual', '/api/mood'], 404]
]

// POSTs na ordem e, no jejum passado, o corpo que vai ao /manual.
const checkPosts = (Z, expected, name) => {
  assert.deepEqual(posts(Z), expected, name)
  const manual = Z.fetched.find((f) => f.url.endsWith('/api/fasting/manual'))
  if (manual) assert.deepEqual(manual.body, { ...fullEnd.data, end_time: fullEnd.ts }, name)
}

test('jejum offline nas três rotas: não se perde nem trava a fila', async () => {
  for (const [name, queued, current, expected, status] of FASTS) {
    const ids = queued.map((e) => e.id)
    const r = { ...routes(DAY), ...sendRoutes(DAY), '/api/fasting/current': current,
      '/api/fasting/manual': status ? { status, body: '{}' } : {} }
    // celular
    let Z = reset({ settings: { ...SETTINGS }, routes: r })
    await load('app-side/index.js')
    const res = await new Promise((resolve) => Z.side.onRequest({ method: 'sync', params: { date: DAY, entries: queued } }, (e, v) => resolve(v)))
    assert.deepEqual(res.synced, ids, name)
    checkPosts(Z, expected, name)
    // Wi-Fi
    Z = reset({ routes: r })
    const { saveConfig, directSync } = await load('utils/direct-sync.js')
    saveConfig(SETTINGS)
    assert.deepEqual((await directSync(queued, DAY)).synced, ids, name)
    checkPosts(Z, expected, name)
    // 1.0
    Z = reset({ routes: r })
    globalThis.settingsStorage = { getItem: (k) => SETTINGS[k] ?? null, setItem: () => {} }
    try {
      const { sendEntry } = await load('legacy/app-side/api.js')
      for (const e of queued) await sendEntry(e)
      checkPosts(Z, expected, name)
    } finally { delete globalThis.settingsStorage }
  }
})

test('painel: resposta atrasada de um dia não faz replace() por cima de outra página', async () => {
  const Z = reset()
  const q = await load('utils/queue.js')
  q.saveCatalog(json('catalog.json'))
  await load('page/index.js')
  const page = Z.page
  let answer
  page.request = () => new Promise((resolve) => { answer = resolve })
  const replaces = () => Z.calls.filter((c) => c[0] === 'replace').length
  const fetchThen = async (leave) => {
    page.build()
    page.go(-1)
    page.build() // o replace() do go() reconstrói o painel no dia anterior
    if (leave) tap(Z, 'dash.mood')
    const before = replaces()
    answer({ day: { ...json('day.json'), date: q.selectedDate() } })
    await new Promise((r) => setTimeout(r, 0))
    const n = replaces() - before
    q.setSel(null)
    Z.storage.setItem('days', '{}')
    Z.widgets.length = 0
    return n
  }
  assert.equal(await fetchThen(false), 1)
  assert.equal(await fetchThen(true), 0)
})
