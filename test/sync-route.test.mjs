import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SYNC_ROUTES, SYNC_ROUTE_DEFAULT, clampSyncRoute, routeOrder, runSync } from '../utils/sync-route.js'

test('clampSyncRoute: 4 valores, padrão celular primeiro', () => {
  assert.equal(SYNC_ROUTE_DEFAULT, 'phone-first')
  for (const v of SYNC_ROUTES) assert.equal(clampSyncRoute(v), v)
  for (const v of [undefined, null, '', 'wifi', 1, {}]) assert.equal(clampSyncRoute(v), 'phone-first', String(v))
})

test('routeOrder: ordem de cada modo e cópia nova', () => {
  assert.deepEqual(routeOrder('phone-first'), ['phone', 'wifi'])
  assert.deepEqual(routeOrder('wifi-first'), ['wifi', 'phone'])
  assert.deepEqual(routeOrder('phone-only'), ['phone'])
  assert.deepEqual(routeOrder('wifi-only'), ['wifi'])
  assert.deepEqual(routeOrder('x'), ['phone', 'wifi'])
  routeOrder('phone-first').pop()
  assert.deepEqual(routeOrder('phone-first'), ['phone', 'wifi'])
})

const att = (log, name, out) => async () => { log.push(name); return out }

test('runSync: a primeira rota que responde encerra, mesmo com erro', async () => {
  const log = []
  const r = await runSync(['phone', 'wifi'], { phone: att(log, 'p', { res: { error: 'x' }, fallback: false }), wifi: att(log, 'w', {}) })
  assert.deepEqual(log, ['p'])
  assert.deepEqual(r, { res: { error: 'x' }, route: 'phone', unavailable: [] })
})

test('runSync: rota indisponível passa para a próxima e avisa o que já foi confirmado', async () => {
  const log = []
  const seen = []
  const r = await runSync(['phone', 'wifi'], {
    phone: att(log, 'p', { res: { synced: ['a'] }, fallback: true }),
    wifi: att(log, 'w', { res: { synced: ['b'] }, fallback: false })
  }, (res) => seen.push(res))
  assert.deepEqual(log, ['p', 'w'])
  assert.deepEqual(seen, [{ synced: ['a'] }])
  assert.deepEqual(r, { res: { synced: ['b'] }, route: 'wifi', unavailable: ['phone'] })
})

test('runSync: as duas indisponíveis devolvem a última; a última não chama onFallback', async () => {
  let n = 0
  const r = await runSync(['wifi', 'phone'], {
    wifi: async () => ({ res: { w: 1 }, fallback: true }),
    phone: async () => ({ res: { p: 1 }, fallback: true })
  }, () => { n++ })
  assert.equal(n, 1)
  assert.deepEqual(r, { res: { p: 1 }, route: 'phone', unavailable: ['wifi', 'phone'] })
  const one = await runSync(['phone'], { phone: async () => ({ res: { p: 1 }, fallback: true }) })
  assert.deepEqual(one, { res: { p: 1 }, route: 'phone', unavailable: ['phone'] })
})
