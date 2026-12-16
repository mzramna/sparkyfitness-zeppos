// Logs no celular (#61): erros do side service e os que o relógio manda no sync, num só buffer em
// settingsStorage['logs'] (JSON, mais antigo primeiro, máx. MAX_PHONE) que o card "Diagnóstico" lê. Nada aqui lança.
import { settingsLib } from '@zeppos/zml/base-side'
import { makeEntry, append, redact, parse, idOf, MAX_PHONE } from '../utils/log-core'

const keys = () => ({ apiKey: settingsLib.getItem('apiKey') || '', server: settingsLib.getItem('server') || '' })
const save = (entries) => settingsLib.setItem('logs', JSON.stringify(append(parse(settingsLib.getItem('logs')), entries, MAX_PHONE)))

// Erro do próprio celular (s = 'p').
export function logPhone(l, tag, err) {
  try {
    save([makeEntry(l, 'p', tag, err, keys())])
  } catch (e) {}
}

// Entradas do relógio (params.logs): sanitiza de novo com a config do celular, por garantia, e guarda.
// Devolve true só se gravou (ou se já estavam todas aqui): é o que deixa o relógio apagar as dele (logsOk).
// Reenvio do mesmo lote (relógio sem resposta a tempo) não duplica: entrada idêntica já guardada é pulada.
export function mergeWatch(entries) {
  try {
    if (!Array.isArray(entries) || !entries.length) return false
    const k = keys()
    const have = new Set(parse(settingsLib.getItem('logs')).filter((e) => e.s === 'w').map(idOf))
    const clean = entries.filter((e) => e && typeof e === 'object').map((e) => {
      const out = { t: Number(e.t) || 0, l: e.l === 'e' ? 'e' : 'w', s: 'w', tag: String(e.tag || '').slice(0, 24) }
      if (e.code) out.code = redact(e.code, k).slice(0, 40)
      out.msg = redact(e.msg, k)
      if (Number(e.n) > 1) out.n = Number(e.n)
      return out
    }).filter((e) => !have.has(idOf(e)))
    if (clean.length) save(clean)
    return true
  } catch (e) {
    return false
  }
}
