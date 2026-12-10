import { test } from 'node:test'
import assert from 'node:assert/strict'
import { load, reset } from './helpers.mjs'

test('onCreate normal limpa a seleção e não grava bootError', async () => {
  const Z = reset()
  await load('app.js')
  Z.app.globalData = {}
  Z.app.onCreate()
  assert.equal(Z.app.globalData.bootError, undefined)
})

test('onCreate que lança não derruba o App e grava bootError', async () => {
  const Z = reset()
  await load('app.js')
  Z.app.globalData = {}
  Z.storage.removeItem = () => { throw new Error('storage quebrado') }
  Z.storage.setItem = () => { throw new Error('storage quebrado') }
  assert.doesNotThrow(() => Z.app.onCreate())
  assert.equal(Z.app.globalData.bootError, 'storage quebrado')
})
