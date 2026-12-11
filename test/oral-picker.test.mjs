import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { load, reset, tap } from './helpers.mjs'

const target = { type: 'brushing', at: '08:00', duration: 125, ts: '2026-10-24T08:00:00.000Z', id: 'b1' }
const ctx = { date: '2026-10-24', target, adj: 125 }
const open = async (c = ctx) => {
  const Z = reset()
  await load('page/oral-picker.js')
  Z.page.onInit(JSON.stringify(c)); Z.page.build()
  return { Z, page: Z.page, picker: Z.widgets.find((w) => w.type === 'WIDGET_PICKER') }
}
const lastReplace = (Z) => Z.calls.filter((c) => c[0] === 'replace').at(-1)[1]
const inCircle = (x, y) => (x - 240) ** 2 + (y - 240) ** 2 <= 240 ** 2

test('oral picker: picker nativo 0..60 min / 0..59 s começa nos segundos atuais', async () => {
  const { picker } = await open()
  assert.equal(picker.props.nb_of_columns, 2)
  assert.deepEqual(picker.props.data_config.map((c) => c.init_val_index), [2, 5])
  assert.deepEqual(picker.props.data_config.map((c) => c.data_array.length), [61, 60])
  assert.deepEqual(picker.props.data_config.map((c) => c.unit), ['oral.min', 'oral.sec'])
})

test('oral picker: OK fica acima da barra nativa (y<=375) e dentro do círculo', async () => {
  const { Z } = await open()
  const ok = Z.widgets.find((w) => w.props.text === 'oral.ok')
  const { x, y, w, h } = ok.props
  assert.ok(y + h <= 375, `termina em ${y + h}`)
  for (const [px, py] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) assert.ok(inCircle(px, py))
})

test('oral picker: onInit prende adj fora da faixa em 1..3600', async () => {
  for (const [adj, esperado] of [['x', 1], [99999, 3600]]) assert.equal((await open({ ...ctx, adj })).page.orig, esperado)
})

test('oral picker: OK volta por replace com a tela de ajuste do mesmo registro e os segundos escolhidos', async () => {
  const { Z, picker } = await open()
  picker.props.picker_cb(picker, 2, 0, 7); picker.props.picker_cb(picker, 2, 1, 30)
  picker.props.picker_cb(picker, 0, 0, undefined); picker.props.picker_cb(picker, 1, 1, -1); picker.props.picker_cb(picker, 2) // sem índice (simulador) mantém
  picker.props.picker_cb(picker, 1, 0, 3) // evento que não é 2 não grava
  tap(Z, 'oral.ok')
  const r = lastReplace(Z)
  assert.equal(r.url, 'page/oral-care')
  assert.deepEqual(JSON.parse(r.params), { date: '2026-10-24', target, seconds: 450 })
})

test('oral picker: OK sem mexer mantém os segundos; 0 min 0 s prende em 1', async () => {
  const a = await open(); tap(a.Z, 'oral.ok'); assert.equal(JSON.parse(lastReplace(a.Z).params).seconds, 125)
  const b = await open(); b.picker.props.picker_cb(b.picker, 2, 0, 0); b.picker.props.picker_cb(b.picker, 2, 1, 0); tap(b.Z, 'oral.ok')
  assert.equal(JSON.parse(lastReplace(b.Z).params).seconds, 1)
})

test('oral picker: deslizar à direita volta sem alterar os segundos; outros gestos não navegam', async () => {
  const { Z, picker } = await open()
  picker.props.picker_cb(picker, 2, 0, 9)
  assert.equal(Z.gesture.callback(1), false)
  assert.ok(!Z.calls.some((c) => c[0] === 'replace'))
  assert.equal(Z.gesture.callback(4), true)
  assert.deepEqual(JSON.parse(lastReplace(Z).params), { date: '2026-10-24', target, seconds: 125 })
})

test('oral picker: nunca apaga o picker; onDestroy libera o gesto', async () => {
  const { Z, page } = await open()
  tap(Z, 'oral.ok'); page.onDestroy()
  assert.ok(!Z.deleted.some((w) => w.type === 'WIDGET_PICKER'))
  assert.ok(Z.calls.some((c) => c[0] === 'offGesture'))
})

test('oral picker: sem params não quebra e a fonte da página não exporta nada', async () => {
  const Z = reset(); await load('page/oral-picker.js'); Z.page.onInit(); Z.page.build()
  assert.ok(Z.widgets.some((w) => w.type === 'WIDGET_PICKER'))
  assert.doesNotMatch(readFileSync(new URL('../page/oral-picker.js', import.meta.url), 'utf8'), /^\s*export\b/m)
})

test('oral care: o histórico nunca cria nem apaga WIDGET_PICKER', () => {
  assert.doesNotMatch(readFileSync(new URL('../page/oral-care.js', import.meta.url), 'utf8'), /WIDGET_PICKER|renderPicker/)
})

const toasts = (Z) => Z.calls.filter((c) => c[0] === 'toast' && c[1] === 'oral.pickFailed')

test('oral picker: índice em texto é aceito; fora da faixa é ignorado', async () => {
  const { Z, picker } = await open()
  picker.props.picker_cb(picker, 2, 1, '7')
  picker.props.picker_cb(picker, 2, 1, 60); picker.props.picker_cb(picker, 2, 0, 61); picker.props.picker_cb(picker, 2, 0, 1.5)
  tap(Z, 'oral.ok')
  assert.equal(JSON.parse(lastReplace(Z).params).seconds, 2 * 60 + 7)
})

test('oral picker: evento 2 sem índice + OK avisa e devolve os segundos originais; com índice válido não avisa', async () => {
  const a = await open()
  a.picker.props.picker_cb(a.picker, 2, 5) // 3 argumentos: índice cai em col
  tap(a.Z, 'oral.ok')
  assert.equal(toasts(a.Z).length, 1)
  assert.equal(JSON.parse(lastReplace(a.Z).params).seconds, 125)
  const b = await open()
  b.picker.props.picker_cb(b.picker, 2, 5); b.picker.props.picker_cb(b.picker, 2, 1, 9)
  tap(b.Z, 'oral.ok')
  assert.equal(toasts(b.Z).length, 0)
  assert.equal(JSON.parse(lastReplace(b.Z).params).seconds, 129)
})

test('oral picker: toque duplo no OK chama replace uma vez', async () => {
  const { Z } = await open()
  tap(Z, 'oral.ok'); tap(Z, 'oral.ok'); Z.gesture.callback(4)
  assert.equal(Z.calls.filter((c) => c[0] === 'replace').length, 1)
})
