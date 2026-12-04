import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { load, reset, tap } from './helpers.mjs'

const fixture = () => JSON.parse(readFileSync(new URL('./fixtures/day.json', import.meta.url)))
const texts = (Z) => Z.widgets.map((w) => w.props.text).filter(Boolean)

// Timers falsos: o timer de escovação usa setInterval.
const timers = new Map()
let nextTimer = 1
globalThis.setInterval = (fn, ms) => { const id = nextTimer++; timers.set(id, { fn, ms }); return id }
globalThis.clearInterval = (id) => { timers.delete(id) }

test('oral care: outro dia mostra o registro dele e não deixa escovar', async () => {
  timers.clear()
  const Z = reset()
  const Q = await import('../utils/queue.js')
  const today = Q.todayStr()
  const yesterday = Q.shiftDate(today, -1)
  Q.saveDay({ ...fixture(), date: yesterday, oral: { count: 3, last_at: '08:15' } })
  Q.setSel(yesterday)
  await load('page/oral-care.js')
  const page = Z.page
  page.onInit(); page.build()
  assert.ok(texts(Z).includes('oral.count: 3 · 08:15'))
  assert.ok(texts(Z).includes('oral.onlyToday'))
  assert.ok(!texts(Z).includes('oral.start'))
  assert.equal(timers.size, 0)
})

// Última carga do arquivo: é a instância que a cobertura mede, então cobre o timer inteiro.
test('oral care: conta do dia, inicia, conta o tempo, conclui e enfileira; fechar antes descarta', async () => {
  timers.clear()
  const Z = reset()
  const Q = await import('../utils/queue.js')
  const today = Q.todayStr()
  const D = { ...fixture(), date: today, oral: { count: 2, last_at: '07:30' } }
  Q.saveDay(D)
  await load('page/oral-care.js')
  const page = Z.page
  page.onInit()
  const realNow = Date.now
  const now = Date.parse('2026-12-03T10:00:00Z')
  Date.now = () => now
  try {
    page.build()
    assert.ok(texts(Z).includes('oral.title'))
    assert.ok(texts(Z).includes('oral.count: 2 · 07:30'))
    // iniciar e fechar sem concluir: nada vai para a fila
    tap(Z, 'oral.start')
    assert.equal(timers.size, 1)
    page.onDestroy()
    assert.equal(timers.size, 0)
    assert.equal(JSON.parse(Z.storage.getItem('queue', '[]')).length, 0)
    // escovação anterior sem horário conhecido: mostra só a contagem
    Q.saveDay({ ...D, oral: { count: 1 } })
    page.onInit() // como um replace(): a sessão de antes não continua
    page.build()
    assert.ok(texts(Z).includes('oral.count: 1'))
    // concluir atualiza a contagem do dia e o horário local do relógio
    tap(Z, 'oral.start')
    assert.equal(page.btn.props.text, 'oral.done')
    assert.equal(timers.size, 1)
    Date.now = () => now + 65_000
    const [tm] = timers.values()
    tm.fn()
    assert.ok(texts(Z).includes('1:05'))
    tap(Z, 'oral.done')
    assert.equal(timers.size, 0)
    const e = JSON.parse(Z.storage.getItem('queue')).filter((x) => x.type === 'oral').pop()
    assert.deepEqual([e.type, e.data.kind, e.data.duration_seconds], ['oral', 'brushing', 65])
    assert.match(e.data.completed_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
    assert.equal(e.date, today)
    assert.deepEqual(Z.calls.find((c) => c[0] === 'replace')[1], { url: 'page/index' })
    const stored = Q.loadDay(today)
    assert.equal(stored.oral.count, 2)
    const d = new Date(e.data.completed_at)
    assert.equal(stored.oral.last_at,
      `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)
    // dia sem cache: a contagem cai no texto de vazio
    Z.storage.setItem('days', '{}')
    page.onInit()
    page.build()
    assert.ok(texts(Z).includes('oral.none'))
  } finally {
    Date.now = realNow
  }
})
