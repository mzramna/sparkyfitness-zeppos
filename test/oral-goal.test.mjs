import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ORAL_GOAL_DEFAULT, ORAL_GOAL_MIN, ORAL_GOAL_MAX, clampOralGoal } from '../utils/oral-goal.js'

test('clampOralGoal: padrão 2, faixa 0..3 (0 = desligada), lixo vira padrão', () => {
  assert.deepEqual([ORAL_GOAL_DEFAULT, ORAL_GOAL_MIN, ORAL_GOAL_MAX], [2, 0, 3])
  for (const v of [undefined, null, '', ' ', '\t', [], -1, 4, 999, 'abc', NaN]) assert.equal(clampOralGoal(v), 2, String(v))
  for (const v of [0, 1, 2, 3, '0', '3']) assert.equal(clampOralGoal(v), Number(v))
  assert.equal(clampOralGoal(1.4), 1)
})
