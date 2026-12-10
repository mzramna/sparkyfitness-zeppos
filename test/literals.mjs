// Extrai os trechos fixos de string/template de um .js (sem comentários), com a linha. Sem parser: tokenizador simples.
export function literals(src) {
  const out = []
  const line = (i) => src.slice(0, i).split('\n').length
  const tpl = (i) => { // i logo depois da crase; devolve o índice depois da crase de fecho
    let buf = '', start = i
    while (i < src.length) {
      const c = src[i]
      if (c === '\\') { buf += src[i + 1]; i += 2; continue }
      if (c === '`') { out.push({ text: buf, line: line(start) }); return i + 1 }
      if (c === '$' && src[i + 1] === '{') {
        out.push({ text: buf, line: line(start) }); buf = ''
        i = code(i + 2, true); start = i
        continue
      }
      buf += c; i++
    }
    return i
  }
  function code(i, inTpl) {
    let depth = 0
    while (i < src.length) {
      const c = src[i], n = src[i + 1]
      if (c === '/' && n === '/') { while (i < src.length && src[i] !== '\n') i++; continue }
      if (c === '/' && n === '*') { i = src.indexOf('*/', i + 2) + 2; continue }
      if (c === '`') { i = tpl(i + 1); continue }
      if (c === "'" || c === '"') {
        let j = i + 1, buf = ''
        while (j < src.length && src[j] !== c) { if (src[j] === '\\') { buf += src[j + 1]; j += 2 } else buf += src[j++] }
        out.push({ text: buf, line: line(i) }); i = j + 1; continue
      }
      if (c === '/' && /[=(,:!&|?{};]\s*$/.test(src.slice(Math.max(0, i - 3), i))) { // regex literal: pula
        let j = i + 1
        while (j < src.length && src[j] !== '/') { if (src[j] === '\\') j++; else if (src[j] === '[') { while (src[j] !== ']') { if (src[j] === '\\') j++; j++ } } j++ }
        i = j + 1; continue
      }
      if (c === '{') depth++
      if (c === '}') { if (inTpl && depth === 0) return i + 1; depth-- }
      i++
    }
    return i
  }
  code(0, false)
  return out
}
