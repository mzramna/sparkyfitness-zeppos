// Logs do relógio no legacy (API 1.0), #61: só erros e avisos, já sanitizados (log-core.js). São raros, então
// gravam na hora num arquivo, como a fila (queue.js); nunca no caminho normal de build(). Nada aqui lança.
import { readFileSync, writeFileSync } from '../shared/fs'
import { makeEntry, append, without, parse, MAX_WATCH } from './log-core'
import { loadConfig } from './direct-sync'

const FILE = 'logs' + '.json'

const read = () => {
  try {
    return typeof hmFS === 'undefined' ? [] : parse(readFileSync(FILE))
  } catch (e) {
    return []
  }
}

const write = (list) => {
  try {
    if (typeof hmFS !== 'undefined') writeFileSync(FILE, JSON.stringify(list))
  } catch (e) {}
}

function log(l, tag, err) {
  try {
    // Config que o sync guardou: a API key e o host saem do texto (o celular sanitiza de novo).
    const cfg = loadConfig() || {}
    const e = makeEntry(l, 'w', tag, err, { apiKey: cfg.apiKey, server: cfg.server })
    if (typeof console !== 'undefined' && console.log) console.log(JSON.stringify(e))
    write(append(read(), [e], MAX_WATCH))
  } catch (x) {}
}

export const logError = (tag, err) => log('e', tag, err)
export const logWarn = (tag, err) => log('w', tag, err)

// Entradas ainda não entregues ao celular (mais antiga primeiro).
export const loadLogs = () => read()

// O celular respondeu: tira só o que foi enviado (o que entrou depois fica para o próximo sync).
export function ackLogs(sent) {
  try {
    if (sent && sent.length) write(without(read(), sent))
  } catch (e) {}
}
