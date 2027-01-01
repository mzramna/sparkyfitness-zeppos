import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { load, reset, tap } from './helpers.mjs'
import { theme, datePill } from '../utils/theme.js'
import { routes as serverRoutes, sendRoutes } from './fixtures/full-routes.mjs'
import { dayLabel, hhmm } from '../utils/time.js'

const json = (f) => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url)))
const TODAY = '2026-10-24', YESTERDAY = '2026-10-23', TOMORROW = '2026-10-25'
// Dia de hoje (fixture) e variantes por data. O relógio falso começa em 24/10/2026 10:00 (helpers.mjs).
const fixture = () => json('day.json')
const catalog = () => json('catalog.json')
const dayOn = (date, extra = {}) => ({ ...fixture(), date, ...extra })
const FUTURE = { medication_id: 'm4', schedule_id: 's4', scheduled_for: '2099-01-01T08:00:00.000Z', label: 'Omega', dose_amount: 1, dose_unit: 'cp', done: false }
const withFuture = (D) => ({ ...D, doses: [...D.doses, FUTURE] })
const alarmDoseIds = (Z) => [...Z.alarm._map.values()].map((o) => JSON.parse(o.param).medication_id).sort()
const failAlarms = (Z) => { const real = Z.alarm.set; Z.alarm.set = () => { throw new Error('alarm') }; return () => { Z.alarm.set = real } }
const texts = (Z) => Z.widgets.map((w) => w.props.text).filter(Boolean)
const toasts = (Z) => Z.calls.filter((c) => c[0] === 'toast').map((c) => c[1])
const replaces = (Z) => Z.calls.filter((c) => c[0] === 'replace').map((c) => c[1])
const pushes = (Z) => Z.calls.filter((c) => c[0] === 'push').map((c) => c[1])
const queue = (Z) => JSON.parse(Z.storage.getItem('queue', '[]'))
const tick = () => new Promise((r) => setTimeout(r, 0))
// Timers falsos: a página de jejum agenda setInterval; o teste dispara e confere o clear.
const timers = new Map()
let nextTimer = 1
globalThis.setInterval = (fn, ms) => { const id = nextTimer++; timers.set(id, { fn, ms }); return id }
globalThis.clearInterval = (id) => { timers.delete(id) }

// Carrega a página com o estado pedido. days/cat/sel vão para o armazenamento via utils/queue.js, como o relógio grava.
async function open(entry, { days = [], cat = catalog(), sel, params, request, sensors, now } = {}) {
  const Z = reset({ sensors, now })
  const Q = await import('../utils/queue.js')
  if (cat) Q.saveCatalog(cat)
  for (const d of days) Q.saveDay(d)
  if (sel !== undefined) Q.setSel(sel)
  await load(entry)
  const page = Z.page
  page.request = request
  page.onInit?.(params && JSON.stringify(params))
  page.build()
  return { Z, page, Q }
}
// Reconstrói a tela como o relógio faz depois de replace(): mesma página, com os parâmetros do último replace.
function relaunch(Z, page) {
  const last = replaces(Z).at(-1) ?? {}
  Z.widgets.length = 0
  page.onInit?.(last.params)
  page.build()
  return Z
}

// ---- dashboard (index.js) ----

test('dashboard sem cache de hoje pede sincronização e não mostra o dia anterior como hoje', async () => {
  const { Z } = await open('page/index.js', { days: [dayOn(YESTERDAY)] })
  assert.ok(texts(Z).includes('dash.syncToDownload'))
  assert.ok(texts(Z).includes('dash.sync (0)'))
  assert.ok(!texts(Z).some((x) => x.startsWith('dash.eaten')))
})

test('cabeçalho: rótulo e cores da pílula para passado, hoje e futuro', async () => {
  const cases = [
    [YESTERDAY, 'day.yesterday', datePill.past],
    [TODAY, 'day.today', datePill.today],
    [TOMORROW, 'day.tomorrow', datePill.future],
    ['2026-10-20', 'day.tue, 20 month.oct', datePill.past]
  ]
  for (const [date, label, colors] of cases) {
    const { Z } = await open('page/index.js', { days: [dayOn(date)], sel: date === TODAY ? null : date })
    const pill = Z.widgets.find((w) => w.props.text === label)
    assert.ok(pill, label)
    assert.equal(pill.props.color, colors.text, label)
    assert.equal(pill.props.normal_color, colors.fill, label)
    const borders = Z.widgets.filter((w) => w.type === 'FILL_RECT' && w.props.x === 164).map((w) => w.props.color)
    assert.deepEqual(borders, colors.border ? [colors.border] : [], label)
  }
})

test('toque na pílula volta para hoje', async () => {
  const { Z, page, Q } = await open('page/index.js', { days: [fixture(), dayOn(YESTERDAY)], sel: YESTERDAY })
  tap(Z, 'day.yesterday')
  assert.equal(Q.getSel(), null)
  assert.equal(replaces(Z).at(-1).url, 'page/index')
  relaunch(Z, page)
  assert.ok(texts(Z).includes('day.today'))
  assert.ok(texts(Z).includes('dash.eaten 1200'))
})

test('‹ e › trocam o dia com cache, sem pedir nada ao celular', async () => {
  let asked = 0
  const yesterday = dayOn(YESTERDAY, { calories: { eaten: 900, burned: 100, remaining: 1100, goal: 2000 } })
  const { Z, page, Q } = await open('page/index.js', { days: [fixture(), yesterday], request: async () => { asked++; return {} } })
  tap(Z, '‹')
  assert.equal(Q.getSel(), YESTERDAY)
  relaunch(Z, page)
  assert.ok(texts(Z).includes('day.yesterday'))
  assert.ok(texts(Z).includes('dash.eaten 900'))
  tap(Z, '›')
  assert.equal(Q.getSel(), null)
  relaunch(Z, page)
  assert.ok(texts(Z).includes('dash.eaten 1200'))
  assert.equal(asked, 0)
})

test('dia sem cache: mostra carregando, pede o dia ao celular e reconstrói quando chega', async () => {
  const sent = []
  const { Z, page, Q } = await open('page/index.js', { days: [fixture()], request: async (m) => {
    sent.push(m)
    return { day: dayOn(YESTERDAY, { calories: { eaten: 700, burned: 0, remaining: 1300, goal: 2000 } }) }
  } })
  tap(Z, '‹')
  relaunch(Z, page)
  assert.ok(texts(Z).includes('dash.loading'))
  await tick(); await tick()
  assert.deepEqual(sent, [{ method: 'day', params: { date: YESTERDAY } }])
  assert.equal(Q.loadDay(YESTERDAY).calories.eaten, 700)
  assert.equal(replaces(Z).at(-1).url, 'page/index')
  relaunch(Z, page)
  assert.ok(texts(Z).includes('dash.eaten 700'))
})

test('dia sem cache: erro do celular ou celular desconectado mostram aviso e "sem dados"', async () => {
  let reply = { error: 'boom' }
  const { Z, page, Q } = await open('page/index.js', { days: [fixture()], request: async () => {
    if (reply === null) throw new Error('ble')
    return reply
  } })
  tap(Z, '‹'); await tick(); await tick()
  assert.ok(toasts(Z).includes('dash.error: boom'))
  relaunch(Z, page)
  assert.ok(texts(Z).includes('dash.noDay'))
  assert.equal(Q.loadDay(YESTERDAY), null)

  reply = null
  tap(Z, '›'); tap(Z, '‹'); await tick(); await tick()
  assert.ok(toasts(Z).includes('dash.disconnected'))
  relaunch(Z, page)
  assert.ok(texts(Z).includes('dash.noDay'))

  reply = {}
  tap(Z, '›'); tap(Z, '‹'); await tick(); await tick()
  assert.equal(toasts(Z).at(-1), 'dash.disconnected')
})

test('resposta que chega depois de trocar de dia não reconstrói a tela', async () => {
  let release
  const { Z, page, Q } = await open('page/index.js', { days: [fixture()], request: () => new Promise((r) => { release = r }) })
  tap(Z, '‹')
  tap(Z, '›') // o usuário volta para hoje antes da resposta
  const before = replaces(Z).length
  release({ day: dayOn(YESTERDAY) })
  await tick(); await tick()
  assert.equal(Q.loadDay(YESTERDAY).date, YESTERDAY)
  assert.equal(replaces(Z).length, before)
  assert.equal(Q.getSel(), null)
  relaunch(Z, page)
  assert.ok(texts(Z).includes('dash.eaten 1200'))
})

test('hoje sem cache não pede ao celular, mesmo ao voltar de ontem', async () => {
  let asked = 0
  const { Z, page } = await open('page/index.js', { days: [dayOn(YESTERDAY)], sel: YESTERDAY, request: async () => { asked++; return {} } })
  tap(Z, '›')
  relaunch(Z, page)
  assert.ok(texts(Z).includes('dash.syncToDownload'))
  assert.equal(asked, 0)
})

test('virada de meia-noite com o app aberto: os números de ontem não viram os de hoje', async () => {
  const { Z, page } = await open('page/index.js', { days: [fixture()] })
  assert.ok(texts(Z).includes('dash.eaten 1200'))
  Z.clock.advance(15 * 3600e3) // 10:00 do dia 24 -> 01:00 do dia 25, sem cache
  relaunch(Z, page)
  assert.ok(texts(Z).includes('dash.syncToDownload'))
  assert.ok(!texts(Z).some((x) => x.startsWith('dash.eaten')))
  assert.ok(texts(Z).includes('day.today'))
})

test('dashboard: glicemia usa o decimal do idioma e mantém a unidade', async () => {
  const { Z } = await open('page/index.js', { days: [{ ...fixture(), glucose: { value: 5.6, unit: 'mmol/L', at: null, trend: null } }] })
  assert.ok(texts(Z).includes('dash.glucose: 5,6 mmol/L'), texts(Z).join('|'))
})

test('dashboard completo: textos, cores e navegação', async () => {
  const { Z } = await open('page/index.js', { days: [fixture()] })
  const t = texts(Z)
  for (const x of ['800', 'dash.remaining', 'dash.eaten 1200', 'dash.burned 300', '80/150', '500/2000 ml']) assert.ok(t.includes(x), x)
  assert.ok(t.some((x) => x.startsWith('dash.meds: ') && x.includes('Vitamina D')))
  assert.ok(t.includes('dash.cycle: phase.luteal 21'))
  const ring = Z.widgets.find((w) => w.type === 'ARC_PROGRESS')
  assert.equal(ring.props.level, 60)
  assert.equal(ring.props.color, 0x8792e3)
  tap(Z, 'dash.mood')
  tap(Z, 'dash.fasting')
  assert.deepEqual(pushes(Z), [{ url: 'page/list', params: '{"key":"mood"}' }, { url: 'page/fasting' }])
})

test('dashboard acima da meta usa a cor over', async () => {
  const D = fixture(); D.calories = { eaten: 2300, burned: 0, remaining: -300, goal: 2000 }
  const { Z } = await open('page/index.js', { days: [D] })
  const ring = Z.widgets.find((w) => w.type === 'ARC_PROGRESS')
  assert.equal(ring.props.color, 0xe16b71)
  assert.equal(ring.props.level, 100)
  assert.ok(texts(Z).includes('dash.over'))
})

test('água +/- atualiza o dia selecionado, a barra, a fila (com data) e o botão de sync', async () => {
  const { Z, Q } = await open('page/index.js', { days: [fixture()] })
  tap(Z, '+'); tap(Z, '+'); tap(Z, '−')
  assert.ok(texts(Z).includes('750/2000 ml'))
  assert.equal(Q.loadDay(TODAY).water.ml, 750)
  assert.ok(texts(Z).includes('dash.sync (3)'))
  assert.deepEqual(queue(Z).map((e) => [e.type, e.data, e.date, e.today]), [
    ['water', { container_id: 3, change: 1 }, TODAY, true],
    ['water', { container_id: 3, change: 1 }, TODAY, true],
    ['water', { container_id: 3, change: -1 }, TODAY, true]])
})

test('água no dia anterior registra e soma no dia anterior, não no de hoje', async () => {
  const { Z, Q } = await open('page/index.js', { days: [fixture(), dayOn(YESTERDAY)], sel: YESTERDAY })
  tap(Z, '+')
  assert.equal(Q.loadDay(YESTERDAY).water.ml, 750)
  assert.equal(Q.loadDay(TODAY).water.ml, 500)
  assert.deepEqual(queue(Z).map((e) => [e.date, e.today]), [[YESTERDAY, false]])
})

test('sync: envia a fila e a data, guarda catálogo e dia, reaplica o que foi registrado durante a espera', async () => {
  const sent = []
  const cat = catalog()
  const server = { ...fixture(), water: { ml: 750, goal_ml: 2000 } } // o servidor já tem o registro A (250 ml)
  const { Z, Q } = await open('page/index.js', { days: [fixture()], cat, request: async (m) => {
    sent.push(m)
    Q.addWater(cat.containers[0], 1) // registro B feito durante os segundos de espera
    return { synced: [m.params.entries[0].id], catalog: { ...cat, flowLevels: ['none', 'heavy'] }, day: server, alarms: [FUTURE] }
  } })
  Q.addWater(cat.containers[0], 1) // registro A
  tap(Z, 'dash.sync (')
  await tick(); await tick()
  assert.equal(sent[0].method, 'sync')
  assert.equal(sent[0].params.date, TODAY)
  assert.equal(sent[0].params.entries.length, 1)
  assert.deepEqual(queue(Z).map((e) => e.data), [{ container_id: 3, change: 1 }])
  assert.equal(Q.loadDay(TODAY).water.ml, 1000)
  assert.deepEqual(Q.loadCatalog().flowLevels, ['none', 'heavy'])
  assert.deepEqual(alarmDoseIds(Z), ['m4'])
  assert.ok(toasts(Z).includes('Enviados: 1 (dash.viaPhone)'))
  assert.equal(replaces(Z).at(-1).url, 'page/index')
})

test('sync com alarms null preserva os alarmes e avisa no toast', async () => {
  const { Z } = await open('page/index.js', { days: [fixture()], request: async () => ({ synced: [], day: fixture(), alarms: null }) })
  Z.alarm._map.set(900, {})
  Z.storage.setItem('alarms', '[900]')
  tap(Z, 'dash.sync (')
  await tick(); await tick()
  assert.ok(Z.alarm._map.has(900))
  assert.equal(Z.storage.getItem('alarms'), '[900]')
  assert.ok(toasts(Z).includes('Enviados: 0 (dash.viaPhone) (dash.remindersStale)'))
})

test('sync com alarms [] cancela os alarmes existentes e não avisa', async () => {
  const { Z } = await open('page/index.js', { days: [fixture()], request: async () => ({ synced: [], day: fixture(), alarms: [] }) })
  Z.alarm._map.set(900, {})
  Z.storage.setItem('alarms', '[900]')
  tap(Z, 'dash.sync (')
  await tick(); await tick()
  assert.equal(Z.alarm._map.has(900), false)
  assert.ok(toasts(Z).includes('Enviados: 0 (dash.viaPhone)'))
})

test('sync de um dia passado manda essa data', async () => {
  const sent = []
  const { Z } = await open('page/index.js', { days: [dayOn(YESTERDAY)], sel: YESTERDAY, request: async (m) => { sent.push(m); return { synced: [] } } })
  tap(Z, 'dash.sync (')
  await tick(); await tick()
  assert.equal(sent[0].params.date, YESTERDAY)
})

test('sync coleta saúde dos sensores (modo direto) e enfileira antes de enviar', async () => {
  const sent = []
  const sensors = { Step: { getCurrent: () => 4321 }, Calorie: { getCurrent: () => 0 }, HeartRate: { getResting: () => 60 },
    Sleep: { updateInfo() {}, getInfo: () => ({ totalTime: 0 }) } }
  const { Z } = await open('page/index.js', { days: [fixture()], cat: { ...catalog(), sensorMode: 'direct' }, sensors,
    request: async (m) => { sent.push(m); return { synced: [] } } })
  tap(Z, 'dash.sync ('); await tick(); await tick()
  assert.deepEqual(sent[0].params.entries.filter((e) => e.type === 'health').map((e) => [e.data.type, e.data.value]),
    [['steps', 4321], ['resting_heart_rate', 60]])
})

test('sync no modo padrão (Health Connect) não coleta dados de saúde do relógio', async () => {
  const sent = []
  const sensors = { Step: { getCurrent: () => 4321 }, Calorie: { getCurrent: () => 0 }, HeartRate: { getResting: () => 60 },
    Sleep: { updateInfo() {}, getInfo: () => ({ totalTime: 0 }) } }
  const { Z } = await open('page/index.js', { days: [fixture()], sensors, request: async (m) => { sent.push(m); return { synced: [] } } })
  tap(Z, 'dash.sync ('); await tick(); await tick()
  assert.equal(sent[0].params.entries.filter((e) => e.type === 'health').length, 0)
})

test('sync: erro do servidor, falha do lembrete e celular desconectado', async () => {
  let reply = { synced: [], error: 'boom' }
  const { Z } = await open('page/index.js', { days: [fixture()], request: async () => { if (!reply) throw new Error('ble'); return reply } })
  tap(Z, 'dash.sync ('); await tick(); await tick()
  assert.ok(toasts(Z).includes('dash.error: boom'))
  const restore = failAlarms(Z)
  reply = { synced: [], day: withFuture(fixture()) }
  Z.clock.advance(1000) // trava de 300 ms do cartão
  tap(Z, 'dash.sync ('); await tick(); await tick()
  assert.equal(replaces(Z).at(-1).url, 'page/index')
  restore()
  reply = null
  Z.clock.advance(1000) // trava de 300 ms do cartão
  tap(Z, 'dash.sync ('); await tick(); await tick()
  assert.ok(toasts(Z).includes('dash.disconnected'))
})

test('sync em andamento: 2º toque não reenvia a fila (#69) e a trava sai no fim, com sucesso ou erro', async () => {
  const sent = []
  let release
  const cat = catalog()
  const { Z, page, Q } = await open('page/index.js', { days: [fixture()], cat, request: (m) => {
    sent.push(m)
    return new Promise((resolve, reject) => { release = { resolve, reject } })
  } })
  Q.addWater(cat.containers[0], 1)
  Q.addWater(cat.containers[0], 1)
  tap(Z, 'dash.sync ('); await tick(); await tick()
  Z.clock.advance(1000) // passa a trava de 300 ms do cartão: só a trava do sync segura
  tap(Z, 'dash.sync ('); await tick(); await tick()
  assert.equal(sent.length, 1, 'um único pedido com o primeiro ainda pendente')
  assert.equal(toasts(Z).filter((x) => x === 'dash.syncing').length, 2, 'o 2º toque repete o aviso')
  release.resolve({ synced: sent[0].params.entries.map((e) => e.id), day: fixture() })
  await tick(); await tick()
  assert.equal(queue(Z).length, 0)
  // Depois do fim, um novo toque sincroniza de novo; erro (celular caído) também libera a trava.
  Q.addWater(cat.containers[0], 1)
  Z.clock.advance(1000)
  tap(Z, 'dash.sync ('); await tick(); await tick()
  assert.equal(sent.length, 2)
  release.reject(new Error('ble'))
  await tick(); await tick()
  assert.ok(toasts(Z).includes('dash.disconnected'))
  // Exceção depois da resposta (aqui: gravar o catálogo) também libera.
  const store = Z.storage.setItem
  Z.storage.setItem = (k, v) => { if (k === 'catalog') throw new Error('fs'); return store.call(Z.storage, k, v) }
  const done = page.sync(); await tick(); await tick()
  assert.equal(sent.length, 3)
  release.resolve({ synced: [], catalog: cat })
  await assert.rejects(done, /fs/)
  Z.storage.setItem = store
  page.sync(); await tick(); await tick()
  assert.equal(sent.length, 4)
  release.resolve({ synced: [] }); await tick(); await tick()
})

test('sync em andamento: a trava fica no app e vale para a página recriada (‹ › no meio do sync)', async () => {
  const globalData = {}
  globalThis.getApp = () => ({ _options: { globalData } })
  try {
    const sent = []
    let release
    const request = (m) => { sent.push(m); return new Promise((resolve) => { release = resolve }) }
    const cat = catalog()
    const { Z, Q } = await open('page/index.js', { days: [fixture()], cat, request })
    Q.addWater(cat.containers[0], 1)
    tap(Z, 'dash.sync ('); await tick(); await tick()
    // replace() do cabeçalho: página nova, o pedido antigo continua em voo no app.
    await load('page/index.js')
    const page2 = Z.page
    page2.request = request
    Z.widgets.length = 0
    page2.onInit?.()
    page2.build()
    Z.clock.advance(1000)
    tap(Z, 'dash.sync ('); await tick(); await tick()
    assert.equal(sent.length, 1, 'a página nova não reenvia a fila')
    release({ synced: sent[0].params.entries.map((e) => e.id) })
    await tick(); await tick()
    assert.equal(globalData.syncingAt, 0)
    page2.sync(); await tick(); await tick()
    assert.equal(sent.length, 2, 'depois do fim, a página nova sincroniza')
    release({ synced: [] }); await tick(); await tick()
  } finally { delete globalThis.getApp }
})

test('sync sem lista de enviados nem dia: toast com zero, sem lembretes', async () => {
  const { Z } = await open('page/index.js', { request: async () => ({}) })
  tap(Z, 'dash.sync ('); await tick(); await tick()
  assert.ok(toasts(Z).includes('Enviados: 0 (dash.viaPhone)'))
  assert.equal(Z.alarm._map.size, 0)
  assert.equal(replaces(Z).at(-1).url, 'page/index')
})

test('cartões do dashboard levam às telas certas e jejum ativo aparece', async () => {
  const { Z } = await open('page/index.js', { days: [fixture()] })
  tap(Z, 'dash.meds'); tap(Z, 'dash.cycle'); tap(Z, 'dash.symptom'); tap(Z, 'dash.food')
  assert.deepEqual(pushes(Z).map((p) => p.params), ['{"key":"meds"}', '{"key":"cycle"}', '{"key":"symptom"}', '{"key":"food"}'])
  const D = fixture(); D.fasting = { start_time: new Date().toISOString(), target_end_time: new Date(Date.now() + 3600e3).toISOString(), status: 'active' }
  const r = await open('page/index.js', { days: [D] })
  assert.ok(texts(r.Z).includes('dash.fasting: dash.active'))
})

test('dashboard sem recipientes: sem botões de água, barra e sync continuam', async () => {
  const { Z } = await open('page/index.js', { days: [fixture()], cat: { ...catalog(), containers: [] } })
  const t = texts(Z)
  assert.ok(!t.includes('+') && !t.includes('−'))
  assert.ok(t.includes('500/2000 ml'))
  assert.ok(t.includes('dash.sync (0)'))
})

test('dashboard sem recipiente primário usa o primeiro da lista', async () => {
  const cat = { ...catalog(), containers: [{ id: 7, name: 'Garrafa', volume: 500, unit: 'ml', volume_ml: 500, is_primary: false },
    { id: 8, name: 'Copo', volume: 250, unit: 'ml', volume_ml: 250, is_primary: false }] }
  const { Z, Q } = await open('page/index.js', { days: [fixture()], cat })
  tap(Z, '+')
  assert.equal(queue(Z)[0].data.container_id, 7)
  assert.equal(Q.loadDay(TODAY).water.ml, 1000)
  assert.ok(texts(Z).includes('1000/2000 ml'))
})

test('água − abaixo de zero: cache fica em 0 e a fila registra o −1', async () => {
  const D = fixture(); D.water.ml = 100
  const { Z, Q } = await open('page/index.js', { days: [D] })
  tap(Z, '−')
  assert.equal(Q.loadDay(TODAY).water.ml, 0)
  assert.ok(texts(Z).includes('0/2000 ml'))
  assert.deepEqual(queue(Z).map((e) => e.data), [{ container_id: 3, change: -1 }])
})

test('metas zeradas não dividem por zero e barras param em 100%', async () => {
  const D = fixture(); D.calories.goal = 0; D.water.goal_ml = 0; D.macros.protein.goal = 0
  const { Z } = await open('page/index.js', { days: [D] })
  assert.equal(Z.widgets.find((w) => w.type === 'ARC_PROGRESS').props.level, 100)
  const fill = (color) => Z.widgets.filter((w) => w.type === 'FILL_RECT' && w.props.color === color).map((w) => w.props.w)
  assert.deepEqual(fill(0x4799c2), [340])
  assert.deepEqual(fill(0xe3ae63), [150])
  assert.ok(texts(Z).includes('80/0'))
})

test('macro e água parciais: barra proporcional ao consumo', async () => {
  const { Z } = await open('page/index.js', { days: [fixture()] })
  const fill = (color) => Z.widgets.filter((w) => w.type === 'FILL_RECT' && w.props.color === color).map((w) => w.props.w)
  assert.deepEqual(fill(0x4799c2), [Math.round(340 * 500 / 2000)])
  assert.deepEqual(fill(0xe3ae63), [Math.round(150 * 80 / 150)])
})

test('dashboard sem doses pendentes e sem ciclo mostra placeholders', async () => {
  const D = fixture(); D.doses = D.doses.map((d) => ({ ...d, done: true })); D.cycle = null
  const { Z } = await open('page/index.js', { days: [D] })
  const t = texts(Z)
  assert.ok(t.includes('dash.meds: dash.noDoses'))
  assert.ok(t.includes('dash.cycle: -'))
  assert.ok(t.includes('dash.fasting: -'))
})

test('dashboard: ciclo sem dia omite o dia e sem fase mostra -', async () => {
  for (const [cycle, want] of [
    [{ phase: 'unknown', cycleDay: null }, 'dash.cycle: phase.unknown'],
    [{ phase: 'luteal' }, 'dash.cycle: phase.luteal'],
    [{ phase: null, cycleDay: 3 }, 'dash.cycle: - 3']
  ]) {
    const { Z } = await open('page/index.js', { days: [{ ...fixture(), cycle }] })
    assert.ok(texts(Z).includes(want), texts(Z).join('|'))
  }
})

// ---- listas (list.js) ----

test('lista sem nenhum sync: o que depende do catálogo pede sincronia, sem botão', async () => {
  for (const key of ['water', 'meds', 'symptom', 'food', 'meal']) {
    const { Z } = await open('page/list.js', { cat: null, params: { key, food: { food_id: 'f1' } } })
    assert.ok(texts(Z).includes('dash.syncToDownload'), key)
    assert.equal(Z.widgets.filter((w) => w.type === 'BUTTON').length, 0, key)
  }
  for (const key of ['cycle', 'mood']) {
    const { Z } = await open('page/list.js', { cat: null, params: { key } })
    assert.equal(Z.widgets.filter((w) => w.type === 'BUTTON').length, 5, key)
  }
})

test('lista de água: total do dia selecionado e +/- por recipiente', async () => {
  const { Z } = await open('page/list.js', { days: [fixture()], params: { key: 'water' } })
  assert.ok(texts(Z).includes('500 / 2000 ml'))
  tap(Z, '+ Copo')
  assert.ok(texts(Z).includes('750 / 2000 ml'))
  tap(Z, '− Copo')
  assert.deepEqual(queue(Z).map((e) => e.data), [{ container_id: 3, change: 1 }, { container_id: 3, change: -1 }])
  assert.ok(toasts(Z).includes('Registrado (2)'))
})

test('lista de água: recipientes com volume, e vazio sem recipiente', async () => {
  const { Z } = await open('page/list.js', { days: [fixture()], params: { key: 'water' } })
  assert.ok(texts(Z).includes('list.water'))
  assert.ok(texts(Z).includes('+ Copo 250ml'))
  assert.ok(texts(Z).includes('− Copo 250ml'))
  const empty = await open('page/list.js', { days: [fixture()], cat: { ...catalog(), containers: [] }, params: { key: 'water' } })
  assert.ok(texts(empty.Z).includes('list.empty'))
  assert.ok(!texts(empty.Z).includes('500 / 2000 ml'))
})

test('água − no total já zerado: cabeçalho fica em 0 e a fila registra −1', async () => {
  const D = fixture(); D.water.ml = 100
  const { Z } = await open('page/list.js', { days: [D], params: { key: 'water' } })
  tap(Z, '− Copo')
  assert.ok(texts(Z).includes('0 / 2000 ml'))
  assert.ok(toasts(Z).includes('Registrado (1)'))
  assert.deepEqual(queue(Z).map((e) => e.data), [{ container_id: 3, change: -1 }])
})

test('remédios do dia: só as doses desse dia, PRN direto, dose feita não clica', async () => {
  const { Z } = await open('page/list.js', { days: [fixture()], params: { key: 'meds' } })
  const doseRows = texts(Z).filter((x) => /^(✓ )?\d\d:\d\d /.test(x))
  assert.equal(doseRows.length, 2)
  const done = Z.widgets.find((w) => String(w.props.text).startsWith('✓ '))
  assert.equal(done.props.color, theme.muted)
  done.props.click_func()
  assert.equal(queue(Z).length, 0)
  tap(Z, 'Ibuprofeno')
  assert.deepEqual(queue(Z)[0].data, { medication_id: 'm3', status: 'prn_taken', dose_amount: 400, dose_unit: 'mg' })
  Z.widgets.find((w) => String(w.props.text).includes('Vitamina D')).props.click_func() // dose pendente (a hora exibida depende do fuso)
  assert.equal(pushes(Z).at(-1).params, '{"key":"dose","dose":' + JSON.stringify(fixture().doses[1]) + '}')
})

test('remédios sem o dia vindo do alarme: doses de outro dia não aparecem', async () => {
  const D = dayOn(YESTERDAY, { doses: [fixture().doses[0]] })
  const { Z } = await open('page/list.js', { days: [D], sel: YESTERDAY, params: { key: 'meds' } })
  assert.equal(texts(Z).filter((x) => /^(✓ )?\d\d:\d\d /.test(x)).length, 1)
  assert.ok(!texts(Z).some((x) => x.includes('Omega')))
})

test('dose: tomei e pulei registram com data, marcam a dose e voltam para a lista de remédios', async () => {
  for (const [label, status] of [['list.taken', 'taken'], ['list.skipped', 'skipped']]) {
    const { Z, Q } = await open('page/list.js', { days: [fixture()], params: { key: 'dose', dose: fixture().doses[1] } })
    tap(Z, label)
    assert.deepEqual(queue(Z)[0].data, { medication_id: 'm2', status, schedule_id: 's2',
      scheduled_for: '2026-10-24T20:00:00.000Z', dose_amount: 1, dose_unit: 'cp' })
    assert.equal(Q.loadDay(TODAY).doses[1].done, true)
    assert.equal(Q.loadDay(TODAY).doses[0].done, true)
    assert.deepEqual(replaces(Z).at(-1), { url: 'page/list', params: '{"key":"meds"}' })
  }
})

test('dose registrada vira feita na lista recarregada, sem novo toque', async () => {
  const r = await open('page/list.js', { days: [fixture()], params: { key: 'dose', dose: fixture().doses[1] } })
  tap(r.Z, 'list.taken')
  const again = await open('page/list.js', { days: [r.Q.loadDay(TODAY)], params: { key: 'meds' } })
  const row = again.Z.widgets.find((w) => String(w.props.text).includes('Vitamina D') && String(w.props.text).startsWith('✓ '))
  assert.ok(row)
  assert.equal(row.props.color, theme.muted)
  row.props.click_func()
  assert.equal(queue(again.Z).length, 0)
})

test('remédios: PRN sem dose e com dose sem unidade, sem seção sem medicamentos', async () => {
  const cat = { ...catalog(), medications: [{ id: 'm9', name: 'Vitamina C', dose_amount: null, dose_unit: null },
    { id: 'm10', name: 'Calcio', dose_amount: 2 }] }
  const { Z } = await open('page/list.js', { days: [fixture()], cat, params: { key: 'meds' } })
  assert.ok(texts(Z).includes('list.prn'))
  assert.ok(texts(Z).includes('Vitamina C'))
  assert.ok(texts(Z).includes('Calcio 2'))
  tap(Z, 'Vitamina C')
  assert.deepEqual(queue(Z)[0].data, { medication_id: 'm9', status: 'prn_taken', dose_amount: null, dose_unit: null })
  assert.ok(toasts(Z).includes('Registrado (1)'))
  assert.equal(replaces(Z).length, 0)
  const none = await open('page/list.js', { days: [fixture()], cat: { ...catalog(), medications: [] }, params: { key: 'meds' } })
  assert.ok(!texts(none.Z).includes('list.prn'))
})

test('remédios sem doses nem medicamentos mostra vazio', async () => {
  const D = fixture(); D.doses = []
  const { Z } = await open('page/list.js', { days: [D], cat: { ...catalog(), medications: [] }, params: { key: 'meds' } })
  assert.ok(texts(Z).includes('list.empty'))
})

test('ciclo, humor, sintoma e alimento registram o item exato com a data selecionada', async () => {
  const sel = { sel: YESTERDAY, days: [dayOn(YESTERDAY)] }
  const cases = [
    ['cycle', 'flow.heavy', { flow_level: 'heavy' }, 'cycle'],
    ['mood', 'mood.4', { mood_value: 4 }, 'mood']
  ]
  for (const [key, label, data, type] of cases) {
    const { Z } = await open('page/list.js', { ...sel, params: { key } })
    tap(Z, label)
    const item = queue(Z)[0]
    assert.equal(item.type, type)
    assert.deepEqual(item.data, data)
    assert.equal(item.date, YESTERDAY)
    assert.equal(item.today, false)
  }
  // sintoma abre a intensidade; só o toque na severidade enfileira, com a data selecionada
  let sx = await open('page/list.js', { ...sel, params: { key: 'symptom' } })
  tap(sx.Z, 'Dor de cabeça')
  assert.deepEqual(pushes(sx.Z).at(-1).params, JSON.stringify({ key: 'symptom_severity', symptom: catalog().symptoms[0] }))
  sx = await open('page/list.js', { ...sel, params: { key: 'symptom_severity', symptom: catalog().symptoms[0] } })
  tap(sx.Z, 'severity.4')
  assert.deepEqual(queue(sx.Z)[0].data, { symptom_id: 'y1', name: 'Dor de cabeça', severity: 4 })
  assert.equal(queue(sx.Z)[0].date, YESTERDAY)
  assert.equal(queue(sx.Z)[0].today, false)
  let r = await open('page/list.js', { days: [fixture()], params: { key: 'food' } })
  tap(r.Z, 'Arroz')
  assert.equal(pushes(r.Z).at(-1).params, JSON.stringify({ key: 'meal', food: catalog().foods[0] }))
  r = await open('page/list.js', { days: [dayOn(YESTERDAY)], sel: YESTERDAY, params: { key: 'meal', food: catalog().foods[0] } })
  tap(r.Z, 'Café')
  assert.deepEqual(queue(r.Z)[0].data, { food_id: 'f1', name: 'Arroz', variant_id: 'v1', quantity: 100, unit: 'g', meal_type_id: 'b' })
  assert.equal(queue(r.Z)[0].date, YESTERDAY)
  assert.equal(replaces(r.Z).at(-1).params, '{"key":"food"}')
})

test('ciclo lista os cinco fluxos e humor os cinco níveis', async () => {
  let r = await open('page/list.js', { days: [fixture()], params: { key: 'cycle' } })
  for (const f of ['none', 'spotting', 'light', 'medium', 'heavy']) assert.ok(texts(r.Z).includes(`flow.${f}`), f)
  tap(r.Z, 'flow.spotting')
  assert.deepEqual(queue(r.Z)[0].data, { flow_level: 'spotting' })
  assert.ok(toasts(r.Z).includes('Registrado (1)'))
  r = await open('page/list.js', { days: [fixture()], params: { key: 'mood' } })
  for (let v = 1; v <= 5; v++) assert.ok(texts(r.Z).includes(`mood.${v}`), `mood.${v}`)
  tap(r.Z, 'mood.1')
  assert.deepEqual(queue(r.Z)[0].data, { mood_value: 1 })
})

test('alimento sem favoritos e refeição sem tipos mostram vazio; refeição grava o tipo escolhido', async () => {
  let r = await open('page/list.js', { days: [fixture()], cat: { ...catalog(), foods: [] }, params: { key: 'food' } })
  assert.ok(texts(r.Z).includes('list.empty'))
  r = await open('page/list.js', { days: [fixture()], cat: { ...catalog(), mealTypes: [] }, params: { key: 'meal', food: catalog().foods[0] } })
  assert.ok(texts(r.Z).includes('list.empty'))
  const cat = { ...catalog(), mealTypes: [{ id: 'b', name: 'Café' }, { id: 'l', name: 'Almoço' }] }
  r = await open('page/list.js', { days: [fixture()], cat, params: { key: 'meal', food: cat.foods[0] } })
  tap(r.Z, 'Almoço')
  assert.equal(queue(r.Z)[0].data.meal_type_id, 'l')
  assert.equal(queue(r.Z)[0].data.name, 'Arroz')
})

test('cada tela de lista registra no dia selecionado: data e flag today', async () => {
  const sel = { days: [dayOn(YESTERDAY)], sel: YESTERDAY }
  let r = await open('page/list.js', { ...sel, params: { key: 'water' } })
  tap(r.Z, '+ Copo')
  assert.equal(r.Q.loadDay(YESTERDAY).water.ml, 750)
  assert.deepEqual(queue(r.Z).map((e) => [e.type, e.date, e.today]), [['water', YESTERDAY, false]])

  r = await open('page/list.js', { ...sel, params: { key: 'meds' } })
  tap(r.Z, 'Ibuprofeno')
  assert.deepEqual([queue(r.Z)[0].type, queue(r.Z)[0].date, queue(r.Z)[0].today], ['meds', YESTERDAY, false])

  r = await open('page/list.js', { ...sel, params: { key: 'dose', dose: dayOn(YESTERDAY).doses[1] } })
  tap(r.Z, 'list.taken')
  assert.deepEqual([queue(r.Z)[0].type, queue(r.Z)[0].date], ['meds', YESTERDAY])
  assert.equal(r.Q.loadDay(YESTERDAY).doses[1].done, true)
  assert.equal(r.Q.loadDay(TODAY), null)
})

test('lista do dia de ontem: título com a cor da pílula e rótulo do dia', async () => {
  const { Z } = await open('page/list.js', { days: [dayOn(YESTERDAY)], sel: YESTERDAY, params: { key: 'mood' } })
  const label = Z.widgets.find((w) => w.props.text === 'day.yesterday')
  assert.ok(label)
  assert.equal(label.props.color, datePill.past.text)
})

// ---- jejum (fasting.js) ----

test('jejum: sem cache, sem prefs, iniciar e encerrar com cache otimista do dia', async () => {
  let r = await open('page/fasting.js', { cat: null })
  assert.ok(texts(r.Z).includes('fast.protocol 16:8'), 'sem nenhum sync vale o 16:8')
  r = await open('page/fasting.js', { days: [fixture()], cat: { ...catalog(), fastingPrefs: null } })
  assert.ok(texts(r.Z).includes('fast.noPrefs'))
  assert.ok(!texts(r.Z).includes('fast.start'))

  r = await open('page/fasting.js', { days: [fixture()] })
  assert.ok(texts(r.Z).includes('fast.protocol 16:8'))
  tap(r.Z, 'fast.start')
  const item = queue(r.Z)[0]
  assert.equal(item.type, 'fast_start')
  assert.equal(item.data.fasting_type, '16:8')
  assert.equal(item.date, TODAY)
  const h = (Date.parse(item.data.target_end_time) - Date.parse(item.ts)) / 3600e3
  assert.ok(Math.abs(h - 16) < 0.01)
  assert.equal(r.Q.loadDay(TODAY).fasting.status, 'active')
  assert.equal(replaces(r.Z).at(-1).url, 'page/fasting')
})

test('jejum de outro dia é só leitura: sem botão, sem timer, com o histórico do dia', async () => {
  timers.clear()
  const hist = { start_time: '2026-10-23T08:00:00.000Z', target_end_time: '2026-10-23T20:00:00.000Z', fasting_type: '16:8', status: 'completed' }
  let r = await open('page/fasting.js', { days: [dayOn(YESTERDAY, { fasting: hist })], sel: YESTERDAY })
  assert.equal(r.Z.widgets.filter((w) => w.type === 'BUTTON').length, 0)
  assert.ok(texts(r.Z).includes(`${hhmm(hist.start_time)} - ${hhmm(hist.target_end_time)}`))
  assert.equal(timers.size, 0)
  assert.ok(texts(r.Z).includes('day.yesterday'))

  r = await open('page/fasting.js', { days: [dayOn(YESTERDAY)], sel: YESTERDAY })
  assert.ok(texts(r.Z).includes('fast.none'))
  r = await open('page/fasting.js', { days: [dayOn(TOMORROW)], sel: TOMORROW })
  assert.ok(texts(r.Z).includes('day.tomorrow'))
  assert.equal(r.Z.widgets.filter((w) => w.type === 'BUTTON').length, 0)
  r = await open('page/fasting.js', { sel: YESTERDAY })
  assert.ok(texts(r.Z).includes('dash.noDay'))
})

test('jejum ativo mostra timer; encerrar enfileira fast_end com data e limpa o dia', async () => {
  const D = fixture()
  const now = Date.now()
  D.fasting = { start_time: new Date(now - 8 * 3600e3).toISOString(), target_end_time: new Date(now + 8 * 3600e3).toISOString(),
    fasting_type: '16:8', status: 'active' }
  const r = await open('page/fasting.js', { days: [D] })
  assert.equal(r.Z.widgets.find((w) => w.type === 'ARC_PROGRESS').props.level, 50)
  assert.ok(texts(r.Z).includes('8:00'))
  assert.ok(texts(r.Z).some((x) => x.startsWith('fast.remaining 7:5') || x.startsWith('fast.remaining 8:00')))
  const { status, ...ended } = D.fasting // o jejum encerrado vai junto (POST /manual, se o servidor já tiver outro)
  tap(r.Z, 'fast.end')
  assert.deepEqual(queue(r.Z).map((e) => [e.type, e.data, e.date]), [['fast_end', ended, TODAY]])
  assert.equal(r.Q.loadDay(TODAY).fasting, null)
})

test('jejum além da meta: anel completo em success e restante zerado', async () => {
  const D = fixture()
  const now = Date.now()
  D.fasting = { start_time: new Date(now - 20 * 3600e3).toISOString(), target_end_time: new Date(now - 4 * 3600e3).toISOString(), status: 'active' }
  const r = await open('page/fasting.js', { days: [D] })
  const ring = r.Z.widgets.find((w) => w.type === 'ARC_PROGRESS')
  assert.equal(ring.props.level, 100)
  assert.equal(ring.props.color, 0x3ecc7b)
  assert.ok(texts(r.Z).includes('fast.remaining 0:00'))
})

test('jejum: timer de 1 min atualiza tempo decorrido e restante, e onDestroy limpa', async () => {
  timers.clear()
  const realNow = Date.now
  try {
    const D = fixture()
    const now = realNow()
    D.fasting = { start_time: new Date(now - 8 * 3600e3).toISOString(), target_end_time: new Date(now + 8 * 3600e3).toISOString(),
      fasting_type: '16:8', status: 'active' }
    const r = await open('page/fasting.js', { days: [D] })
    assert.equal(timers.size, 1)
    const [[id, tm]] = [...timers]
    assert.equal(tm.ms, 60000)
    Date.now = () => now + 3600e3 // uma hora depois
    tm.fn()
    assert.ok(texts(r.Z).includes('9:00'))
    assert.ok(texts(r.Z).includes('fast.remaining 7:00'))
    r.page.onDestroy()
    assert.equal(timers.has(id), false)
  } finally {
    Date.now = realNow
  }
})

test('jejum sem ativo não agenda timer', async () => {
  timers.clear()
  await open('page/fasting.js', { days: [fixture()] })
  assert.equal(timers.size, 0)
})

test('jejum iniciado usa as horas das preferências e o botão de início', async () => {
  const { Z, Q } = await open('page/fasting.js', { days: [fixture()], cat: { ...catalog(), fastingPrefs: { fasting_type: '18:6', hours: 18 } } })
  const btn = Z.widgets.find((w) => w.type === 'BUTTON')
  assert.equal(btn.props.text, 'fast.start')
  assert.equal(btn.props.normal_color, 0x427cf0)
  tap(Z, 'fast.start')
  const item = queue(Z)[0]
  assert.equal(item.data.fasting_type, '18:6')
  const h = (Date.parse(item.data.target_end_time) - Date.parse(item.ts)) / 3600e3
  assert.ok(Math.abs(h - 18) < 0.01)
  assert.equal(Q.loadDay(TODAY).fasting.fasting_type, '18:6')
})

test('jejum ativo sem preferências ainda permite encerrar', async () => {
  const D = fixture()
  const now = Date.now()
  D.fasting = { start_time: new Date(now - 2 * 3600e3).toISOString(), target_end_time: new Date(now + 14 * 3600e3).toISOString(),
    fasting_type: '16:8', status: 'active' }
  const { Z, Q } = await open('page/fasting.js', { days: [D], cat: { ...catalog(), fastingPrefs: null } })
  assert.ok(!texts(Z).includes('fast.noPrefs'))
  const btn = Z.widgets.find((w) => w.type === 'BUTTON')
  assert.equal(btn.props.text, 'fast.end')
  assert.equal(btn.props.normal_color, 0xed5e63)
  const { status, ...ended } = D.fasting
  tap(Z, 'fast.end')
  assert.deepEqual(queue(Z).map((e) => [e.type, e.data]), [['fast_end', ended]])
  assert.equal(Q.loadDay(TODAY).fasting, null)
  assert.ok(toasts(Z).includes('list.registered'))
})

// ---- rótulo do dia e cores (funções puras) ----

test('dayLabel: hoje, ontem, amanhã e demais datas com dia da semana e mês', () => {
  const now = new Date(2026, 9, 24, 10, 0)
  const tr = (k) => (k === 'fmt.dayLabel' ? '{wd}, {d} {mo}' : k)
  assert.deepEqual(dayLabel(TODAY, now, tr), { key: 'today', text: 'day.today' })
  assert.deepEqual(dayLabel(YESTERDAY, now, tr), { key: 'yesterday', text: 'day.yesterday' })
  assert.deepEqual(dayLabel(TOMORROW, now, tr), { key: 'tomorrow', text: 'day.tomorrow' })
  assert.deepEqual(dayLabel('2026-10-20', now, tr), { key: null, text: 'day.tue, 20 month.oct' })
  assert.deepEqual(dayLabel('2026-12-31', now, tr), { key: null, text: 'day.thu, 31 month.dec' })
  const pt = { 'fmt.dayLabel': '{wd}, {d} {mo}', 'day.tue': 'Ter', 'day.thu': 'Qui', 'month.oct': 'out', 'month.dec': 'dez' }
  assert.equal(dayLabel('2026-10-20', now, (k) => pt[k]).text, 'Ter, 20 out')
  assert.equal(dayLabel('2026-12-31', now, (k) => pt[k]).text, 'Qui, 31 dez')
  // en-US: o molde inverte a ordem (mês antes do dia) sem mexer no código
  const en = { 'fmt.dayLabel': '{wd}, {mo} {d}', 'day.tue': 'Tue', 'month.oct': 'Oct' }
  assert.equal(dayLabel('2026-10-20', now, (k) => en[k]).text, 'Tue, Oct 20')
  // a virada do mês e do ano não quebra a diferença de dias
  assert.equal(dayLabel('2027-01-01', new Date(2026, 11, 31, 23, 0), tr).key, 'tomorrow')
})

// Conversão padrão HSL -> RGB (CSS), para conferir as constantes do theme.
const hslToRgb = (h, s, l) => {
  const f = (n) => { const k = (n + h / 30) % 12; const a = s * Math.min(l, 1 - l); return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)) }
  return [f(0), f(8), f(4)].map((v) => Math.round(v * 255))
}
const hex = (rgb) => rgb.reduce((n, v) => (n << 8) | v, 0)
const blend = (fg, bg, a) => hex(hexRgb(fg).map((v, i) => Math.round(hexRgb(bg)[i] + a * (v - hexRgb(bg)[i]))))
const hexRgb = (n) => [(n >> 16) & 255, (n >> 8) & 255, n & 255]

test('tokens de data: passado e futuro batem com o HSL do Android, e as pílulas são a mistura com o card', () => {
  assert.equal(hex(hslToRgb(20, 0.85, 0.6)), theme.datePast)
  assert.equal(hex(hslToRgb(200, 0.8, 0.65)), theme.dateFuture)
  assert.equal(theme.datePastFill, blend(theme.datePast, theme.card, 0.12))
  assert.equal(theme.datePastBorder, blend(theme.datePast, theme.card, 0.35))
  assert.equal(theme.dateFutureFill, blend(theme.dateFuture, theme.card, 0.12))
  assert.equal(theme.dateFutureBorder, blend(theme.dateFuture, theme.card, 0.35))
  assert.equal(datePill.today.border, 0)
})

// ---- fluxos completos: uma única carga de cada página, para que a cobertura medida
// (que reporta a última carga do arquivo) enxergue todos os caminhos ----

const imgs = (Z) => Z.widgets.filter((w) => w.type === 'IMG')
const srcs = (Z) => imgs(Z).map((w) => w.props.src).sort()

test('dashboard: logo só nas telas vazias, um ícone por cartão, água e sincronizar', async () => {
  const { Z } = await open('page/index.js', { days: [fixture()] })
  assert.ok(!imgs(Z).some((w) => w.props.src === 'logo.png'))
  assert.deepEqual(srcs(Z), [
    'icons/happy-outline.png', 'icons/leaf-outline.png', 'icons/medkit-outline.png', 'icons/medkit-outline.png',
    'icons/medkit-outline.png', 'icons/restaurant.png', 'icons/sync.png', 'icons/timer-outline.png',
    'icons/timer-outline.png', 'icons/water.png'
  ].sort())
  const meds = Z.widgets.find((w) => String(w.props.text).startsWith('dash.meds'))
  const icon = imgs(Z).find((w) => w.props.src === 'icons/medkit-outline.png' && w.props.y === meds.props.y + 12)
  assert.ok(icon && icon.props.x < meds.props.x)
})

test('dashboard: tocar no fundo ou no ícone do cartão abre o cartão (remédios, cuidado bucal) e sincroniza', async () => {
  const { Z, page } = await open('page/index.js', { days: [fixture()] })
  const last = () => pushes(Z).at(-1)
  const card = (prefix) => {
    const y = Z.widgets.find((w) => String(w.props.text).startsWith(prefix)).props.y
    return [Z.widgets.find((w) => w.type === 'FILL_RECT' && w.props.x === 50 && w.props.y === y),
      imgs(Z).find((w) => w.props.y === y + 12)]
  }
  const nextTap = () => Z.clock.advance(400)
  for (const w of card('dash.meds')) { nextTap(); w.props.on_CLICK_UP(); assert.deepEqual(last(), { url: 'page/list', params: '{"key":"meds"}' }) }
  for (const w of card('dash.oral')) { nextTap(); w.props.on_CLICK_UP(); assert.deepEqual(last(), { url: 'page/oral-care' }) }
  let syncs = 0
  page.sync = () => { syncs++ }
  const [bg, icon] = card('dash.sync (')
  assert.equal(icon.props.src, 'icons/sync.png')
  nextTap(); bg.props.on_CLICK_UP(); nextTap(); icon.props.on_CLICK_UP(); nextTap(); tap(Z, 'dash.sync (')
  assert.equal(syncs, 3)
  // propagação do firmware: ícone + fundo no mesmo toque (<300 ms) conta uma vez só
  nextTap(); icon.props.on_CLICK_UP(); Z.clock.advance(50); bg.props.on_CLICK_UP()
  assert.equal(syncs, 4)
  // botão + fundo no mesmo toque, nas duas ordens, também conta uma vez só
  nextTap(); tap(Z, 'dash.sync ('); Z.clock.advance(50); bg.props.on_CLICK_UP()
  nextTap(); bg.props.on_CLICK_UP(); Z.clock.advance(50); tap(Z, 'dash.sync (')
  assert.equal(syncs, 6)
})

test('dashboard sem cache: logo no centro abaixo do cabeçalho e botão Sincronizar na cor da marca', async () => {
  const { Z } = await open('page/index.js')
  assert.ok(imgs(Z).some((w) => w.props.src === 'logo.png' && w.props.x === 180 && w.props.y === 136))
  const sync = Z.widgets.find((w) => String(w.props.text).startsWith('dash.sync ('))
  assert.equal(sync.props.normal_color, theme.brand)
  assert.ok(srcs(Z).includes('logo.png') && srcs(Z).includes('icons/sync.png'))
})

test('dashboard numa mesma carga: cabeçalho, cache, pedidos, metas zeradas, sem recipientes e sync com falhas', async () => {
  const Z = reset()
  await load('page/index.js')
  const page = Z.page
  const Q = await import('../utils/queue.js')
  const show = (today, sel = null) => {
    Q.setSel(sel)
    if (today) Q.saveDay(today)
    Z.widgets.length = 0
    page.build()
    return Z
  }
  const clearDays = () => Z.storage.setItem('days', '{}')

  // primeiro build sem onInit: this.params ainda não existe (cobre o ?. do texto de carregamento)
  page.request = async () => ({ synced: [] })
  Q.saveCatalog(catalog())
  clearDays()
  show(null)
  assert.ok(texts(Z).includes('dash.syncToDownload'))
  tap(Z, 'dash.sync ('); await tick(); await tick()
  assert.ok(texts(Z).includes('dash.sync (0)'))

  // cabeçalho em ontem sem cache: carregando; com erro registrado: sem dados
  Q.setSel(YESTERDAY)
  Z.widgets.length = 0; page.build()
  assert.ok(texts(Z).includes('dash.loading'))
  page.onInit(JSON.stringify({ failed: YESTERDAY }))
  Z.widgets.length = 0; page.build()
  assert.ok(texts(Z).includes('dash.noDay'))
  page.onInit(JSON.stringify({ failed: TODAY })) // falha de outro dia não vale para ontem
  Z.widgets.length = 0; page.build()
  assert.ok(texts(Z).includes('dash.loading'))
  Q.setSel(null); page.onInit(undefined)

  // navegação: ontem (carregando e depois com cache), volta a hoje, e o pedido falha
  Q.saveDay(dayOn(YESTERDAY))
  tap(Z, '‹') // a tela ainda é a de hoje; o handler lê o dia selecionado no clique
  assert.equal(Q.getSel(), YESTERDAY)
  Z.widgets.length = 0; page.build()
  assert.ok(texts(Z).some((x) => x === 'day.yesterday'))
  tap(Z, '›')
  assert.equal(Q.getSel(), null)

  show(fixture())
  tap(Z, '+'); tap(Z, '−')
  for (const c of ['dash.meds', 'dash.cycle', 'dash.mood', 'dash.symptom', 'dash.food', 'dash.fasting']) tap(Z, c)
  page.request = async () => ({ synced: [], error: 'boom' })
  Z.clock.advance(1000) // trava de 300 ms do cartão
  tap(Z, 'dash.sync ('); await tick(); await tick()
  assert.ok(toasts(Z).includes('dash.error: boom'))
  page.request = async () => ({ synced: [], day: withFuture(fixture()) })
  const restore = failAlarms(Z)
  Z.clock.advance(1000) // trava de 300 ms do cartão
  tap(Z, 'dash.sync ('); await tick(); await tick()
  assert.ok(Z.calls.some((c) => c[0] === 'replace'))
  restore()
  page.request = async () => { throw new Error('ble') }
  Z.clock.advance(1000) // trava de 300 ms do cartão
  tap(Z, 'dash.sync ('); await tick(); await tick()
  assert.ok(toasts(Z).includes('dash.disconnected'))

  // resposta sem 'day' nem 'error' (sem celular que responda): aviso de desconectado
  Q.setSel('2026-10-21')
  page.request = async () => ({})
  tap(Z, '‹'); await tick(); await tick()
  assert.equal(toasts(Z).at(-1), 'dash.disconnected')
  // a resposta chega depois de o usuário voltar para hoje: o dia é guardado, a tela não é refeita
  let release
  Q.setSel('2026-10-19')
  page.request = () => new Promise((r) => { release = r })
  tap(Z, '‹')
  Q.setSel(null)
  const n = replaces(Z).length
  release({ day: dayOn('2026-10-18') }); await tick(); await tick()
  assert.equal(replaces(Z).length, n)
  assert.ok(Q.loadDay('2026-10-18'))
  Q.setSel(null)

  // hoje com cache de ontem por perto e metas zeradas, sem recipientes
  const edge = fixture()
  edge.calories = { eaten: 2300, burned: 0, remaining: -300, goal: 0 }
  edge.water.goal_ml = 0; edge.macros.carbs.goal = 0
  edge.doses = edge.doses.map((d) => ({ ...d, done: true })); edge.cycle = null
  Q.saveCatalog({ ...catalog(), containers: [{ id: 7, name: 'Garrafa', volume: 500, unit: 'ml', volume_ml: 500, is_primary: false }] })
  show(edge)
  tap(Z, '+')
  assert.equal(queue(Z).at(-1).data.container_id, 7)
  assert.ok(texts(Z).includes('dash.over'))
  assert.ok(texts(Z).includes('dash.meds: dash.noDoses'))

  page.request = async () => ({ day: dayOn(YESTERDAY) })
  Q.saveCatalog({ ...catalog(), containers: [] })
  show({ ...fixture(), doses: [] })
  assert.ok(!texts(Z).includes('+'))
  tap(Z, 'dash.sync ('); await tick(); await tick()
  assert.ok(toasts(Z).includes('Enviados: 0 (dash.viaPhone)'))
})

test('listas: todas as telas e estados vazios numa mesma carga', async () => {
  const Z = reset()
  await load('page/list.js')
  const page = Z.page
  const Q = await import('../utils/queue.js')
  Q.saveDay(fixture())
  Q.saveCatalog(catalog())
  const show = (params, { day = fixture(), cat = catalog(), sel = null } = {}) => {
    Z.storage.setItem('days', '{}')
    Q.setSel(sel)
    if (day) Q.saveDay(day)
    Q.saveCatalog(cat)
    page.onInit(params && JSON.stringify(params))
    Z.widgets.length = 0
    page.build()
    return Z
  }
  show({ key: 'water' }); tap(Z, '+ Copo'); tap(Z, '− Copo')
  show({ key: 'meds' }); tap(Z, 'Ibuprofeno')
  show({ key: 'meds' }).widgets.find((w) => String(w.props.text).startsWith('✓ ')).props.click_func()
  show({ key: 'dose', dose: fixture().doses[1] }); tap(Z, 'list.taken')
  show({ key: 'dose', dose: fixture().doses[1] }); tap(Z, 'list.skipped')
  // peso: sem histórico mostra o vazio; com último peso ajusta por toque; salvar registra no dia
  show({ key: 'weight' }, { day: { ...fixture(), weight: null } })
  assert.ok(texts(Z).includes('weight.none'))
  show({ key: 'weight' }, { day: { ...fixture(), weight: { value: null, date: null, last: 70.2 } } })
  assert.ok(texts(Z).includes('70,2 kg'))
  tap(Z, '− 0,1'); tap(Z, '+ 0,1'); tap(Z, '+ 1'); tap(Z, '− 1')
  show({ key: 'weight', draft: 68.4 }); tap(Z, 'weight.save')
  assert.deepEqual(queue(Z).at(-1).data, { weight_kg: 68.4, unit: 'kg' })
  show({ key: 'cycle' }); tap(Z, 'flow.heavy')
  show({ key: 'mood' }); tap(Z, 'mood.5')
  show({ key: 'symptom' }); tap(Z, 'Dor de cabeça')
  show({ key: 'food' }); tap(Z, 'Arroz')
  show({ key: 'meal', food: catalog().foods[0] }); tap(Z, 'Café')

  show({ key: 'food' }, { cat: { ...catalog(), foods: [] } }); assert.ok(texts(Z).includes('list.empty'))
  show({ key: 'meal', food: catalog().foods[0] }, { cat: { ...catalog(), mealTypes: [] } }); assert.ok(texts(Z).includes('list.empty'))
  show({ key: 'symptom' }, { cat: { ...catalog(), symptoms: [] } }); assert.ok(texts(Z).includes('list.empty'))
  show({ key: 'water' }, { cat: { ...catalog(), containers: [] } }); assert.ok(texts(Z).includes('list.empty'))
  show({ key: 'meds' }, { day: { ...fixture(), doses: [] }, cat: { ...catalog(), medications: [] } }); assert.ok(texts(Z).includes('list.empty'))
  show({ key: 'meds' }, { cat: { ...catalog(), medications: [] } }); assert.ok(!texts(Z).includes('list.prn'))
  show({ key: 'mood' }, { sel: YESTERDAY, day: dayOn(YESTERDAY) }); tap(Z, 'mood.2')
  assert.equal(queue(Z).at(-1).date, YESTERDAY)
  show({ key: 'water' }, { sel: YESTERDAY, day: dayOn(YESTERDAY) }); assert.ok(texts(Z).includes('500 / 2000 ml'))
  show({ key: 'water' }, { sel: TOMORROW }); tap(Z, '+ Copo')
  assert.equal(queue(Z).at(-1).date, TOMORROW)
  show({ key: 'water' }, { sel: null, cat: null, day: null }); assert.ok(texts(Z).includes('dash.syncToDownload'))
  show(undefined, { day: null, cat: null }); assert.ok(texts(Z).includes('dash.syncToDownload'))
  show(undefined, { day: fixture(), cat: catalog() })
  assert.equal(Z.widgets.some((w) => w.type === 'IMG'), false)
})

test('jejum numa mesma carga: sem cache, sem prefs, iniciar, timer, encerrar, além da meta e outro dia', async () => {
  timers.clear()
  const Z = reset()
  await load('page/fasting.js')
  const page = Z.page
  const Q = await import('../utils/queue.js')
  Q.saveCatalog(catalog())
  const show = (today, sel = null, cat = catalog()) => {
    Z.storage.setItem('days', '{}')
    Q.setSel(sel)
    Q.saveCatalog(cat)
    if (today) Q.saveDay(today)
    page.onDestroy()
    Z.widgets.length = 0
    page.build()
    return Z
  }
  show(null)
  show(fixture(), null, { ...catalog(), fastingPrefs: null })
  show(fixture()); tap(Z, 'fast.start')
  const started = Q.loadDay(TODAY)
  show(started)
  assert.equal(timers.size, 1)
  const [tm] = timers.values()
  tm.fn()
  tap(Z, 'fast.end')
  assert.equal(Q.loadDay(TODAY).fasting, null)

  const P = fixture(); P.fasting = started.fasting
  show(P, null, { ...catalog(), fastingPrefs: null }); tap(Z, 'fast.end')
  const late = fixture(); late.fasting = { start_time: new Date(Date.now() - 20 * 3600e3).toISOString(),
    target_end_time: new Date(Date.now() - 4 * 3600e3).toISOString(), status: 'active' }
  show(late)
  assert.equal(Z.widgets.find((w) => w.type === 'ARC_PROGRESS').props.color, 0x3ecc7b)
  show(dayOn(YESTERDAY, { fasting: started.fasting }), YESTERDAY)
  assert.equal(Z.widgets.filter((w) => w.type === 'BUTTON').length, 0)
  show(dayOn(YESTERDAY), YESTERDAY)
  assert.ok(texts(Z).includes('fast.none'))
  show(null, YESTERDAY)
  assert.ok(texts(Z).includes('dash.noDay'))
  show(null, null)
  assert.ok(texts(Z).includes('fast.protocol 16:8'))
  page.onDestroy()
  assert.equal(timers.size, 0)
})

// ---- prioridade da sincronização (celular × Wi-Fi do relógio) ----

const WATCH = { server: 'https://sf.test', apiKey: 'K' }
const settle = async () => { for (let i = 0; i < 30; i++) await tick() }
const waterPosts = (Z) => Z.fetched.filter((f) => f.url.endsWith('/api/v2/measurements/water-intake')).length
const syncKinds = (calls) => calls.filter((c) => c === 'sync').length

// phone: 'ok' | 'down' (ZML código 2) | outro objeto/função = resposta/erro próprio. wifi: 'ok' | 'down' (fetch rejeita) | função de fetch.
async function route(mode, { phone = 'ok', wifi = 'ok', cfg = WATCH, fetchless = false, entries = 2 } = {}) {
  const calls = []
  const cat = catalog()
  const withMode = (c) => (mode ? { ...c, syncRoute: mode } : c)
  const request = async (m) => {
    calls.push(m.method)
    if (phone === 'down') throw Object.assign(new Error('ble'), { code: 2 })
    if (typeof phone === 'function') return phone(m)
    if (m.method === 'config') return { config: withMode(WATCH) }
    return { synced: m.params.entries.map((e) => e.id), day: fixture() }
  }
  const { Z, Q } = await open('page/index.js', { days: [fixture()], cat, request })
  const { saveConfig } = await import('../utils/direct-sync.js')
  saveConfig(withMode(cfg || {}))
  Z.routes = { ...serverRoutes(), ...sendRoutes() }
  if (wifi === 'down') globalThis.fetch = async () => { throw new Error('net') }
  else if (typeof wifi === 'function') globalThis.fetch = wifi
  if (fetchless) delete globalThis.fetch
  for (let i = 0; i < entries; i++) Q.addWater(cat.containers[0], 1)
  tap(Z, 'dash.sync ('); await settle()
  return { Z, Q, calls, toasts: toasts(Z).filter((x) => x !== 'dash.syncing') }
}
const SENT = (n, via) => `Enviados: ${n} (dash.${via})`

test('sync: 4 modos × (principal ok / falha do celular / falha do Wi-Fi)', async () => {
  // [modo, celular, wifi, toast final, pedidos sync ao celular, entradas gravadas pelo Wi-Fi, entradas que sobram na fila]
  const table = [
    ['phone-first', 'ok', 'ok', SENT(2, 'viaPhone'), 1, 0, 0],
    ['phone-first', 'down', 'ok', SENT(2, 'viaWifi'), 1, 2, 0],
    ['phone-first', 'ok', 'down', SENT(2, 'viaPhone'), 1, 0, 0],
    ['phone-first', 'down', 'down', 'dash.bothDown', 1, 0, 2],
    ['wifi-first', 'ok', 'ok', SENT(2, 'viaWifi'), 0, 2, 0],
    ['wifi-first', 'ok', 'down', SENT(2, 'viaPhone'), 1, 0, 0],
    ['wifi-first', 'down', 'ok', SENT(2, 'viaWifi'), 0, 2, 0],
    ['wifi-first', 'down', 'down', 'dash.bothDown', 1, 0, 2],
    ['phone-only', 'ok', 'ok', SENT(2, 'viaPhone'), 1, 0, 0],
    ['phone-only', 'down', 'ok', 'dash.disconnected', 1, 0, 2],
    ['phone-only', 'ok', 'down', SENT(2, 'viaPhone'), 1, 0, 0],
    ['wifi-only', 'ok', 'ok', SENT(2, 'viaWifi'), 0, 2, 0],
    ['wifi-only', 'down', 'ok', SENT(2, 'viaWifi'), 0, 2, 0],
    ['wifi-only', 'ok', 'down', 'dash.error: net', 0, 0, 2],
    ['phone-only', async () => ({ synced: [], error: 'Failed to fetch', offline: true }), 'ok', 'dash.error: Failed to fetch', 1, 0, 2],
    ['wifi-only', 'down', 'down', 'dash.error: net', 0, 0, 2]
  ]
  for (const [mode, phone, wifi, toast, phoneSyncs, wifiPosts, left] of table) {
    const r = await route(mode, { phone, wifi })
    const id = `${mode} celular=${phone} wifi=${wifi}`
    assert.equal(r.toasts.at(-1), toast, id)
    assert.equal(syncKinds(r.calls), phoneSyncs, id)
    assert.equal(waterPosts(r.Z), wifiPosts, id)
    assert.equal(queue(r.Z).length, left, id)
  }
})

test('sync: sem syncRoute (ausente ou inválido) o celular é tentado primeiro (padrão)', async () => {
  for (const mode of [undefined, 'x-invalido']) {
    const r = await route(mode, { phone: 'ok', wifi: 'ok' })
    assert.equal(syncKinds(r.calls), 1, String(mode))
    assert.equal(waterPosts(r.Z), 0, String(mode))
  }
})

test('sync: this.request resolvendo undefined não quebra (celular sem resposta)', async () => {
  const r = await route('phone-only', { phone: async () => undefined })
  assert.equal(r.toasts.at(-1), 'Enviados: 0 (dash.viaPhone)')
})

test('sync pelo Wi-Fi limpa a fila e busca a config no celular em segundo plano (menos se o celular acabou de falhar)', async () => {
  let r = await route('wifi-first')
  assert.deepEqual(r.calls, ['config'])
  assert.equal(queue(r.Z).length, 0)
  r = await route('phone-first', { phone: 'down' })
  assert.deepEqual(r.calls, ['sync']) // o celular acabou de falhar: não pergunta de novo
  r = await route('wifi-first', { wifi: async () => ({ status: 401, body: '{}' }) })
  assert.deepEqual(r.calls, ['config']) // erro do servidor: só relê a config (chave pode ter mudado), não reenvia
})

test('sync: wifi-only com Wi-Fi fora, relógio sem fetch ou 401 ainda busca a config no celular (não fica preso)', async () => {
  let r = await route('wifi-only', { wifi: 'down' })
  assert.deepEqual(r.calls, ['config'])
  const keep = globalThis.fetch
  try {
    r = await route('wifi-only', { fetchless: true })
    assert.deepEqual(r.calls, ['config'])
  } finally { globalThis.fetch = keep }
  // 401 com a chave antiga; o celular entrega a nova e ela é gravada
  r = await route('wifi-only', { wifi: async () => ({ status: 401, body: '{}' }),
    phone: async (m) => ({ config: { ...WATCH, apiKey: 'NOVA', syncRoute: 'wifi-only' } }) })
  assert.deepEqual(r.calls, ['config'])
  const { loadConfig } = await import('../utils/direct-sync.js')
  assert.equal(loadConfig().apiKey, 'NOVA')
})

test('sync: wifi-only sem config pede a config uma só vez', async () => {
  const r = await route('wifi-only', { cfg: null })
  assert.deepEqual(r.calls, ['config'])
})

test('sync: celular fora e relógio sem fetch mostra o motivo do celular, não aviso de Wi-Fi', async () => {
  const keep = globalThis.fetch
  try {
    let r = await route('phone-first', { phone: 'down', fetchless: true })
    assert.equal(r.toasts.at(-1), 'dash.disconnected')
    r = await route('phone-first', { phone: async () => ({ synced: [], error: 'Failed to fetch', offline: true }), fetchless: true })
    assert.equal(r.toasts.at(-1), 'dash.error: Failed to fetch')
    assert.equal(queue(r.Z).length, 2)
  } finally { globalThis.fetch = keep }
})

test('sync: erro do servidor não troca de rota (celular e Wi-Fi)', async () => {
  let r = await route('phone-first', { phone: async (m) => ({ synced: [], error: 'boom' }) })
  assert.equal(r.toasts.at(-1), 'dash.error: boom')
  assert.equal(r.Z.fetched.length, 0)
  r = await route('wifi-first', { wifi: async () => ({ status: 500, body: '' }) })
  assert.match(r.toasts.at(-1), /^dash\.error: HTTP 500/)
  assert.equal(syncKinds(r.calls), 0)
  assert.equal(queue(r.Z).length, 2) // nada confirmado: continua na fila
})

test('sync: celular sem internet (offline) cai no Wi-Fi; timeout do celular (código 4) e erro sem código não caem', async () => {
  let r = await route('phone-first', { phone: async () => ({ synced: [], error: 'Failed to fetch', offline: true }) })
  assert.equal(r.toasts.at(-1), SENT(2, 'viaWifi'))
  for (const err of [Object.assign(new Error('timeout'), { code: 4 }), new Error('qualquer')]) {
    r = await route('phone-first', { phone: async () => { throw err } })
    assert.equal(r.toasts.at(-1), 'dash.disconnected')
    assert.equal(r.Z.fetched.length, 0, 'sem reenvio pelo Wi-Fi')
  }
  for (const code of [1, 2, 3]) {
    r = await route('phone-first', { phone: async () => { throw Object.assign(new Error('x'), { code }) } })
    assert.equal(r.toasts.at(-1), SENT(2, 'viaWifi'), `código ${code}`)
  }
})

test('sync: falha parcial não duplica; o que já foi gravado sai da fila antes da reserva', async () => {
  // Wi-Fi grava 1 entrada e cai (offline); o celular recebe só a que sobrou.
  let posts = 0
  const wifi = async (req) => {
    if (req.url.endsWith('/water-intake') && ++posts === 2) throw new Error('net')
    return { status: 200, body: '{}' }
  }
  const sent = []
  const r = await route('wifi-first', { wifi, phone: async (m) => { sent.push(m.params.entries.length); return { synced: m.params.entries.map((e) => e.id), day: fixture() } } })
  assert.equal(posts, 2)
  assert.deepEqual(sent, [1])
  assert.equal(r.toasts.at(-1), SENT(2, 'viaPhone')) // 1 gravada pelo Wi-Fi + 1 pelo celular
  assert.equal(queue(r.Z).length, 0)
  // celular grava 1 e perde o Bluetooth no meio: o app-side devolve synced + offline; o Wi-Fi envia só o resto.
  const fresh = await route('phone-first', {
    phone: async (m) => ({ synced: [m.params.entries[0].id], error: 'Failed to fetch', offline: true }) })
  assert.equal(waterPosts(fresh.Z), 1)
  assert.equal(fresh.toasts.at(-1), SENT(2, 'viaWifi'))
  // celular grava 1 e fica sem internet, Wi-Fi fora: a fila perde a confirmada e a tela é refeita (contador do botão).
  const both = await route('phone-first', { wifi: 'down',
    phone: async (m) => ({ synced: [m.params.entries[0].id], error: 'Failed to fetch', offline: true }) })
  assert.equal(both.toasts.at(-1), 'dash.bothDown')
  assert.equal(queue(both.Z).length, 1)
  assert.equal(both.Z.calls.at(-1)[0], 'replace')
  // nada confirmado: só o aviso, sem refazer a tela
  const none = await route('phone-first', { phone: 'down', wifi: 'down' })
  assert.equal(none.Z.calls.at(-1)[0], 'toast')
})

test('sync: wifi-only sem config no relógio pede a config ao celular; sem celular, avisa e não envia', async () => {
  let r = await route('wifi-only', { cfg: null, phone: 'down' })
  assert.equal(r.toasts.at(-1), 'dash.wifiNoConfig')
  assert.deepEqual(r.calls, ['config'])
  assert.equal(r.Z.fetched.length, 0)
  r = await route('wifi-only', { cfg: null })
  assert.equal(r.toasts.at(-1), SENT(2, 'viaWifi')) // o celular entregou servidor e chave
  assert.equal(syncKinds(r.calls), 0)
  r = await route('phone-first', { cfg: null, phone: 'down' }) // sem config e celular fora: as duas indisponíveis
  assert.equal(r.toasts.at(-1), 'dash.bothDown')
})

test('sync: relógio sem fetch: wifi-first age como celular primeiro; wifi-only avisa', async () => {
  const keep = globalThis.fetch
  try {
    let r = await route('wifi-first', { fetchless: true })
    assert.equal(r.toasts.at(-1), SENT(2, 'viaPhone'))
    r = await route('wifi-only', { fetchless: true })
    assert.equal(r.toasts.at(-1), 'dash.wifiNoFetch')
    assert.equal(syncKinds(r.calls), 0)
    assert.equal(queue(r.Z).length, 2)
  } finally { globalThis.fetch = keep }
})

const IMPERIAL = { weight: 'lb', water: 'oz' }

test('units: dashboard e lista de água mostram oz; peso do cartão em lb; sem units segue ml/kg', async () => {
  const D = { ...fixture(), water: { ml: 1500, goal_ml: 2000 }, weight: { value: 70, date: TODAY, last: 70 }, units: IMPERIAL }
  let { Z } = await open('page/index.js', { days: [D] })
  assert.ok(texts(Z).includes('50,7/67,6 oz'), texts(Z).join('|'))
  assert.ok(texts(Z).includes('dash.weight: 154,3 lb'))
  ;({ Z } = await open('page/list.js', { days: [D], params: { key: 'water' } }))
  assert.ok(texts(Z).includes('50,7 / 67,6 oz'))
  const plain = { ...D, units: undefined }
  ;({ Z } = await open('page/index.js', { days: [plain] }))
  assert.ok(texts(Z).includes('1500/2000 ml') && texts(Z).includes('dash.weight: 70 kg'))
})

test('units: o + do dashboard atualiza o total em oz', async () => {
  const { Z } = await open('page/index.js', { days: [{ ...fixture(), water: { ml: 1500, goal_ml: 2000 }, units: IMPERIAL }] })
  tap(Z, '+')
  assert.ok(texts(Z).includes('59,2/67,6 oz'), texts(Z).join('|')) // 1750 ml = 59,2 oz
})

test('units: nenhum " ml"/" kg" fixo nas telas (a unidade vem do .po)', async () => {
  const { readFileSync } = await import('node:fs')
  for (const f of ['page/index.js', 'page/list.js', 'secondary-widget/index.js', 'legacy/page/index.js', 'legacy/page/list.js']) {
    assert.ok(!/ (ml|kg)[`'"]/.test(readFileSync(f, 'utf8')), f)
  }
})

// Editor de peso em lb: o draft fica em lb, o servidor continua recebendo kg.
const weightDay = (kg, units = IMPERIAL) => ({ ...fixture(), weight: { value: kg, date: TODAY, last: kg }, units })
const savedKg = async (days, params, steps = []) => {
  const { Z, page } = await open('page/list.js', { days, params: { key: 'weight', ...params } })
  const head = () => Z.widgets.filter((w) => w.props.text && /(kg|lb)$/.test(w.props.text)).map((w) => w.props.text)
  for (const s of steps) { tap(Z, s); relaunch(Z, page) }
  tap(Z, 'weight.save')
  return { kg: queue(Z).at(-1)?.data.weight_kg, head: head(), Z }
}

test('units: peso em lb, salvar sem ajuste ou com ajuste desfeito grava o kg guardado (70, não 69,99)', async () => {
  assert.equal((await savedKg([weightDay(70)], {}, [])).kg, 70)
  assert.equal((await savedKg([weightDay(70)], {}, ['+ 0,1', '− 0,1'])).kg, 70)
  assert.deepEqual((await savedKg([weightDay(70)], {})).head, ['154,3 lb'])
})

test('units: peso em lb, +0,1 mostra 154,4 lb, salva 70.03 e o cache volta 154,4 lb', async () => {
  const r = await savedKg([weightDay(70)], {}, ['+ 0,1'])
  assert.equal(r.kg, 70.03)
  const { Z } = await open('page/list.js', { days: [{ ...weightDay(70), weight: { value: 70.03, date: TODAY, last: 70.03 } }], params: { key: 'weight' } })
  assert.ok(texts(Z).includes('154,4 lb'), texts(Z).join('|'))
})

test('units: passo + 1 soma 1 lb; sem peso o primeiro ajuste parte de 154,3 lb; salvar sem ajuste bloqueado', async () => {
  const r = await savedKg([weightDay(70)], {}, ['+ 1'])
  assert.equal(r.kg, 70.44) // 155,3 lb
  const sem = await open('page/list.js', { days: [{ ...weightDay(70), weight: null }], params: { key: 'weight' } })
  tap(sem.Z, '+ 0,1')
  assert.equal(JSON.parse(replaces(sem.Z).at(-1).params).draft, 154.4)
  const before = queue(sem.Z).length
  tap(sem.Z, 'weight.save')
  assert.equal(queue(sem.Z).length, before)
})

test('units: peso em kg inalterado (draft 68,4 vira 68.4; peso guardado sem ajuste segue igual)', async () => {
  const kgDay = weightDay(70.25, { weight: 'kg', water: 'ml' })
  assert.equal((await savedKg([kgDay], { draft: 68.4 })).kg, 68.4)
  assert.equal((await savedKg([kgDay], {})).kg, 70.25)
})

test('units: tela de peso lê o cache de dias no máximo 2 vezes por build (build + cabeçalho), com e sem draft', async () => {
  for (const params of [{}, { draft: 154.4 }]) {
    const { Z, page } = await open('page/list.js', { days: [weightDay(70)], params: { key: 'weight', ...params } })
    const get = Z.storage.getItem
    let n = 0
    Z.storage.getItem = (k, d) => { if (k === 'days') n++; return get(k, d) }
    Z.widgets.length = 0
    page.build()
    assert.ok(n <= 2, `leituras de days: ${n}`)
  }
})

test('jejum: coroa muda as horas uma vez por giro (trava) e grava o catálogo só nesse passo', async () => {
  const locks = new Map()
  let n = 1
  const st = globalThis.setTimeout, ct = globalThis.clearTimeout
  globalThis.setTimeout = (fn) => { const id = n++; locks.set(id, fn); return id }
  globalThis.clearTimeout = (id) => { locks.delete(id) }
  try {
    const r = await open('page/fasting.js', { days: [fixture()] })
    const crown = (d) => r.Z.crown.callback(0, d)
    const hours = () => r.Q.loadCatalog().fastingPrefs.hours
    const h0 = hours()
    crown(1); crown(1); crown(1) // vários eventos do mesmo giro
    assert.equal(hours(), h0 + 1)
    assert.equal(locks.size, 1)
    ;[...locks.values()].forEach((fn) => fn()); locks.clear() // giro terminou: libera
    crown(0); assert.equal(locks.size, 0) // giro 0 não age nem arma a trava
    crown(-1); assert.equal(hours(), h0)
    assert.equal(locks.size, 1)
    r.page.onDestroy()
    assert.equal(locks.size, 0)
    assert.equal(r.page.crownLock, null)
  } finally { globalThis.setTimeout = st; globalThis.clearTimeout = ct }
})

// ---- logs do relógio (#61) ----

test('logs: o sync pelo celular leva os logs e, com resposta, tira só os enviados', async () => {
  const sent = []
  const L = await import('../utils/log.js')
  const { Z } = await open('page/index.js', { days: [fixture()], request: async (m) => {
    sent.push(m)
    L.logWarn('depois', 'entrou durante a espera')
    return { synced: [], day: fixture(), alarms: [], logsOk: true }
  } })
  L.logError('antes', 'erro velho')
  tap(Z, 'dash.sync ('); await settle()
  assert.deepEqual(sent[0].params.logs.map((e) => e.tag), ['antes'])
  assert.deepEqual(JSON.parse(Z.storage.getItem('logs')).map((e) => e.tag), ['depois'])
})

test('logs: sem logs pendentes o sync não manda o campo; só a falha de transporte entra; erro devolvido pelo celular não duplica', async () => {
  const sent = []
  let mode = 'error'
  const { Z, page } = await open('page/index.js', { days: [fixture()], request: async (m) => {
    sent.push(m)
    if (mode === 'down') throw Object.assign(new Error('ble'), { code: 2 })
    if (m.method === 'day') return { error: 'err.timeout' }
    return { synced: [], error: 'HTTP 500' }
  } })
  tap(Z, 'dash.sync ('); await settle()
  assert.equal('logs' in sent[0].params, false)
  assert.equal(Z.storage.getItem('logs', null), null, 'erro devolvido pelo celular já ficou no celular')
  page.fetchDay(YESTERDAY); await settle()
  mode = 'down'
  page.fetchDay(TOMORROW); await settle()
  const logs = JSON.parse(Z.storage.getItem('logs'))
  assert.deepEqual(logs.map((e) => [e.l, e.tag, e.code]), [['w', 'day', 'code:2']], 'só a falha de transporte; o erro do celular ficou lá')
})

test('logs: sem resposta do celular ficam no relógio e vão de novo no próximo sync; sem logsOk também ficam', async () => {
  const L = await import('../utils/log.js')
  const sent = []
  let answer = 'down'
  const { Z, page } = await open('page/index.js', { days: [fixture()], request: async (m) => {
    sent.push(m)
    if (answer === 'down') throw Object.assign(new Error('ble'), { code: 2 })
    return { synced: [], day: fixture(), alarms: [], ...(answer === 'ok' ? { logsOk: true } : {}) }
  } })
  L.logError('x', 'pendente')
  await page.sync(); await settle()
  const tags = () => JSON.parse(Z.storage.getItem('logs')).map((e) => e.tag)
  assert.deepEqual(tags(), ['x', 'sync'])
  answer = 'old'
  await page.sync(); await settle()
  assert.deepEqual(sent[1].params.logs.map((e) => e.tag), ['x', 'sync'])
  assert.deepEqual(tags(), ['x', 'sync'])
  answer = 'ok'
  await page.sync(); await settle()
  assert.deepEqual(tags(), [])
})

test('logs: no Wi-Fi puro vão junto do pedido de config e saem com logsOk', async () => {
  const L = await import('../utils/log.js')
  const asked = []
  const cat = catalog()
  const { Z, Q } = await open('page/index.js', { days: [fixture()], cat, request: async (m) => {
    asked.push(m)
    return { config: { ...WATCH, syncRoute: 'wifi-only' }, logsOk: !!(m.params && m.params.logs) }
  } })
  const { saveConfig } = await import('../utils/direct-sync.js')
  saveConfig({ ...WATCH, syncRoute: 'wifi-only' })
  Z.routes = { ...serverRoutes(), ...sendRoutes() }
  Q.addWater(cat.containers[0], 1)
  L.logError('antes', 'x')
  tap(Z, 'dash.sync ('); await settle()
  const cfg = asked.filter((m) => m.method === 'config')
  assert.deepEqual(cfg[0].params.logs.map((e) => e.tag), ['antes'])
  assert.deepEqual(JSON.parse(Z.storage.getItem('logs')), [])
})
