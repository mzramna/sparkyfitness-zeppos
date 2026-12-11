import { STRINGS, CODES } from './strings'

const DEFAULT = 'pt-BR'

// Idioma do sistema: na API 1.0 hmSetting.getLanguage() devolve o número da tabela oficial (CODES). Sem tabela do idioma, pt-BR.
function current() {
  let code = DEFAULT
  try { code = CODES[hmSetting.getLanguage()] || DEFAULT } catch (e) {}
  return STRINGS[code] || STRINGS[DEFAULT]
}

export function t(key) {
  return current()[key] || STRINGS[DEFAULT][key] || key
}
