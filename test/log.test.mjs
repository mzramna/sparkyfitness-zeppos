// Logs do relógio (modern, #61): utils/log.js grava na hora no localStorage, sanitizado com a config do sync,
// e o sync pelo celular entrega e tira só o que foi enviado. Nunca entram API key nem endereço do servidor.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reset } from './helpers.mjs'
const L = await import('../utils/log.js')
import { MAX_WATCH } from '../utils/log-core.js'

const KEY = 'sk-relogio-segredo-99'
const SERVER = 'https://casa.example:8443'
const stored = (Z) => JSON.parse(Z.storage.getItem('logs', '[]'))

test('logError/logWarn: entrada do relógio sanitizada com a config do sync, e no console', () => {
  const Z = reset()
  Z.storage.setItem('config', JSON.stringify({ apiKey: KEY, server: SERVER }))
  const out = []
  const orig = console.log
  console.log = (s) => out.push(s)
  try {
    L.logError('sync', Object.assign(new Error(`falhou ${SERVER}/api?k=${KEY} chave ${KEY}`), { code: 2 }))
    L.logWarn('sensors', 'sem sensor')
  } finally { console.log = orig }
  const list = stored(Z)
  assert.deepEqual(list.map((e) => [e.l, e.s, e.tag]), [['e', 'w', 'sync'], ['w', 'w', 'sensors']])
  assert.equal(list[0].msg, 'falhou https://<server>/api chave ***')
  assert.equal(list[0].code, 'code:2')
  assert.equal(out.length, 2)
  assert.ok(!Z.storage.getItem('logs').includes(KEY) && !Z.storage.getItem('logs').includes('casa.example'))
  assert.deepEqual(L.loadLogs(), list)
})

test('repetido em menos de 60 s vira contador; o buffer guarda só as últimas MAX_WATCH', () => {
  const Z = reset()
  L.logError('x', 'igual'); L.logError('x', 'igual')
  assert.equal(stored(Z)[0].n, 2)
  for (let i = 0; i < MAX_WATCH + 5; i++) L.logWarn('t', `m${i}`)
  const list = stored(Z)
  assert.equal(list.length, MAX_WATCH)
  assert.equal(list.at(-1).msg, `m${MAX_WATCH + 4}`)
})

test('ackLogs tira só o que foi enviado; o que entrou depois fica', () => {
  const Z = reset()
  L.logError('a', 'um')
  const sent = L.loadLogs()
  Z.clock.advance(120000)
  L.logError('b', 'dois')
  L.ackLogs(sent)
  assert.deepEqual(stored(Z).map((e) => e.tag), ['b'])
  L.ackLogs([]); L.ackLogs(null)
  assert.equal(stored(Z).length, 1)
})

test('storage quebrado, config inválida e sem console: nada lança', () => {
  const Z = reset()
  Z.storage.setItem('config', '{nada')
  L.logWarn('cfg', 'ok mesmo assim')
  assert.equal(stored(Z)[0].msg, 'ok mesmo assim')
  const orig = console.log
  console.log = undefined
  try { L.logWarn('semconsole', 'x') } finally { console.log = orig }
  assert.equal(stored(Z).at(-1).tag, 'semconsole')
  Z.storage.getItem = () => { throw new Error('io') }
  Z.storage.setItem = () => { throw new Error('io') }
  assert.doesNotThrow(() => L.logError('io', 'x'))
  assert.deepEqual(L.loadLogs(), [])
  assert.doesNotThrow(() => L.ackLogs([{ t: 1 }]))
})
