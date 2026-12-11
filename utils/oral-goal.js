// Meta de tempo da escovação (e limite da duração da sessão, em segundos): aviso por vibração quando o contador chega nela. Escolhida no
// app do celular (minutos; 0 = desligada) e usada pelo relógio. Regra única (sem imports do relógio: a página de configurações roda no celular).
export const ORAL_GOAL_DEFAULT = 2
export const ORAL_GOAL_MIN = 0
export const ORAL_GOAL_MAX = 3

// Inteiro em 0..3; ausente, inválido (vazio/só espaços incluso: Number(' ') é 0 = desligada) ou fora da faixa → padrão.
export const clampOralGoal = (v) => {
  const n = v == null || String(v).trim() === '' ? NaN : Math.round(Number(v))
  return n >= ORAL_GOAL_MIN && n <= ORAL_GOAL_MAX ? n : ORAL_GOAL_DEFAULT
}

// Duração da sessão de cuidado bucal em segundos: inteiro em 1..3600 (NaN/vazio → 1). Regra única; app-side (celular) e relógio importam daqui (puro, sem @zos/*).
export const clampOralSeconds = (s) => Math.min(3600, Math.max(1, Math.round(Number(s) || 0)))
