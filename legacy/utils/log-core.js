// Núcleo do sistema de logs (#61), sem import nenhum: o relógio, o side service, as configurações e o
// legacy (cópia idêntica em legacy/utils/log-core.js, conferida por teste) usam as mesmas regras.
// Entrada: { t: segundos epoch, l: 'e'|'w'|'i', s: 'w'|'p'|'c' (relógio/celular/configurações), tag, code?, msg, n? }
// Nunca entram: API key, endereço do servidor, query string e conteúdo dos registros (quem chama passa só tipo/id).

export const MAX_WATCH = 100
export const MAX_PHONE = 200
export const MSG_MAX = 120
export const SHOW_MAX = 30
const DEDUPE_S = 60

const hostOf = (server) => {
  const m = /^[a-z]+:\/\/([^/?#\s]+)/i.exec(String(server || '').trim())
  return m ? m[1] : ''
}
const swap = (s, from, to) => (from ? s.split(from).join(to) : s)

// Tira segredos e endereço do texto. keys = { apiKey, server } (config atual); chaves curtas (< 4) não são
// trocadas para não apagar letras soltas da mensagem.
export function redact(text, keys = {}) {
  let s = text == null ? '' : String(text)
  const key = String(keys.apiKey || '')
  if (key.length >= 4) s = swap(s, key, '***')
  const host = hostOf(keys.server)
  if (host) s = swap(s, host, '<server>')
  s = s.replace(/(Bearer\s+)\S+/gi, '$1***')
    .replace(/([a-z]+:\/\/[^\s?#]*|\/[\w./-]*)\?\S*/gi, '$1')
    .replace(/\s+/g, ' ')
    .trim()
  return s.length > MSG_MAX ? s.slice(0, MSG_MAX - 1) + '…' : s
}

// Código err.* do erro (string, Error ou objeto com code), ou undefined.
export function codeOf(err) {
  const m = typeof err === 'string' ? err : err && err.message
  if (typeof m === 'string' && /^err\.\w+$/.test(m)) return m
  if (err && (typeof err.code === 'number' || typeof err.code === 'string')) return `code:${err.code}`
  return undefined
}

// Texto do erro; vazio quando o próprio texto já é o código err.*.
export function msgOf(err) {
  if (err == null) return ''
  const m = typeof err === 'object' && 'message' in err ? err.message : err
  const s = String(m == null ? '' : m)
  return /^err\.\w+$/.test(s) ? '' : s
}

// Monta uma entrada já sanitizada.
export function makeEntry(l, s, tag, err, keys, now = Date.now()) {
  const e = { t: Math.floor(now / 1000), l, s, tag: String(tag || '').slice(0, 24) }
  const code = codeOf(err)
  if (code) e.code = redact(code, keys).slice(0, 40)
  e.msg = redact(msgOf(err), keys)
  return e
}

const same = (a, b) => a && b && a.l === b.l && a.s === b.s && a.tag === b.tag && a.code === b.code && a.msg === b.msg

// Junta entradas (mais antiga primeiro) e corta as mais antigas além de max. A mesma mensagem repetida em
// até 60 s vira um contador n na entrada anterior, para um erro em loop não encher o buffer.
export function append(list, entries, max) {
  const out = Array.isArray(list) ? list.filter((e) => e && typeof e === 'object').map((e) => ({ ...e })) : [] // cópias: não mexe na lista de quem chamou
  for (const e of entries || []) {
    if (!e || typeof e !== 'object') continue
    const last = out[out.length - 1]
    if (same(last, e) && e.t - last.t <= DEDUPE_S && e.t >= last.t) {
      last.n = (last.n || 1) + (e.n || 1)
      last.t = e.t
    } else out.push({ ...e })
  }
  return out.length > max ? out.slice(out.length - max) : out
}

// Chave de identidade de uma entrada, para o relógio apagar só o que o celular recebeu.
export const idOf = (e) => [e.t, e.l, e.s, e.tag, e.code || '', e.msg, e.n || 1].join('|')

// Tira de list as entradas enviadas (por identidade). Uma entrada que ganhou contador depois do envio fica.
export function without(list, sent) {
  const gone = new Set((sent || []).map(idOf))
  return (Array.isArray(list) ? list : []).filter((e) => !gone.has(idOf(e)))
}

// Lê a lista guardada como JSON; qualquer coisa inválida vira [].
export function parse(raw) {
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw) : raw
    return Array.isArray(v) ? v.filter((e) => e && typeof e === 'object') : []
  } catch (e) { return [] }
}

const pad = (n) => (n < 10 ? '0' : '') + n

// Linha para a tela: "16/12 01:20 · R · sync · err.offline · texto (x3)". labels traduz s (relógio/celular/...).
export function formatLine(e, labels = {}) {
  const d = new Date((Number(e.t) || 0) * 1000)
  const when = `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`
  const parts = [when, labels[e.s] || e.s, e.tag]
  if (e.code) parts.push(e.code)
  if (e.msg) parts.push(e.msg)
  return parts.join(' · ') + (e.n > 1 ? ` (x${e.n})` : '')
}
