import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reset, load } from './helpers.mjs'

test('onCreate limpa a data selecionada: toda abertura começa em hoje', async () => {
  const Z = reset({ now: new Date(2026, 9, 24, 10, 0) })
  const q = await load('utils/queue.js')
  q.setSel('2026-10-20')
  await load('app.js')
  Z.app.onCreate()
  assert.equal(q.getSel(), null)
  assert.equal(q.selectedDate(), '2026-10-24')
})

test('onCreate sem seleção anterior continua em hoje', async () => {
  const Z = reset({ now: new Date(2026, 9, 24, 10, 0) })
  await load('app.js')
  Z.app.onCreate()
  assert.equal(Z.storage.getItem('sel'), 'null')
})
