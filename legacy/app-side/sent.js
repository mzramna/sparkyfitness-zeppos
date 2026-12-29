// Ids já gravados no servidor (#81, #82, #84): o relógio reenvia o item cuja confirmação não chegou
// (timeout, app fechado no meio do sync, dois pedidos juntos) e aqui ele é confirmado sem novo POST.
const KEY = 'sentIds'
const MAX = 500
const inFlight = new Map()

function storage() {
  if (typeof settings !== 'undefined' && settings.settingsStorage) return settings.settingsStorage
  if (typeof settingsStorage !== 'undefined') return settingsStorage
  return null
}
const load = () => { try { const v = JSON.parse(storage().getItem(KEY) || '[]'); return Array.isArray(v) ? v : [] } catch (e) { return [] } }
// Falha ao guardar não pode virar erro de envio: o registro já está no servidor.
const save = (id) => { try { storage().setItem(KEY, JSON.stringify(load().concat(id).slice(-MAX))) } catch (e) {} }

export function sendOnce(id, send) {
  if (inFlight.has(id)) return inFlight.get(id)
  if (load().indexOf(id) >= 0) return Promise.resolve()
  const done = () => inFlight.delete(id)
  const p = send().then(() => { save(id); done() }, (e) => { done(); throw e })
  inFlight.set(id, p)
  return p
}
