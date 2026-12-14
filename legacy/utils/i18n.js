// Helpers puros de texto: `t` (getText) vem de quem chama, para o módulo servir ao relógio, ao legacy e aos testes.
// Troca {nome} por vars.nome; nome desconhecido fica visível no texto.
export const fmt = (s, v = {}) => String(s).replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m))
// Número com 1 casa (como round1 no resto do app) e o separador decimal do idioma (chave fmt.decimal).
// Não finito ou >= 1e15 (notação científica, sem sentido na tela) vira '-'.
export const num = (n, t) => (Number.isFinite(n) && Math.abs(n) < 1e15 ? String(Math.round(n * 10) / 10).replace('.', t('fmt.decimal')) : '-')
// error do sync: código `err.*` nosso (traduz) ou texto cru do servidor/rede (mostra como veio).
export const errText = (e, t) => (typeof e === 'string' && e.startsWith('err.') ? t(e) : e)
// Fases do ciclo que o servidor devolve (CyclePhase em shared/src/cycle/types.ts do SparkyFitness); valor novo aparece como veio.
export const CYCLE_PHASES = ['menstrual', 'follicular', 'fertile', 'ovulation', 'luteal', 'unknown']
export const phaseText = (p, t) => (CYCLE_PHASES.includes(p) ? t(`phase.${p}`) : p)
