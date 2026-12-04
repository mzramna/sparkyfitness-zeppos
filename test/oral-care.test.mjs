import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { load, reset, tap } from './helpers.mjs'

const fixture = () => JSON.parse(readFileSync(new URL('./fixtures/today.json', import.meta.url)))
const texts = (Z) => Z.widgets.map((w) => w.props.text).filter(Boolean)

// Timers falsos: o timer de escovação usa setInterval.
const timers = new Map()
let nextTimer = 1
globalThis.setInterval = (fn, ms) => { const id = nextTimer++; timers.set(id, { fn, ms }); return id }
globalThis.clearInterval = (id) => { timers.delete(id) }

test('oral care: inicia, conta o tempo, conclui e enfileira', async () => {
  timers.clear()
  const Z = reset()
  await load('page/oral-care.js')
  const page = Z.page
  page.onInit()
  const realNow = Date.now
  const now = Date.parse('2026-12-03T10:00:00Z')
  Date.now = () => now
  try {
    page.build()
    assert.ok(texts(Z).includes('oral.title'))
    assert.ok(texts(Z).includes('oral.none'))
    tap(Z, 'oral.start')
    assert.equal(page.btn.props.text, 'oral.done')
    assert.equal(timers.size, 1)
    Date.now = () => now + 65_000
    const [tm] = timers.values()
    tm.fn()
    assert.ok(texts(Z).includes('1:05'))
    tap(Z, 'oral.done')
    assert.equal(timers.size, 0)
    const e = JSON.parse(Z.storage.getItem('queue'))[0]
    assert.deepEqual([e.type, e.data.kind, e.data.duration_seconds], ['oral', 'brushing', 65])
    assert.match(e.data.completed_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
    assert.deepEqual(Z.calls.find((c) => c[0] === 'replace')[1], { url: 'page/index' })
  } finally {
    Date.now = realNow
  }
})

test('oral care: conta do dia no cabeçalho e fechar sem concluir não enfileira', async () => {
  timers.clear()
  const T = fixture(); T.oral = { count: 2, last_at: '07:30' }
  const Z = reset(); Z.storage.setItem('today', JSON.stringify(T))
  await load('page/oral-care.js')
  const page = Z.page
  page.onInit(); page.build()
  assert.ok(texts(Z).includes('oral.count: 2 · 07:30'))
  tap(Z, 'oral.start')
  page.onDestroy()
  assert.equal(timers.size, 0)
  assert.equal(JSON.parse(Z.storage.getItem('queue', '[]')).length, 0)
  // escovação anterior sem horário conhecido: mostra só a contagem
  Z.storage.setItem('today', JSON.stringify({ ...T, oral: { count: 1 } }))
  page.build()
  assert.ok(texts(Z).includes('oral.count: 1'))
  // concluir com cache presente atualiza a contagem e o horário local do relógio
  tap(Z, 'oral.start')
  tap(Z, 'oral.done')
  const stored = JSON.parse(Z.storage.getItem('today'))
  assert.equal(stored.oral.count, 2)
  const oral = JSON.parse(Z.storage.getItem('queue')).filter((e) => e.type === 'oral').pop()
  const d = new Date(oral.data.completed_at)
  assert.equal(stored.oral.last_at,
    `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)
})
