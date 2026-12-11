import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ORAL_GOAL_DEFAULT, ORAL_GOAL_MIN, ORAL_GOAL_MAX, clampOralGoal, clampOralSeconds } from '../utils/oral-goal.js'

test('clampOralGoal: padrão 2, faixa 0..3 (0 = desligada), lixo vira padrão', () => {
  assert.deepEqual([ORAL_GOAL_DEFAULT, ORAL_GOAL_MIN, ORAL_GOAL_MAX], [2, 0, 3])
  for (const v of [undefined, null, '', ' ', '\t', [], -1, 4, 999, 'abc', NaN]) assert.equal(clampOralGoal(v), 2, String(v))
  for (const v of [0, 1, 2, 3, '0', '3']) assert.equal(clampOralGoal(v), Number(v))
  assert.equal(clampOralGoal(1.4), 1)
})

test('clampOralSeconds: duração da sessão presa em 1..3600, arredonda, lixo vira 1', () => {
  for (const [v, r] of [[0, 1], [-5, 1], [NaN, 1], [undefined, 1], [null, 1], ['12.6', 13], [12.4, 12], [3600, 3600], [99999, 3600], [120, 120]]) assert.equal(clampOralSeconds(v), r, String(v))
})
