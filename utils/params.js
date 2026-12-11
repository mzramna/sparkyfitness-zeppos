// Parâmetros de página: o framework entrega texto JSON, o objeto já pronto, ou o TEXTO 'undefined' (replace sem parâmetros).
// Sempre devolve um objeto simples ({} se vazio, inválido, null ou não-objeto); nunca lança.
export const readParams = (p) => {
  let v = p
  if (typeof p === 'string') { try { v = JSON.parse(p) } catch (e) { return {} } }
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
}
