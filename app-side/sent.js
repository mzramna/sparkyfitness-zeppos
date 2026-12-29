// Ids já gravados no servidor (#81, #82, #84): o relógio reenvia o item cuja confirmação não chegou
// (timeout, app fechado no meio do sync, dois pedidos juntos) e aqui ele é confirmado sem novo POST.
import { settingsLib } from '@zeppos/zml/base-side'

const KEY = 'sentIds'
const MAX = 500
const inFlight = new Map()
const load = () => { try { const v = JSON.parse(settingsLib.getItem(KEY) || '[]'); return Array.isArray(v) ? v : [] } catch (e) { return [] } }
// Falha ao guardar não pode virar erro de envio: o registro já está no servidor.
const save = (id) => { try { settingsLib.setItem(KEY, JSON.stringify([...load(), id].slice(-MAX))) } catch (e) {} }

export function sendOnce(id, send) {
  if (inFlight.has(id)) return inFlight.get(id)
  if (load().includes(id)) return Promise.resolve()
  const p = send().then(() => save(id)).finally(() => inFlight.delete(id))
  inFlight.set(id, p)
  return p
}
