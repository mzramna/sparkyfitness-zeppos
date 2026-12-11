import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { load } from './helpers.mjs'
const { normUnits, toDisplayWeight, fromDisplayWeight, weightText, waterText } = await load('utils/units.js')

const pt = (k) => ({ 'fmt.decimal': ',', 'unit.kg': 'kg', 'unit.lb': 'lb', 'unit.ml': 'ml', 'unit.oz': 'oz' })[k]
const en = (k) => (k === 'fmt.decimal' ? '.' : pt(k))

test('legacy/utils/units.js é cópia de utils/units.js', () => {
  assert.equal(readFileSync('legacy/utils/units.js', 'utf8'), readFileSync('utils/units.js', 'utf8'))
})

test('peso: tabela kg -> exibição', () => {
  const rows = [[70, '70 kg', '154,3 lb'], [0.1, '0,1 kg', '0,2 lb'], [45.36, '45,4 kg', '100 lb'], [100, '100 kg', '220,5 lb'], [300, '300 kg', '661,4 lb']]
  for (const [kg, k, l] of rows) { assert.equal(weightText(kg, 'kg', pt), k); assert.equal(weightText(kg, 'lb', pt), l) }
  assert.equal(weightText(70, undefined, pt), '70 kg')
  assert.equal(weightText(70, 'lb', en), '154.3 lb')
})

test('peso: lb -> kg com 0,01', () => {
  assert.equal(fromDisplayWeight(154.3, 'lb'), 69.99)
  assert.equal(fromDisplayWeight(100, 'lb'), 45.36)
  assert.equal(fromDisplayWeight(70.4, 'kg'), 70.4)
})

test('peso: ida e volta estável (varredura) com 0,01 kg; com 0,1 kg desliza', () => {
  for (let i = 200; i <= 7000; i++) {
    const x = i / 10
    assert.equal(toDisplayWeight(fromDisplayWeight(x, 'lb'), 'lb'), x, `lb ${x}`)
  }
  for (let i = 100; i <= 3200; i++) {
    const x = i / 10
    assert.equal(toDisplayWeight(fromDisplayWeight(x, 'kg'), 'kg'), x, `kg ${x}`)
  }
  // contraprova: arredondando para 0,1 kg o mesmo laço falha (ex.: 154,4 lb volta 154,3)
  const coarse = (x) => toDisplayWeight(Math.round(x * 0.45359237 * 10) / 10, 'lb')
  assert.equal(coarse(154.4), 154.3)
})

test('água: tabela ml -> exibição', () => {
  const rows = [[0, '0', '0'], [250, '250', '8,5'], [1500, '1500', '50,7'], [2000, '2000', '67,6'], [30, '30', '1']]
  for (const [ml, m, o] of rows) { assert.equal(waterText(ml, ml, 'ml', pt), `${m}/${m} ml`); assert.equal(waterText(ml, ml, 'oz', pt), `${o}/${o} oz`) }
  assert.equal(waterText(1500, 2000, 'oz', pt), '50,7/67,6 oz')
  assert.equal(waterText(1500, 2000, 'oz', en, ' / '), '50.7 / 67.6 oz')
  assert.equal(waterText(1500, 2000, undefined, pt), '1500/2000 ml')
})

test('constantes exatas: 1 lb = 0,45359237 kg e 1 fl oz = 29,5735 ml (valores grandes expõem constante errada)', () => {
  assert.equal(fromDisplayWeight(100000, 'lb'), 45359.24) // 0,453592 daria 45359,2
  assert.equal(toDisplayWeight(45359.237, 'lb'), 100000) // kg * 2,20462 daria 99999,9
  assert.equal(waterText(295735, 295735, 'oz', pt), '10000/10000 oz') // 29,57 ou 29,574 sairiam do inteiro
})

test('normUnits: preferência do servidor -> unidades', () => {
  assert.deepEqual(normUnits({ default_weight_unit: 'lbs', water_display_unit: 'oz' }), { weight: 'lb', water: 'oz' })
  assert.deepEqual(normUnits({ default_weight_unit: 'kg', water_display_unit: 'ml' }), { weight: 'kg', water: 'ml' })
  assert.deepEqual(normUnits({ default_weight_unit: 'st_lbs', water_display_unit: 'liter' }), { weight: 'lb', water: 'ml' })
  for (const p of [null, undefined, {}, { default_weight_unit: 'stone', water_display_unit: 'cup' }]) assert.deepEqual(normUnits(p), { weight: 'kg', water: 'ml' })
})
