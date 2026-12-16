// Logs no celular (modern, #61): buffer do side service (app-side/log.js), registro no onRequest
// (app-side/index.js) e card "Diagnóstico" + modo de falha das configurações (setting/index.js).
// Nunca entram API key, endereço do servidor nem o conteúdo dos registros.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { load, reset } from './helpers.mjs'
import { routes, sendRoutes, DAY } from './fixtures/full-routes.mjs'
import * as core from '../utils/log-core.js'

const { MAX_PHONE, SHOW_MAX } = core

const KEY = 'sk-modern-segredo-1234'
const SERVER = 'https://minha-casa.example:8443'
const HOST = 'minha-casa.example:8443'
const now = () => Math.floor(Date.now() / 1000)

// ---------- utils/log-core.js (núcleo que o celular e as configurações importam) ----------

test('log-core: redact, codeOf/msgOf, makeEntry, append, idOf/without, parse e formatLine', () => {
  assert.equal(core.redact(`GET ${SERVER}/a?k=${KEY} Bearer ${KEY}`, { apiKey: KEY, server: SERVER }), 'GET https://<server>/a Bearer ***')
  assert.equal(core.redact(null), '')
  assert.equal(core.redact('abc', { apiKey: 'abc', server: 'sem-esquema' }), 'abc')
  assert.equal(core.redact('x'.repeat(500)).length, core.MSG_MAX)
  assert.equal(core.codeOf(new Error('err.timeout')), 'err.timeout')
  assert.equal(core.codeOf({ code: 2 }), 'code:2')
  assert.equal(core.codeOf({ code: {} }), undefined)
  assert.equal(core.codeOf(null), undefined)
  assert.equal(core.msgOf(null), '')
  assert.equal(core.msgOf({ message: null }), '')
  assert.equal(core.msgOf(42), '42')
  assert.deepEqual(core.makeEntry('w', 'p'), { t: now(), l: 'w', s: 'p', tag: '', msg: '' })
  const a = { t: 100, l: 'e', s: 'w', tag: 'sync', msg: 'x' }
  assert.deepEqual(core.append(null, [a, null, { ...a, t: 130 }, { ...a, t: 125, n: 2 }], 10), [{ ...a, t: 130, n: 2 }, { ...a, t: 125, n: 2 }])
  assert.deepEqual(core.append([a], undefined, 5), [a])
  assert.equal(core.idOf({ ...a, code: 'c', n: 3 }), '100|e|w|sync|c|x|3')
  const b = { ...a, msg: 'b' }
  assert.deepEqual(core.without([a, b], [a]), [b])
  assert.deepEqual(core.without(null, null), [])
  assert.deepEqual(core.parse([a]), [a])
  assert.deepEqual(core.parse('{}'), [])
  const t = new Date(2026, 0, 5, 7, 3).getTime() / 1000
  assert.equal(core.formatLine({ t, s: 'w', tag: 'sync', code: 'err.offline', msg: 'm', n: 3 }, { w: 'relógio' }), '05/01 07:03 · relógio · sync · err.offline · m (x3)')
  assert.match(core.formatLine({ t: 'x', s: 'c', tag: 'b', n: 1 }), /^\d\d\/\d\d \d\d:\d\d · c · b$/)
})

// ---------- app-side/log.js ----------

const first = reset({ settings: { server: SERVER, apiKey: KEY } })
const side = await load('app-side/log.js')
await load('app-side/index.js')
const service = first.side
const stored = (settings) => JSON.parse(settings.logs || '[]')

test('logPhone grava entrada do celular sanitizada com a config salva', () => {
  const settings = { server: SERVER, apiKey: KEY }
  reset({ settings })
  side.logPhone('e', 'sync', new Error(`POST ${SERVER}/api/x?k=${KEY}: HTTP 500 - ${KEY}`))
  side.logPhone('w', 'request', 'err.badMethod')
  const list = stored(settings)
  assert.deepEqual(list.map((e) => [e.l, e.s, e.tag]), [['e', 'p', 'sync'], ['w', 'p', 'request']])
  assert.equal(list[0].msg, 'POST https://<server>/api/x HTTP 500')
  assert.equal(list[1].code, 'err.badMethod')
  assert.ok(!settings.logs.includes(KEY) && !settings.logs.includes(HOST), settings.logs)
})

test('mergeWatch: sanitiza de novo, força s = relógio, normaliza nível/tag/contador e ignora lixo', () => {
  const settings = { server: SERVER, apiKey: KEY }
  reset({ settings })
  side.mergeWatch([
    { t: 10, l: 'e', s: 'p', tag: 'sync'.repeat(10), code: `code ${KEY}`, msg: `falha em ${SERVER}/x?k=${KEY}`, n: 3 },
    { t: 11, l: 'i', tag: 'boot', msg: 'ok', n: 1 },
    { msg: 'sem t' },
    null,
    'lixo'
  ])
  const list = stored(settings)
  assert.deepEqual(list.map((e) => [e.t, e.s, e.l, e.tag.length]), [[10, 'w', 'e', 24], [11, 'w', 'w', 4], [0, 'w', 'w', 0]])
  const byT = Object.fromEntries(list.map((e) => [e.t, e]))
  assert.equal(byT[10].code, 'code ***')
  assert.equal(byT[10].msg, 'falha em https://<server>/x')
  assert.equal(byT[10].n, 3)
  assert.equal(byT[11].n, undefined)
  assert.equal(byT[11].code, undefined)
  assert.equal(byT[0].msg, 'sem t')
  assert.ok(!settings.logs.includes(KEY) && !settings.logs.includes(HOST), settings.logs)
})

test('mergeWatch sem lista, lista vazia ou não-array não grava nada', () => {
  const settings = {}
  reset({ settings })
  side.mergeWatch(undefined)
  side.mergeWatch([])
  side.mergeWatch('lixo')
  assert.equal(settings.logs, undefined)
})

test('settingsLib que lança: logPhone e mergeWatch não lançam', () => {
  const Z = reset()
  Z.settings = { getItem() { throw new Error('storage') }, setItem() { throw new Error('storage') } }
  assert.doesNotThrow(() => side.logPhone('e', 'sync', 'x'))
  assert.doesNotThrow(() => side.mergeWatch([{ t: 1, msg: 'y' }]))
})

test('buffer do celular limitado a MAX_PHONE (mais antigo sai) e lixo guardado é descartado', () => {
  const settings = { logs: '{quebrado' }
  reset({ settings })
  side.mergeWatch(Array.from({ length: MAX_PHONE + 5 }, (_, i) => ({ t: i * 100, l: 'e', tag: 't', msg: String(i) })))
  const list = stored(settings)
  assert.equal(list.length, MAX_PHONE)
  assert.equal(list[0].msg, '5')
  assert.equal(list.at(-1).msg, String(MAX_PHONE + 4))
})

// ---------- app-side/index.js ----------

const run = async (method, params) => {
  let out
  await service.onRequest({ method, params }, (err, r) => { out = r })
  return out
}

test('sync: logs do relógio entram antes dos registros e a resposta só ganha logsOk', async () => {
  const settings = { server: SERVER, apiKey: KEY }
  reset({ settings, routes: { ...routes(DAY), ...sendRoutes(DAY) } })
  const r = await run('sync', { date: DAY, entries: [{ id: '1', type: 'mood', data: { mood_value: 3 }, date: DAY, time: '09:00', today: true }], logs: [{ t: 5, l: 'e', tag: 'reminders', msg: `x ${KEY}` }] })
  assert.deepEqual(Object.keys(r).sort(), ['alarms', 'catalog', 'config', 'day', 'logsOk', 'sensorMode', 'synced'])
  assert.deepEqual(r.synced, ['1'])
  assert.deepEqual(stored(settings), [{ t: 5, l: 'e', s: 'w', tag: 'reminders', msg: 'x ***' }])
})

test('sync sem params.logs (ou sem params) não grava nada', async () => {
  const settings = { server: SERVER, apiKey: KEY }
  reset({ settings, routes: routes(DAY) })
  const r = await run('sync', { date: DAY })
  assert.equal(r.error, undefined)
  assert.equal('logsOk' in r, false)
  await run('sync', undefined)
  assert.equal(settings.logs, undefined)
})

test('sync que falha: logs do relógio ficam guardados e o erro do celular entra, sem chave nem servidor', async () => {
  const settings = { server: SERVER, apiKey: KEY }
  reset({ settings, routes: { '/api/v2/measurements/water-intake': { status: 500, body: JSON.stringify({ message: `chave ${KEY}` }) } } })
  const r = await run('sync', { entries: [{ id: 'a', type: 'water', data: { change: 1, container_id: 3 }, date: DAY, time: '09:00', today: true }], logs: [{ t: 5, l: 'w', tag: 'sensors', msg: 'm' }] })
  assert.deepEqual(Object.keys(r).sort(), ['config', 'error', 'logsOk', 'sensorMode', 'synced'])
  assert.match(r.error, /HTTP 500/)
  const list = stored(settings)
  assert.deepEqual(list.map((e) => [e.s, e.l, e.tag]), [['w', 'w', 'sensors'], ['p', 'e', 'sync']])
  assert.match(list[1].msg, /HTTP 500/)
  assert.ok(!settings.logs.includes(KEY) && !settings.logs.includes(HOST), settings.logs)
})

test('sync offline: resposta mantém offline e o erro vira log', async () => {
  const settings = { server: SERVER, apiKey: KEY }
  const Z = reset({ settings })
  const real = globalThis.fetch
  globalThis.fetch = async () => { throw new Error('rede caiu') }
  try {
    const r = await run('sync', { entries: [{ id: 'a', type: 'mood', data: { mood_value: 1 }, date: DAY, time: '09:00', today: true }] })
    assert.equal(r.offline, true)
  } finally { globalThis.fetch = real }
  assert.deepEqual(stored(settings).map((e) => [e.s, e.l, e.tag, e.msg]), [['p', 'e', 'sync', 'rede caiu']])
  assert.ok(Z)
})

test('day que falha vira log do celular; a resposta continua { error }', async () => {
  const settings = { server: SERVER, apiKey: KEY }
  reset({ settings, routes: routes() })
  const r = await run('day', { date: 'amanhã' })
  assert.deepEqual(r, { error: 'err.badDate' })
  assert.deepEqual(stored(settings), [{ t: now(), l: 'e', s: 'p', tag: 'day', code: 'err.badDate', msg: '' }])
})

test('day ok e config não gravam log', async () => {
  const settings = { server: SERVER, apiKey: KEY }
  reset({ settings, routes: routes(DAY) })
  assert.ok((await run('day', { date: DAY })).day)
  assert.ok((await run('config')).config)
  assert.equal(settings.logs, undefined)
})

test('método desconhecido: aviso do celular e a mesma resposta err.badMethod', async () => {
  const settings = { server: SERVER, apiKey: KEY }
  reset({ settings })
  assert.deepEqual(await run('outro', {}), { error: 'err.badMethod' })
  assert.deepEqual(stored(settings), [{ t: now(), l: 'w', s: 'p', tag: 'request', code: 'err.badMethod', msg: '' }])
})

// ---------- setting/index.js: card "Diagnóstico" e modo de falha ----------

globalThis.Section = (props, children) => ({ type: 'Section', props, children })
globalThis.View = (props, children) => ({ type: 'View', props, children })
globalThis.Text = (props, children) => ({ type: 'Text', props, children })
globalThis.TextInput = (props) => ({ type: 'TextInput', props })
globalThis.Select = (props) => ({ type: 'Select', props })
globalThis.Button = (props) => ({ type: 'Button', props })

const nodes = (n, pred, out = []) => {
  if (!n) return out
  if (pred(n)) out.push(n)
  if (Array.isArray(n.children)) n.children.forEach((c) => nodes(c, pred, out))
  return out
}
const texts = (root) => nodes(root, (n) => n.type === 'Text' && typeof n.children === 'string').map((n) => n.children)
const buttons = (root) => nodes(root, (n) => n.type === 'Button')
const diag = (root) => nodes(root, (n) => n.type === 'View' && (n.children || []).some((c) => c.children === 'Diagnóstico'))[0]
async function settingsPage(m, lang) {
  const Z = reset()
  if (lang) Z.lang = lang
  await load('setting/index.js')
  const settingsStorage = { getItem: (k) => m.get(k), setItem: (k, v) => m.set(k, v) }
  return { Z, build: () => Z.setting.build({ settingsStorage }) }
}
const entry = (i, s = 'w') => ({ t: new Date(2026, 9, 24, 9, i).getTime() / 1000, l: 'e', s, tag: 'sync', msg: `m${i}` })

test('configurações: Diagnóstico vazio mostra o aviso, sem botão, antes das dicas, no estilo dos cards, e não grava log', async () => {
  const m = new Map()
  const { build } = await settingsPage(m)
  const root = build()
  const card = diag(root)
  assert.ok(card, 'card Diagnóstico')
  assert.equal(card.props.style.backgroundColor, '#1e293b')
  assert.equal(card.props.style.borderRadius, '14px')
  assert.deepEqual(texts(card), ['Diagnóstico', 'Últimos erros do relógio, do celular e desta página. Chave de API, servidor e seus registros nunca entram.', 'Nenhum erro registrado.'])
  assert.equal(buttons(root).length, 0)
  assert.equal(root.children.indexOf(card), root.children.length - 2, 'logo antes do card de dicas')
  assert.ok(!m.has('logs') && !m.has('logsClearAt'))
  m.set('logs', '{quebrado')
  assert.ok(texts(diag(build())).includes('Nenhum erro registrado.'))
})

test('configurações: mostra os últimos SHOW_MAX, mais novo primeiro, com rótulo da origem', async () => {
  const list = Array.from({ length: SHOW_MAX + 5 }, (_, i) => entry(i, ['w', 'p', 'c'][i % 3]))
  const m = new Map([['logs', JSON.stringify(list)]])
  const { build } = await settingsPage(m)
  const lines = texts(diag(build())).slice(2)
  assert.equal(lines.length, SHOW_MAX)
  assert.match(lines[0], new RegExp(`· (relógio|celular|config) · sync · m${list.length - 1}$`))
  assert.match(lines.at(-1), / · m5$/)
  assert.ok(lines.some((l) => l.includes(' · relógio · ')) && lines.some((l) => l.includes(' · celular · ')) && lines.some((l) => l.includes(' · config · ')))
  const [b] = buttons(build())
  assert.equal(b.props.style.color, '#f59e0b')
})

test('configurações: Limpar logs pede o 2º toque em até 10 s e só então apaga', async () => {
  const m = new Map([['logs', JSON.stringify([entry(1)])]])
  const { Z, build } = await settingsPage(m)
  let [b] = buttons(build())
  assert.equal(b.props.label, 'Limpar logs')
  b.props.onClick()
  assert.equal(m.get('logsClearAt'), String(Date.now()))
  assert.equal(JSON.parse(m.get('logs')).length, 1, '1º toque não apaga')
  ;[b] = buttons(build())
  assert.equal(b.props.label, 'Toque de novo para apagar os logs')
  Z.clock.advance(11000) // passou do prazo: o toque arma de novo
  b.props.onClick()
  assert.equal(JSON.parse(m.get('logs')).length, 1)
  assert.equal(m.get('logsClearAt'), String(Date.now()))
  Z.clock.advance(3000)
  ;[b] = buttons(build())
  b.props.onClick()
  assert.equal(m.get('logs'), '[]')
  assert.equal(m.get('logsClearAt'), '')
  assert.equal(buttons(build()).length, 0)
  // marca no futuro (relógio voltou): não conta como armado
  m.set('logs', JSON.stringify([entry(2)]))
  m.set('logsClearAt', String(Date.now() + 5000))
  assert.equal(buttons(build())[0].props.label, 'Limpar logs')
})

test('configurações: build que lança grava o erro (sem chave/servidor, sem laço) e mostra aviso + Diagnóstico', async () => {
  const m = new Map([['apiKey', KEY], ['server', SERVER], ['logs', JSON.stringify([entry(1)])]])
  const { Z, build } = await settingsPage(m)
  const get = Z.setting
  // O storage lança ao ler o modo: o corpo normal do build falha.
  const storage = { getItem: (k) => { if (k === 'sensorMode') throw new Error(`quebrou em ${SERVER} com ${KEY}`); return m.get(k) }, setItem: (k, v) => m.set(k, v) }
  let root = get.build({ settingsStorage: storage })
  assert.equal(texts(root)[0], 'Parte desta página falhou; o erro foi registrado no Diagnóstico.')
  assert.ok(diag(root), 'card Diagnóstico no modo de falha')
  const list = JSON.parse(m.get('logs'))
  assert.equal(list.length, 2)
  assert.deepEqual([list[1].l, list[1].s, list[1].tag], ['e', 'c', 'settings'])
  assert.equal(list[1].msg, 'quebrou em https://<server> com ***')
  assert.ok(!m.get('logs').includes(KEY) && !m.get('logs').includes(HOST))
  assert.ok(texts(root).some((x) => x.includes(' · config · settings · quebrou em https://<server>')))
  // rebuild logo em seguida (o storage mudou): o mesmo erro não é gravado de novo
  const before = m.get('logs')
  get.build({ settingsStorage: storage })
  assert.equal(m.get('logs'), before)
  // depois de 60 s volta a gravar
  Z.clock.advance(61000)
  get.build({ settingsStorage: storage })
  assert.equal(JSON.parse(m.get('logs')).length, 3)
  // storage que lança em tudo: só o aviso, sem card e sem lançar
  root = get.build({ settingsStorage: { getItem() { throw new Error('x') }, setItem() {} } })
  assert.deepEqual(texts(root), ['Parte desta página falhou; o erro foi registrado no Diagnóstico.'])
  assert.ok(build())
})

test('configurações: falha com buffer vazio grava a primeira entrada', async () => {
  const m = new Map()
  const { Z } = await settingsPage(m)
  const storage = { getItem: (k) => { if (k === 'syncRoute') throw new Error('rota'); return m.get(k) }, setItem: (k, v) => m.set(k, v) }
  Z.setting.build({ settingsStorage: storage })
  assert.deepEqual(JSON.parse(m.get('logs')), [{ t: now(), l: 'e', s: 'c', tag: 'settings', msg: 'rota' }])
})

test('configurações em en-US: textos do Diagnóstico traduzidos', async () => {
  const m = new Map([['logs', JSON.stringify([entry(1, 'p')])]])
  const { build } = await settingsPage(m, 'en-US')
  const root = build()
  const all = texts(root)
  assert.ok(all.includes('Diagnostics') && all.some((x) => x.includes(' · phone · sync · m1')), all.join(' | '))
  assert.equal(buttons(root)[0].props.label, 'Clear logs')
})

test('config leva os logs do relógio (Wi-Fi puro) e responde logsOk; reenvio do mesmo lote não duplica', async () => {
  const settings = { server: SERVER, apiKey: KEY }
  reset({ settings })
  const logs = [{ t: 5, l: 'e', tag: 'sync', msg: 'x' }]
  assert.equal((await run('config', { logs })).logsOk, true)
  assert.equal((await run('config', { logs })).logsOk, true)
  assert.equal(stored(settings).length, 1)
  assert.equal('logsOk' in (await run('config')), false)
})

test('mergeWatch: storage que falha ao gravar devolve sem logsOk (o relógio guarda para depois)', async () => {
  const settings = { server: SERVER, apiKey: KEY }
  const Z = reset({ settings })
  Z.settings.setItem = () => { throw new Error('cheio') }
  const r = await run('config', { logs: [{ t: 5, l: 'e', tag: 'sync', msg: 'x' }] })
  assert.equal('logsOk' in r, false)
})

test('redact: host em qualquer caixa e sem porta, IP, texto do servidor, JSON e aspas não passam', () => {
  const k = { apiKey: 'sk-abcdef', server: 'https://user:pw@Sparky.Example.com:3010/' }
  assert.equal(core.redact('Failed to connect to sparky.example.com/192.168.1.5:3010', k), 'Failed to connect to <server>/<ip>')
  assert.equal(core.redact('Unable to resolve host "sparky.example.com"', k), 'Unable to resolve host "…"')
  assert.equal(core.redact('GET https://outro.host:1/api/x failed', k), 'GET https://<server>/api/x failed')
  assert.equal(core.redact('POST /api/v2/x: HTTP 400 - invalid input syntax for type numeric: "banana 2x"', k), 'POST /api/v2/x: HTTP 400')
  assert.equal(core.redact(`Unexpected token 'R', "Rivotril 2mg taken" is not valid JSON`, k), 'SyntaxError')
  assert.equal(core.redact('connect fe80::1:2:3 refused', k), 'connect <ip> refused')
  assert.equal(core.msgOf(new SyntaxError('Unexpected token R in "Rivotril"')), 'SyntaxError')
  assert.equal(core.redact('sem servidor', { server: 'https://[::1]:80' }), 'sem servidor')
})

test('without: entrada que ganhou contador depois do envio fica só com o que veio depois', () => {
  const a = { t: 1, l: 'e', s: 'w', tag: 'a', msg: 'm' }
  assert.deepEqual(core.without([{ ...a, t: 30, n: 3 }], [a]), [{ ...a, t: 30, n: 2 }])
  assert.deepEqual(core.without([{ ...a, t: 30, n: 2 }], [a]), [{ ...a, t: 30 }])
  assert.deepEqual(core.without([a, { ...a, msg: 'b' }], [a, null]), [{ ...a, msg: 'b' }])
})

test('redact: servidor sem esquema, HTTP antes do JSON, erro de JSON do JSC, IPv6 curto e texto enorme', () => {
  const k = { server: 'Casa.lan:3000' }
  assert.equal(core.redact('Expected URL scheme but was casa.lan:3000/api', k), 'Expected URL scheme but was <server>/api')
  assert.equal(core.redact('POST /api/x: HTTP 400 - Unexpected token } in JSON at position 5'), 'POST /api/x: HTTP 400')
  assert.equal(core.redact(`JSON Parse error: Unrecognized token 'R'`), 'SyntaxError')
  assert.equal(core.redact('connect [fe80::1]:3000 refused'), 'connect <ip> refused')
  assert.equal(core.redact('err.timeout'), 'err.timeout')
  const t0 = Date.now()
  assert.ok(core.redact('a'.repeat(100000) + '/'.repeat(100000)).length <= core.MSG_MAX)
  assert.ok(Date.now() - t0 < 1000)
  assert.equal(core.redact('x', { server: 'ab' }), 'x', 'host curto demais não é trocado')
  assert.equal(core.redact('GET https://a.b/x', { server: 'https://' }), 'GET https://<server>/x', 'servidor só com esquema não apaga a palavra https')
})

test('without: outra ocorrência igual e mais nova, com o mesmo n, não sai', () => {
  const a = { t: 1, l: 'e', s: 'w', tag: 'a', msg: 'm' }
  assert.deepEqual(core.without([{ ...a, t: 500 }], [a]), [{ ...a, t: 500 }])
})

test('mergeWatch: reenvio de entrada que cresceu atualiza o contador em vez de somar', async () => {
  const settings = { server: SERVER, apiKey: KEY }
  reset({ settings })
  const a = { t: 100, l: 'e', tag: 'sync', msg: 'x' }
  await run('config', { logs: [a] })
  await run('config', { logs: [{ ...a, t: 130, n: 2 }] })
  await run('config', { logs: [{ ...a, t: 900 }] })
  assert.deepEqual(stored(settings).map((e) => [e.t, e.n]), [[130, 2], [900, undefined]])
})

test('mergeWatch: erro antigo já guardado e uma rajada muito depois ficam separados, na ordem', async () => {
  const settings = { server: SERVER, apiKey: KEY }
  reset({ settings })
  const a = { t: 100, l: 'e', tag: 'sync', msg: 'x' }
  await run('config', { logs: [a] })
  await run('config', { logs: [{ ...a, t: 50000, n: 3 }] })
  assert.deepEqual(stored(settings).map((e) => [e.t, e.n]), [[100, undefined], [50000, 3]])
  reset({ settings: (settings.logs = undefined, settings) })
  await run('config', { logs: [a] })
  await run('config', { logs: [{ ...a, t: 9000 }, { ...a, t: 50000, n: 2 }] })
  assert.deepEqual(stored(settings).map((e) => e.t), [100, 9000, 50000])
})

test('redact: corte de texto enorme não deixa meio host, meio IP nem conteúdo entre aspas', () => {
  const k = { server: 'casa.lan:3000' }
  assert.equal(core.redact('"' + 'q'.repeat(1011) + '" at casa.lan:3000', k), '"…" at <server>')
  assert.equal(core.redact('"' + 'q'.repeat(1008) + '" at 192.168.10.20', k), '"…" at <ip>')
  assert.equal(core.redact('fail "secretnote ' + 'q'.repeat(1100) + '" y', k), 'fail "…" y')
  assert.equal(core.redact('fail "secretnote ' + 'q'.repeat(1100), k), 'fail "…')
  assert.equal(core.redact('x '.repeat(600) + 'casa.lan:3000', k).includes('casa'), false)
})

test('redact: aspas misturadas ou sem fechamento e texto enorme de aspas, em tempo linear', () => {
  assert.equal(core.redact('Loading…"secret note'), 'Loading…"…')
  assert.equal(core.redact('"Banana split” ok'), '"…" ok')
  assert.equal(core.redact('“Banana split" ok'), '"…" ok')
  assert.equal(core.redact("can't save"), "can't save")
  const t0 = Date.now()
  core.redact('x“'.repeat(50000))
  core.redact('“'.repeat(50000))
  assert.ok(Date.now() - t0 < 500)
})
