// Núcleo do sistema de logs (#61), sem import nenhum: o relógio, o side service, as configurações e o
// legacy (cópia idêntica em legacy/utils/log-core.js, conferida por teste) usam as mesmas regras.
// Entrada: { t: segundos epoch, l: 'e'|'w'|'i', s: 'w'|'p'|'c' (relógio/celular/configurações), tag, code?, msg, n? }
// Nunca entram: API key, endereço do servidor, query string e conteúdo dos registros (quem chama passa só tipo/id).

export const MAX_WATCH = 100
export const MAX_PHONE = 200
export const MSG_MAX = 120
export const SHOW_MAX = 30
const DEDUPE_S = 60

// Host da config sem usuário/senha nem porta (a mensagem pode trazer o nome com ou sem porta, em qualquer caixa).
const hostOf = (server) => {
  // Esquema opcional: há quem digite só "casa.lan:3000".
  const str = String(server || '').trim()
  if (/^[a-z][a-z0-9+.-]*:\/\/$/i.test(str)) return '' // só o esquema: nada a esconder
  const m = /^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[^@/?#\s]*@)?(\[[^\]]+\]|[^:/?#\s]+)/i.exec(str)
  return m && m[1].length >= 3 ? m[1] : ''
}
const swap = (s, from, to) => (from ? s.split(from).join(to) : s)
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Tira segredos, endereços e texto que pode ecoar o que o usuário registrou. keys = { apiKey, server } (config
// atual); chaves curtas (< 4) não são trocadas para não apagar letras soltas da mensagem.
export function redact(text, keys = {}) {
  let s = text == null ? '' : String(text)
  const key = String(keys.apiKey || '')
  if (key.length >= 4) s = swap(s, key, '***')
  // Texto do servidor depois do status ("HTTP 500 - <mensagem>") pode repetir o valor enviado: corta no status.
  s = s.replace(/(HTTP \d{3})\b[\s\S]*/, '$1')
  // Erro de JSON.parse traz um pedaço do corpo (ex.: nome de remédio): fica só o tipo.
  if (/not valid JSON|Unexpected (token|end of JSON|non-whitespace)|in JSON at position|JSON\.parse|JSON Parse error/i.test(s)) s = 'SyntaxError'
  // Texto entre aspas pode ser o que o usuário registrou: uma passada linear, antes do corte; aspa sem
  // fechamento (ou fechada com a aspa do outro tipo) esconde o resto.
  s = s.replace(/["“][^"”]*["”]?/g, (m) => (m.length > 1 && /["”]$/.test(m) ? '"…"' : '"…'))
  // A saída tem no máximo MSG_MAX; cortar antes mantém as trocas abaixo rápidas mesmo com texto enorme. O pedaço
  // de palavra no corte sai (pode ser meio host ou meio IP); as aspas já viraram "…" acima.
  if (s.length > 1024) s = s.slice(0, 1024).replace(/\S*$/, '')
  const host = hostOf(keys.server)
  s = s.replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s/?#"']+/gi, (u) => u.slice(0, u.indexOf('//') + 2) + '<server>')
  if (host) s = s.replace(new RegExp(esc(host) + '(:\\d+)?', 'gi'), '<server>')
  s = s.replace(/\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g, '<ip>')
    .replace(/\[?\b(?:(?:[0-9a-f]{0,4}:){3,7}[0-9a-f]{1,4}|[0-9a-f]{0,4}::[0-9a-f:]*[0-9a-f])\b\]?(?::\d+)?/gi, '<ip>')
    .replace(/(Bearer\s+)\S+/gi, '$1***')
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
  if (typeof err === 'object' && err.name === 'SyntaxError') return 'SyntaxError' // a mensagem traz um pedaço do texto lido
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

export const same = (a, b) => a && b && a.l === b.l && a.s === b.s && a.tag === b.tag && a.code === b.code && a.msg === b.msg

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

// Tira de list as entradas enviadas. Uma entrada que ganhou contador depois do envio fica só com o que veio
// depois (n − n enviado), para o celular não somar duas vezes o mesmo erro.
export function without(list, sent) {
  const left = (sent || []).filter((e) => e && typeof e === 'object')
  const out = []
  for (const e of Array.isArray(list) ? list : []) {
    // Mesmo n só casa com o mesmo t: outra ocorrência igual, mais nova, não foi enviada.
    const i = left.findIndex((x) => same(x, e) && ((e.n || 1) === (x.n || 1) ? e.t === x.t : e.t >= x.t && (e.n || 1) > (x.n || 1)))
    if (i < 0) { out.push(e); continue }
    const rest = (e.n || 1) - (left[i].n || 1)
    left.splice(i, 1)
    if (rest > 0) {
      const { n, ...base } = e
      out.push(rest > 1 ? { ...base, n: rest } : base)
    }
  }
  return out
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
