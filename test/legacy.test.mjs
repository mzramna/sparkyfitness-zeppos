// Paridade com o modern: o legacy (API 1.0) usa globais hmUI/hmApp/hmFS, então o teste monta
// esses fakes em cima do estado de test/helpers.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { load, reset, tap } from './helpers.mjs'

const fixture = () => JSON.parse(readFileSync(new URL('./fixtures/today.json', import.meta.url)))
const FUTURE = { medication_id: 'm4', schedule_id: 's4', scheduled_for: '2099-01-01T08:00:00.000Z',
  label: 'Omega', dose_amount: 1, dose_unit: 'cp', done: false }

const files = new Map()
globalThis.DeviceRuntimeCore = {
  HmLogger: { getLogger: () => ({ log() {} }) },
  HmUtils: { getLanguage: () => 'pt-BR' }
}

// hmFS em memória suficiente para shared/fs.js (strings em Uint16Array, como no runtime).
function legacyGlobals(Z) {
  files.clear()
  globalThis.hmFS = {
    O_CREAT: 1, O_RDWR: 2, O_TRUNC: 4, O_RDONLY: 8, SEEK_SET: 0,
    stat(f) { return files.has(f) ? [{ size: files.get(f).length * 2 }, 0] : [null, -1] },
    open(f) { return f },
    seek() {},
    close() {},
    read(f, buf, off, len) {
      const s = files.get(f) || ''
      const n = len >> 1 // len vem em bytes (2 por caractere)
      const u = new Uint16Array(buf, off, n)
      for (let i = 0; i < n && i < s.length; i++) u[i] = s.charCodeAt(i)
    },
    write(f, buf, off, len) { files.set(f, String.fromCharCode(...new Uint16Array(buf, off, len >> 1))) },
    SysProGetChars(k) { return files.get(`sp:${k}`) },
    SysProSetChars(k, v) { files.set(`sp:${k}`, v) }
  }
  globalThis.hmUI = {
    createWidget: (t, p) => Z.ui.createWidget(t, p), widget: Z.ui.widget, prop: Z.ui.prop,
    align: Z.ui.align, text_style: Z.ui.text_style, event: Z.ui.event,
    setLayerScrolling() {}, showToast: ({ text }) => Z.calls.push(['toast', text])
  }
  globalThis.hmApp = {
    gotoPage: (o) => Z.calls.push(['push', o]),
    reloadPage: (o) => Z.calls.push(['reloadPage', o]),
    gesture: { LEFT: 3, RIGHT: 4 },
    registerGestureEvent(fn) { Z.gesture = fn },
    unregisterGestureEvent() { Z.gesture = null },
    registerSpinEvent(fn) { Z.crown = fn },
    unregisterSpinEvent() { Z.crown = null },
    alarmNew: (o) => Z.alarm.set(o),
    alarmCancel: (id) => Z.alarm.cancel(id)
  }
}

test('legacy: build do dashboard não reagenda alarmes nem soma água pela coroa', async () => {
  const Z = reset()
  legacyGlobals(Z)
  files.set('today.json', JSON.stringify({ ...fixture(), doses: [...fixture().doses, FUTURE] }))
  await load('legacy/page/index.js')
  Z.page.build()
  assert.ok(Z.widgets.some((w) => w.props.text === 'Ciclo: Lútea 21'), 'fase do ciclo traduzida no cartão')
  assert.equal(Z.alarm._map.size, 0, 'nenhum alarme deve ser criado durante o build')
  assert.equal(Z.crown, undefined, 'a coroa não deve registrar soma de água')
  tap(Z, '+')
  assert.equal(JSON.parse(files.get('queue.json')).length, 1)
  assert.equal(JSON.parse(files.get('today.json')).water.ml, 750)
  Z.page.onDestroy()
  assert.equal(Z.gesture, null)
})

test('legacy: ciclo sem dia omite o dia e sem fase mostra -', async () => {
  for (const [cycle, want] of [
    [{ phase: 'unknown', cycleDay: null }, 'Ciclo: Desconhecida'],
    [{ phase: 'luteal' }, 'Ciclo: Lútea'],
    [{ phase: null, cycleDay: 3 }, 'Ciclo: - 3']
  ]) {
    const Z = reset()
    legacyGlobals(Z)
    files.set('today.json', JSON.stringify({ ...fixture(), cycle }))
    await load('legacy/page/index.js')
    Z.page.build()
    const texts = Z.widgets.map((w) => w.props.text).filter(Boolean)
    assert.ok(texts.includes(want), texts.join('|'))
  }
})

test('legacy: tocar no fundo ou no ícone do cartão abre o cartão (remédios) e sincroniza', async () => {
  const Z = reset()
  legacyGlobals(Z)
  files.set('today.json', JSON.stringify(fixture()))
  await load('legacy/page/index.js')
  Z.page.build()
  const card = (prefix) => {
    const y = Z.widgets.find((w) => String(w.props.text).startsWith(prefix)).props.y
    return [Z.widgets.find((w) => w.type === 'FILL_RECT' && w.props.x === 50 && w.props.y === y),
      Z.widgets.find((w) => w.type === 'IMG' && w.props.y === y + 12)]
  }
  const pushes = () => Z.calls.filter((c) => c[0] === 'push').map((c) => c[1])
  const nextTap = () => Z.clock.advance(400)
  for (const w of card('Remédios:')) {
    nextTap()
    w.props.on_CLICK_UP()
    assert.equal(pushes().at(-1).url, 'page/list')
    assert.equal(pushes().at(-1).param, '{"key":"meds"}')
  }
  let syncs = 0
  Z.page.sync = () => { syncs++ }
  const [bg, icon] = card('Sincronizar (')
  assert.equal(icon.props.src, 'icons/sync.png')
  nextTap(); bg.props.on_CLICK_UP(); nextTap(); icon.props.on_CLICK_UP(); nextTap(); tap(Z, 'Sincronizar (')
  assert.equal(syncs, 3)
  nextTap(); icon.props.on_CLICK_UP(); Z.clock.advance(50); bg.props.on_CLICK_UP()
  assert.equal(syncs, 4)
  // botão + fundo no mesmo toque, nas duas ordens, também conta uma vez só
  nextTap(); tap(Z, 'Sincronizar ('); Z.clock.advance(50); bg.props.on_CLICK_UP()
  nextTap(); bg.props.on_CLICK_UP(); Z.clock.advance(50); tap(Z, 'Sincronizar (')
  assert.equal(syncs, 6)
})

test('legacy: deslize à direita na 1ª página volta pelo sistema; coroa tem trava', async () => {
  const Z = reset()
  legacyGlobals(Z)
  const T = fixture()
  T.symptoms = Array.from({ length: 6 }, (_, i) => ({ id: `s${i}`, name: `S${i}` }))
  files.set('today.json', JSON.stringify(T))
  await load('legacy/page/list.js')
  Z.page.onInit(JSON.stringify({ key: 'symptom', page: 0 }))
  Z.page.build()
  const reloads = () => Z.calls.filter((c) => c[0] === 'reloadPage')

  assert.equal(Z.gesture(4), false)
  assert.equal(reloads().length, 0)
  assert.equal(Z.gesture(3), true)
  assert.equal(reloads().length, 1)

  Z.calls.length = 0 // zera o log: reloads() devolve um array novo a cada chamada
  Z.crown(0, 1) // page 0 -> 1
  Z.crown(0, -1) // trava: ignora o resto do mesmo giro
  assert.equal(reloads().length, 1)
  assert.deepEqual(reloads()[0][1], { url: 'page/list', param: JSON.stringify({ key: 'symptom', page: 1 }) })

  Z.page.onInit(JSON.stringify({ key: 'symptom', page: 1 }))
  Z.page.build()
  assert.equal(Z.gesture(4), true, 'dentro da aba o deslize à direita volta uma página')
  Z.calls.length = 0
  Z.crown(0, -1) // onInit libera a trava: a coroa volta a navegar na página nova
  assert.equal(reloads().length, 1)
  Z.page.onDestroy()
  assert.equal(Z.crown, null)
})

// ---- lembretes (plano med-reminder-alarms) ----

const ldose = (i, o = {}) => ({ medication_id: 'm', schedule_id: `s${i}`, label: `M${i}`, done: false,
  scheduled_for: new Date(2099, 0, 1 + Math.floor(i / 4), i % 4).toISOString(), ...o })

test('legacy: scheduleReminders cancela os ids guardados, limita a 30 e guarda a janela', async () => {
  const Z = reset()
  legacyGlobals(Z)
  files.set('alarms.json', JSON.stringify([501]))
  Z.alarm._map.set(501, {})
  const { scheduleReminders, MAX_ALARMS } = await load('legacy/utils/reminders.js')
  const doses = Array.from({ length: 40 }, (_, i) => ldose(39 - i))
  const ids = scheduleReminders(doses, new Date(2026, 0, 1))
  assert.equal(ids.length, MAX_ALARMS)
  assert.equal(Z.alarm._map.has(501), false)
  assert.equal(JSON.parse(files.get('alarms.json')).length, MAX_ALARMS)
  assert.equal(JSON.parse(files.get('alarm_doses.json')).length, 40)
  const t = ids.map((id) => Z.alarm._map.get(id).time)
  assert.deepEqual(t, [...t].sort((a, b) => a - b))
})

test('legacy: ids da versão anterior (SysPro) são cancelados uma vez e limpos', async () => {
  const Z = reset()
  legacyGlobals(Z)
  files.set('sp:alarms', JSON.stringify([601, 602]))
  Z.alarm._map.set(601, {}); Z.alarm._map.set(602, {})
  const { scheduleReminders } = await load('legacy/utils/reminders.js')
  scheduleReminders([], new Date(2026, 0, 1))
  assert.equal(Z.alarm._map.size, 0)
  assert.equal(files.get('sp:alarms'), '[]')
  files.set('sp:alarms', '{ruim')
  assert.equal(scheduleReminders([ldose(0)], new Date(2026, 0, 1)).length, 1) // SysPro corrompido é tolerado
})

test('legacy: markReminderDone reagenda a janela guardada sem a dose feita; sem janela usa o fallback', async () => {
  const Z = reset()
  legacyGlobals(Z)
  const { scheduleReminders, markReminderDone } = await load('legacy/utils/reminders.js')
  const doses = Array.from({ length: 12 }, (_, i) => ldose(i)) // 3 dias, além de hoje+amanhã
  scheduleReminders(doses, new Date(2026, 0, 1))
  assert.equal(Z.alarm._map.size, 12)
  const ids = markReminderDone(doses[0], [], new Date(2026, 0, 1))
  assert.equal(ids.length, 11)
  assert.equal(Z.alarm._map.size, 11)
  files.delete('alarm_doses.json')
  assert.equal(markReminderDone(doses[1], [doses[1], doses[2]], new Date(2026, 0, 1)).length, 1)
  files.delete('alarm_doses.json')
  assert.equal(markReminderDone(doses[1], undefined, new Date(2026, 0, 1)).length, 0)
})

test('legacy: fetchAlarms usa 7 dias e devolve null quando remédios ou entradas falham', async () => {
  const Z = reset()
  legacyGlobals(Z)
  globalThis.settings = { settingsStorage: { getItem: (k) => ({ server: 'https://sf.test', apiKey: 'k' })[k] } }
  const urls = []
  const meds = [{ id: 'm1', name: 'L', schedules: [{ id: 's1', schedule_type_id: 'daily', time_of_day: '23:59:00' }] }]
  const mk = (falha) => async ({ url }) => {
    urls.push(url)
    if (falha && url.includes(falha)) return { status: 500, body: 'x' }
    return { status: 200, body: JSON.stringify(url.includes('/entries') ? [] : meds) }
  }
  const { fetchAlarms } = await load('legacy/app-side/api.js')
  globalThis.fetch = mk()
  const now = new Date(2026, 9, 24, 10)
  const ok = await fetchAlarms(now)
  assert.equal(ok.length, 7)
  assert.ok(urls.some((u) => u.endsWith('fromDate=2026-10-24&toDate=2026-10-30')))
  globalThis.fetch = mk('/entries')
  assert.equal(await fetchAlarms(now), null)
  globalThis.fetch = mk('activeOnly')
  assert.equal(await fetchAlarms(now), null)
  globalThis.fetch = async ({ url }) => ({ status: 200, body: '[]' })
  assert.deepEqual(await fetchAlarms(now), [])
  // entrada sem entry_date vale só para hoje
  globalThis.fetch = async ({ url }) => ({ status: 200, body: JSON.stringify(url.includes('/entries') ? [{ medication_id: 'm1', schedule_id: 's1', status: 'taken' }] : meds) })
  assert.deepEqual((await fetchAlarms(now)).map((a) => a.done), [true, false, false, false, false, false, false])
})

test('legacy: sync agenda alarms (7 dias) e com alarms null preserva os alarmes e avisa', async () => {
  const Z = reset()
  legacyGlobals(Z)
  files.set('today.json', JSON.stringify(fixture()))
  // Sem stubs: um 2º grafo (?stubs=) do mesmo arquivo dilui a cobertura do legacy (#51); troca só o request.
  const { messageBuilder } = await load('legacy/utils/message.js')
  messageBuilder.request = async () => globalThis.__resp
  try {
    await load('legacy/page/index.js')
    files.set('alarms.json', '[]')
    globalThis.__resp = { synced: [], today: fixture(), alarms: [FUTURE] }
    Z.page.build()
    Z.page.sync()
    await new Promise((r) => setTimeout(r, 20))
    assert.equal(Z.alarm._map.size, 1)
    globalThis.__resp = { synced: [], today: fixture(), alarms: null }
    Z.page.sync()
    await new Promise((r) => setTimeout(r, 20))
    assert.equal(Z.alarm._map.size, 1, 'alarms null não cancela nada')
    assert.ok(Z.calls.some((c) => c[0] === 'toast' && /lembretes não atualizados/.test(c[1])))
  } finally { delete globalThis.__resp; delete messageBuilder.request }
})

test('legacy: sync em andamento: 2º toque não reenvia a fila (#69) e a trava sai no fim, com sucesso ou erro', async () => {
  const Z = reset()
  legacyGlobals(Z)
  files.set('today.json', JSON.stringify(fixture()))
  // Sem stubs: um 2º grafo (?stubs=) dilui a cobertura do legacy (#51); troca só o request.
  const sent = []
  let rel
  const { messageBuilder } = await load('legacy/utils/message.js')
  messageBuilder.request = (m) => { sent.push(m); return new Promise((ok, no) => { rel = { ok, no } }) }
  try {
    await load('legacy/page/index.js')
    Z.page.build()
    const toasts = () => Z.calls.filter((c) => c[0] === 'toast').map((c) => c[1])
    const first = Z.page.sync()
    await new Promise((r) => setTimeout(r, 5))
    await Z.page.sync()
    assert.equal(sent.length, 1, 'um único pedido com o primeiro ainda pendente')
    assert.equal(toasts().filter((x) => x === 'Sincronizando...').length, 2, 'o 2º toque repete o aviso de sincronizando')
    rel.ok({ synced: [] })
    await first
    // Erro de conexão também libera: o próximo toque envia de novo.
    const second = Z.page.sync()
    await new Promise((r) => setTimeout(r, 5))
    assert.equal(sent.length, 2)
    rel.no(new Error('ble'))
    await second
    Z.page.sync()
    await new Promise((r) => setTimeout(r, 5))
    assert.equal(sent.length, 3, 'depois do erro, sincroniza de novo')
    rel.ok({ synced: [] })
    await new Promise((r) => setTimeout(r, 5))
  } finally { delete messageBuilder.request }
})

test('legacy: a trava de sync fica no app e vale para a página recarregada no meio do sync', async () => {
  const globalData = {}
  globalThis.getApp = () => ({ _options: { globalData } })
  // Sem stubs (#51): o módulo fica compartilhado; a página é re-registrada e o globalData do app é conferido.
  const sent = []
  let rel
  const { messageBuilder } = await load('legacy/utils/message.js')
  messageBuilder.request = (m) => { sent.push(m); return new Promise((ok) => { rel = ok }) }
  try {
    const Z = reset()
    legacyGlobals(Z)
    files.set('today.json', JSON.stringify(fixture()))
    await load('legacy/page/index.js')
    Z.page.build()
    Z.page.sync()
    await new Promise((r) => setTimeout(r, 5))
    assert.ok(globalData.syncingAt > 0, 'a trava está no globalData do app')
    await load('legacy/page/index.js') // reloadPage: página nova, pedido antigo em voo
    Z.page.build()
    await Z.page.sync()
    assert.equal(sent.length, 1, 'a página nova não reenvia a fila')
    rel({ synced: [] })
    await new Promise((r) => setTimeout(r, 5))
    assert.equal(globalData.syncingAt, 0)
  } finally { delete globalThis.getApp; delete messageBuilder.request }
})

test('legacy: tela da dose (Tomei) reagenda a janela guardada inteira menos a dose feita', async () => {
  const Z = reset()
  legacyGlobals(Z)
  const doses = Array.from({ length: 12 }, (_, i) => ldose(i)) // 3 dias; hoje+amanhã seriam só 8
  files.set('today.json', JSON.stringify({ ...fixture(), doses: doses.slice(0, 8) }))
  files.set('alarm_doses.json', JSON.stringify(doses))
  await load('legacy/page/list.js')
  Z.page.onInit(JSON.stringify({ key: 'dose', dose: doses[0] }))
  Z.page.build()
  tap(Z, 'Tomei')
  assert.equal(Z.alarm._map.size, 11)
  assert.equal(JSON.parse(files.get('alarm_doses.json')).length, 11)
  assert.equal(files.has('sp:alarm_doses'), false, 'janela fica em arquivo, não em SysPro (limpo no reboot)')
})

test('legacy: fetchToday traz units da preferência do servidor; falha ou ausência viram kg/ml', async () => {
  const Z = reset()
  legacyGlobals(Z)
  globalThis.settings = { settingsStorage: { getItem: (k) => ({ server: 'https://sf.test', apiKey: 'k' })[k] } }
  const { fetchToday } = await load('legacy/app-side/api.js')
  const mk = (prefs) => async ({ url }) => {
    if (url.includes('/api/user-preferences')) return prefs ? { status: 200, body: JSON.stringify(prefs) } : { status: 500, body: 'x' }
    return { status: 200, body: url.includes('daily-summary') ? '{}' : url.includes('favorites') || url.includes('/api/foods') ? '{}' : '[]' }
  }
  globalThis.fetch = mk({ default_weight_unit: 'lbs', water_display_unit: 'oz' })
  assert.deepEqual((await fetchToday(new Date(2026, 9, 24, 10))).units, { weight: 'lb', water: 'oz' })
  globalThis.fetch = mk(null)
  assert.deepEqual((await fetchToday(new Date(2026, 9, 24, 10))).units, { weight: 'kg', water: 'ml' })
})

test('legacy: units muda água (painel e lista) e peso do cartão para oz e lb', async () => {
  const Z = reset()
  legacyGlobals(Z)
  const T = { ...fixture(), water: { ml: 1500, goal_ml: 2000 }, weight: { value: 70, date: '2026-10-24', last: 70 } }
  files.set('today.json', JSON.stringify({ ...T, units: { weight: 'lb', water: 'oz' } }))
  await load('legacy/page/index.js')
  Z.page.build()
  const texts = () => Z.widgets.map((w) => w.props.text).filter(Boolean)
  assert.ok(texts().includes('50,7/67,6 oz'), texts().join('|'))
  assert.ok(texts().some((x) => x.endsWith('154,3 lb')), texts().join('|'))
  tap(Z, '+')
  assert.ok(texts().includes('59,2/67,6 oz'), texts().join('|')) // + do painel: 1750 ml continua em oz
  files.set('today.json', JSON.stringify({ ...T, units: { weight: 'lb', water: 'oz' } }))
  Z.widgets.length = 0
  await load('legacy/page/list.js')
  Z.page.onInit(JSON.stringify({ key: 'water' }))
  Z.page.build()
  assert.ok(texts().includes('50,7 / 67,6 oz'), texts().join('|'))
  files.set('today.json', JSON.stringify(T))
  Z.widgets.length = 0
  Z.page.build()
  assert.ok(texts().includes('1500 / 2000 ml'), texts().join('|'))
})

test('legacy: editor de peso em lb (anti-deslize, +0,1 grava 70.03, +1 soma 1 lb) e em kg', async () => {
  const Z = reset()
  legacyGlobals(Z)
  const run = async (T, param, steps = []) => {
    files.set('today.json', JSON.stringify(T))
    files.delete('queue.json')
    await load('legacy/page/list.js')
    Z.calls.length = 0
    Z.page.onInit(JSON.stringify({ key: 'weight', ...param }))
    Z.widgets.length = 0
    Z.page.build()
    for (const s of steps) {
      tap(Z, s)
      const p = JSON.parse(Z.calls.filter((c) => c[0] === 'reloadPage').at(-1)[1].param)
      Z.page.onInit(JSON.stringify(p))
      Z.widgets.length = 0
      Z.page.build()
    }
    const head = Z.widgets.map((w) => w.props.text).find((x) => /(kg|lb)$/.test(x || ''))
    tap(Z, 'Salvar')
    return { head, kg: JSON.parse(files.get('queue.json') || '[]').at(-1)?.data.weight_kg }
  }
  const lb = { ...fixture(), weight: { value: 70, date: '2026-10-24', last: 70 }, units: { weight: 'lb', water: 'oz' } }
  assert.deepEqual(await run(lb, {}), { head: '154,3 lb', kg: 70 })
  assert.equal((await run(lb, {}, ['+ 0,1', '− 0,1'])).kg, 70)
  assert.deepEqual(await run(lb, {}, ['+ 0,1']), { head: '154,4 lb', kg: 70.03 })
  assert.equal((await run(lb, {}, ['+ 1'])).kg, 70.44)
  const kg = { ...lb, units: undefined, weight: { value: 70.25, date: '2026-10-24', last: 70.25 } }
  assert.equal((await run(kg, { draft: 68.4 })).kg, 68.4)
  assert.deepEqual(await run(kg, {}), { head: '70,3 kg', kg: 70.25 })
  const none = { ...lb, weight: null }
  assert.equal((await run(none, {})).kg, undefined) // sem peso e sem ajuste: salvar bloqueado
  assert.equal((await run(none, {}, ['+ 0,1'])).kg, 70.03) // parte de 154,3 lb -> 154,4 lb
})

test('legacy: tela de peso lê today.json no máximo 2 vezes por build (build + cabeçalho)', async () => {
  const Z = reset()
  legacyGlobals(Z)
  files.set('today.json', JSON.stringify({ ...fixture(), weight: { value: 70, date: '2026-10-24', last: 70 }, units: { weight: 'lb', water: 'oz' } }))
  await load('legacy/page/list.js')
  Z.page.onInit(JSON.stringify({ key: 'weight' }))
  const open = hmFS.open
  let n = 0
  hmFS.open = (f, ...a) => { if (String(f).includes('today')) n++; return open(f, ...a) }
  Z.page.build()
  hmFS.open = open
  assert.ok(n <= 2, `leituras de today.json: ${n}`)
})

// Issue #58 no legacy: 'null', '5' ou '[1]' viravam params não-objeto e this.params.page lançava no onInit.
test('legacy: onInit de list nunca lança e this.params é sempre objeto', async () => {
  const Z = reset()
  legacyGlobals(Z)
  await load('legacy/page/list.js')
  for (const [input, want] of [['undefined', {}], [undefined, {}], [null, {}], ['', {}], ['lixo', {}], ['null', {}], ['5', {}], ['[1]', {}],
    ['{"page":2}', { page: 2 }], [{ page: 1 }, { page: 1 }], [[1], {}], [5, {}]]) {
    assert.doesNotThrow(() => Z.page.onInit(input), `entrada ${String(input)}`)
    assert.deepEqual(Z.page.params, want, `entrada ${String(input)}`)
  }
})

// ---- janela offline (plano offline-reminder-window) ----

const legacyMeds = () => [{ id: 'm1', name: 'Med', dose_amount: 5, dose_unit: 'mg', is_active: true,
  schedules: [{ id: 's1', schedule_type_id: 'daily', time_of_day: '12:00:00' }] }]
const legacyToday = (T = fixture()) => JSON.stringify({ ...T, medications: legacyMeds(), doses: [] })

test('legacy: localDoses usa os horários do today; catálogo sem horários devolve null', async () => {
  const Z = reset()
  legacyGlobals(Z)
  const now = new Date(2026, 9, 24, 10)
  files.set('today.json', legacyToday())
  const { localDoses } = await load('legacy/utils/reminders.js')
  const all = localDoses(now)
  assert.equal(all.length, 7)
  assert.equal(localDoses(now, 1).length, 1)
  files.set('today.json', JSON.stringify({ ...fixture(), medications: legacyMeds(), doses: [{ ...all[0], done: true }] }))
  assert.equal(localDoses(now).length, 6)
  files.set('today.json', JSON.stringify({ ...fixture(), medications: [{ id: 'x' }], doses: [] }))
  assert.equal(localDoses(now), null)
  files.set('today.json', JSON.stringify({ ...fixture(), medications: [{ id: 'm', name: 'M',
    schedules: [{ id: 's', schedule_type_id: 'daily', time_of_day: 5 }] }], doses: [] }))
  assert.equal(localDoses(now), null) // horário inválido não derruba o sync
})

test('legacy: scheduleReminders completa a janela local e refreshReminders a reagenda', async () => {
  const Z = reset()
  legacyGlobals(Z)
  const now = new Date(2026, 9, 24, 10)
  files.set('today.json', legacyToday())
  const { scheduleReminders, refreshReminders } = await load('legacy/utils/reminders.js')
  assert.equal(scheduleReminders([], now).length, 7)
  assert.equal(JSON.parse(files.get('alarm_doses.json')).length, 7)
  Z.alarm._map.clear()
  assert.equal(refreshReminders(now).length, 7)
})

test('legacy: página aberta pelo alarme completa a janela sem sync', async () => {
  const Z = reset()
  legacyGlobals(Z)
  files.set('today.json', legacyToday())
  await load('legacy/page/list.js')
  Z.page.onInit(JSON.stringify({ key: 'dose', dose: FUTURE, reminder: true }))
  Z.page.build()
  assert.equal(JSON.parse(files.get('alarms.json')).length, 7)
  assert.equal(JSON.parse(files.get('alarm_doses.json')).length, 7)
})

test('legacy: fetchToday guarda os horários dos remédios no catálogo', async () => {
  const Z = reset()
  legacyGlobals(Z)
  globalThis.settings = { settingsStorage: { getItem: (k) => ({ server: 'https://sf.test', apiKey: 'k' })[k] } }
  const meds = [{ id: 'm1', name: 'Med', is_active: true,
    schedules: [{ id: 's1', schedule_type_id: 'daily', time_of_day: '08:00:00', active: true }] }]
  globalThis.fetch = async ({ url }) => ({ status: 200, body: JSON.stringify(
    url.includes('daily-summary') ? { goals: {}, calorieBalance: {}, foodEntries: [] }
      : url.includes('/medications/entries') ? []
        : url.includes('/medications') ? meds
          : url.includes('water-containers') ? []
            : url.includes('favorites') || url.includes('/foods') ? {}
              : url.includes('user-preferences') ? null : []) })
  const { fetchToday } = await load('legacy/app-side/api.js')
  const day = await fetchToday(new Date(2026, 9, 24, 10))
  assert.deepEqual(day.medications[0].schedules.map((s) => [s.id, s.time_of_day]), [['s1', '08:00:00']])
  assert.equal(day.medications[0].is_active, true)
})

// Issue #73: a dose vai com o dia dela, não com o dia do toque; a lista marca a dose de amanhã.
const at = (days, h) => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate() + days, h, 0) }
const ymdOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

test('legacy: Tomei na dose de amanhã grava o dia da dose (#73)', async () => {
  const Z = reset()
  legacyGlobals(Z)
  const tomorrow = { ...ldose(1), scheduled_for: at(1, 8).toISOString() }
  files.set('today.json', JSON.stringify({ ...fixture(), doses: [{ ...ldose(0), scheduled_for: at(0, 8).toISOString() }, tomorrow] }))
  await load('legacy/page/list.js')
  Z.page.onInit(JSON.stringify({ key: 'dose', dose: tomorrow }))
  Z.page.build()
  tap(Z, 'Tomei')
  const [e] = JSON.parse(files.get('queue.json'))
  assert.equal(e.date, ymdOf(at(1, 8)), 'entry_date = dia da dose')
  assert.equal(e.data.schedule_id, 's1')
  assert.equal(e.data.status, 'taken')
  assert.equal(new Date(e.ts).toDateString(), new Date().toDateString(), 'ts continua o momento do toque')
})

test('legacy: Pular dose sem horário cai no dia do toque (#73)', async () => {
  const Z = reset()
  legacyGlobals(Z)
  const d = { ...ldose(2), scheduled_for: undefined }
  files.set('today.json', JSON.stringify({ ...fixture(), doses: [d] }))
  await load('legacy/page/list.js')
  Z.page.onInit(JSON.stringify({ key: 'dose', dose: d }))
  Z.page.build()
  tap(Z, 'Pulei')
  assert.equal(JSON.parse(files.get('queue.json'))[0].date, ymdOf(new Date()))
})

test('legacy: aba de remédios distingue a dose de amanhã da de hoje (#73)', async () => {
  const Z = reset()
  legacyGlobals(Z)
  files.set('today.json', JSON.stringify({ ...fixture(), doses: [
    { ...ldose(0), label: 'Dipirona', scheduled_for: at(0, 8).toISOString() },
    { ...ldose(1), label: 'Dipirona', scheduled_for: at(1, 8).toISOString() }] }))
  await load('legacy/page/list.js')
  Z.page.onInit(JSON.stringify({ key: 'meds' }))
  Z.page.build()
  const texts = Z.widgets.map((w) => w.props.text).filter((x) => typeof x === 'string')
  assert.ok(texts.includes('08:00 Dipirona'), texts.join(' | '))
  assert.ok(texts.includes('Amanhã 08:00 Dipirona'), texts.join(' | '))
})

test('legacy/utils/time: doseDate e doseDay (#73)', async () => {
  const { doseDate, doseDay } = await import('../legacy/utils/time.js')
  const now = new Date(2026, 11, 31, 23, 30)
  const tr = (k) => ({ 'day.tomorrow': 'Amanhã' })[k]
  assert.equal(doseDate(new Date(2027, 0, 1, 8).toISOString(), now), '2027-01-01')
  assert.equal(doseDate(undefined, now), '2026-12-31')
  assert.equal(doseDate('lixo', now), '2026-12-31')
  assert.equal(doseDay(new Date(2026, 11, 31, 8).toISOString(), now, tr), '')
  assert.equal(doseDay(new Date(2027, 0, 1, 8).toISOString(), now, tr), 'Amanhã')
  assert.equal(doseDay(new Date(2027, 0, 3, 8).toISOString(), now, tr), '03/01')
  assert.equal(doseDay(new Date(2026, 11, 30, 8).toISOString(), now, tr), '30/12')
})

test('legacy/utils/queue: push aceita o dia do registro separado do momento', async () => {
  const Z = reset()
  legacyGlobals(Z)
  const { push } = await import('../legacy/utils/queue.js')
  const d = new Date(2026, 4, 10, 23, 59)
  push('meds', { x: 1 }, d, '2026-05-11')
  push('mood', { x: 2 }, d)
  const [a, b] = JSON.parse(files.get('queue.json'))
  assert.equal(a.date, '2026-05-11')
  assert.equal(a.time, '23:59')
  assert.equal(b.date, '2026-05-10')
})

test('legacy: dose de ontem 23:30 aberta pelo alarme depois da meia-noite grava ontem (#73)', async () => {
  const Z = reset()
  legacyGlobals(Z)
  const late = { ...ldose(3), scheduled_for: new Date(at(-1, 23).getTime() + 30 * 6e4).toISOString() }
  files.set('today.json', JSON.stringify({ ...fixture(), doses: [late] }))
  await load('legacy/page/list.js')
  Z.page.onInit(JSON.stringify({ key: 'dose', dose: late, reminder: true }))
  Z.page.build()
  tap(Z, 'Tomei')
  const [e] = JSON.parse(files.get('queue.json'))
  assert.equal(e.date, ymdOf(at(-1, 23)))
  assert.equal(e.data.scheduled_for, late.scheduled_for)
})

test('legacy: sync reaplica o que foi registrado durante a espera (água, dose, peso); recipiente desconhecido não muda', async () => {
  const Z = reset()
  legacyGlobals(Z)
  const D = fixture().date
  const dose = fixture().doses[1]
  const q = (id, type, data) => ({ id, type, data, ts: D + 'T10:00:00.000Z', date: D, time: '10:00' })
  files.set('today.json', JSON.stringify(fixture()))
  files.set('queue.json', JSON.stringify([q('old', 'water', { container_id: 3, change: 1 })]))
  // O registro chega enquanto o pedido está em voo: o servidor já confirmou 'old' mas não conhece os novos.
  // Sem stubs (#51): troca só o request.
  const { messageBuilder } = await load('legacy/utils/message.js')
  messageBuilder.request = async () => { globalThis.__during(); return globalThis.__resp }
  await load('legacy/page/index.js')
  globalThis.__during = () => files.set('queue.json', JSON.stringify([
    q('old', 'water', { container_id: 3, change: 1 }),
    q('w1', 'water', { container_id: 3, change: 1 }),
    q('w2', 'water', { container_id: 99, change: 1 }),
    q('m1', 'meds', { medication_id: dose.medication_id, status: 'taken', schedule_id: dose.schedule_id, scheduled_for: dose.scheduled_for }),
    q('k1', 'weight', { weight_kg: 71.5, unit: 'kg' }),
    { ...q('x', 'water', { container_id: 3, change: 1 }), date: '2000-01-01' }
  ]))
  globalThis.__resp = { synced: ['old'], today: fixture(), alarms: null }
  Z.page.build()
  Z.page.sync()
  await new Promise((r) => setTimeout(r, 20))
  const T = JSON.parse(files.get('today.json'))
  assert.equal(T.water.ml, 750, 'só w1 (250 ml) reaplicado')
  assert.equal(T.doses[1].done, true)
  assert.deepEqual(T.weight, { value: 71.5, date: D, last: 71.5 })
  assert.equal(JSON.parse(files.get('queue.json')).length, 5)
  delete globalThis.__resp; delete globalThis.__during; delete messageBuilder.request
})

test('legacy: applyPending reaplica início e fim de jejum da fila', async () => {
  const Z = reset()
  legacyGlobals(Z)
  const { applyPending } = await load('legacy/utils/queue.js')
  const D = fixture().date
  const start = { id: 's', type: 'fast_start', data: { fasting_type: '18:6', target_end_time: 'T2' }, ts: 'T1', date: D }
  assert.deepEqual(applyPending({ ...fixture(), fasting: null }, [start]).fasting,
    { start_time: 'T1', target_end_time: 'T2', fasting_type: '18:6', status: 'active' })
  const end = { id: 'e', type: 'fast_end', data: {}, ts: 'T3', date: D }
  assert.equal(applyPending({ ...fixture(), fasting: { status: 'active' } }, [end]).fasting, null); delete globalThis.__during
})

test('legacy: applyPending casa a dose só pela dose, mesmo com data de outro dia (#78)', async () => {
  const Z = reset()
  legacyGlobals(Z)
  const { applyPending } = await load('legacy/utils/queue.js')
  const T = fixture()
  const dose = T.doses[1]
  const m = (date) => ({ id: 'm', type: 'meds', data: { medication_id: dose.medication_id, status: 'taken', schedule_id: dose.schedule_id, scheduled_for: dose.scheduled_for }, ts: 'T1', date })
  assert.equal(applyPending(T, [m('2099-01-02')]).doses[1].done, true, 'dose de amanhã marcada na espera')
  assert.equal(applyPending(T, [m('2000-01-01')]).doses[1].done, true, 'dose de ontem aberta pelo alarme')
  // tipos do dia continuam filtrados pela data
  const w = { id: 'w', type: 'water', data: { container_id: 3, change: 1 }, ts: 'T1', date: '2000-01-01' }
  assert.equal(applyPending(T, [w]).water.ml, T.water.ml)
})

test('legacy: coroa no jejum muda as horas e deriva o fasting_type enviado', async () => {
  const Z = reset()
  legacyGlobals(Z)
  files.set('today.json', JSON.stringify({ ...fixture(), fasting: null, fastingPrefs: { fasting_type: '16:8', hours: 16 } }))
  await load('legacy/page/fasting.js')
  Z.page.build()
  Z.crown(0, 1)
  Z.crown(0, 1)
  tap(Z, 'Iniciar')
  const q = JSON.parse(files.get('queue.json'))
  assert.equal(q.at(-1).data.fasting_type, '18:6')
  assert.equal(JSON.parse(files.get('today.json')).fasting.fasting_type, '18:6')
})

test('legacy: sendEntry de humor converte 1-5 para a escala 10-90 do servidor (como o modern)', async () => {
  const Z = reset()
  legacyGlobals(Z)
  globalThis.settings = { settingsStorage: { getItem: (k) => ({ server: 'https://sf.test', apiKey: 'k' })[k] } }
  const { sendEntry } = await load('legacy/app-side/api.js')
  const bodies = []
  globalThis.fetch = async ({ url, body }) => { bodies.push(JSON.parse(body)); return { status: 200, body: '{}' } }
  for (const v of [1, 2, 3, 4, 5]) await sendEntry({ type: 'mood', date: '2026-10-24', data: { mood_value: v } })
  assert.deepEqual(bodies.map((b) => b.mood_value), [10, 30, 50, 70, 90])
  assert.equal(bodies[1].entry_date, '2026-10-24')
  // sem validação, igual ao modern: valor inválido não vira cru
  await sendEntry({ type: 'mood', date: '2026-10-24', data: { mood_value: 0 } })
  assert.equal(bodies.at(-1).mood_value, -10)
})
