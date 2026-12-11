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

// Contrato com o ZML real: o hooks.mjs troca o BaseSideService por um passa-tudo, então só o texto da lib avisa se mudar.
test('ZML real ainda chama onSettingsChange no onInit quando o launch é settingsChanged', () => {
  const src = readFileSync(new URL('../node_modules/@zeppos/zml/dist/base/base-side.js', import.meta.url), 'utf8')
  assert.match(src, /this\.onSettingsChange\?\.bind\(this\)/)
  assert.match(src, /launchReasons\.settingsChanged&&this\._onSettingsChange\(/)
})

// Fake mínimo do trecho de onInit do ZML (não é o ZML): reproduz o TypeError do issue #59.
const zmlOnInit = (svc, settingsChanged) => {
  svc._onSettingsChange = svc.onSettingsChange?.bind(svc)
  if (settingsChanged) svc._onSettingsChange({})
}
test('fake do onInit do ZML: sem onSettingsChange lança TypeError, com ele não', () => {
  assert.throws(() => zmlOnInit({}, true), TypeError)
  assert.doesNotThrow(() => zmlOnInit({ ...Z.side }, true))
})
