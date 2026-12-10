// Conferência antes de reenviar um POST de cuidado bucal: o servidor não tem idempotência, então uma
// resposta perdida repetiria a sessão. Regra única, usada pelo app-side (BLE) e pelo direct-sync (Wi-Fi).
// summary = resposta do day-summary; entry = data do item `oral` ({ kind, completed_at }).
// Instante comparado em ms (o servidor pode formatar o ISO diferente do enviado).
export const alreadyOnServer = (summary, entry) => {
  const at = Date.parse(entry && entry.completed_at)
  if (Number.isNaN(at)) return false
  const kind = (entry && entry.kind) || 'brushing'
  return ((summary && summary.sessions) || []).some((s) => (s.care_type || 'brushing') === kind && Date.parse(s.end_time) === at)
}
