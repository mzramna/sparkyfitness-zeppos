import { STRINGS, CODES } from './strings'

const DEFAULT = 'pt-BR'

// Idioma do sistema: na API 1.0 hmSetting.getLanguage() devolve o número da tabela oficial (CODES). Sem tabela do idioma, pt-BR.
// O idioma é lido uma vez (getLanguage a cada t() é chamada de sistema repetida); resetLanguage() é para teste.
let cached = null
export function resetLanguage() { cached = null }
function current() {
  if (cached) return cached
  let code = DEFAULT
  try { code = CODES[hmSetting.getLanguage()] || DEFAULT } catch (e) {}
  return (cached = STRINGS[code] || STRINGS[DEFAULT])
}

export function t(key) {
  return current()[key] || STRINGS[DEFAULT][key] || key
}
