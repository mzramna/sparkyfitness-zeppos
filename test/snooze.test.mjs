import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SNOOZE_DEFAULT, SNOOZE_MIN, SNOOZE_MAX, clampSnooze } from '../utils/snooze.js'

// Regra única do tempo de adiamento (utils/snooze.js), usada pelo app-side e pelo relógio.
test('clampSnooze: padrão 10 e faixa 1..60 num único lugar', () => {
  assert.deepEqual([SNOOZE_DEFAULT, SNOOZE_MIN, SNOOZE_MAX], [10, 1, 60])
  for (const v of [undefined, null, '', 0, -1, 61, 999, 'abc', NaN]) {
    assert.equal(clampSnooze(v), SNOOZE_DEFAULT, String(v))
  }
  assert.equal(clampSnooze(1), 1)
  assert.equal(clampSnooze(60), 60)
  assert.equal(clampSnooze('30'), 30)
  assert.equal(clampSnooze(7.4), 7) // inteiro mais próximo dentro da faixa
})
