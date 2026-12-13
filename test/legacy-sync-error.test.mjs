// Issue #70: no legacy (API 1.0), um sync que falha no meio devolve em `synced` o que o servidor já gravou,
// como o moderno (CONTRACT.md), para o relógio tirar esses itens da fila e não reenviá-los.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { load, reset } from './helpers.mjs'
import { routes, sendRoutes, DAY } from './fixtures/full-routes.mjs'

globalThis.DeviceRuntimeCore = { HmLogger: { getLogger: () => ({ log() {} }) } }
globalThis.messaging = undefined // side sem peerSocket: listen() só resolve o handshake

const { MessageBuilder } = await load('legacy/shared/message.js')
let handler
const on = MessageBuilder.prototype.on
MessageBuilder.prototype.on = function (ev, fn) { if (ev === 'request') handler = fn; return on.call(this, ev, fn) }
MessageBuilder.prototype.buf2Json = (b) => b

async function side(extraRoutes) {
  const Z = reset({ routes: { ...routes(), ...sendRoutes(), ...extraRoutes } })
  globalThis.settings = { settingsStorage: { getItem: (k) => ({ server: 'https://sf.test', apiKey: 'k' })[k] } }
  await load('legacy/app-side/index.js')
  Z.side.onInit()
  const ask = async (payload) => { let out; await handler({ request: { payload }, response: (r) => { out = r.data } }); return out }
  return { Z, ask }
}

const water = (id) => ({ id, type: 'water', data: { change: 1, container_id: 'c' }, date: DAY })
const symptom = (id) => ({ id, type: 'symptom', data: { symptom_id: 'sy1', name: 'x' }, date: DAY })
const posts = (Z, path) => Z.fetched.filter((f) => f.method === 'POST' && f.url.endsWith(path)).length

test('legacy sync: HTTP 500 no meio devolve em synced o que já foi gravado (e não o que falhou nem o resto)', async () => {
  const { Z, ask } = await side({ '/api/v2/symptoms/entries': { status: 500, body: JSON.stringify({ message: 'boom' }) } })
  const r = await ask({ method: 'sync', params: { entries: [water('a'), water('b'), symptom('c'), water('d')] } })
  assert.deepEqual(r.synced, ['a', 'b'])
  assert.equal(r.error, 'POST /api/v2/symptoms/entries: HTTP 500 - boom')
  assert.deepEqual(r.config, { server: 'https://sf.test', apiKey: 'k', sensorMode: 'health-connect' })
  assert.equal(r.today, undefined)
  assert.equal(posts(Z, '/api/v2/measurements/water-intake'), 2, 'o sync para no erro: d não é enviado')
})

test('legacy sync: saúde descartada antes da falha também sai da fila', async () => {
  const { ask } = await side({ '/api/v2/symptoms/entries': { status: 500, body: '' } })
  const health = { id: 'h', type: 'health', data: { type: 'steps', value: 1 }, date: DAY }
  const r = await ask({ method: 'sync', params: { entries: [health, symptom('c')] } })
  assert.deepEqual(r.synced, ['h'])
  assert.match(r.error, /HTTP 500/)
})

test('legacy sync: falha ao buscar o dia depois de tudo enviado devolve todos os ids', async () => {
  const { Z, ask } = await side({ [`/api/daily-summary?date=${DAY}`]: { status: 503, body: '' } })
  const r = await ask({ method: 'sync', params: { entries: [water('a'), symptom('b')] } })
  assert.deepEqual(r.synced, ['a', 'b'])
  assert.match(r.error, /daily-summary.*HTTP 503/)
  assert.equal(posts(Z, '/api/v2/symptoms/entries'), 1)
})

test('legacy sync: erro antes de qualquer envio devolve synced vazio', async () => {
  const { ask } = await side({ '/api/v2/measurements/water-intake': { status: 500, body: '' } })
  const r = await ask({ method: 'sync', params: { entries: [water('a')] } })
  assert.deepEqual(r.synced, [])
  assert.match(r.error, /HTTP 500/)
})

test('legacy sync: depois de uma falha, o próximo sync só reenvia o que não foi gravado', async () => {
  const fail = { status: 500, body: '' }
  const { Z, ask } = await side({ '/api/v2/symptoms/entries': fail })
  let queue = [water('a'), water('b'), symptom('c')]
  const sync = async () => {
    const r = await ask({ method: 'sync', params: { entries: queue } })
    queue = queue.filter((e) => !(r.synced || []).includes(e.id)) // o que legacy/page/index.js faz com remove(synced)
    return r
  }
  await sync()
  assert.deepEqual(queue.map((e) => e.id), ['c'])
  Z.routes['/api/v2/symptoms/entries'] = {}
  const r = await sync()
  assert.equal(r.error, undefined)
  assert.deepEqual(queue, [])
  assert.equal(posts(Z, '/api/v2/measurements/water-intake'), 2, 'águas enviadas uma vez só')
})
