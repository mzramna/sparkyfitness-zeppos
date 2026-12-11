import { test } from 'node:test'
import assert from 'node:assert/strict'
import { load, reset } from './helpers.mjs'

// Issue #58: sem parâmetros o framework entrega o TEXTO 'undefined'; onInit nunca pode lançar.
const CASES = [['undefined', {}], [undefined, {}], [null, {}], ['', {}], ['{}', {}], ['lixo', {}], ['null', {}], ['5', {}], ['[1]', {}],
  ['{"a":1}', { a: 1 }], [{ a: 1 }, { a: 1 }], [[1], {}], [5, {}], [Symbol('s'), {}], [() => {}, {}]]

for (const file of ['page/index.js', 'page/list.js']) {
  test(`${file}: onInit nunca lança e this.params é sempre objeto`, async () => {
    const Z = reset(); await load(file)
    for (const [input, want] of CASES) {
      assert.doesNotThrow(() => Z.page.onInit(input), `entrada ${String(input)}`)
      assert.deepEqual(Z.page.params, want, `entrada ${String(input)}`)
    }
  })
}

test('utils/params: readParams', async () => {
  reset()
  const { readParams } = await load('utils/params.js')
  for (const [input, want] of CASES) assert.deepEqual(readParams(input), want)
  const o = { a: 1 }
  assert.equal(readParams(o), o) // mesmo objeto, sem cópia nem mutação
  assert.deepEqual(o, { a: 1 })
})
