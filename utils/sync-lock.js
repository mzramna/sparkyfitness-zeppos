// Trava de "sync em andamento" (#69). Fica no globalData do app, não na página: o pedido em voo é do
// app (messaging do ZML), então sobrevive a um replace() da página, e a trava precisa sobreviver junto.
// Prazo de segurança para nunca ficar presa: acima do pior caso do sync (celular cai em ≤5 s e o Wi-Fi faz
// vários pedidos de até 15 s cada); um prazo curto deixaria um 2º toque duplicar um sync longo pelo Wi-Fi.
export const SYNC_LOCK_MS = 5 * 60 * 1000

const local = {}
export const appState = () => {
  try { return getApp()._options.globalData || local } catch (e) { return local }
}

// Roda run() se não há outro sync em andamento; senão chama busy(). Só libera a trava se ainda for a sua.
export async function withSyncLock(run, busy, G = appState()) {
  const now = Date.now()
  if (G.syncingAt && Math.abs(now - G.syncingAt) < SYNC_LOCK_MS) return busy()
  const mine = (G.syncingAt = now)
  try { return await run() } finally { if (G.syncingAt === mine) G.syncingAt = 0 }
}
