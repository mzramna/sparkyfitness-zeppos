// Cobertura de legacy/app.js e legacy/page/* para o gate de scripts/test.mjs (issue #51).
// O messageBuilder real (legacy/utils/message.js) tem request/connect trocados no próprio objeto.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { load, reset, tap } from './helpers.mjs'
import { files, legacyGlobals } from './legacy-globals.mjs'

const fixture = () => JSON.parse(readFileSync(new URL('./fixtures/today.json', import.meta.url)))
const fresh = (today) => { const Z = reset(); legacyGlobals(Z); if (today !== undefined) files.set('today.json', JSON.stringify(today)); return Z }
fresh()
const { messageBuilder } = await load('legacy/utils/message.js')
const { t } = await load('legacy/lib/i18n.js')
const texts = (Z) => Z.widgets.map((w) => w.props.text).filter((x) => x != null)
const toasts = (Z) => Z.calls.filter((c) => c[0] === 'toast').map((c) => c[1])
const reloads = (Z) => Z.calls.filter((c) => c[0] === 'reloadPage').map((c) => c[1])
const tick = () => new Promise((r) => setTimeout(r, 10))

test('legacy app: esconde a barra de status, conecta no onCreate e desconecta no onDestroy', async () => {
  const Z = fresh()
  let hidden = null
  globalThis.hmUI.setStatusBarVisible = (v) => { hidden = v }
  const seen = []
  messageBuilder.connect = () => seen.push('connect')
  messageBuilder.disConnect = () => seen.push('disConnect')
  await load('legacy/app.js')
  assert.equal(hidden, false)
  assert.equal(Z.app.globalData.messageBuilder, messageBuilder)
  Z.app.onCreate(); Z.app.onDestroy()
  assert.deepEqual(seen, ['connect', 'disConnect'])
})

test('legacy jejum: sem nenhum sync oferece 16:8; sem preferência não tem botão', async () => {
  let Z = fresh()
  await load('legacy/page/fasting.js')
  Z.page.build()
  assert.ok(texts(Z).includes('Iniciar jejum'))
  Z = fresh({ ...fixture(), fastingPrefs: null })
  await load('legacy/page/fasting.js')
  Z.page.build()
  assert.ok(!Z.widgets.some((w) => w.type === 'BUTTON'))
  Z.page.onDestroy()
})

test('legacy jejum: coroa ajusta as horas (1..48) e Iniciar enfileira fast_start com a meta', async () => {
  const T = fixture(); T.fastingPrefs = { fasting_type: '16:8', hours: 0 }
  const Z = fresh(T)
  await load('legacy/page/fasting.js')
  Z.page.build()
  assert.ok(texts(Z).some((x) => /16:8 \(16h\)/.test(x)))
  Z.crown(0, 1)
  assert.ok(texts(Z).some((x) => /17:7 \(17h\)/.test(x)))
  for (let i = 0; i < 20; i++) Z.crown(0, -1)
  assert.ok(texts(Z).some((x) => /1:23 \(1h\)/.test(x)))
  tap(Z, 'Iniciar')
  const [e] = JSON.parse(files.get('queue.json'))
  assert.equal(e.type, 'fast_start')
  assert.equal(e.data.fasting_type, '1:23', 'a coroa deriva o fasting_type (#86)')
  assert.ok(Math.abs(Date.parse(e.data.target_end_time) - (Date.now() + 3600e3)) < 1000)
  assert.equal(JSON.parse(files.get('today.json')).fasting.status, 'active')
  assert.deepEqual(reloads(Z), [{ url: 'page/fasting' }])
  Z.page.onDestroy()
  assert.equal(Z.crown, null)
})

test('legacy jejum ativo: arco, tempo decorrido/restante que atualiza, coroa não mexe e Encerrar enfileira fast_end', async () => {
  const T = fixture()
  const start = Date.now() - 2 * 3600e3
  T.fasting = { start_time: new Date(start).toISOString(), target_end_time: new Date(start + 16 * 3600e3).toISOString(), fasting_type: '16:8' }
  const Z = fresh(T)
  const timers = []
  const si = globalThis.setInterval, ci = globalThis.clearInterval
  globalThis.setInterval = (fn) => { timers.push(fn); return 7 }
  globalThis.clearInterval = (id) => timers.push(id)
  try {
    await load('legacy/page/fasting.js')
    Z.page.build()
    assert.equal(Z.widgets.find((w) => w.type === 'ARC_PROGRESS').props.level, 13)
    assert.ok(texts(Z).includes('2:00'))
    Z.clock.advance(60000); timers[0]()
    assert.ok(texts(Z).includes('2:01'))
    const [shown, queued] = [texts(Z).join('|'), files.get('queue.json')]
    Z.crown(0, 1)
    assert.equal(texts(Z).join('|'), shown, 'coroa não mexe na tela')
    assert.equal(files.get('queue.json'), queued, 'coroa não enfileira')
    tap(Z, 'Encerrar')
    const [ended] = JSON.parse(files.get('queue.json'))
    assert.deepEqual([ended.type, ended.data], ['fast_end', T.fasting])
    assert.equal(JSON.parse(files.get('today.json')).fasting, null)
    Z.page.onDestroy()
    assert.equal(timers.at(-1), 7)
  } finally { globalThis.setInterval = si; globalThis.clearInterval = ci }
  // meta já passou: 100% e tempo restante 0:00
  T.fasting.target_end_time = new Date(start + 3600e3).toISOString()
  const Z2 = fresh(T)
  await load('legacy/page/fasting.js')
  Z2.page.build()
  assert.equal(Z2.widgets.find((w) => w.type === 'ARC_PROGRESS').props.level, 100)
  clearInterval(Z2.page.timer)
})

test('legacy dashboard: sem cache, sem recipiente, sem doses e calorias acima da meta', async () => {
  let Z = fresh()
  await load('legacy/page/index.js')
  Z.page.build()
  assert.ok(texts(Z).some((x) => /^Sincronizar \(0\)/.test(x)))
  const T = { date: '2026-10-24', calories: { eaten: 2500, goal: 2000, remaining: -500, burned: 0 }, water: { ml: 0, goal_ml: 0 }, weight: { value: 70 },
    cycle: { phase: 'luteal', cycleDay: 3 }, fasting: { start_time: 'x' }, doses: [{ done: true, scheduled_for: 'a' }] }
  Z = fresh(T)
  await load('legacy/page/index.js')
  Z.page.build()
  assert.ok(texts(Z).includes('500'))
  assert.ok(!texts(Z).includes('+'), 'sem recipiente não há + e −')
  assert.ok(texts(Z).some((x) => /: 70 kg$/.test(x)))
  assert.ok(texts(Z).some((x) => /(Luteal|Lútea) 3$/.test(x)))
  Z = fresh({ date: '2026-10-24' })
  await load('legacy/page/index.js')
  Z.page.build()
  assert.ok(texts(Z).includes('0'))
})

test('legacy dashboard: água + e −, toque e deslize abrem a lista, cartão do jejum e onDestroy', async () => {
  const T = fixture(); T.containers = [{ id: 1, name: 'A', volume_ml: 200 }, { id: 2, name: 'B', volume_ml: 300 }]
  const Z = fresh(T)
  await load('legacy/page/index.js')
  Z.page.build()
  tap(Z, '+')
  assert.equal(JSON.parse(files.get('today.json')).water.ml, 700, 'sem primário usa o 1º recipiente')
  tap(Z, '−')
  assert.equal(JSON.parse(files.get('today.json')).water.ml, 500)
  assert.ok(texts(Z).some((x) => /^Sincronizar \(2\)/.test(x)))
  const pushes = () => Z.calls.filter((c) => c[0] === 'push').map((c) => c[1])
  for (const w of Z.widgets.filter((x) => x.props.y >= 502 && x.props.y <= 512)) {
    ;(w.props.on_CLICK_DOWN || w.props.click_func)()
  }
  assert.ok(pushes().length >= 4 && pushes().every((p) => p.param === '{"key":"water"}'))
  assert.equal(Z.gesture(3), true)
  assert.equal(Z.gesture(4), false)
  Z.clock.advance(400)
  tap(Z, 'Jejum')
  assert.deepEqual(pushes().at(-1), { url: 'page/fasting' })
  Z.page.onDestroy()
  assert.equal(Z.gesture, null)
})

test('legacy dashboard sync: config salva, erro traduzido, sem today atualiza o botão, falha avisa desconexão', async () => {
  const Z = fresh(fixture())
  await load('legacy/page/index.js')
  Z.page.build()
  files.set('queue.json', JSON.stringify([{ id: 'a', type: 'mood' }, { id: 'b', type: 'mood' }]))
  const asked = []
  let resp
  messageBuilder.request = async (p) => { asked.push(p); if (resp instanceof Error) throw resp; return resp }
  try {
    resp = { synced: ['a'], error: 'err.noConfig', config: { server: 's' } }
    await Z.page.sync(); await tick()
    assert.equal(asked[0].params.entries.length, 2)
    assert.deepEqual(JSON.parse(files.get('sp:config')), { server: 's' })
    assert.ok(toasts(Z).at(-1).startsWith('Erro: '))
    assert.ok(!toasts(Z).at(-1).includes('err.'))
    assert.ok(texts(Z).some((x) => x === 'Sincronizar (1)'))
    resp = undefined
    await Z.page.sync(); await tick()
    assert.equal(toasts(Z).at(-1), t('fmt.sent').replace('{n}', 0).replace('{via}', t('dash.viaPhone')))
    resp = { synced: null, today: fixture(), alarms: 'x' }
    await Z.page.sync(); await tick()
    assert.deepEqual(reloads(Z).at(-1), { url: 'page/index' })
    resp = new Error('ble')
    await Z.page.sync(); await tick()
    assert.equal(toasts(Z).at(-1), 'Celular desconectado')
  } finally { delete messageBuilder.request }
})

test('legacy dashboard sync: alarmes que falham ao agendar não derrubam o sync; sem syncBtn não lança', async () => {
  const Z = fresh(fixture())
  await load('legacy/page/index.js')
  const app = globalThis.hmApp
  messageBuilder.request = async () => ({ synced: [], today: fixture(), alarms: [{ scheduled_for: '2099-01-01T00:00:00Z' }] })
  globalThis.hmApp = { ...app, alarmNew() { throw new Error('x') } }
  try {
    await Z.page.sync(); await tick()
    assert.deepEqual(reloads(Z).at(-1), { url: 'page/index' })
    messageBuilder.request = async () => ({ synced: [] })
    Z.page.syncBtn = null
    await Z.page.sync(); await tick()
  } finally { globalThis.hmApp = app; delete messageBuilder.request }
})

test('legacy lista: cada aba registra o toque (remédio avulso, ciclo, humor, sintoma, comida) e folhas voltam à aba', async () => {
  const T = fixture()
  T.doses = [{ ...T.doses[0], done: true }, { medication_id: 'm2', schedule_id: 's2', scheduled_for: '2026-10-24T20:00:00.000Z', label: 'X' }]
  T.medications.push({ id: 'm4', name: 'Sem dose' })
  const Z = fresh(T)
  await load('legacy/page/list.js')
  const open = (params) => { Z.widgets.length = 0; Z.page.onInit(JSON.stringify(params)); Z.page.build() }
  const pushes = () => Z.calls.filter((c) => c[0] === 'push').map((c) => JSON.parse(c[1].param))
  const queued = () => JSON.parse(files.get('queue.json') || '[]').map((e) => e.type)
  open({ key: 'meds' })
  tap(Z, '✓ ')
  Z.widgets.find((w) => / X$/.test(w.props.text)).props.click_func() // dose pendente abre a tela da dose
  assert.equal(pushes().at(-1).key, 'dose')
  tap(Z, 'Ibuprofeno 400mg'); tap(Z, 'Sem dose')
  open({ key: 'cycle' }); tap(Z, 'Leve')
  open({ key: 'mood' }); tap(Z, t('mood.3'))
  open({ key: 'symptom' }); tap(Z, 'Dor de cabeça')
  assert.deepEqual(pushes().at(-1), { key: 'symptom_severity', symptom: T.symptoms[0] })
  open({ key: 'symptom_severity', symptom: T.symptoms[0] })
  tap(Z, t('severity.2'))
  assert.deepEqual(reloads(Z).at(-1), { url: 'page/list', param: '{"key":"symptom"}' })
  open({ key: 'food' }); tap(Z, 'Arroz')
  open({ key: 'meal', food: T.foods[0] }); tap(Z, 'Café')
  assert.deepEqual(reloads(Z).at(-1), { url: 'page/list', param: '{"key":"food"}' })
  open({ key: 'water' }); tap(Z, '− Copo')
  assert.deepEqual(queued(), ['meds', 'meds', 'cycle', 'mood', 'symptom', 'food', 'water'])
  const q = JSON.parse(files.get('queue.json'))
  assert.equal(q[4].data.severity, 2)
  assert.equal(q[5].data.meal_type_id, 'b')
})

test('legacy lista: vazia, sem cache, chave desconhecida, abas em volta e coroa nas páginas', async () => {
  const T = fixture(); T.symptoms = []; T.foods = Array.from({ length: 7 }, (_, i) => ({ name: `F${i}` }))
  let Z = fresh(T)
  await load('legacy/page/list.js')
  const open = (params) => { Z.calls.length = 0; Z.widgets.length = 0; Z.page.onInit(JSON.stringify(params)); Z.page.build() }
  open({ key: 'symptom' })
  assert.ok(texts(Z).includes(t('list.empty')))
  open({ key: 'nada' })
  assert.equal(Z.widgets.length, 2)
  // abas: ◀ na 1ª vai para a última, ▶ na última volta à 1ª
  open({ key: 'water' }); tap(Z, '◀')
  assert.equal(JSON.parse(reloads(Z).at(-1).param).key, 'food')
  open({ key: 'meds' }); tap(Z, '◀')
  assert.equal(JSON.parse(reloads(Z).at(-1).param).key, 'water')
  // comida com 2 páginas: ▶ vai à página 2, na 2ª ▶ vai à próxima aba e ◀ volta uma página
  open({ key: 'food' }); tap(Z, '▶')
  assert.deepEqual(JSON.parse(reloads(Z).at(-1).param), { key: 'food', page: 1 })
  open({ key: 'food', page: 5 })
  assert.ok(texts(Z).includes('2/2'), 'página além do fim vai para a última')
  tap(Z, '▶')
  assert.deepEqual(JSON.parse(reloads(Z).at(-1).param), { key: 'water', page: 0 })
  Z.page.page = 1; tap(Z, '◀')
  assert.deepEqual(JSON.parse(reloads(Z).at(-1).param), { key: 'food', page: 0 })
  Z.calls.length = 0
  assert.equal(Z.gesture(4), true)
  Z.crown(0, -1)
  assert.equal(reloads(Z).length, 2)
  // tela de folha fora das abas: ▶ na última página não navega
  T.mealTypes = Array.from({ length: 6 }, (_, i) => ({ id: i, name: `M${i}` }))
  files.set('today.json', JSON.stringify(T))
  open({ key: 'meal', food: {}, page: 1 }); tap(Z, '▶'); tap(Z, '◀')
  assert.deepEqual(reloads(Z).map((r) => JSON.parse(r.param).page), [0])
  open({ key: 'meal', food: {} }); Z.page.prevPage(2)
  assert.equal(reloads(Z).length, 0)
  Z = fresh()
  await load('legacy/page/list.js')
  Z.page.onInit('{"key":"water"}'); Z.page.build()
  assert.ok(texts(Z).includes(t('dash.syncToDownload')), 'recipientes só chegam no 1º sync')
  Z.widgets.length = 0
  Z.page.onInit('{"key":"mood"}'); Z.page.build()
  tap(Z, t('mood.5'))
  assert.equal(JSON.parse(files.get('queue.json'))[0].type, 'mood', 'humor não depende de sync')
})

test('legacy lista aberta pelo alarme vibra; sensor que falha não lança (janela: ver legacy.test.mjs)', async () => {
  const T = fixture()
  const Z = fresh(T)
  await load('legacy/page/list.js')
  let vib = 0
  globalThis.hmSensor = { id: { VIBRATE: 'V' }, createSensor: () => ({ start: () => vib++ }) }
  try {
    Z.page.onInit(JSON.stringify({ key: 'dose', dose: T.doses[0], reminder: true })); Z.page.build()
    assert.equal(vib, 1)
    globalThis.hmSensor = { id: { VIBRATE: 'V' }, createSensor: () => { throw new Error('x') } }
    Z.page.build()
    globalThis.hmSensor = { id: { VIBRATE: 'V' }, createSensor: () => null }
    Z.page.build()
    globalThis.hmSensor = { id: {} }
    Z.page.build()
  } finally { delete globalThis.hmSensor }
})
