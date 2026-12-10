// Prioridade da sincronização (celular × Wi-Fi do relógio): escolhida no app do celular e
// usada por page/index.js. Sem imports do relógio: a página de configurações também a usa.
export const SYNC_ROUTES = ['phone-first', 'wifi-first', 'phone-only', 'wifi-only']
export const SYNC_ROUTE_DEFAULT = 'phone-first'

const ORDERS = {
  'phone-first': ['phone', 'wifi'],
  'wifi-first': ['wifi', 'phone'],
  'phone-only': ['phone'],
  'wifi-only': ['wifi']
}

// Ausente ou desconhecido → padrão.
export const clampSyncRoute = (v) => (SYNC_ROUTES.includes(v) ? v : SYNC_ROUTE_DEFAULT)

export const routeOrder = (mode) => [...ORDERS[clampSyncRoute(mode)]]

// Tenta as rotas em ordem. Cada attempts[rota]() resolve { res, fallback }: fallback = true só quando
// a rota está indisponível (aí vale tentar a próxima). Antes de trocar de rota, onFallback(res) deixa
// o chamador descartar o que já foi confirmado. Devolve { res, route, unavailable }: o resultado da
// primeira rota que respondeu (ou da última tentada) e as rotas que estavam indisponíveis.
export async function runSync(order, attempts, onFallback) {
  const unavailable = []
  let last
  for (const route of order) {
    const { res, fallback } = await attempts[route]()
    last = { res, route }
    if (!fallback) break
    unavailable.push(route)
    if (route !== order[order.length - 1] && onFallback) onFallback(res)
  }
  return { ...last, unavailable }
}
