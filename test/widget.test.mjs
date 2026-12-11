import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { load, reset, tap } from './helpers.mjs'
import { theme } from '../utils/theme.js'

const fixture = () => JSON.parse(readFileSync(new URL('./fixtures/day.json', import.meta.url)))
const texts = (Z) => Z.widgets.map((w) => w.props.text).filter(Boolean)
const pushes = (Z) => Z.calls.filter((c) => c[0] === 'push').map((c) => c[1])

// Widget registrado por SecondaryWidget(); lê o cache do dia como no relógio.
async function open(day) {
  const Z = reset()
  const Q = await import('../utils/queue.js')
  if (day) Q.saveDay(day)
  await load('secondary-widget/index.js')
  const w = Z.widget
  w.build()
  return { Z, w, Q }
}

test('widget com o dia em cache: resumo, anel, água, dose e o botão que abre o app', async () => {
  const { Z } = await open(fixture())
  const t = texts(Z)
  for (const x of ['SparkyFitness', '800', 'dash.remaining', 'dash.eaten 1200', 'dash.burned 300',
    '500/2000 ml', 'widget.open']) assert.ok(t.includes(x), x)
  const dose = t.find((x) => x.startsWith('dash.meds: '))
  assert.ok(dose && dose.includes('Vitamina D'), dose)
  const ring = Z.widgets.find((w) => w.type === 'ARC_PROGRESS')
  assert.equal(ring.props.level, 60)
  assert.equal(ring.props.color, theme.calories)
  // barra da água proporcional (500 de 2000 = 340/4)
  assert.deepEqual(Z.widgets.filter((w) => w.type === 'FILL_RECT' && w.props.color === theme.water).map((w) => w.props.w), [85])
  tap(Z, 'widget.open')
  assert.deepEqual(pushes(Z), [{ url: 'page/index' }])
})

test('widget sem dia em cache: logo, convite para sincronizar e botão', async () => {
  const { Z } = await open()
  const t = texts(Z)
  assert.ok(t.includes('dash.syncToDownload'))
  assert.ok(t.includes('widget.open'))
  assert.ok(!t.some((x) => x.startsWith('dash.meds: ')))
  assert.ok(!Z.widgets.some((w) => w.type === 'ARC_PROGRESS'))
  assert.ok(Z.widgets.some((w) => w.type === 'IMG' && w.props.src === 'logo.png'))
  tap(Z, 'widget.open')
  assert.deepEqual(pushes(Z), [{ url: 'page/index' }])
})

test('widget acima da meta: restante em cor over e anel cheio', async () => {
  const D = fixture()
  D.calories = { eaten: 2300, burned: 0, remaining: -300, goal: 2000 }
  const { Z } = await open(D)
  const ring = Z.widgets.find((w) => w.type === 'ARC_PROGRESS')
  assert.equal(ring.props.level, 100)
  assert.equal(ring.props.color, theme.over)
  assert.ok(texts(Z).includes('dash.over'))
  assert.ok(texts(Z).includes('300'))
})

test('widget com metas zeradas e todas as doses feitas não divide por zero', async () => {
  const D = fixture()
  D.calories = { eaten: 0, burned: 0, remaining: 0, goal: 0 }
  D.water = { ml: 250, goal_ml: 0 }
  D.doses = D.doses.map((d) => ({ ...d, done: true }))
  const { Z } = await open(D)
  assert.ok(texts(Z).includes('dash.meds: dash.noDoses'))
  assert.equal(Z.widgets.find((w) => w.type === 'ARC_PROGRESS').props.level, 0)
  assert.deepEqual(Z.widgets.filter((w) => w.type === 'FILL_RECT' && w.props.color === theme.water).map((w) => w.props.w), [340])
})

test('widget lê cache antigo sem water/calories/doses com valores padrão', async () => {
  const { Z } = await open({ date: '2026-10-24' })
  const t = texts(Z)
  assert.ok(t.includes('0/0 ml'))
  assert.ok(t.includes('dash.eaten 0'))
  assert.ok(t.includes('dash.meds: dash.noDoses'))
  assert.equal(Z.widgets.find((w) => w.type === 'ARC_PROGRESS').props.level, 0)
})

test('onResume relê o cache do dia e onDestroy apaga os widgets', async () => {
  const r = await open()
  assert.ok(texts(r.Z).includes('dash.syncToDownload'))
  r.Q.saveDay(fixture())
  r.w.onResume()
  assert.ok(texts(r.Z).includes('dash.eaten 1200'))
  const n = r.Z.widgets.length
  assert.ok(n > 0)
  r.w.onDestroy()
  assert.equal(r.Z.widgets.length, 0)
})

// Regressão da fila: o cache do dia já contém os pendentes (addWater/markDone gravam na hora),
// então o widget não pode aplicar a fila de novo (contaria em dobro).
test('água registrada offline (cache + fila) aparece no widget uma vez, sem dupla contagem', async () => {
  const Z = reset()
  const Q = await import('../utils/queue.js')
  const D = fixture()
  Q.saveDay(D)
  const c = { id: 'c1', name: 'Copo', volume_ml: 250 }
  Q.saveCatalog({ containers: [c] })
  Q.addWater(c, 1, D.date)
  assert.equal(Q.load().length, 1)
  await load('secondary-widget/index.js')
  Z.widget.build()
  const t = texts(Z)
  assert.ok(t.includes('750/2000 ml'), t.join(' | '))
  assert.ok(!t.includes('1000/2000 ml'))
})

test('dose tomada offline (markDone + push meds) sai do widget e mostra a próxima', async () => {
  const Z = reset()
  const Q = await import('../utils/queue.js')
  const D = fixture()
  D.doses.push({ medication_id: 'm3', schedule_id: 's3', scheduled_for: '2026-10-24T22:00:00.000Z', label: 'Omega', dose_amount: 1, dose_unit: 'cp', done: false })
  Q.saveDay(D)
  const dose = D.doses[1]
  Q.markDone(dose, D.date)
  Q.push('meds', { medication_id: dose.medication_id, status: 'taken', schedule_id: dose.schedule_id, scheduled_for: dose.scheduled_for, dose_amount: dose.dose_amount, dose_unit: dose.dose_unit }, D.date)
  assert.equal(Q.load().length, 1)
  await load('secondary-widget/index.js')
  Z.widget.build()
  const next = texts(Z).find((x) => x.startsWith('dash.meds: '))
  assert.ok(next && next.includes('Omega'), next)
  assert.ok(!next.includes('Vitamina D'), next)
})

// Geometria: o círculo de 480 px tem r = 240 no centro (240, 240); cada canto do botão, da linha da dose e do convite sem dia deve
// ficar a ≤ 232 px do centro (folga mínima de 8 px contra o recorte).
const R_MAX = 232
const corners = (p) => [[p.x, p.y], [p.x + p.w, p.y], [p.x, p.y + p.h], [p.x + p.w, p.y + p.h]]
const insideCircle = (p) => corners(p).every(([x, y]) => Math.hypot(x - 240, y - 240) <= R_MAX)

test('botão Abrir app cabe no círculo 480, com e sem dia', async () => {
  for (const day of [fixture(), undefined]) {
    const { Z } = await open(day)
    const btn = Z.widgets.find((w) => w.type === 'BUTTON')
    assert.ok(btn, 'botão existe')
    assert.ok(insideCircle(btn.props), JSON.stringify(btn.props))
  }
})

test('linha da dose cabe no círculo 480 com w ≤ 340 e reticências pela largura (ELLIPSIS)', async () => {
  const { Z } = await open(fixture())
  const dose = Z.widgets.find((w) => w.type === 'TEXT' && String(w.props.text).startsWith('dash.meds: '))
  assert.ok(dose, 'linha da dose existe')
  assert.ok(insideCircle(dose.props), JSON.stringify(dose.props))
  assert.ok(dose.props.w <= 340, String(dose.props.w))
  assert.equal(dose.props.text_style, 'ELLIPSIS')
})

test('convite para sincronizar (sem dia) cabe no círculo 480', async () => {
  const { Z } = await open()
  const box = Z.widgets.find((w) => w.type === 'TEXT' && w.props.text === 'dash.syncToDownload')
  assert.ok(box, 'convite existe')
  assert.ok(insideCircle(box.props), JSON.stringify(box.props))
})

// Injeção de falha (H2, teórica: o app nunca grava dose sem scheduled_for; só cache corrompido/antigo): summarize lança antes do desenho.
test('exceção em summarize (dose sem scheduled_for) não derruba o build: título e botão aparecem', async () => {
  const D = fixture()
  D.doses.push({ medication_id: 'm9', label: 'Sem hora', done: false })
  const { Z } = await open(D)
  const t = texts(Z)
  assert.ok(t.includes('SparkyFitness'))
  assert.ok(t.includes('widget.open'))
})

const bad = (D) => { D.doses.push({ medication_id: 'm9', label: 'x', done: false }); return D }

test('erro no build mostra o texto do erro além de título e botão, e o botão abre o app', async () => {
  const { Z } = await open(bad(fixture()))
  const err = Z.widgets.find((x) => x.type === 'TEXT' && x.props.color === theme.over)
  assert.ok(err, 'texto de erro existe')
  assert.match(err.props.text, /localeCompare/)
  tap(Z, 'widget.open')
  assert.deepEqual(pushes(Z), [{ url: 'page/index' }])
})

test('createWidget lançando no ARC_PROGRESS não escapa do build e mantém título e botão', async () => {
  const { Z, w } = await open()
  Z.widgets.length = 0
  const orig = Z.ui.createWidget
  Z.ui.createWidget = (type, p) => { if (type === 'ARC_PROGRESS') throw new Error('sem arc'); return orig(type, p) }
  const Q = await import('../utils/queue.js')
  Q.saveDay(fixture())
  w.build()
  const t = texts(Z)
  assert.ok(t.includes('SparkyFitness') && t.includes('widget.open') && t.includes('sem arc'), t.join(' | '))
  assert.ok(!Z.widgets.some((x) => x.type === 'ARC_PROGRESS'))
})

test('onResume depois de erro não duplica widgets', async () => {
  const { Z, w } = await open(bad(fixture()))
  const n = Z.widgets.length
  w.onResume()
  assert.equal(Z.widgets.length, n)
})

test('globalData.bootError do app aparece como "app: ..." no widget', async () => {
  globalThis.getApp = () => ({ _options: { globalData: { bootError: 'ble quebrou' } } })
  try {
    const { Z } = await open(fixture())
    assert.ok(texts(Z).includes('app: ble quebrou'), texts(Z).join(' | '))
    assert.ok(texts(Z).includes('widget.open'))
    assert.ok(texts(Z).includes('800'), 'resumo continua na tela')
    const line = Z.widgets.find((w) => w.type === 'TEXT' && w.props.text === 'app: ble quebrou')
    assert.ok(insideCircle(line.props), JSON.stringify(line.props))
  } finally { delete globalThis.getApp }
})

test('getApp() lançando vira linha "app: ..." e o resumo continua', async () => {
  globalThis.getApp = () => { throw new Error('sem app') }
  try {
    const { Z } = await open(fixture())
    assert.ok(texts(Z).includes('app: sem app'), texts(Z).join(' | '))
    assert.ok(texts(Z).includes('800'), 'resumo continua na tela')
  } finally { delete globalThis.getApp }
})

test('se até o fallback falhar, o build não lança', async () => {
  const { Z, w } = await open()
  let n = 0
  Z.ui.createWidget = () => { n++; throw new Error('tudo falha') }
  assert.doesNotThrow(() => w.build())
  assert.equal(n, 2, 'frame no try + frame no fail, sem laço')
})

test('texto do erro cabe no círculo 480', async () => {
  const { Z } = await open(bad(fixture()))
  const box = Z.widgets.find((x) => x.type === 'TEXT' && x.props.color === theme.over)
  assert.ok(box, 'texto de erro existe')
  assert.ok(insideCircle(box.props), JSON.stringify(box.props))
  assert.ok(insideCircle(Z.widgets.find((x) => x.type === 'BUTTON').props), 'botão cabe no círculo')
})

// O app-side grava o rótulo com a hora ("consiv 09:00"): a linha não pode repetir a hora. ISO sem `Z` = hora local.
test('linha da dose não repete a hora que já vem no rótulo; rótulo vazio mostra só a hora', async () => {
  const doseLine = async (label) => {
    const D = fixture()
    D.doses = [{ medication_id: 'm1', schedule_id: 's1', scheduled_for: '2026-10-24T09:00:00', label, done: false }]
    const { Z } = await open(D)
    return texts(Z).find((x) => x.startsWith('dash.meds: '))
  }
  assert.equal(await doseLine('consiv 09:00'), 'dash.meds: consiv 09:00')
  assert.equal(await doseLine('consiv'), 'dash.meds: 09:00 consiv')
  assert.equal(await doseLine(''), 'dash.meds: 09:00')
  assert.equal(await doseLine(undefined), 'dash.meds: 09:00')
})

test('doseText (moderno e legacy) com literais', async () => {
  for (const { doseText } of [await import('../utils/time.js'), await import('../legacy/utils/time.js')]) {
    assert.equal(doseText('2026-10-24T09:00:00', 'consiv 09:00'), 'consiv 09:00')
    assert.equal(doseText('2026-10-24T09:00:00', 'Dipirona'), '09:00 Dipirona')
    assert.equal(doseText('2026-10-24T09:00:00', 'Dipirona 21:00'), '09:00 Dipirona 21:00')
    assert.equal(doseText('2026-10-24T09:00:00', '  '), '09:00')
    assert.equal(doseText('2026-10-24T09:00:00', null), '09:00')
  }
})

test('units: widget mostra a água em oz quando o dia pede', async () => {
  const { Z } = await open({ ...fixture(), water: { ml: 1500, goal_ml: 2000 }, units: { weight: 'lb', water: 'oz' } })
  assert.ok(texts(Z).includes('50,7/67,6 oz'), texts(Z).join('|'))
})
