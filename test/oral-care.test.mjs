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
  for (const w of Z.widgets.filter((x) => x.type === 'BUTTON' || x.type === 'FILL_RECT')) {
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
  assert.notEqual(page.screen, 'confirm')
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
