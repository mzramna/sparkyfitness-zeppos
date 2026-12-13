import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reset } from './helpers.mjs'
import * as modern from '../utils/sync-lock.js'
import * as legacy from '../legacy/utils/sync-lock.js'

const pending = () => { let done; const p = new Promise((r) => { done = r }); return { p, done } }

for (const [name, L] of [['modern', modern], ['legacy', legacy]]) {
  test(`${name}: withSyncLock segura o 2º sync, libera no fim e só a própria trava`, async () => {
    const Z = reset()
    const G = {}
    let busy = 0
    const a = pending()
    const first = L.withSyncLock(() => a.p, () => { busy++ }, G)
    assert.equal(await L.withSyncLock(() => 'x', () => 'ocupado', G), 'ocupado')
    // Passado o prazo de segurança, um novo sync assume; o fim do antigo não solta a trava do novo.
    Z.clock.advance(L.SYNC_LOCK_MS)
    const b = pending()
    const second = L.withSyncLock(() => b.p, () => { busy++ }, G)
    a.done('a'); assert.equal(await first, 'a')
    await L.withSyncLock(() => 'y', () => { busy++ }, G)
    assert.equal(busy, 1, 'o sync novo ainda segura')
    b.done('b'); assert.equal(await second, 'b')
    assert.equal(G.syncingAt, 0)
    assert.equal(await L.withSyncLock(() => 'z', () => 'ocupado', G), 'z')
  })

  test(`${name}: withSyncLock usa o globalData do app e, sem app, um estado local`, async () => {
    reset()
    const globalData = {}
    globalThis.getApp = () => ({ _options: { globalData } })
    try {
      const a = pending()
      const run = L.withSyncLock(() => a.p, () => {})
      assert.ok(globalData.syncingAt > 0)
      a.done(); await run
      globalThis.getApp = () => ({ _options: {} }) // app sem globalData
      assert.equal(await L.withSyncLock(() => 1, () => 0), 1)
    } finally { delete globalThis.getApp }
    assert.equal(await L.withSyncLock(() => 2, () => 0), 2) // sem getApp (teste/widget)
  })
}
