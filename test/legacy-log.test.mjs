// Logs no legacy (API 1.0), #61: núcleo copiado, buffer do relógio em arquivo, envio no sync, buffer do
// celular e card "Diagnóstico" das configurações. Nunca entram API key, endereço do servidor nem registros.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { load, reset, tap } from './helpers.mjs'
import { files, legacyGlobals } from './legacy-globals.mjs'

const KEY = 'sk-legacy-segredo-9876'
const SERVER = 'https://minha-casa.example:8443'
const HOST = 'minha-casa.example:8443'
const fixture = () => JSON.parse(readFileSync(new URL('./fixtures/today.json', import.meta.url)))
const fresh = (today) => { const Z = reset(); legacyGlobals(Z); if (today !== undefined) files.set('today.json', JSON.stringify(today)); return Z }
const watchLogs = () => JSON.parse(files.get('logs.json') || '[]')
const tick = () => new Promise((r) => setTimeout(r, 10))
// console.log do log.js: silencioso nos testes, mas guardado para conferir.
const printed = []
const realConsole = globalThis.console
globalThis.console = { ...realConsole, log: (...a) => printed.push(a.join(' ')) }

fresh()
const core = await load('legacy/utils/log-core.js')
const log = await load('legacy/utils/log.js')
const { messageBuilder } = await load('legacy/utils/message.js')
const { t } = await load('legacy/lib/i18n.js')

// ---------- núcleo: cópia idêntica e todos os ramos ----------

test('legacy/utils/log-core.js é cópia idêntica de utils/log-core.js', () => {
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
  assert.equal(read('legacy/utils/log-core.js'), read('utils/log-core.js'))
})

test('legacy log-core redact: chave, host, Bearer, query, espaços, corte e entradas vazias', () => {
  const keys = { apiKey: KEY, server: SERVER + '/api' }
  const s = core.redact(`GET ${SERVER}/api/x?apiKey=${KEY}&a=1 falhou  com\n Bearer ${KEY} e /api/y?q=2`, keys)
  assert.ok(!s.includes(KEY) && !s.includes(HOST), s)
  assert.match(s, /<server>\/api\/x falhou com Bearer \*\*\* e \/api\/y$/)
  assert.equal(core.redact(null), '')
  assert.equal(core.redact(undefined, {}), '')
  assert.equal(core.redact('abc def', { apiKey: 'abc', server: 'sem-esquema' }), 'abc def', 'chave curta e servidor sem esquema ficam')
  const long = core.redact('x'.repeat(500))
  assert.equal(long.length, core.MSG_MAX)
  assert.ok(long.endsWith('…'))
})

test('legacy log-core codeOf/msgOf/makeEntry', () => {
  assert.equal(core.codeOf('err.offline'), 'err.offline')
  assert.equal(core.codeOf(new Error('err.timeout')), 'err.timeout')
  assert.equal(core.codeOf({ code: 2 }), 'code:2')
  assert.equal(core.codeOf({ code: 'E1', message: 'x' }), 'code:E1')
  assert.equal(core.codeOf({ code: {} }), undefined)
  assert.equal(core.codeOf('texto'), undefined)
  assert.equal(core.codeOf(null), undefined)
  assert.equal(core.msgOf(null), '')
  assert.equal(core.msgOf({ message: null }), '')
  assert.equal(core.msgOf(new Error('boom')), 'boom')
  assert.equal(core.msgOf('err.offline'), '')
  assert.equal(core.msgOf(42), '42')
  const e = core.makeEntry('e', 'w', 'x'.repeat(40), { code: KEY, message: `falhou ${KEY}` }, { apiKey: KEY }, 5000)
  assert.deepEqual(e, { t: 5, l: 'e', s: 'w', tag: 'x'.repeat(24), code: 'code:***', msg: 'falhou ***' })
  const d = core.makeEntry('w', 'p')
  assert.deepEqual(d, { t: Math.floor(Date.now() / 1000), l: 'w', s: 'p', tag: '', msg: '' })
})

test('legacy log-core append: dedupe em 60 s, lixo ignorado, corte em max; idOf/without/parse', () => {
  const a = { t: 100, l: 'e', s: 'w', tag: 'sync', msg: 'x' }
  let out = core.append(null, [a, null, 'lixo', { ...a, t: 130 }, { ...a, t: 125, n: 2 }], 10)
  assert.deepEqual(out, [{ ...a, t: 130, n: 2 }, { ...a, t: 125, n: 2 }], 'repetida volta no tempo não soma')
  out = core.append([a, null], [{ ...a, t: 200 }, { ...a, msg: 'y', t: 201 }], 2)
  assert.deepEqual(out.map((e) => e.msg), ['x', 'y'])
  assert.equal(out[0].t, 200)
  assert.deepEqual(core.append([a], undefined, 5), [a])
  assert.equal(core.append([], Array.from({ length: 5 }, (_, i) => ({ ...a, msg: String(i) })), 3).map((e) => e.msg).join(), '2,3,4')
  assert.equal(core.idOf(a), '100|e|w|sync||x|1')
  assert.equal(core.idOf({ ...a, code: 'c', n: 3 }), '100|e|w|sync|c|x|3')
  const b = { ...a, msg: 'b' }
  assert.deepEqual(core.without([a, b], [a]), [b])
  assert.deepEqual(core.without(null, null), [])
  assert.deepEqual(core.without([a], undefined), [a])
  assert.deepEqual(core.parse(JSON.stringify([a, null, 1])), [a])
  assert.deepEqual(core.parse([a]), [a])
  assert.deepEqual(core.parse('{x'), [])
  assert.deepEqual(core.parse('{}'), [])
  assert.deepEqual(core.parse(undefined), [])
})

test('legacy log-core formatLine: data local, rótulo, código, texto e contador', () => {
  const t = new Date(2026, 0, 5, 7, 3).getTime() / 1000
  assert.equal(core.formatLine({ t, s: 'w', tag: 'sync', code: 'err.offline', msg: 'm', n: 3 }, { w: 'relógio' }), '05/01 07:03 · relógio · sync · err.offline · m (x3)')
  const t2 = new Date(2026, 10, 15, 13, 45).getTime() / 1000
  assert.equal(core.formatLine({ t: t2, s: 'p', tag: 'a', msg: '' }), '15/11 13:45 · p · a')
  assert.match(core.formatLine({ t: 'x', s: 'c', tag: 'b', n: 1 }), /^\d\d\/\d\d \d\d:\d\d · c · b$/)
})

// ---------- relógio: legacy/utils/log.js ----------

test('legacy log: logError/logWarn gravam na hora, sanitizados com a config salva, e imprimem uma linha', () => {
  fresh()
  files.set('sp:config', JSON.stringify({ apiKey: KEY, server: SERVER }))
  printed.length = 0
  log.logError('sync', new Error(`POST ${SERVER}/api/x?k=${KEY}: HTTP 500 - ${KEY}`))
  log.logWarn('reminders', 'err.offline')
  const list = watchLogs()
  assert.equal(list.length, 2)
  assert.deepEqual(list.map((e) => [e.l, e.s, e.tag]), [['e', 'w', 'sync'], ['w', 'w', 'reminders']])
  assert.equal(list[1].code, 'err.offline')
  const raw = files.get('logs.json')
  assert.ok(!raw.includes(KEY) && !raw.includes(HOST), raw)
  assert.equal(printed.length, 2)
  assert.ok(!printed.join().includes(KEY))
  assert.deepEqual(log.loadLogs(), list)
})

test('legacy log: config nula ou ausente, sem console e sem hmFS não lançam', () => {
  fresh()
  files.set('sp:config', 'null')
  log.logError('boot', 'x')
  assert.equal(watchLogs().length, 1)
  const c = globalThis.console
  globalThis.console = undefined
  try { log.logWarn('boot', 'y') } finally { globalThis.console = c }
  globalThis.console = { log: undefined }
  try { log.logWarn('boot', 'z') } finally { globalThis.console = c }
  assert.equal(watchLogs().length, 3)
  globalThis.console = { log() { throw new Error('console') } }
  try { log.logWarn('boot', 'w') } finally { globalThis.console = c }
  assert.equal(watchLogs().length, 3, 'console que lança: nada grava, nada lança')
  const fs = globalThis.hmFS
  globalThis.hmFS = undefined
  try {
    log.logError('boot', 'sem fs')
    assert.deepEqual(log.loadLogs(), [])
    log.ackLogs([{ t: 1 }])
  } finally { globalThis.hmFS = fs }
  globalThis.hmFS = { ...fs, stat() { throw new Error('fs') }, open() { throw new Error('fs') } }
  try {
    assert.deepEqual(log.loadLogs(), [])
    log.logError('boot', 'falha de escrita')
  } finally { globalThis.hmFS = fs }
  globalThis.hmFS = { ...fs, SysProGetChars: undefined }
  try {
    files.set('config.json', 'null')
    log.logError('boot', 'config em arquivo')
  } finally { globalThis.hmFS = fs }
  files.set('logs.json', '{quebrado')
  assert.deepEqual(log.loadLogs(), [])
})

test('legacy log: ackLogs tira só o enviado; vazio ou inválido não lança', () => {
  fresh()
  log.logError('sync', 'a')
  const sent = log.loadLogs()
  log.logError('sync', 'b')
  log.ackLogs(sent)
  assert.deepEqual(watchLogs().map((e) => e.msg), ['b'])
  log.ackLogs([])
  log.ackLogs(undefined)
  log.ackLogs([null]) // idOf(null) lança dentro: engolido
  assert.deepEqual(watchLogs().map((e) => e.msg), ['b'])
})

// ---------- relógio: pontos de log e envio no sync ----------

test('legacy sync: logs vão em params.logs só se houver, e saem só com logsOk; em falha de transporte ficam', async () => {
  const Z = fresh(fixture())
  files.set('sp:config', JSON.stringify({ apiKey: KEY, server: SERVER }))
  log.logError('reminders', 'velho')
  await load('legacy/page/index.js')
  Z.page.build()
  const asked = []
  let resp
  messageBuilder.request = async (p) => { asked.push(JSON.parse(JSON.stringify(p))); if (resp instanceof Error) throw resp; return resp }
  try {
    resp = new Error('Timed out in 60000ms.')
    await Z.page.sync(); await tick()
    assert.deepEqual(asked[0].params.logs.map((e) => e.msg), ['velho'])
    assert.deepEqual(watchLogs().map((e) => [e.l, e.tag, e.msg]), [['e', 'reminders', 'velho'], ['w', 'sync', 'Timed out in 60000ms.']], 'falha de transporte: ficam e o aviso entra')
    resp = { synced: [], error: `POST ${SERVER}/api/v2/x?token=${KEY}: HTTP 500` } // celular antigo/sem logsOk: nada sai
    await Z.page.sync(); await tick()
    assert.equal(asked[1].params.logs.length, 2)
    assert.equal(watchLogs().length, 2, 'sem logsOk ficam; o erro do celular não é duplicado no relógio')
    resp = { synced: [], error: 'HTTP 500', logsOk: true }
    await Z.page.sync(); await tick()
    assert.deepEqual(watchLogs(), [])
    resp = {}
    await Z.page.sync(); await tick()
    assert.equal('logs' in asked[3].params, false, 'sem pendentes o campo não vai')
  } finally { delete messageBuilder.request }
})

test('legacy sync: falha ao agendar alarmes e ao ler sensores vira log', async () => {
  const Z = fresh(fixture())
  await load('legacy/page/index.js')
  // fila corrompida: collectHealth lança antes do pedido; o "celular" conserta a fila antes de responder
  let sent
  messageBuilder.request = async (p) => { sent = p.params.logs; files.set('queue.json', '[]'); return { synced: [], today: fixture(), alarms: [null], logsOk: true } }
  try {
    files.set('queue.json', '{}')
    await Z.page.sync(); await tick()
  } finally { delete messageBuilder.request }
  assert.deepEqual(sent.map((e) => [e.l, e.tag]), [['w', 'sensors']], 'o aviso dos sensores já vai neste sync')
  assert.deepEqual(watchLogs().map((e) => [e.l, e.tag]), [['e', 'reminders']], 'enviado sai; o erro dos alarmes fica para o próximo')
})

test('legacy lista: falha ao reagendar pela dose marcada e pela página do alarme vira log', async () => {
  const T = fixture()
  T.doses = [{ medication_id: 'm2', schedule_id: 's2', scheduled_for: '2026-10-24T20:00:00.000Z', label: 'X' }]
  const Z = fresh(T)
  files.set('alarm_doses.json', '[null]') // janela guardada corrompida: scheduleReminders lança
  await load('legacy/page/list.js')
  Z.page.onInit(JSON.stringify({ key: 'dose', dose: T.doses[0], reminder: true })); Z.page.build()
  assert.equal(watchLogs().filter((e) => e.tag === 'reminders').length, 1)
  tap(Z, t('list.taken'))
  assert.equal(watchLogs().filter((e) => e.tag === 'reminders').length, 2)
  assert.ok(watchLogs().every((e) => e.l === 'e' && e.s === 'w'))
  assert.equal(JSON.parse(files.get('today.json')).doses[0].done, true, 'a dose continua marcada')
})

test('legacy reminders: alarmNew que falha gera um log por agendamento; catálogo inválido vira aviso', async () => {
  const T = fixture() // remédios sem horários: localDoses devolve null sem log
  const Z = fresh(T)
  const r = await load('legacy/utils/reminders.js')
  const app = globalThis.hmApp
  globalThis.hmApp = { ...app, alarmNew() { throw new Error('sem alarme') } }
  try {
    const later = (h) => ({ medication_id: 'mX', schedule_id: 'sX', scheduled_for: new Date(Date.now() + h * 3600e3).toISOString() })
    r.scheduleReminders([later(1), later(2), later(3)])
  } finally { globalThis.hmApp = app }
  let list = watchLogs()
  assert.equal(list.length, 1)
  assert.deepEqual([list[0].l, list[0].tag, list[0].msg], ['e', 'reminders', 'sem alarme'])
  files.set('today.json', JSON.stringify({ ...T, medications: [{ id: 'm1', schedules: [{}] }] }))
  files.set('queue.json', '{}') // fila corrompida: localDoses cai na lista do servidor
  assert.equal(r.localDoses(), null)
  list = watchLogs()
  assert.deepEqual([list[1].l, list[1].tag], ['w', 'reminders'])
  assert.ok(Z)
})

test('legacy app: connect que lança vira log de boot e não derruba o onCreate', async () => {
  const Z = fresh()
  const conn = messageBuilder.connect
  messageBuilder.connect = () => { throw new Error('ble') }
  try {
    await load('legacy/app.js')
    Z.app.onCreate()
  } finally { messageBuilder.connect = conn }
  assert.deepEqual(watchLogs().map((e) => [e.l, e.tag, e.msg]), [['e', 'boot', 'ble']])
})

// ---------- celular: legacy/app-side/log.js e index.js ----------

globalThis.messaging = undefined // side sem peerSocket: listen() só resolve o handshake
const { MessageBuilder } = await load('legacy/shared/message.js')
let handler
const on = MessageBuilder.prototype.on
MessageBuilder.prototype.on = function (ev, fn) { if (ev === 'request') handler = fn; return on.call(this, ev, fn) }
MessageBuilder.prototype.buf2Json = (b) => b
const side = await load('legacy/app-side/log.js')

function phone(extra = {}) {
  const m = new Map(Object.entries({ server: SERVER, apiKey: KEY, ...extra }))
  globalThis.settings = { settingsStorage: { getItem: (k) => m.get(k), setItem: (k, v) => m.set(k, v) } }
  return m
}
const stored = (m) => JSON.parse(m.get('logs') || '[]')

test('legacy app-side: junta os logs do relógio antes do envio, sanitiza de novo e nunca grava chave nem servidor', async () => {
  const Z = reset({ routes: { '/api/v2/measurements/water-intake': { status: 500, body: JSON.stringify({ message: `chave ${KEY}` }) } } })
  const m = phone()
  await load('legacy/app-side/index.js')
  Z.side.onInit()
  const ask = async (payload) => { let out; await handler({ request: { payload }, response: (r) => { out = r.data } }); return out }
  const fromWatch = [
    { t: 10, l: 'e', s: 'p', tag: 'sync'.repeat(10), code: `code ${KEY}`, msg: `falha em ${SERVER}/x?k=${KEY}`, n: 3 },
    { t: 11, l: 'i', tag: 'boot', msg: 'ok' },
    null
  ]
  const r = await ask({ method: 'sync', params: { entries: [{ id: 'a', type: 'water', data: { change: 1, container_id: 'c' } }], logs: fromWatch } })
  assert.match(r.error, /HTTP \d+/)
  assert.deepEqual(r.synced, [])
  const list = stored(m)
  assert.deepEqual(list.map((e) => [e.s, e.l, e.tag.length]), [['w', 'e', 24], ['w', 'w', 4], ['p', 'e', 4]])
  assert.equal(list[0].n, 3)
  assert.equal(list[0].code, 'code ***')
  assert.equal(list[0].msg, 'falha em https://<server>/x')
  assert.equal(list[1].code, undefined)
  assert.equal(list[2].tag, 'sync')
  assert.ok(!m.get('logs').includes(KEY) && !m.get('logs').includes(HOST), m.get('logs'))
  // método desconhecido: aviso do celular; a resposta continua a mesma
  const bad = await ask({ method: 'outro' })
  assert.equal(bad.error, 'err.badMethod')
  assert.deepEqual(stored(m).at(-1), { t: Math.floor(Date.now() / 1000), l: 'w', s: 'p', tag: 'sync', code: 'err.badMethod', msg: '' })
})

test('legacy app-side log: storage global, sem storage, sem setItem, lista vazia e storage que lança não lançam', () => {
  reset()
  delete globalThis.settings
  side.logPhone('e', 'sync', 'x') // sem storage nenhum
  const m = new Map()
  globalThis.settingsStorage = { getItem: (k) => m.get(k), setItem: (k, v) => m.set(k, v) }
  try {
    side.logPhone('e', 'sync', new Error('boom'))
    side.mergeWatch([])
    side.mergeWatch('lixo')
    side.mergeWatch([{ msg: 'sem t' }])
    assert.deepEqual(stored(m).map((e) => [e.s, e.msg, e.t]), [['p', 'boom', Math.floor(Date.now() / 1000)], ['w', 'sem t', 0]])
  } finally { delete globalThis.settingsStorage }
  assert.equal(side.mergeWatch([{ t: 1, msg: 'y' }]), false, 'sem storage: o relógio fica com os logs')
  globalThis.settings = { settingsStorage: { getItem: () => null } } // sem setItem
  side.logPhone('e', 'sync', 'x')
  assert.equal(side.mergeWatch([{ t: 1, msg: 'y' }]), false)
  globalThis.settings = { settingsStorage: { getItem() { throw new Error('storage') }, setItem() {} } }
  side.logPhone('e', 'sync', 'x')
  assert.equal(side.mergeWatch([{ t: 1, msg: 'y' }]), false)
  delete globalThis.settings
})

test('legacy app-side log: buffer do celular limitado a MAX_PHONE (mais antigo sai)', () => {
  const m = phone()
  side.mergeWatch(Array.from({ length: core.MAX_PHONE + 5 }, (_, i) => ({ t: i * 100, l: 'e', tag: 't', msg: String(i) })))
  const list = stored(m)
  assert.equal(list.length, core.MAX_PHONE)
  assert.equal(list[0].msg, '5')
  delete globalThis.settings
})

// ---------- configurações: card "Diagnóstico" ----------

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
async function settingsPage(m) {
  const Z = reset()
  await load('legacy/setting/index.js')
  const settingsStorage = { getItem: (k) => m.get(k), setItem: (k, v) => m.set(k, v) }
  return { Z, build: () => Z.setting.build({ settingsStorage }) }
}
const entry = (i, s = 'w') => ({ t: new Date(2026, 9, 24, 9, i).getTime() / 1000, l: 'e', s, tag: 'sync', msg: `m${i}` })

test('legacy configurações: Diagnóstico vazio mostra o aviso, sem botão, antes das dicas, e não grava', async () => {
  const m = new Map()
  const { build } = await settingsPage(m)
  const root = build()
  const card = diag(root)
  assert.ok(card, 'card Diagnóstico')
  assert.deepEqual(texts(card), ['Diagnóstico', 'Últimos erros do relógio, do celular e desta página. Chave de API, servidor e seus registros nunca entram.', 'Nenhum erro registrado.'])
  assert.equal(buttons(root).length, 0)
  const order = root.children.indexOf(card)
  assert.equal(order, root.children.length - 2, 'logo antes do card de dicas')
  assert.ok(!m.has('logs') && !m.has('logsClearAt'))
  m.set('logs', '{quebrado')
  assert.ok(texts(diag(build())).includes('Nenhum erro registrado.'))
})

test('legacy configurações: mostra os últimos SHOW_MAX, mais novo primeiro, com rótulo da origem', async () => {
  const list = Array.from({ length: core.SHOW_MAX + 5 }, (_, i) => entry(i, ['w', 'p', 'c'][i % 3]))
  const m = new Map([['logs', JSON.stringify(list)]])
  const { build } = await settingsPage(m)
  const lines = texts(diag(build())).slice(2)
  assert.equal(lines.length, core.SHOW_MAX)
  assert.match(lines[0], new RegExp(`· (relógio|celular|config) · sync · m${list.length - 1}$`))
  assert.match(lines.at(-1), / · m5$/)
  assert.ok(lines.some((l) => l.includes(' · relógio · ')) && lines.some((l) => l.includes(' · celular · ')) && lines.some((l) => l.includes(' · config · ')))
  assert.equal(buttons(build()).length, 1)
})

test('legacy configurações: Limpar logs pede o 2º toque em até 10 s e só então apaga', async () => {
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

test('legacy configurações: build que lança grava o erro (sem chave/servidor, sem laço) e mostra aviso + Diagnóstico', async () => {
  const m = new Map([['apiKey', KEY], ['server', SERVER], ['logs', JSON.stringify([entry(1)])]])
  const { Z, build } = await settingsPage(m)
  const get = Z.setting // o storage lança ao ler o modo: o corpo normal do build falha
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
  // depois de 60 s volta a gravar (vira contador ou nova entrada)
  Z.clock.advance(61000)
  get.build({ settingsStorage: storage })
  assert.equal(JSON.parse(m.get('logs')).length, 3)
  // storage que lança em tudo: só o aviso, sem card e sem lançar
  root = get.build({ settingsStorage: { getItem() { throw new Error('x') }, setItem() {} } })
  assert.deepEqual(texts(root), ['Parte desta página falhou; o erro foi registrado no Diagnóstico.'])
  assert.ok(build())
})

test('legacy configurações em en-US: textos do Diagnóstico traduzidos', async () => {
  const Z = reset()
  Z.lang = 'en-US'
  await load('legacy/setting/index.js')
  const m = new Map([['logs', JSON.stringify([entry(1, 'p')])]])
  const root = Z.setting.build({ settingsStorage: { getItem: (k) => m.get(k), setItem: (k, v) => m.set(k, v) } })
  const all = texts(root)
  assert.ok(all.includes('Diagnostics') && all.some((x) => x.includes(' · phone · sync · m1')), all.join(' | '))
  assert.equal(buttons(root)[0].props.label, 'Clear logs')
})

test('legacy app-side log: reenvio que cresceu atualiza o contador; rajada muito depois fica separada', () => {
  const m = phone()
  const a = { t: 100, l: 'e', tag: 'sync', msg: 'x' }
  assert.equal(side.mergeWatch([a]), true)
  assert.equal(side.mergeWatch([a]), true, 'reenvio igual é pulado')
  side.mergeWatch([{ ...a, t: 130, n: 2 }])
  side.mergeWatch([{ ...a, t: 50000, n: 3 }])
  assert.deepEqual(stored(m).map((e) => [e.t, e.n]), [[130, 2], [50000, 3]])
})
