import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { reset, load } from './helpers.mjs'

const Z = reset({ settings: { server: 'https://sf.test', apiKey: 'K' } })
await load('app-side/index.js')

test('app-side define onSettingsChange e ele nunca lança', () => {
  assert.equal(typeof Z.side.onSettingsChange, 'function')
  for (const ev of [{ key: 'syncRoute', newValue: 'wifi-first', oldValue: 'phone-first' }, {}, undefined, null]) {
    assert.doesNotThrow(() => Z.side.onSettingsChange(ev))
  }
})

// O hooks.mjs troca @zeppos/zml/base-side por um passa-tudo; aqui roda o onInit REAL do arquivo que o
// package.json do ZML exporta como ./base-side (é o que o celular executa). O ZML lê messaging/Logger já no
// import, então os globais mínimos do side service entram antes (cada arquivo de teste roda em processo próprio).
const launchArgs = { key: 'syncRoute' }
const listeners = []
Object.assign(globalThis, {
  transferFile: undefined,
  getApp: () => ({ port2: 0 }),
  sideService: { appInfo: { app: { appName: 'sf' } }, launchReasons: { settingsChanged: true }, launchArgs },
  settings: { settingsStorage: { addListener: (_, fn) => listeners.push(fn), removeListener() {} } },
  Logger: { getLogger: () => ({ log() {}, error() {}, debug() {} }) },
  messaging: { peerSocket: { addListener() {}, removeListener() {} } },
})
const ZML = new URL('../node_modules/@zeppos/zml/', import.meta.url)
const entry = JSON.parse(readFileSync(new URL('package.json', ZML), 'utf8')).exports['./base-side']
const { BaseSideService } = await import(new URL(entry, ZML).href)

test('onInit real do ZML com launch settingsChanged não lança e entrega launchArgs ao handler', () => {
  assert.doesNotThrow(() => BaseSideService({ ...Z.side }).onInit())
  assert.equal(listeners.length, 1) // também ouve mudanças com o side service já rodando
  // Contrato: o ZML ainda chama o handler no launch com sideService.launchArgs.
  let got
  BaseSideService({ onSettingsChange: (e) => { got = e } }).onInit()
  assert.equal(got, launchArgs)
  // Sem o handler, o mesmo onInit reproduz o erro do issue #59.
  assert.throws(() => BaseSideService({ onRequest() {} }).onInit(), { name: 'TypeError', message: /_onSettingsChange is not a function/ })
})
