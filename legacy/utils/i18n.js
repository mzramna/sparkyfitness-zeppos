// Helpers puros de texto: `t` (getText) vem de quem chama, para o módulo servir ao relógio, ao legacy e aos testes.
// Troca {nome} por vars.nome; nome desconhecido fica visível no texto.
export const fmt = (s, v = {}) => String(s).replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m))
// Número com o separador decimal do idioma (chave fmt.decimal).
export const num = (n, t) => String(n).replace('.', t('fmt.decimal'))
// error do sync: código `err.*` nosso (traduz) ou texto cru do servidor/rede (mostra como veio).
export const errText = (e, t) => (typeof e === 'string' && e.startsWith('err.') ? t(e) : e)
