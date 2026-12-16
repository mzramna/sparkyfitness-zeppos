// Logs no celular (legacy, #61): erros do side service e os que o relógio manda no sync, num só buffer em
// settingsStorage['logs'] (JSON, mais antigo primeiro, máx. MAX_PHONE) que o card "Diagnóstico" lê. Nada aqui lança.
import { makeEntry, append, redact, parse, idOf, same, MAX_PHONE } from '../utils/log-core'

function storage() {
  if (typeof settings !== 'undefined' && settings.settingsStorage) return settings.settingsStorage
  if (typeof settingsStorage !== 'undefined') return settingsStorage
  return null
}

function getSetting(key) {
  const s = storage()
  return s ? s.getItem(key) : null
}

function setSetting(key, v) {
  const s = storage()
  if (s && s.setItem) s.setItem(key, v)
}

const keys = () => ({ apiKey: getSetting('apiKey') || '', server: getSetting('server') || '' })
const save = (entries) => setSetting('logs', JSON.stringify(append(parse(getSetting('logs')), entries, MAX_PHONE)))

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
    const st = storage()
    if (!st || !st.setItem) return false // sem onde guardar: o relógio fica com os logs
    const k = keys()
    const have = new Set(parse(getSetting('logs')).filter((e) => e.s === 'w').map(idOf))
    const clean = entries.filter((e) => e && typeof e === 'object').map((e) => {
      const out = { t: Number(e.t) || 0, l: e.l === 'e' ? 'e' : 'w', s: 'w', tag: String(e.tag || '').slice(0, 24) }
      if (e.code) out.code = redact(e.code, k).slice(0, 40)
      out.msg = redact(e.msg, k)
      if (Number(e.n) > 1) out.n = Number(e.n)
      return out
    }).filter((e) => !have.has(idOf(e)))
    // Reenvio de uma entrada que cresceu depois de uma resposta perdida: atualiza a guardada em vez de somar.
    const list = parse(getSetting('logs'))
    // Só a última entrada do relógio guardada, e só se o tempo cabe nas repetições a mais (cada uma anda até 60 s).
    const fresh = clean.filter((e) => {
      let i = list.length - 1
      while (i >= 0 && list[i].s !== 'w') i--
      const x = list[i]
      const more = (e.n || 1) - ((x && x.n) || 1)
      if (!x || !same(x, e) || more <= 0 || e.t < x.t || e.t - x.t > 60 * more) return true
      x.t = e.t
      x.n = e.n
      return false
    })
    setSetting('logs', JSON.stringify(append(list, fresh, MAX_PHONE)))
    return true
  } catch (e) {
    return false
  }
}
