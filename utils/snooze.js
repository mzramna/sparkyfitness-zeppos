// Tempo do adiamento do lembrete de remédio ("Adiar"): escolhido no app do celular e
// usado pelo relógio. Regra única para a página de configurações (app-side) e o alarme.
export const SNOOZE_DEFAULT = 10
export const SNOOZE_MIN = 1
export const SNOOZE_MAX = 60

// Inteiro em 1..60; ausente, inválido ou fora da faixa → padrão.
export const clampSnooze = (v) => {
  const n = Math.round(Number(v))
  return n >= SNOOZE_MIN && n <= SNOOZE_MAX ? n : SNOOZE_DEFAULT
}
