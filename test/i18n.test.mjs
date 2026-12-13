import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { literals } from './literals.mjs'
import { load } from './helpers.mjs'
import { fmt, num, errText, phaseText, CYCLE_PHASES } from '../utils/i18n.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const read = (p) => readFileSync(join(ROOT, p), 'utf8')
const SKIP = new Set(['node_modules', 'test', 'build', 'dist', 'coverage', 'legacy'])
// Todo .js do projeto, sem depender de quem importa @zos/i18n.
const jsFilesAll = (d) => { try { return readdirSync(join(ROOT, d), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? jsFilesAll(join(d, e.name)) : e.name.endsWith('.js') ? [join(d, e.name)] : []) } catch { return [] } }
const jsFiles = (d) => readdirSync(join(ROOT, d), { withFileTypes: true }).flatMap((e) => {
  const p = join(d, e.name)
  if (e.isDirectory()) return SKIP.has(e.name) || e.name.startsWith('.') ? [] : jsFiles(p)
  return e.name.endsWith('.js') ? [p] : []
})

// Valores que o código gera em tempo de execução. Lidos do código quando possível.
const listOf = (src, re, what) => {
  const m = src.match(re)
  assert.ok(m, `não achei ${what} no código; atualize test/i18n.test.mjs`)
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1])
}
const FLOW_LEVELS = listOf(read('app-side/api.js'), /const FLOW_LEVELS = (\[[^\]]*\])/, 'FLOW_LEVELS')
const MACROS = listOf(read('page/index.js'), /const MACROS = (\[[^\]]*\])/, 'MACROS')
const screensBlock = read('page/list.js').split('const SCREENS = {')[1].split('\nPage(')[0]
const LIST_SCREENS = [...screensBlock.matchAll(/^ {2}(\w+): \{/gm)].map((m) => m[1])
assert.ok(LIST_SCREENS.length > 0, 'SCREENS vazio em page/list.js')
const MOOD_VALUES = [1, 2, 3, 4, 5] // page/list.js: [1, 2, 3, 4, 5].map(...)
const SEVERITY_VALUES = [1, 2, 3, 4, 5] // page/list.js: SCREENS.symptom_severity
const WEEKDAYS = listOf(read('utils/time.js'), /const WD = (\[[^\]]*\])/, 'WD')
const MONTHS = listOf(read('utils/time.js'), /const MON = (\[[^\]]*\])/, 'MON')
const LIST_STATUS = ['taken', 'skipped'] // page/list.js: SCREENS.dose

// Template literals usados em t(`...`), pelo texto exato do código -> chaves geradas.
const DYNAMIC = {
  'flow.${f}': FLOW_LEVELS.map((f) => `flow.${f}`),
  'mood.${v}': MOOD_VALUES.map((v) => `mood.${v}`),
  'severity.${n}': SEVERITY_VALUES.map((n) => `severity.${n}`),
  'list.${status}': LIST_STATUS.map((s) => `list.${s}`),
  'list.${this.params.key}': LIST_SCREENS.map((s) => `list.${s}`),
  'unit.${u}': ['kg', 'lb', 'ml', 'oz'].map((u) => `unit.${u}`), // utils/units.js
  'dash.${m}': MACROS.map((m) => `dash.${m}`),
  'day.${key}': ['day.today', 'day.yesterday', 'day.tomorrow'], // utils/time.js dayLabel
  'day.${WD[d.getUTCDay()]}': WEEKDAYS.map((w) => `day.${w}`),
  'month.${MON[d.getUTCMonth()]}': MONTHS.map((m) => `month.${m}`),
  'phase.${p}': CYCLE_PHASES.map((p) => `phase.${p}`), // utils/i18n.js phaseText
}

// Argumento 1 de cada getText(...) / t(...), inclusive ternários e templates.
const firstArgs = (src) => {
  const out = []
  for (const m of src.matchAll(/(?<![\w$.])(?:getText|t)\(/g)) {
    let i = m.index + m[0].length, depth = 0, q = null, arg = ''
    for (; i < src.length; i++) {
      const c = src[i]
      if (q) { if (c === q && src[i - 1] !== '\\') q = null; arg += c; continue }
      if (c === "'" || c === '"' || c === '`') { q = c; arg += c; continue }
      if ('([{'.includes(c)) depth++
      else if (')]}'.includes(c)) { if (depth === 0) break; depth-- }
      else if (c === ',' && depth === 0) break
      arg += c
    }
    out.push(arg)
  }
  return out
}

const scan = (files) => {
  const used = new Set()
  const unresolved = []
  for (const f of files) {
    // Códigos de erro `err.*` viajam como literal (app-side/direct-sync) e viram t(error) em utils/i18n.js.
    for (const m of read(f).matchAll(/'(err\.\w+)'/g)) used.add(m[1])
    for (const arg of firstArgs(read(f))) {
      const lits = [...arg.matchAll(/(['"`])((?:(?!\1).)*)\1/g)].map((x) => x[2])
      if (!lits.length) { if (!/(utils|lib)\/i18n\.js$/.test(f)) unresolved.push(`${f}: chave não literal em ${arg}`); continue }
      for (const lit of lits) {
        if (!lit.includes('${')) { used.add(lit); continue }
        if (!(lit in DYNAMIC)) { unresolved.push(`${f}: chave dinâmica sem lista conhecida: ${lit}`); continue }
        DYNAMIC[lit].forEach((k) => used.add(k))
      }
    }
  }
  return { used, unresolved }
}
// legacy/ entra no scanner (tem as mesmas chaves do relógio); legacy/shared é biblioteca da plataforma; strings.js é gerado.
const LEGACY_DIRS = ['legacy/page', 'legacy/utils', 'legacy/app-side', 'legacy/lib']
const legacyFiles = LEGACY_DIRS.flatMap(jsFilesAll).filter((f) => !f.endsWith('strings.js'))
const { used, unresolved } = scan([...jsFiles('.'), ...legacyFiles])
const legacyUsed = scan(legacyFiles).used

const po = (l) => {
  const src = read(`page/i18n/${l}.po`)
  const pairs = [...src.matchAll(/^msgid "(.*)"\nmsgstr "(.*)"$/gm)]
  assert.equal(pairs.length, (src.match(/^msgid /gm) || []).length, `${l}.po: bloco msgid sem msgstr logo abaixo`)
  return pairs.map((m) => ({ id: m[1], str: m[2] }))
}
const LANGS = readdirSync(join(ROOT, 'page/i18n')).filter((f) => f.endsWith('.po')).map((f) => f.slice(0, -3)).sort()
const DEFAULT = 'pt-BR'
const ids = Object.fromEntries(LANGS.map((l) => [l, po(l).map((e) => e.id)]))

test('o scanner acha as chaves conhecidas (sanidade)', () => {
  for (const k of ['dash.sync', 'taken', 'skip', 'list.taken', 'flow.heavy', 'mood.5', 'list.water', 'dash.fiber']) {
    assert.ok(used.has(k), `scanner não achou ${k}`)
  }
  assert.deepEqual(unresolved, [], 'chaves não resolvidas (adicione o template em DYNAMIC)')
})

for (const l of LANGS) {
  test(`${l}: toda chave usada no código existe, sem duplicata e com tradução`, () => {
    const have = ids[l]
    assert.equal(new Set(have).size, have.length, `${l}.po tem msgid duplicado`)
    const missing = [...used].filter((k) => !have.includes(k)).sort()
    assert.deepEqual(missing, [], `${l}.po sem chave(s): ${missing.join(', ')}`)
    const empty = po(l).filter((e) => !e.str.trim()).map((e) => e.id)
    assert.deepEqual(empty, [], `${l}.po com msgstr vazio: ${empty.join(', ')}`)
  })

  test(`${l}: sem chave sobrando no .po`, () => {
    const extra = ids[l].filter((k) => !used.has(k)).sort()
    assert.deepEqual(extra, [], `${l}.po com chave que o código não usa: ${extra.join(', ')}`)
  })
}

test('idiomas vêm de page/i18n e há pelo menos pt-BR e en-US', () => {
  assert.ok(LANGS.includes('pt-BR') && LANGS.includes('en-US'), LANGS.join(', '))
})

for (const l of LANGS.filter((x) => x !== DEFAULT)) {
  test(`${l} e ${DEFAULT} têm exatamente as mesmas chaves`, () => {
    const a = new Set(ids[l]), b = new Set(ids[DEFAULT])
    assert.deepEqual([...a].filter((k) => !b.has(k)).sort(), [], `faltam no ${DEFAULT}`)
    assert.deepEqual([...b].filter((k) => !a.has(k)).sort(), [], `faltam no ${l}`)
  })

  test(`${l}: placeholders iguais aos do ${DEFAULT}`, () => {
    const ph = (str) => [...str.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',')
    const base = Object.fromEntries(po(DEFAULT).map((e) => [e.id, ph(e.str)]))
    const bad = po(l).filter((e) => e.id in base && ph(e.str) !== base[e.id]).map((e) => e.id)
    assert.deepEqual(bad, [], `placeholders diferentes em ${l}.po: ${bad.join(', ')}`)
  })
}

test('erros de sync são códigos err.* e cada um tem tradução', () => {
  const codes = [...used].filter((k) => k.startsWith('err.'))
  assert.ok(codes.length >= 5, codes.join(', '))
  for (const l of LANGS) for (const c of codes) assert.ok(ids[l].includes(c), `${l}.po sem ${c}`)
})

test('fmt troca placeholders e deixa os desconhecidos visíveis; num usa o decimal do idioma; errText traduz só err.*', () => {
  assert.equal(fmt('{n} x', { n: 3 }), '3 x')
  assert.equal(fmt('{y}', {}), '{y}')
  assert.equal(fmt('{n}{n}', { n: 0 }), '00')
  const t = (k) => ({ 'fmt.decimal': ',', 'err.offline': 'Sem rede' }[k])
  assert.equal(num(72.5, t), '72,5')
  assert.equal(num(70, t), '70')
  assert.equal(num(0.1 + 0.2, t), '0,3')
  assert.equal(num(12.34, t), '12,3')
  assert.equal(num(1e21, t), '-')
  assert.equal(num(NaN, t), '-')
  const en = (k) => ({ 'fmt.decimal': '.' }[k])
  assert.equal(num(5.6, en), '5.6') // en-US: glicemia em mmol/L
  assert.equal(num(5.6, t), '5,6')
  assert.equal(errText('err.offline', t), 'Sem rede')
  assert.equal(errText('HTTP 500 - x', t), 'HTTP 500 - x')
  assert.equal(errText(undefined, t), undefined)
})

test('phaseText traduz as fases do ciclo do servidor e deixa valor novo como veio', () => {
  // CyclePhase em shared/src/cycle/types.ts do SparkyFitness (CodeWithCJ/SparkyFitness 7a710f8)
  assert.deepEqual(CYCLE_PHASES, ['menstrual', 'follicular', 'fertile', 'ovulation', 'luteal', 'unknown'])
  const t = (k) => ({ 'phase.luteal': 'Lútea', 'phase.unknown': 'Desconhecida' }[k])
  assert.equal(phaseText('luteal', t), 'Lútea')
  assert.equal(phaseText('unknown', t), 'Desconhecida')
  assert.equal(phaseText('nova_fase', t), 'nova_fase')
})

// ---- nenhum texto visível fora do i18n ----
// Toda string fixa com palavra de 3+ letras e (espaço ou letra acentuada) é texto de usuário. Exceções, com o motivo:
const ALLOW = {
  'app: ': 'prefixo de depuração do widget (erro de boot), não é texto de interface',
  'Bearer ': 'cabeçalho HTTP Authorization',
  ': HTTP ': 'mensagem técnica do servidor (HTTP 500 - ...) repassada como veio',
  '⚡ SparkyFitness': 'marca do produto',
  '1px solid ': 'valor CSS', '4px solid ': 'valor CSS', 'rgba(56, 189, 248, 0.15)': 'valor CSS',
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif': 'lista de fontes CSS',
  'HTTP ': 'mensagem técnica do servidor (HTTP 500 - ...) repassada como veio'
}
// Pastas ainda fora da varredura: esvaziadas pelos passos seguintes do plano (configurações do celular e legacy).
const PENDING_DIRS = []
const SCAN_DIRS = ['page', 'secondary-widget', 'app-service', 'app-side', 'utils', 'setting', 'legacy/page', 'legacy/utils', 'legacy/app-side', 'legacy/setting', 'legacy/lib']
  .filter((d) => !PENDING_DIRS.includes(d))
const visibleText = (l) => /[A-Za-zÀ-ÿ]{3,}/.test(l.text) && (/\s/.test(l.text) || /[À-ÿ]/.test(l.text)) && !/^[a-z]+\.[\w.]+$/.test(l.text)

test('sem texto visível fora do i18n (page, widget, serviço, app-side, utils, setting, legacy)', () => {
  const hits = []
  for (const d of SCAN_DIRS) {
    for (const f of [...jsFilesAll(d), ...(d === 'page' ? ['app.js', 'legacy/app.js'] : [])].filter((x) => x !== 'legacy/lib/strings.js')) { // strings.js: gerado dos .po, conferido por teste próprio
      for (const l of literals(read(f))) if (visibleText(l) && !(l.text in ALLOW)) hits.push(`${f}:${l.line} ${JSON.stringify(l.text)}`)
    }
  }
  assert.deepEqual(hits, [], 'texto fixo no código: mova para um .po (page/i18n ou setting/i18n) ou justifique em ALLOW')
})

test('o detector de texto fixo pega português acentuado e frases, e ignora chaves e comentários', () => {
  const src = "// comentário não conta\nconst a = 'sem rede'\nconst b = `valor ${x} enviado`\nconst c = 'dash.sync'\nconst d = 'Cancelar'\nconst e = 'ação'\n"
  const hits = literals(src).filter(visibleText).map((l) => l.text)
  assert.deepEqual(hits, ['sem rede', 'valor ', ' enviado', 'ação']) // 'Cancelar' (palavra solta sem acento) não é detectável: limite conhecido
})

// ---- configurações do celular: gettext('set.*') contra <dir>/i18n/*.po (modern e legacy) ----
const setLangs = (dir) => readdirSync(join(ROOT, dir, 'i18n')).filter((f) => f.endsWith('.po')).map((f) => f.slice(0, -3)).sort()
const setKeys = (dir) => new Set(jsFilesAll(dir).flatMap((f) => [...read(f).matchAll(/gettext\('([^']+)'\)/g)].map((m) => m[1])))
const setPo = (dir, l) => [...read(`${dir}/i18n/${l}.po`).matchAll(/^msgid "(.*)"\nmsgstr "(.*)"$/gm)].map((m) => ({ id: m[1], str: m[2] }))

for (const dir of ['setting', 'legacy/setting']) {
  test(`${dir}/i18n tem os mesmos idiomas de page/i18n`, () => assert.deepEqual(setLangs(dir), LANGS))

  for (const l of setLangs(dir)) {
    test(`${dir} ${l}: toda chave gettext(...) existe, nenhuma sobra e há tradução`, () => {
      const used = setKeys(dir), have = setPo(dir, l)
      const ids = have.map((e) => e.id)
      assert.equal(new Set(ids).size, ids.length, 'msgid duplicado')
      assert.deepEqual([...used].filter((k) => !ids.includes(k)).sort(), [], 'chave usada sem tradução')
      assert.deepEqual(ids.filter((k) => !used.has(k)).sort(), [], 'chave sobrando')
      assert.deepEqual(have.filter((e) => !e.str.trim()).map((e) => e.id), [], 'msgstr vazio')
      const ph = (x) => [...x.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',')
      const base = Object.fromEntries(setPo(dir, DEFAULT).map((e) => [e.id, ph(e.str)]))
      assert.deepEqual(have.filter((e) => ph(e.str) !== base[e.id]).map((e) => e.id), [], 'placeholders diferentes do pt-BR')
    })
  }
}

// ---- legacy (API 1.0): textos gerados dos mesmos .po do relógio ----
const require = createRequire(import.meta.url)
const { gen, CODES } = require('../scripts/legacy-i18n.js')

test('legacy/lib/strings.js é o gerado de page/i18n (rode: node scripts/legacy-i18n.js --write)', () => {
  assert.equal(read('legacy/lib/strings.js'), gen())
})

test('legacy/utils/i18n.js é cópia de utils/i18n.js', () => {
  assert.equal(read('legacy/utils/i18n.js'), read('utils/i18n.js'))
})

test('legacy: toda chave que o legacy usa existe nos textos gerados de todo idioma', async () => {
  const { STRINGS } = await load('legacy/lib/strings.js')
  assert.deepEqual(Object.keys(STRINGS).sort(), LANGS)
  for (const l of LANGS) {
    const missing = [...legacyUsed].filter((k) => !(k in STRINGS[l])).sort()
    assert.deepEqual(missing, [], `legacy sem texto ${l}: ${missing.join(', ')}`)
  }
})

test('legacy: CODES segue a tabela oficial (2 = en-US, 20 = pt-BR) e t() usa hmSetting.getLanguage() numérico', async () => {
  assert.equal(CODES[2], 'en-US'); assert.equal(CODES[20], 'pt-BR'); assert.equal(CODES.length, 34)
  const { t, resetLanguage } = await load('legacy/lib/i18n.js')
  const prev = globalThis.hmSetting
  try {
    resetLanguage()
    globalThis.hmSetting = { getLanguage: () => 2 }
    assert.equal(t('dash.sync'), 'Sync')
    resetLanguage()
    globalThis.hmSetting = { getLanguage: () => 20 }
    assert.equal(t('dash.sync'), 'Sincronizar')
    resetLanguage()
    globalThis.hmSetting = { getLanguage: () => CODES.findIndex((c) => !LANGS.includes(c)) } // código da tabela sem .po: cai no pt-BR
    assert.equal(t('dash.sync'), 'Sincronizar')
    resetLanguage()
    globalThis.hmSetting = undefined // sem hmSetting: pt-BR
    assert.equal(t('dash.sync'), 'Sincronizar')
    assert.equal(t('chave.inexistente'), 'chave.inexistente')
    resetLanguage()
    let calls = 0
    globalThis.hmSetting = { getLanguage: () => { calls++; return 2 } }
    for (let i = 0; i < 5; i++) t('dash.sync')
    assert.equal(calls, 1) // idioma lido uma vez
  } finally { globalThis.hmSetting = prev; resetLanguage() }
})

test('app.json (modern e legacy) declaram os mesmos idiomas de page/i18n', () => {
  for (const f of ['app.json', 'legacy/app.json']) {
    assert.deepEqual(Object.keys(JSON.parse(read(f)).i18n).sort(), LANGS, f)
  }
})
