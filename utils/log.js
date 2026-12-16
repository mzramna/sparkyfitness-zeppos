// Logs do relógio (#61): só erros e avisos, já sanitizados (log-core.js). São raros, então gravam na hora no
// localStorage ('logs', mais antigo primeiro, máx. MAX_WATCH) e vão ao celular no próximo sync pelo celular.
// Lê a config direto do storage (sem importar direct-sync): app.js, widget e app-service também logam. Nada aqui lança.
import { localStorage } from '@zos/storage'
import { makeEntry, append, without, parse, MAX_WATCH } from './log-core'

const KEY = 'logs'

const read = () => {
  try {
    return parse(localStorage.getItem(KEY, ''))
  } catch (e) {
    return []
  }
}

const write = (list) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch (e) {}
}

// Config que o sync guardou (utils/direct-sync.js): a API key e o host saem do texto (o celular sanitiza de novo).
const keys = () => {
  try {
    const cfg = JSON.parse(localStorage.getItem('config', '')) || {}
    return { apiKey: cfg.apiKey, server: cfg.server }
  } catch (e) {
    return {}
  }
}

function log(l, tag, err) {
  try {
    const e = makeEntry(l, 'w', tag, err, keys())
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
