import { test } from 'node:test'
import assert from 'node:assert/strict'
import { load, reset } from './helpers.mjs'

test('onCreate normal limpa a seleção e não grava bootError', async () => {
  const Z = reset()
  const Q = await import('../utils/queue.js')
  await load('app.js')
  Z.app.globalData = {}
  Q.setSel('2026-01-01')
  Z.app.onCreate()
  assert.equal(Z.app.globalData.bootError, undefined)
  assert.equal(Q.getSel(), null)
})

test('onCreate que lança no storage não derruba o App e grava bootError', async () => {
  const Z = reset()
  await load('app.js')
  Z.app.globalData = {}
  Z.storage.setItem = () => { throw new Error('storage quebrado') }
  assert.doesNotThrow(() => Z.app.onCreate())
  assert.equal(Z.app.globalData.bootError, 'storage quebrado')
})

// O fake de BaseApp (hooks.mjs) lança no lugar dos mixins do zml (BLE connect), que rodam antes do onCreate do usuário.
// O BLE real NÃO é coberto pelo fake.
test('mixin do zml lançando grava bootError e ainda limpa a seleção', async () => {
  const Z = reset()
  const Q = await import('../utils/queue.js')
  await load('app.js')
  Z.app.globalData = {}
  Z.mixinThrows = 'ble quebrou'
  Q.setSel('2026-01-01')
  assert.doesNotThrow(() => Z.app.onCreate())
  assert.equal(Z.app.globalData.bootError, 'ble quebrou')
  assert.equal(Q.getSel(), null)
})

// Integração app -> widget: o que o app.js grava é o que o widget lê via getApp()._options.globalData.
// Que `_options === o objeto passado a App()` no runtime real é NÃO verificado (inferido do zml-page).
test('bootError gravado pelo app.js aparece no widget', async () => {
  const Z = reset()
  const Q = await import('../utils/queue.js')
  Q.saveDay(JSON.parse((await import('node:fs')).readFileSync(new URL('./fixtures/day.json', import.meta.url))))
  await load('app.js')
  Z.app.globalData = {}
  Z.storage.setItem = (k, v) => { if (k === 'sel') throw new Error('storage quebrado'); Z.storage._map.set(k, v) }
  Z.app.onCreate()
  globalThis.getApp = () => ({ _options: Z.app })
  try {
    await load('secondary-widget/index.js')
    Z.widget.build()
    const t = Z.widgets.map((w) => w.props.text)
    assert.ok(t.includes('app: storage quebrado'), t.join(' | '))
    assert.ok(t.includes('800'), 'resumo continua na tela')
  } finally { delete globalThis.getApp }
})
