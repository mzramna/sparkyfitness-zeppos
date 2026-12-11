// Cada tela empacotada e executada como no relógio (test/device-runtime.mjs): falha com `tela X ficou preta: <erro>`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { run, explain, zosModule } from './device-runtime.mjs'

const fixture = () => JSON.parse(readFileSync(new URL('./fixtures/day.json', import.meta.url)))
const pad = (n) => String(n).padStart(2, '0')
const today = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const withDay = () => ({ days: JSON.stringify({ [today()]: { ...fixture(), date: today() } }) })

const SCREENS = [
  ['page/index'], ['page/list', JSON.stringify({ key: 'water' })], ['page/fasting'], ['page/oral-care'],
  ['page/oral-picker', JSON.stringify({ date: today(), target: { type: 'brushing', ts: '2026-10-24T08:00:00.000Z', id: 'b1', at: '08:00', duration: 125 }, adj: 125 })], ['secondary-widget/index']
]

for (const [entry, params] of SCREENS) {
  for (const [label, storage] of [['sem dados', {}], ['com o dia em cache', withDay()]]) {
    test(`${entry} desenha conteúdo visível no runtime estrito (${label})`, () => {
      const r = run(`${entry}.js`, { storage, params })
      assert.equal(explain(`${entry}.js`, r), '')
      // Nenhum passo depois do onInit (onResume depois do build, inclusive) pode deixar a tela vazia.
      for (const s of r.steps.slice(1)) assert.ok(s.visible > 0, `tela ${entry} ficou preta depois de ${s.name}`)
      r.destroy()
    })
  }
}

// Issue #58: replace({ url: 'page/index' }) sem parâmetros entrega o TEXTO 'undefined' ao onInit e ao build.
// O storage com o texto 'undefined' (setItem de JSON.stringify(undefined)) também não pode lançar no build.
const U = 'undefined'
for (const [label, storage] of [['sem dados', {}], ['com o dia em cache', withDay()],
  ['storage com o texto undefined', { days: U, catalog: U, queue: U, sel: U, config: U }]]) {
  test(`page/index com params 'undefined' (texto) desenha conteúdo no runtime estrito (${label})`, () => {
    const r = run('page/index.js', { storage, params: 'undefined' })
    assert.equal(explain('page/index.js', r), '')
    for (const s of r.steps.slice(1)) assert.ok(s.visible > 0, `painel ficou preto depois de ${s.name}`)
    r.destroy()
  })
}

// utils/units.js empacotado com as telas: dia em lb/oz desenha conteúdo e mostra as unidades convertidas.
// getText devolve a chave neste runtime: o decimal e a unidade aparecem como chaves.
const D = (x) => { const [a, b] = x.split(/ ?\/ ?/); const sep = x.includes(' / ') ? ' / ' : '/'; return `${a}fmt.decimal7${sep}${b}fmt.decimal6 unit.oz` }
const imperial = () => ({ catalog: readFileSync(new URL('./fixtures/catalog.json', import.meta.url), 'utf8'), days: JSON.stringify({ [today()]: { ...fixture(), date: today(), units: { weight: 'lb', water: 'oz' },
  weight: { value: 70, date: today(), last: 70 }, water: { ml: 1500, goal_ml: 2000 } } }) })
for (const [entry, params, want] of [['page/index', undefined, D('50/67')], ['page/list', JSON.stringify({ key: 'water' }), D('50 / 67')],
  ['page/list', JSON.stringify({ key: 'weight' }), '154fmt.decimal3 unit.lb'], ['secondary-widget/index', undefined, D('50/67')]]) {
  test(`${entry} ${params || ''} com unidades lb/oz roda no runtime estrito e mostra ${want}`, () => {
    const r = run(`${entry}.js`, { storage: imperial(), params })
    assert.equal(explain(`${entry}.js`, r), '')
    assert.ok(r.shown.some((w) => w.props.text === want), r.shown.map((w) => w.props.text).filter(Boolean).join(' | '))
    r.destroy()
  })
}

test('widget: fundo, título e botão "Abrir app" continuam depois de build → onResume → onPause → onResume', () => {
  const r = run('secondary-widget/index.js', { storage: withDay() })
  assert.equal(explain('secondary-widget/index.js', r), '')
  const types = r.shown.map((w) => `${w.type}:${w.props.text ?? ''}`)
  assert.ok(r.shown.some((w) => w.type === 'FILL_RECT' && w.props.w === 480 && w.props.h === 480), types.join(', '))
  assert.ok(r.shown.some((w) => w.type === 'TEXT' && w.props.text === 'SparkyFitness'), types.join(', '))
  assert.ok(r.shown.some((w) => w.type === 'BUTTON' && w.props.text === 'widget.open'), types.join(', '))
  // onResume redesenha sem acumular: um fundo só.
  assert.equal(r.shown.filter((w) => w.type === 'FILL_RECT' && w.props.w === 480).length, 1)
})

test('runtime estrito: nome que as tipagens não declaram lança; os usados pelas telas existem', () => {
  const ui = zosModule('@zos/ui')
  assert.throws(() => ui.deleteWidgets, /@zos\/ui\.deleteWidgets não existe/)
  assert.throws(() => ui.align.MIDDLE, /hmUI\.align\.MIDDLE não existe/)
  assert.throws(() => zosModule('@zos/display').setBrightTime, /não existe/)
  assert.throws(() => zosModule('@zos/nada'), /não existe nas tipagens/)
  // Constantes e funções usadas só nas duas telas que ficavam pretas: existem no runtime (não são a causa).
  for (const v of [ui.deleteWidget, ui.align.CENTER_V, ui.align.RIGHT, ui.event.CLICK_DOWN, ui.text_style.ELLIPSIS,
    zosModule('@zos/display').setPageBrightTime, zosModule('@zos/display').pauseDropWristScreenOff,
    zosModule('@zos/interaction').GESTURE_RIGHT, zosModule('@zos/sensor').VIBRATOR_SCENE_DURATION_LONG]) assert.ok(v)
  assert.throws(() => ui.createWidget(ui.widget.TEXT, { x: 0, y: 0, w: 10, h: 10, color: '#fff' }), /cor 0xRRGGBB/)
  assert.throws(() => ui.deleteWidget({}), /não é um widget criado/)
  assert.throws(() => zosModule('@zos/router').push({ url: 'page/nao-existe' }), /fora do app.json/)
})

// `this` real do runtime: NÃO verificado. A amostra oficial (calories/secondary-widget) chama this.getData() no
// onResume, então o provável é this = objeto declarado (os testes acima). Aqui, o cenário alternativo.
test('this separado do objeto declarado (cenário improvável): as páginas com BasePage ainda desenham', () => {
  for (const [entry, params] of SCREENS.slice(0, 3)) {
    const r = run(`${entry}.js`, { self: 'instance', params })
    assert.equal(explain(`${entry}.js`, r), '')
  }
})

// O zeus empacota cada entrada do relógio em CommonJS: um `export` no arquivo de entrada vira `exports.X`/`module.exports`
// no bundle, global que o relógio não tem; a entrada lança antes de registrar a tela. Vale também para app.js,
// app-service e legacy/ (fora do harness acima).
test('nenhuma entrada do relógio exporta nada', () => {
  const app = JSON.parse(readFileSync(new URL('../app.json', import.meta.url))).targets.common.module
  const legacy = JSON.parse(readFileSync(new URL('../legacy/app.json', import.meta.url))).targets
  const entries = ['app.js', ...app.page.pages.map((p) => `${p}.js`), ...app['secondary-widget'].widgets.map((w) => `${w.path}.js`),
    ...app['app-service'].services.map((s) => `${s}.js`), 'legacy/app.js',
    ...new Set(Object.values(legacy).flatMap((t) => t.module.page.pages.map((p) => `legacy/${p}.js`)))]
  const bad = entries.filter((f) => /^\s*export\b/m.test(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')))
  assert.deepEqual(bad, [])
})
