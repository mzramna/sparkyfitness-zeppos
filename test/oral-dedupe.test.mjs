import { test } from 'node:test'
import assert from 'node:assert/strict'
import { alreadyOnServer } from '../utils/oral-dedupe.js'

const sum = (...sessions) => ({ sessions })

test('alreadyOnServer: acha sessão de mesmo care_type e mesmo instante em ms, mesmo com ISO formatado diferente', () => {
  const entry = { kind: 'flossing', completed_at: '2026-10-24T07:30:00.000Z' }
  assert.equal(alreadyOnServer(sum({ care_type: 'flossing', end_time: '2026-10-24T07:30:00.000000+00:00' }), entry), true)
  assert.equal(alreadyOnServer(sum({ care_type: 'brushing', end_time: '2026-10-24T07:30:00Z' }), { completed_at: '2026-10-24T07:30:00.000Z' }), true) // kind padrão
  assert.equal(alreadyOnServer(sum({ end_time: '2026-10-24T04:30:00-03:00' }), { kind: 'brushing', completed_at: '2026-10-24T07:30:00Z' }), true) // care_type ausente = brushing
})

test('alreadyOnServer: outro tipo, outro instante ou day-summary vazio não contam', () => {
  const entry = { kind: 'brushing', completed_at: '2026-10-24T07:30:00.000Z' }
  assert.equal(alreadyOnServer(sum({ care_type: 'flossing', end_time: entry.completed_at }), entry), false)
  assert.equal(alreadyOnServer(sum({ care_type: 'brushing', end_time: '2026-10-24T07:31:00.000Z' }), entry), false)
  assert.equal(alreadyOnServer(sum({ care_type: 'brushing' }), entry), false)
  for (const s of [sum(), {}, null, undefined]) assert.equal(alreadyOnServer(s, entry), false)
  for (const e of [{ kind: 'brushing' }, { completed_at: 'lixo' }, null, undefined]) assert.equal(alreadyOnServer(sum({ care_type: 'brushing', end_time: 'x' }), e), false)
})
