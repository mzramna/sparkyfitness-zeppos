import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { load, reset, tap } from './helpers.mjs'

const fixture = () => JSON.parse(readFileSync(new URL('./fixtures/day.json', import.meta.url)))
const texts = (Z) => Z.widgets.map((w) => w.props.text).filter(Boolean)

// Timers falsos: o timer de escovação usa setInterval e o toque de 3 s usa setTimeout.
const timers = new Map()
const timeouts = new Map()
let nextTimer = 1
let nextTimeout = 1
globalThis.setInterval = (fn, ms) => { const id = nextTimer++; timers.set(id, { fn, ms }); return id }
globalThis.clearInterval = (id) => { timers.delete(id) }
globalThis.setTimeout = (fn, ms) => { const id = nextTimeout++; timeouts.set(id, { fn, ms }); return id }
globalThis.clearTimeout = (id) => { timeouts.delete(id) }

// Toque no Salvar = CLICK_DOWN + CLICK_UP no mesmo widget (UP sem DOWN não salva).
function tapSave(Z) {
  const w = Z.widgets.find((x) => x.props.text === 'oral.save')
  w.props.on_CLICK_DOWN(); w.props.on_CLICK_UP()
}
const runTimeouts = () => { for (const t of [...timeouts.values()]) t.fn(); timeouts.clear() }

test('oral care: outro dia mostra o histórico e não deixa registrar', async () => {
  timers.clear(); timeouts.clear()
  const Z = reset()
  const Q = await import('../utils/queue.js')
  const today = Q.todayStr()
  const yesterday = Q.shiftDate(today, -1)
  Q.saveDay({ ...fixture(), date: yesterday, oral: { count: 3, last_at: '08:15', sessions: [{ type: 'brushing', at: '08:00', duration: 120 }] } })
  Q.setSel(yesterday)
  await load('page/oral-care.js')
  const page = Z.page
  page.onInit(); page.build()
  assert.ok(texts(Z).includes('oral.history'))
  tap(Z, 'oral.history')
  assert.ok(texts(Z).includes('oral.brushing'))
  assert.ok(texts(Z).includes('08:00 · 2:00'))
  assert.ok(!texts(Z).includes('oral.record'))
  assert.ok(!texts(Z).includes('oral.start'))
})

test('oral care: menu de hoje, histórico vazio e dia sem cache', async () => {
  timers.clear(); timeouts.clear()
  const Z = reset()
  const Q = await import('../utils/queue.js')
  const today = Q.todayStr()
  Q.saveDay({ ...fixture(), date: today, oral: { count: 1, last_at: '07:00', sessions: [] } })
  await load('page/oral-care.js')
  const page = Z.page
  page.onInit(); page.build()
  assert.ok(texts(Z).includes('oral.history'))
  assert.ok(texts(Z).includes('oral.record'))
  assert.ok(texts(Z).includes('oral.count: 1 · 07:00'))
  tap(Z, 'oral.history')
  assert.ok(texts(Z).includes('oral.count: 1 · 07:00'))
  assert.ok(texts(Z).includes('oral.back'))
  tap(Z, 'oral.back')
  assert.ok(texts(Z).includes('oral.record'))
  // dia sem cache
  Z.storage.setItem('days', '{}')
  page.onInit(); page.build()
  tap(Z, 'oral.history')
  assert.ok(texts(Z).includes('oral.empty'))
})

test('oral care: meta configurada no celular (1 min, 3 min, desligada, config inválida)', async () => {
  const Z = reset()
  const Q = await import('../utils/queue.js')
  const run = async (cfg) => {
    timers.clear(); timeouts.clear()
    if (cfg !== undefined) Z.storage.setItem('config', cfg)
    Q.saveDay({ ...fixture(), date: Q.todayStr(), oral: { count: 0, last_at: null, sessions: [] } })
    await load('page/oral-care.js')
    const now = Date.parse('2026-12-03T10:00:00Z'); const realNow = Date.now
    Date.now = () => now
    try {
      Z.page.onInit(); Z.page.build(); tap(Z, 'oral.record')
      const base = Z.vibrations.length
      const [tm] = timers.values()
      const at = (s) => { Date.now = () => now + s * 1000; tm.fn(); return Z.vibrations.length - base }
      return { at }
    } finally { Date.now = realNow }
  }
  const mk = async (cfg, secs) => { const r = await run(cfg); return secs.map((s) => r.at(s)) }
  assert.deepEqual(await mk(JSON.stringify({ oralGoalMinutes: 1 }), [59, 60, 61]), [0, 1, 1])
  assert.deepEqual(await mk(JSON.stringify({ oralGoalMinutes: 3 }), [120, 179, 180]), [0, 0, 1])
  assert.deepEqual(await mk(JSON.stringify({ oralGoalMinutes: 0 }), [60, 120, 600]), [0, 0, 0]) // desligada
  assert.deepEqual(await mk('{ruim', [119, 120]), [0, 1]) // config ilegível → 2 min
  assert.deepEqual(await mk(JSON.stringify({ oralGoalMinutes: 77 }), [119, 120]), [0, 1])
  assert.deepEqual(await mk(JSON.stringify({}), [119, 120]), [0, 1])
})

test('oral care: sessão completa com pausa, continuar, parar e complementos', async () => {
  timers.clear(); timeouts.clear()
  const Z = reset()
  const Q = await import('../utils/queue.js')
  const today = Q.todayStr()
  const D = { ...fixture(), date: today, oral: { count: 2, last_at: '07:30', sessions: [] } }
  Q.saveDay(D)
  await load('page/oral-care.js')
  const page = Z.page
  const now = Date.parse('2026-12-03T10:00:00Z')
  const realNow = Date.now
  Date.now = () => now
  try {
    page.onInit(); page.build()
    assert.ok(texts(Z).includes('oral.count: 2 · 07:30'))
    tap(Z, 'oral.record')
    assert.ok(texts(Z).includes('oral.pause'))
    assert.ok(texts(Z).includes('0:00'))
    assert.equal(Z.vibrations.length, 1)
    assert.equal(timers.size, 1)
    Date.now = () => now + 65_000
    const [tm] = timers.values()
    tm.fn()
    assert.ok(texts(Z).includes('1:05'))
    // pausa
    tap(Z, 'oral.pause')
    assert.ok(!texts(Z).includes('oral.pause'))
    assert.ok(texts(Z).includes('oral.resume'))
    assert.ok(texts(Z).includes('oral.stop'))
    const resumeBtn = Z.widgets.find((w) => w.props.text === 'oral.resume')
    const stopBtn = Z.widgets.find((w) => w.props.text === 'oral.stop')
    assert.equal(resumeBtn.props.x, 60)
    assert.equal(stopBtn.props.x, 270)
    assert.equal(resumeBtn.props.x, 480 - (stopBtn.props.x + stopBtn.props.w))
    assert.equal(resumeBtn.props.y, 310)
    assert.equal(stopBtn.props.y, 310)
    const counter = Z.widgets.find((w) => w.props.text === '1:05')
    assert.equal(counter.props.y, 72)
    assert.ok(counter.props.h >= 96)
    assert.equal(counter.props.align_v, 'CENTER_V')
    // continuar
    tap(Z, 'oral.resume')
    assert.ok(texts(Z).includes('oral.pause'))
    const counter2 = Z.widgets.find((w) => w.props.text === '1:05')
    assert.equal(counter2.props.y, 192)
    // pausar de novo e parar
    tap(Z, 'oral.pause')
    tap(Z, 'oral.stop')
    assert.equal(timers.size, 0)
    assert.equal(Z.vibrations.length, 2)
    assert.ok(texts(Z).includes('oral.extras'))
    // complementos: marcar dois
    tap(Z, 'oral.floss')
    tap(Z, 'oral.mouthwash')
    tapSave(Z)
    assert.deepEqual(Z.calls.find((c) => c[0] === 'replace')[1], { url: 'page/index' })
    const all = JSON.parse(Z.storage.getItem('queue')).filter((x) => x.type === 'oral')
    assert.equal(all.length, 3)
    assert.deepEqual(all.map((x) => x.data.kind), ['brushing', 'flossing', 'mouthwash'])
    assert.equal(all[0].data.duration_seconds, 65)
    assert.equal(all[1].data.duration_seconds, undefined)
    assert.equal(all[2].data.duration_seconds, undefined)
    const stored = Q.loadDay(today)
    assert.equal(stored.oral.count, 3)
    assert.equal(stored.oral.sessions.length, 3)
    assert.equal(stored.oral.sessions[0].type, 'brushing')
    assert.equal(stored.oral.sessions[1].type, 'flossing')
  } finally {
    Date.now = realNow
  }
})

test('oral care: toque curto pausa; segurar 3 s para e vibra', async () => {
  timers.clear(); timeouts.clear()
  const Z = reset()
  const Q = await import('../utils/queue.js')
  const today = Q.todayStr()
  Q.saveDay({ ...fixture(), date: today, oral: { count: 0, last_at: null, sessions: [] } })
  await load('page/oral-care.js')
  const page = Z.page
  page.onInit(); page.build()
  tap(Z, 'oral.record')
  assert.equal(Z.vibrations.length, 1)
  const pauseBtn = Z.widgets.find((w) => w.props.text === 'oral.pause')
  const rect = Z.widgets.find((w) => w.type === 'FILL_RECT' && w.props.y === 310)
  assert.ok(rect && pauseBtn.props.on_CLICK_DOWN && rect.props.on_CLICK_UP)
  assert.equal(pauseBtn.props.click_func, undefined)
  // toque curto (DOWN + UP): pausa uma vez
  pauseBtn.props.on_CLICK_DOWN()
  assert.equal(timeouts.size, 1)
  pauseBtn.props.on_CLICK_UP()
  assert.equal(timeouts.size, 0)
  assert.ok(!texts(Z).includes('oral.pause') && texts(Z).includes('oral.resume'))
  tap(Z, 'oral.resume')
  // UP sem DOWN também pausa
  tap(Z, 'oral.pause')
  assert.ok(texts(Z).includes('oral.resume'))
  tap(Z, 'oral.resume')
  // segurar 3 s: para e vibra; o UP depois não muda nada
  const p2 = Z.widgets.find((w) => w.props.text === 'oral.pause')
  p2.props.on_CLICK_DOWN()
  runTimeouts()
  assert.ok(texts(Z).includes('oral.extras'))
  assert.equal(Z.vibrations.length, 2)
  p2.props.on_CLICK_UP()
  assert.ok(texts(Z).includes('oral.extras'))
  assert.equal(timers.size, 0)
})

test('oral care: vibra uma vez ao chegar a 2 min e não de novo', async () => {
  timers.clear(); timeouts.clear()
  const Z = reset()
  const Q = await import('../utils/queue.js')
  Q.saveDay({ ...fixture(), date: Q.todayStr(), oral: { count: 0, last_at: null, sessions: [] } })
  await load('page/oral-care.js')
  const page = Z.page
  const now = Date.parse('2026-12-03T10:00:00Z')
  const realNow = Date.now
  Date.now = () => now
  try {
    page.onInit(); page.build()
    tap(Z, 'oral.record')
    assert.equal(Z.vibrations.length, 1)
    const [tm] = timers.values()
    Date.now = () => now + 119_000
    tm.fn()
    assert.equal(Z.vibrations.length, 1)
    Date.now = () => now + 120_000
    tm.fn()
    assert.equal(Z.vibrations.length, 2)
    Date.now = () => now + 121_000
    tm.fn()
    assert.equal(Z.vibrations.length, 2)
  } finally {
    Date.now = realNow
    timers.clear()
  }
})

test('oral care: fechar antes de parar descarta; onDestroy limpa o timer', async () => {
  timers.clear(); timeouts.clear()
  const Z = reset()
  const Q = await import('../utils/queue.js')
  const today = Q.todayStr()
  Q.saveDay({ ...fixture(), date: today, oral: { count: 0, last_at: null, sessions: [] } })
  await load('page/oral-care.js')
  const page = Z.page
  page.onInit(); page.build()
  tap(Z, 'oral.record')
  assert.equal(timers.size, 1)
  page.onDestroy()
  assert.equal(timers.size, 0)
  assert.equal(timeouts.size, 0)
  assert.equal(JSON.parse(Z.storage.getItem('queue', '[]')).length, 0)
})

test('oral care: complementos sem marcação salvam só a escovação', async () => {
  timers.clear(); timeouts.clear()
  const Z = reset()
  const Q = await import('../utils/queue.js')
  const today = Q.todayStr()
  Q.saveDay({ ...fixture(), date: today, oral: { count: 0, last_at: null, sessions: [] } })
  await load('page/oral-care.js')
  const page = Z.page
  page.onInit(); page.build()
  tap(Z, 'oral.record')
  tap(Z, 'oral.pause')
  tap(Z, 'oral.stop')
  assert.ok(texts(Z).includes('oral.extras'))
  tapSave(Z)
  const all = JSON.parse(Z.storage.getItem('queue')).filter((x) => x.type === 'oral')
  assert.equal(all.length, 1)
  assert.equal(all[0].data.kind, 'brushing')
})

// Tela redonda de 480 px (raio 240): os cantos de botões e retângulos têm de ficar dentro do círculo.
const inCircle = (x, y) => (x - 240) ** 2 + (y - 240) ** 2 <= 240 ** 2
function assertRound(Z, screen) {
  for (const w of Z.widgets.filter((x) => x.type === 'BUTTON' || x.type === 'FILL_RECT' || (x.type === 'TEXT' && x.props.on_CLICK_UP))) {
    const { x, y, w: W, h: H } = w.props
    for (const [px, py] of [[x, y], [x + W, y], [x, y + H], [x + W, y + H]]) {
      assert.ok(inCircle(px, py), `${screen}: "${w.props.text}" sai do círculo em (${px}, ${py})`)
    }
  }
}

test('oral care: layout redondo — botões dentro do círculo e contador centralizado', async () => {
  timers.clear(); timeouts.clear()
  const Z = reset()
  const Q = await import('../utils/queue.js')
  const today = Q.todayStr()
  const sessions = Array.from({ length: 6 }, (_, i) => ({ type: 'brushing', at: `0${i}:00`, duration: 120 }))
  Q.saveDay({ ...fixture(), date: today, oral: { count: 6, last_at: '05:00', sessions } })
  await load('page/oral-care.js')
  const page = Z.page
  page.onInit(); page.build()
  assertRound(Z, 'menu')
  tap(Z, 'oral.history')
  assertRound(Z, 'histórico')
  // histórico mostra só as 5 últimas sessões
  assert.equal(texts(Z).filter((s) => s === 'oral.brushing').length, 5)
  assert.ok(texts(Z).includes('01:00 · 2:00'))
  assert.ok(!texts(Z).includes('00:00 · 2:00'))
  tap(Z, 'oral.back')
  tap(Z, 'oral.record')
  assertRound(Z, 'timer rodando')
  const counter = () => Z.widgets.find((w) => w.props.text_size === 72)
  assert.equal(counter().props.y + counter().props.h / 2, 240)
  tap(Z, 'oral.pause')
  assertRound(Z, 'timer pausado')
  assert.equal(counter().props.y + counter().props.h / 2, 120)
  tap(Z, 'oral.stop')
  assertRound(Z, 'complementos')
})

test('oral care: gesto de voltar por tela e offGesture no onDestroy', async () => {
  timers.clear(); timeouts.clear()
  const Z = reset()
  const Q = await import('../utils/queue.js')
  Q.saveDay({ ...fixture(), date: Q.todayStr(), oral: { count: 0, last_at: null, sessions: [] } })
  await load('page/oral-care.js')
  const page = Z.page
  page.onInit(); page.build()
  const swipe = (e) => Z.gesture.callback(e)
  assert.equal(swipe(3), false)
  assert.equal(swipe(4), false) // menu: sistema volta
  tap(Z, 'oral.history')
  assert.equal(swipe(4), true)
  assert.equal(page.screen, 'menu')
  tap(Z, 'oral.record')
  // deslize para cima que começou no Pausar: desarma o timer de 3 s e continua rodando
  Z.widgets.find((w) => w.props.text === 'oral.pause').props.on_CLICK_DOWN()
  assert.equal(timeouts.size, 1)
  assert.equal(swipe(1), false)
  assert.equal(timeouts.size, 0)
  assert.equal(page.running, true)
  assert.equal(swipe(4), true)
  assert.equal(page.running, false)
  assert.equal(page.screen, 'timer')
  assert.ok(Z.calls.some((c) => c[0] === 'toast' && c[1] === 'oral.finishFirst'))
  assert.equal(JSON.parse(Z.storage.getItem('queue', '[]')).length, 0)
  page.screen = 'extras'
  assert.equal(swipe(4), true) // salva a escovação pendente
  page.onDestroy()
  assert.ok(Z.calls.some((c) => c[0] === 'offGesture'))
})

test('oral-care: tela acesa no timer, liberada ao parar e ao destruir; falha do display não quebra', async () => {
  const Z = reset()
  timers.clear(); timeouts.clear()
  Z.storage.setItem('queue', '[]')
  await load('page/oral-care.js')
  const page = Z.page
  const names = () => Z.calls.map((c) => c[0]).filter((n) => /BrightTime|DropWrist/.test(n))
  page.onInit(); page.build()
  tap(Z, 'oral.record')
  assert.deepEqual(names(), ['setPageBrightTime', 'pauseDropWristScreenOff'])
  assert.deepEqual(Z.calls.find((c) => c[0] === 'setPageBrightTime')[1], { brightTime: 3600000 })
  assert.deepEqual(Z.calls.find((c) => c[0] === 'pauseDropWristScreenOff')[1], { duration: 0 })
  page.pause(); page.stop()
  assert.deepEqual(names().slice(2), ['resetPageBrightTime', 'resetDropWristScreenOff'])
  // onDestroy depois do stop não reseta de novo; sair com o timer rodando reseta
  page.onDestroy()
  assert.equal(names().length, 4)
  page.screen = 'menu'; page.startSession(); page.onDestroy()
  assert.deepEqual(names().slice(4), ['setPageBrightTime', 'pauseDropWristScreenOff', 'resetPageBrightTime', 'resetDropWristScreenOff'])
  // falha só na 1ª função: a 2ª ainda roda (um try por chamada)
  Z.throwDisplay = 'setPageBrightTime'
  const before = names().length
  page.screen = 'menu'; page.startSession()
  assert.deepEqual(names().slice(before), ['pauseDropWristScreenOff'])
  Z.throwDisplay = 'resetPageBrightTime'
  const before2 = names().length
  page.stop()
  assert.deepEqual(names().slice(before2), ['resetDropWristScreenOff'])
  Z.throwDisplay = true
  page.screen = 'menu'
  page.startSession(); page.stop()
  assert.equal(page.screen, 'extras')
  page.onDestroy()
})

test('oral care: deslizar nos complementos salva os marcados uma única vez', async () => {
  timers.clear(); timeouts.clear()
  const Z = reset()
  const Q = await import('../utils/queue.js')
  Q.saveDay({ ...fixture(), date: Q.todayStr(), oral: { count: 0, last_at: null, sessions: [] } })
  await load('page/oral-care.js')
  const page = Z.page
  page.onInit(); page.build()
  tap(Z, 'oral.record'); tap(Z, 'oral.pause'); tap(Z, 'oral.stop')
  tap(Z, 'oral.floss'); tap(Z, 'oral.tongue')
  assert.equal(Z.gesture.callback(4), true)
  assert.deepEqual(Z.calls.find((c) => c[0] === 'replace')[1], { url: 'page/index' })
  Z.page.save() // Salvar depois do deslize: nada novo
  const kinds = JSON.parse(Z.storage.getItem('queue')).filter((x) => x.type === 'oral').map((x) => x.data.kind)
  assert.deepEqual(kinds, ['brushing', 'flossing', 'tongue_cleaning'])
})

// --- Histórico: detalhes, excluir, ajustar, complementos ---
const TS = '2026-10-24T08:00:00.000Z'
const hist = async (sessions, extra = {}) => {
  timers.clear(); timeouts.clear()
  const Z = reset()
  const Q = await import('../utils/queue.js')
  Q.saveDay({ ...fixture(), date: Q.todayStr(), oral: { count: 1, last_at: '08:00', sessions } })
  await load('page/oral-care.js')
  Z.page.onInit(); Z.page.build()
  tap(Z, 'oral.history')
  return { Z, Q, page: Z.page }
}
const brush = (o = {}) => ({ type: 'brushing', at: '08:00', duration: 120, ts: TS, id: 'b1', ...o })
const tapAt = (Z, text, i = 0) => { const w = Z.widgets.filter((x) => x.props.text === text)[i]; (w.props.click_func || w.props.on_CLICK_UP)(w) }
const queueOf = (Z) => JSON.parse(Z.storage.getItem('queue', '[]'))

// Sessão parada, na tela de complementos, com fio dental opcional.
async function stopped({ floss = false } = {}) {
  timers.clear(); timeouts.clear()
  const Z = reset()
  const Q = await import('../utils/queue.js')
  Q.saveDay({ ...fixture(), date: Q.todayStr(), oral: { count: 0, last_at: null, sessions: [] } })
  await load('page/oral-care.js')
  Z.page.onInit(); Z.page.build()
  tap(Z, 'oral.record'); tap(Z, 'oral.pause'); tap(Z, 'oral.stop')
  if (floss) tap(Z, 'oral.floss')
  const queue = () => JSON.parse(Z.storage.getItem('queue', '[]')).filter((x) => x.type === 'oral')
  const saveBtn = () => Z.widgets.find((w) => w.props.text === 'oral.save')
  const hold = () => { saveBtn().props.on_CLICK_DOWN(); runTimeouts() }
  return { Z, Q, queue, saveBtn, hold, page: Z.page }
}

test('oral care: parar não grava; Salvar grava a escovação com o horário do stop', async () => {
  const { Z, Q, queue, page } = await stopped()
  assert.equal(queue().length, 0)
  assert.equal(Q.loadDay(Q.todayStr()).oral.count, 0)
  const at = page.pending.at
  Z.clock.advance(60_000)
  tapSave(Z)
  assert.equal(queue().length, 1)
  assert.equal(queue()[0].data.kind, 'brushing')
  assert.equal(queue()[0].data.completed_at, at)
  assert.equal(Q.loadDay(Q.todayStr()).oral.count, 1)
})

test('oral care: parar logo após iniciar grava 1 s; passar de 1 h prende em 3600 s', async () => {
  for (const [ms, esperado] of [[0, 1], [4_000_000, 3600]]) {
    timers.clear(); timeouts.clear()
    const Z = reset()
    const Q = await import('../utils/queue.js')
    Q.saveDay({ ...fixture(), date: Q.todayStr(), oral: { count: 0, last_at: null, sessions: [] } })
    await load('page/oral-care.js')
    Z.page.onInit(); Z.page.build()
    tap(Z, 'oral.record'); Z.clock.advance(ms); tap(Z, 'oral.pause'); tap(Z, 'oral.stop')
    assert.equal(Z.page.pending.seconds, esperado)
    tapSave(Z)
    assert.equal(JSON.parse(Z.storage.getItem('queue', '[]')).find((x) => x.type === 'oral').data.duration_seconds, esperado)
  }
})

test('oral care: parada antes da meia-noite e salva depois grava no dia do stop', async () => {
  timeouts.clear()
  const Z = reset()
  Z.clock.set('2026-03-10T23:59:30')
  const Q = await import('../utils/queue.js')
  const day = Q.todayStr()
  Q.saveDay({ ...fixture(), date: day, oral: { count: 0, last_at: null, sessions: [] } })
  await load('page/oral-care.js')
  Z.page.onInit(); Z.page.build()
  tap(Z, 'oral.record'); tap(Z, 'oral.pause'); tap(Z, 'oral.stop'); tap(Z, 'oral.floss')
  Z.clock.advance(120_000)
  assert.notEqual(Q.todayStr(), day)
  tapSave(Z)
  const items = JSON.parse(Z.storage.getItem('queue', '[]')).filter((x) => x.type === 'oral')
  assert.deepEqual(items.map((x) => x.date), [day, day])
  assert.equal(Q.loadDay(day).oral.count, 1)
})

test('oral care: segurar Salvar 3 s pede confirmação e Descartar não grava nada', async () => {
  const { Z, Q, queue, saveBtn, hold } = await stopped({ floss: true })
  const before = JSON.stringify(Q.loadDay(Q.todayStr()))
  const vibes = Z.vibrations.length
  const btn = saveBtn()
  hold()
  assert.ok(texts(Z).includes('oral.discardAsk'))
  btn.props.on_CLICK_UP()
  assert.equal(queue().length, 0)
  tap(Z, 'oral.discardYes')
  assert.equal(queue().length, 0)
  assert.equal(JSON.stringify(Q.loadDay(Q.todayStr())), before)
  assert.ok(Z.calls.some((c) => c[0] === 'toast' && c[1] === 'oral.discarded'))
  assert.deepEqual(Z.calls.find((c) => c[0] === 'replace')[1], { url: 'page/index' })
  assert.equal(Z.vibrations.length, vibes + 1)
})

test('oral care: Voltar na confirmação mantém a sessão e as marcações', async () => {
  const { Z, queue, hold } = await stopped({ floss: true })
  hold()
  tap(Z, 'oral.back')
  assert.ok(texts(Z).includes('oral.save'))
  assert.ok(texts(Z).includes('✓ oral.floss'))
  tapSave(Z)
  assert.deepEqual(queue().map((x) => x.data.kind), ['brushing', 'flossing'])
})

test('oral care: deslizar na confirmação volta aos complementos', async () => {
  const { Z, queue, page, hold } = await stopped()
  hold()
  assert.equal(Z.gesture.callback(4), true)
  assert.equal(page.screen, 'extras')
  assert.equal(queue().length, 0)
})

test('oral care: toque curto no Salvar salva e não abre a confirmação', async () => {
  const { Z, queue, saveBtn } = await stopped()
  const btn = saveBtn()
  btn.props.on_CLICK_DOWN()
  assert.equal(timeouts.size, 1)
  btn.props.on_CLICK_UP()
  assert.equal(timeouts.size, 0)
  assert.equal(queue().length, 1)
  assert.ok(!texts(Z).includes('oral.discardAsk'))
})

test('oral care: soltar o dedo depois de segurar Pausar não salva', async () => {
  timers.clear(); timeouts.clear()
  const Z = reset()
  const Q = await import('../utils/queue.js')
  Q.saveDay({ ...fixture(), date: Q.todayStr(), oral: { count: 0, last_at: null, sessions: [] } })
  await load('page/oral-care.js')
  Z.page.onInit(); Z.page.build()
  tap(Z, 'oral.record')
  Z.widgets.find((w) => w.props.text === 'oral.pause').props.on_CLICK_DOWN()
  runTimeouts()
  assert.equal(Z.page.screen, 'extras')
  Z.widgets.find((w) => w.props.text === 'oral.save').props.on_CLICK_UP() // sem DOWN: o dedo é do Pausar
  assert.equal(Z.page.screen, 'extras')
  assert.equal(JSON.parse(Z.storage.getItem('queue', '[]')).filter((x) => x.type === 'oral').length, 0)
})

test('oral care: deslizar com o dedo no Salvar cancela a confirmação', async () => {
  const { Z, queue, page, saveBtn } = await stopped()
  saveBtn().props.on_CLICK_DOWN()
  assert.equal(Z.gesture.callback(4), true)
  runTimeouts()
  assert.equal(queue().length, 1)
  assert.equal(page.screen, 'done')
})

test('oral care: deslizar nos complementos sem marcar salva a escovação', async () => {
  const { Z, queue } = await stopped()
  assert.equal(Z.gesture.callback(4), true)
  assert.equal(queue().length, 1)
  assert.equal(queue()[0].data.kind, 'brushing')
})

test('oral care: onDestroy grava uma vez', async () => {
  const { queue, page, saveBtn } = await stopped({ floss: true })
  saveBtn().props.on_CLICK_DOWN()
  assert.equal(timeouts.size, 1)
  page.onDestroy()
  assert.deepEqual(queue().map((x) => x.data.kind), ['brushing', 'flossing'])
  assert.equal(timeouts.size, 0)
  page.onDestroy()
  assert.equal(queue().length, 2)
})

test('oral care: onDestroy libera gesto e coroa mesmo se a gravação lançar', async () => {
  const { Z, page } = await stopped()
  Z.storage.setItem = () => { throw new Error('storage') }
  page.onDestroy()
  const names = Z.calls.map((c) => c[0])
  assert.ok(names.includes('offGesture') && names.includes('offDigitalCrown'))
})

test('oral care: onDestroy na confirmação grava', async () => {
  const { queue, page, hold } = await stopped()
  hold()
  page.onDestroy()
  assert.deepEqual(queue().map((x) => x.data.kind), ['brushing'])
})

test('oral care: salvar ou descartar uma única vez', async () => {
  const count = (Z, f) => Z.calls.filter(f).length
  const isReplace = (c) => c[0] === 'replace'
  const isDiscard = (c) => c[0] === 'toast' && c[1] === 'oral.discarded'
  const a = await stopped()
  a.page.save()
  const vibes = a.Z.vibrations.length
  a.page.save(); a.page.discard(); a.page.askDiscard(); a.page.onDestroy()
  assert.equal(a.queue().length, 1)
  assert.equal(count(a.Z, isReplace), 1)
  assert.equal(count(a.Z, isDiscard), 0)
  assert.equal(a.Z.vibrations.length, vibes)
  assert.equal(a.page.screen, 'done')
  const b = await stopped()
  b.hold()
  b.page.discard()
  const vibesB = b.Z.vibrations.length
  b.page.save(); b.page.discard(); b.page.onDestroy()
  assert.equal(b.queue().length, 0)
  assert.equal(count(b.Z, isReplace), 1)
  assert.equal(count(b.Z, isDiscard), 1)
  assert.equal(b.Z.vibrations.length, vibesB)
})

test('oral care: confirmação e dica dentro do círculo', async () => {
  const { Z, saveBtn, hold } = await stopped()
  assertRound(Z, 'complementos')
  const hint = Z.widgets.find((w) => w.props.text === 'oral.discardHint')
  const { x, y, w, h } = hint.props
  for (const [px, py] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) assert.ok(inCircle(px, py), `dica fora em (${px}, ${py})`)
  const save = saveBtn().props
  hold()
  assertRound(Z, 'confirmação')
  for (const b of Z.widgets.filter((x) => x.type === 'BUTTON')) {
    assert.ok(b.props.y + b.props.h <= save.y, `"${b.props.text}" invade a área do Salvar`)
  }
})

test('oral care: complementos da gravação usam o mesmo completed_at da escovação', async () => {
  const { Z, queue } = await stopped({ floss: true })
  Z.clock.advance(5000)
  tapSave(Z)
  const [b, f] = queue()
  assert.equal(f.data.completed_at, b.data.completed_at)
})

test('oral care: histórico mostra uma linha por escovação com +N complementos', async () => {
  const { Z } = await hist([brush(), { type: 'flossing', at: '08:00', duration: null, ts: TS, id: 'f1' }, { type: 'mouthwash', at: '08:00', duration: null, ts: TS, id: 'm1' }])
  assert.deepEqual(texts(Z).filter((s) => /· 2:00/.test(s)), ['08:00 · 2:00 +2'])
  assert.equal(texts(Z).filter((s) => s === 'oral.brushing').length, 1)
})

test('oral care: linha do histórico com +N não sobrepõe o rótulo e fica dentro do círculo (pior caso)', async () => {
  const x = (t) => ({ type: 'flossing', at: '23:59', duration: null, ts: TS, id: t })
  const { Z } = await hist([brush({ at: '23:59', duration: 3600 }), x('f1'), { ...x('m1'), type: 'mouthwash' }, { ...x('t1'), type: 'tongue_cleaning' }])
  const label = '23:59 · 60:00 +3'
  const right = Z.widgets.find((w) => w.props.text === label).props
  const left = Z.widgets.find((w) => w.props.text === 'oral.brushing' && w.props.y === right.y).props
  assert.ok(left.x + left.w <= right.x, 'rótulo e horário não podem se sobrepor')
  // texto de 22 px ≈ 12 px por caractere: a caixa da direita precisa comportar o horário inteiro
  assert.ok(right.w >= label.length * 12, `caixa da direita estreita (${right.w})`)
  for (const b of [left, right]) for (const [px, py] of [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]]) assert.ok(inCircle(px, py), `fora do círculo em (${px}, ${py})`)
})

for (const [type, nome] of [['tongue_cleaning', 'Limpeza de língua'], ['mouthwash', 'Enxaguante bucal']]) {
  test(`oral care: linha solta de ${type} comporta o rótulo e fica dentro do círculo`, async () => {
    const { Z } = await hist([{ type, at: '08:00', duration: null, ts: TS, id: 'x1' }])
    const right = Z.widgets.find((w) => w.props.text === '08:00').props
    const left = Z.widgets.find((w) => w.props.y === right.y && w.props !== right && w.props.text !== '08:00').props
    assert.ok(left.w >= nome.length * 12, `rótulo estreito (${left.w}) para "${nome}"`)
    assert.ok(left.x + left.w <= right.x, 'rótulo e horário não podem se sobrepor')
    assert.ok(right.w >= '08:00'.length * 12, `caixa da direita estreita (${right.w})`)
    for (const b of [left, right]) for (const [px, py] of [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]]) assert.ok(inCircle(px, py), `fora do círculo em (${px}, ${py})`)
  })
}

test('oral care: tocar no registro do histórico abre os detalhes da sessão certa', async () => {
  const { Z, page } = await hist([brush({ id: 'a', ts: '2026-10-24T07:00:00.000Z', at: '07:00', duration: 60 }), brush()])
  tapAt(Z, '08:00 · 2:00')
  assert.equal(page.screen, 'detail')
  assert.equal(page.target.id, 'b1')
  assert.ok(texts(Z).includes('08:00 · 2:00') && texts(Z).includes('oral.adjust') && texts(Z).includes('oral.delete'))
})

test('oral care: ligar complemento no registro grava direto com o horário da escovação', async () => {
  const { Z, Q } = await hist([brush()])
  tapAt(Z, '08:00 · 2:00'); tap(Z, 'oral.floss')
  const [it] = queueOf(Z).filter((x) => x.type === 'oral')
  assert.equal(it.data.kind, 'flossing')
  assert.equal(it.data.completed_at, TS)
  assert.ok(texts(Z).includes('✓ oral.floss'))
  assert.equal(Q.loadDay(Q.todayStr()).oral.sessions.length, 2)
})

test('oral care: desligar complemento pede confirmação; Não mantém, Sim exclui e volta aos detalhes', async () => {
  const { Z, page } = await hist([brush(), { type: 'flossing', at: '08:00', duration: null, ts: TS, id: 'f1' }])
  tapAt(Z, '08:00 · 2:00 +1'); tap(Z, '✓ oral.floss')
  assert.equal(page.screen, 'confirm')
  assert.ok(texts(Z).includes('oral.confirmExtra'))
  tap(Z, 'oral.no')
  assert.equal(page.screen, 'detail'); assert.equal(queueOf(Z).length, 0)
  tap(Z, '✓ oral.floss'); tap(Z, 'oral.yes')
  assert.equal(page.screen, 'detail')
  assert.deepEqual(queueOf(Z).map((x) => [x.type, x.data.id]), [['oral_delete', 'f1']])
  assert.ok(Z.calls.some((c) => c[0] === 'toast' && c[1] === 'oral.deleted'))
  assert.ok(texts(Z).includes('oral.floss'))
})

test('oral care: complemento solto abre detalhes só com Excluir', async () => {
  const { Z, page } = await hist([{ type: 'mouthwash', at: '09:00', duration: null, ts: '2026-10-24T09:00:00.000Z', id: 'm1' }])
  tapAt(Z, '09:00')
  assert.equal(page.screen, 'detail')
  assert.ok(texts(Z).includes('oral.delete') && !texts(Z).includes('oral.adjust') && !texts(Z).includes('oral.floss'))
  tap(Z, 'oral.delete'); tap(Z, 'oral.yes')
  assert.equal(page.screen, 'history')
  assert.equal(queueOf(Z)[0].type, 'oral_delete')
})

test('oral care: sessão de outra fonte não mostra Ajustar tempo', async () => {
  const { Z } = await hist([brush({ ext: true })])
  tapAt(Z, '08:00 · 2:00')
  assert.ok(!texts(Z).includes('oral.adjust') && texts(Z).includes('oral.delete'))
})

test('oral care: excluir escovação pede "Excluir escovação?"; Não volta, Sim apaga só a escovação e o complemento aparece solto no histórico', async () => {
  const { Z, page } = await hist([brush(), { type: 'flossing', at: '08:00', duration: null, ts: TS, id: 'f1' }])
  tapAt(Z, '08:00 · 2:00 +1'); tap(Z, 'oral.delete')
  assert.ok(texts(Z).includes('oral.confirmBrushing'))
  tap(Z, 'oral.no')
  assert.equal(page.screen, 'detail')
  tap(Z, 'oral.delete'); tap(Z, 'oral.yes')
  assert.equal(page.screen, 'history')
  assert.deepEqual(queueOf(Z).map((x) => [x.type, x.data.id]), [['oral_delete', 'b1']])
  assert.ok(texts(Z).includes('oral.floss') && !texts(Z).includes('oral.brushing'))
})

test('oral care: coroa soma e subtrai 1 s, uma vez por evento, presa em 1..3600', async () => {
  const { Z, page } = await hist([brush({ duration: 2 })])
  tapAt(Z, '08:00 · 0:02'); tap(Z, 'oral.adjust')
  const crown = (d) => Z.crown.callback(0, d)
  crown(1); crown(1); assert.equal(page.adj, 3)
  runTimeouts(); crown(-1); runTimeouts(); crown(-1); runTimeouts(); crown(-1); runTimeouts(); crown(-1)
  assert.equal(page.adj, 1)
  assert.ok(texts(Z).includes('0:01'))
  page.adj = 3600; runTimeouts(); crown(1); assert.equal(page.adj, 3600)
  runTimeouts(); crown(0); assert.equal(page.adj, 3600); assert.ok(!page.crownLock) // giro 0 não age nem arma a trava
  page.adj = 100; page.screen = 'detail'; crown(1); assert.equal(page.adj, 100) // fora do ajuste não age
})

test('oral care: Ajustar prende a duração do registro em 1..3600 (null e 5000)', async () => {
  for (const [duration, esperado] of [[null, 1], [5000, 3600]]) {
    const { Z, page } = await hist([brush({ duration })])
    tapAt(Z, Z.widgets.map((w) => w.props.text).find((x) => /^08:00/.test(x || '')))
    tap(Z, 'oral.adjust')
    assert.equal(page.adj, esperado)
  }
})

test('oral care: Escolher navega (replace) para page/oral-picker com todo o contexto e sem criar picker', async () => {
  const { Z, page, Q } = await hist([brush({ duration: 125 })])
  tapAt(Z, '08:00 · 2:05'); tap(Z, 'oral.adjust'); Z.crown.callback(0, 1); runTimeouts()
  tap(Z, 'oral.pick')
  const r = Z.calls.filter((c) => c[0] === 'replace').at(-1)[1]
  assert.equal(r.url, 'page/oral-picker')
  assert.deepEqual(JSON.parse(r.params), { date: Q.todayStr(), target: brush({ duration: 125 }), adj: 126 })
  assert.ok(!Z.widgets.some((w) => w.type === 'WIDGET_PICKER'))
})

test('oral care: volta do seletor abre o ajuste do mesmo registro com os segundos escolhidos', async () => {
  const { Z, Q } = await hist([brush({ duration: 125 })])
  const back = { date: Q.todayStr(), target: brush({ duration: 125 }), seconds: 450 }
  Z.page.onInit(JSON.stringify(back)); Z.page.build()
  assert.equal(Z.page.screen, 'adjust'); assert.equal(Z.page.adj, 450); assert.ok(texts(Z).includes('7:30'))
  tap(Z, 'oral.save')
  assert.deepEqual(queueOf(Z).map((x) => [x.data.id, x.data.duration_seconds]), [['b1', 450]])
  Z.page.onInit(JSON.stringify({ ...back, seconds: 99999 })); assert.equal(Z.page.adj, 3600)
  Z.page.onInit('{}'); assert.equal(Z.page.screen, 'menu')
  Z.page.onInit({ ...back, date: '2020-01-01' }); assert.equal(Q.selectedDate(), '2020-01-01') // data do contexto vira o dia selecionado
  // sem target (ou JSON quebrado/undefined) nunca abre o ajuste com target nulo
  Z.page.onInit(JSON.stringify({ seconds: 450 })); assert.equal(Z.page.screen, 'menu'); assert.equal(Z.page.target, null)
  Z.page.onInit('{'); assert.equal(Z.page.screen, 'menu')
  Z.page.onInit(undefined); assert.equal(Z.page.screen, 'menu')
})

test('oral care: volta do seletor valida a data e não fixa hoje como seleção', async () => {
  const { Z, Q } = await hist([brush()])
  const back = { date: Q.todayStr(), target: brush(), seconds: 450 }
  Q.setSel('2020-01-01')
  Z.page.onInit(JSON.stringify({ ...back, date: 'xx' })); assert.equal(Q.selectedDate(), '2020-01-01')
  Z.page.onInit(JSON.stringify(back)); assert.equal(Q.selectedDate(), Q.todayStr())
  assert.equal(Q.getSel(), null)
  assert.equal(Z.page.screen, 'adjust')
})

test('oral care: volta do seletor com registro inexistente abre o histórico; Escolher só sai uma vez', async () => {
  const { Z, Q } = await hist([brush()])
  Z.page.onInit(JSON.stringify({ date: Q.todayStr(), target: brush({ id: 'zz', ts: '2020-01-01T00:00:00.000Z' }), seconds: 450 }))
  Z.page.build(); assert.equal(Z.page.screen, 'history')
  const b = await hist([brush()])
  tapAt(b.Z, '08:00 · 2:00'); tap(b.Z, 'oral.adjust')
  tap(b.Z, 'oral.pick'); tap(b.Z, 'oral.pick')
  assert.equal(b.Z.calls.filter((c) => c[0] === 'replace').length, 1)
})

test('oral care: salvar ajuste grava a duração e volta aos detalhes', async () => {
  const { Z, page, Q } = await hist([brush()])
  tapAt(Z, '08:00 · 2:00'); tap(Z, 'oral.adjust')
  page.adj = 200; page.render()
  tap(Z, 'oral.save')
  assert.equal(page.screen, 'detail')
  assert.deepEqual(queueOf(Z).map((x) => [x.type, x.data.id, x.data.duration_seconds]), [['oral_edit', 'b1', 200]])
  assert.equal(Q.loadDay(Q.todayStr()).oral.sessions[0].duration, 200)
})

test('oral care: deslize à direita volta uma tela em detalhes, confirmação e ajuste sem salvar', async () => {
  const { Z, page } = await hist([brush()])
  const swipe = () => Z.gesture.callback(4)
  tapAt(Z, '08:00 · 2:00'); tap(Z, 'oral.adjust')
  assert.equal(swipe(), true); assert.equal(page.screen, 'detail')
  tap(Z, 'oral.delete'); assert.equal(page.screen, 'confirm')
  assert.equal(swipe(), true); assert.equal(page.screen, 'detail')
  assert.equal(swipe(), true); assert.equal(page.screen, 'history')
  assert.equal(queueOf(Z).length, 0)
})

test('oral care: registro sem id nem fila mostra só informações', async () => {
  const { Z, page } = await hist([{ type: 'brushing', at: '08:00', duration: 120 }])
  tapAt(Z, '08:00 · 2:00')
  assert.ok(texts(Z).includes('oral.syncToEdit') && !texts(Z).includes('oral.delete'))
  // com ts mas já sincronizado e sem id: a ação falha com aviso
  page.target = { type: 'brushing', ts: TS, at: '08:00' }
  page.confirm = { session: { type: 'brushing', ts: 'x', at: '08:00' }, back: 'history' }
  page.doDelete()
  assert.ok(Z.calls.some((c) => c[0] === 'toast' && c[1] === 'oral.syncToEdit'))
  page.adj = 5; page.saveAdjust(); page.toggleSaved({ ts: TS }, 'flossing')
  assert.equal(Z.calls.filter((c) => c[0] === 'toast' && c[1] === 'oral.syncToEdit').length, 2)
})

test('oral care: telas novas dentro do círculo 480', async () => {
  const { Z, page } = await hist([brush(), { type: 'flossing', at: '08:00', duration: null, ts: TS, id: 'f1' }])
  tapAt(Z, '08:00 · 2:00 +1'); assertRound(Z, 'detail')
  tap(Z, 'oral.delete'); assertRound(Z, 'confirm'); tap(Z, 'oral.no')
  tap(Z, 'oral.adjust'); assertRound(Z, 'adjust')
  page.screen = 'detail'; page.target = { type: 'brushing', ts: 'nada', at: '99' }; page.render() // sessão sumiu
  assert.equal(page.screen, 'history')
})

test('oral care: onDestroy chama offDigitalCrown', async () => {
  const { Z, page } = await hist([brush()])
  assert.ok(Z.calls.some((c) => c[0] === 'onDigitalCrown'))
  tapAt(Z, '08:00 · 2:00'); tap(Z, 'oral.adjust'); Z.crown.callback(0, 1)
  assert.equal(timeouts.size, 1)
  page.onDestroy()
  assert.ok(Z.calls.some((c) => c[0] === 'offDigitalCrown'))
  assert.equal(timeouts.size, 0)
})
