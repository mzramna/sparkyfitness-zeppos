// Harness "como no relógio": empacota uma entrada (página/widget) num script só, roda em node:vm com só os
// globais do relógio e módulos @zos/* ESTRITOS (nome que não existe nas tipagens oficiais lança).
// Não substitui o aparelho: o QuickJS real, o desenho em pixels e o `this` real do runtime NÃO são reproduzidos.
import { buildSync } from 'esbuild'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'

const require = createRequire(import.meta.url)
const TYPES = readFileSync(require.resolve('@zeppos/device-types/dist/index.d.ts'), 'utf8')
const PAGES = JSON.parse(readFileSync(new URL('../app.json', import.meta.url))).targets.common.module.page.pages

// Corpo entre chaves a partir de `from` (o índice da `{`).
function block(src, from) {
  let depth = 0
  for (let i = from; i < src.length; i++) {
    if (src[i] === '{') depth++
    else if (src[i] === '}' && --depth === 0) return src.slice(from + 1, i)
  }
  throw new Error('chave sem par nas tipagens')
}
// Membros de primeiro nível de um corpo (interface ou módulo), ignorando comentários e blocos aninhados.
function topLevel(body) {
  const clean = body.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
  let depth = 0, out = ''
  for (const c of clean) { if (c === '{') depth++; else if (c === '}') depth--; else if (depth === 0) out += c }
  return out
}
const iface = (name) => {
  const i = TYPES.search(new RegExp(`interface ${name}\\s*(extends[^{]*)?\\{`))
  if (i < 0) throw new Error(`interface ${name} não está nas tipagens`)
  return [...topLevel(block(TYPES, TYPES.indexOf('{', i))).matchAll(/^\s*([A-Za-z_$][\w$]*)\??\s*[:(]/gm)].map((m) => m[1])
}

// Exportações declaradas por módulo: `function|const|let|class|enum NOME` no nível do `declare module`.
function moduleExports(name) {
  const i = TYPES.indexOf(`declare module '${name}' {`)
  if (i < 0) return null
  const top = topLevel(block(TYPES, TYPES.indexOf('{', i)))
  const out = {}
  for (const [, kind, n, type] of top.matchAll(/^\s*(?:export\s+)?(function|const|let|var|class|enum)\s+([A-Za-z_$][\w$]*)\s*(?::\s*([\w.]+))?/gm)) {
    if (!(n in out)) out[n] = { kind, type }
  }
  return out
}

const strict = (label, target) => new Proxy(target, {
  get(t, k) {
    if (typeof k === 'symbol' || k in t) return t[k]
    throw new TypeError(`${label}.${String(k)} não existe no runtime (tipagens @zeppos/device-types)`)
  }
})
const enumOf = (label, keys) => strict(label, Object.fromEntries(keys.map((k) => [k, `${label}.${k}`])))

// @zos/ui é `export = hmUI`: nomes de IHmUI, IHmUIFunction e IHmUIExtensionFunction; constantes por interface.
const UI_ENUMS = { widget: 'IHmUIWidgetType', prop: 'IHmUIPropertyType', event: 'IHmUIEventType', align: 'IHmUIAlign', text_style: 'IHmUIWrapTextStyle' }
const UI_NAMES = new Set([...iface('IHmUI'), ...iface('IHmUIFunction'), ...iface('IHmUIExtensionFunction')])
const WIDGET_TYPES = new Set(iface(UI_ENUMS.widget))
const COLOR = /(^|_)color$/

// Implementações mínimas (o resto do contrato vem das tipagens: nome declarado sem implementação = função vazia).
function createRuntime({ storage = {}, log = [] }) {
  const screen = []
  const store = new Map(Object.entries(storage))
  const make = (type, props, parent) => {
    if (typeof type !== 'string' || !WIDGET_TYPES.has(type.replace('hmUI.widget.', ''))) throw new TypeError(`createWidget: tipo inválido ${String(type)}`)
    if (!props || typeof props !== 'object') throw new TypeError(`createWidget(${type}): opções precisam ser objeto`)
    for (const [k, v] of Object.entries(props)) {
      if (COLOR.test(k) && !Number.isInteger(v)) throw new TypeError(`createWidget(${type}): ${k} precisa ser cor 0xRRGGBB, veio ${v}`)
      if (/^(x|y|w|h)$/.test(k) && !Number.isFinite(v)) throw new TypeError(`createWidget(${type}): ${k} precisa ser número, veio ${v}`)
    }
    const w = {
      type: type.replace('hmUI.widget.', ''), props: { ...props }, parent, alive: true,
      setProperty(p, v) { if (!this.alive) throw new Error('setProperty em widget apagado'); this.props[p] = v },
      getProperty(p) { return this.props[p] },
      addEventListener(ev, fn) { if (typeof fn !== 'function') throw new TypeError('addEventListener sem função'); this.props[ev] = fn },
      createWidget: (t, p) => make(t, p, w)
    }
    screen.push(w)
    return w
  }
  const ui = {
    createWidget: (t, p) => make(t, p, null),
    deleteWidget(w) {
      if (!w || !screen.includes(w)) throw new TypeError('deleteWidget: argumento não é um widget criado')
      if (!w.alive) throw new TypeError('deleteWidget: widget já apagado')
      for (const x of screen) if (x === w || x.parent === w) x.alive = false
      return true
    },
    showToast() {}, getTextLayout: () => ({ width: 100, height: 30 }), redraw() {}
  }
  for (const [k, i] of Object.entries(UI_ENUMS)) ui[k] = enumOf(`hmUI.${k}`, iface(i))
  ui.widget = strict('hmUI.widget', Object.fromEntries([...WIDGET_TYPES].map((k) => [k, k])))

  const url = (o) => { if (!o || !PAGES.includes(o.url)) throw new TypeError(`router: url fora do app.json: ${o && o.url}`) }
  const impl = {
    '@zos/ui': ui,
    '@zos/router': { push: url, replace: url, back() {}, exit() {} },
    '@zos/i18n': { getText: (k) => { if (typeof k !== 'string') throw new TypeError('getText: chave não é string'); return k } },
    '@zos/storage': { localStorage: {
      getItem: (k, d) => (store.has(k) ? store.get(k) : d), setItem: (k, v) => { store.set(k, String(v)) },
      removeItem: (k) => store.delete(k), clear: () => store.clear()
    } },
    '@zos/sensor': { Vibrator: class { start() {} stop() {} } },
    '@zos/device': { getDeviceInfo: () => ({ width: 480, height: 480, screenShape: 0 }) },
    '@zos/app': { getPackageInfo: () => ({ appId: 1099001 }) },
    '@zos/utils': { log: { getLogger: () => ({ log() {}, debug() {}, info() {}, warn() {}, error() {} }) }, px: (n) => n }
  }
  const modules = new Map()
  const req = (name) => {
    if (typeof name !== 'string' || !name.startsWith('@zos/')) throw new Error(`require("${name}") não existe no relógio`)
    if (modules.has(name)) return modules.get(name)
    let mod
    if (name === '@zos/ui') mod = strict('@zos/ui', Object.fromEntries([...UI_NAMES].map((k) => [k, ui[k] ?? (() => {})])))
    else {
      const decl = moduleExports(name)
      if (!decl) throw new Error(`módulo ${name} não existe nas tipagens`)
      const own = impl[name] || {}
      mod = strict(name, Object.fromEntries(Object.entries(decl).map(([n, { kind, type }]) => {
        if (n in own) return [n, own[n]]
        if (kind === 'function') return [n, () => undefined]
        if (kind === 'class') return [n, class {}]
        if (type === 'number') return [n, `${name}.${n}`]
        return [n, strict(`${name}.${n}`, {})]
      })))
      for (const n of Object.keys(own)) if (!(n in decl)) throw new Error(`harness: ${name}.${n} não está nas tipagens`)
    }
    modules.set(name, mod)
    return mod
  }
  return { screen, store, req, log }
}

// Módulo @zos/* estrito isolado (autoteste do harness).
export const zosModule = (name) => createRuntime({}).req(name)

// Mesmo formato do zeus (rollup cjs; @zos/* externos e require reescrito): um script por entrada.
const bundles = new Map()
export function bundle(entry) {
  if (bundles.has(entry)) return bundles.get(entry)
  const { outputFiles: [out] } = buildSync({
    entryPoints: [new URL(`../${entry}`, import.meta.url).pathname], bundle: true, write: false,
    format: 'cjs', platform: 'neutral', target: 'es2020', external: ['@zos/*'], logLevel: 'silent'
  })
  // __toESM copiaria o módulo para um objeto comum e esconderia o acesso a nome inexistente; o rollup do zeus não faz isso.
  const code = out.text.replace(/__toESM\((require\("@zos\/[^"]+"\))(?:, 1)?\)/g, '$1').replace(/\brequire\(/g, '__$$$$RQR$$$$__(')
  bundles.set(entry, code)
  return code
}

const DEF = { 'page/': 'Page', 'secondary-widget/': 'SecondaryWidget' }
const visible = (w) => w.alive && (
  w.type === 'IMG' || w.type === 'ARC_PROGRESS' ||
  (w.type === 'TEXT' && String(w.props.text ?? '').trim() && w.props.color !== 0) ||
  (w.type === 'BUTTON' && (w.props.normal_color || (w.props.text && w.props.color))) ||
  (w.type === 'FILL_RECT' && w.props.color !== 0))

// Roda a entrada e o ciclo de vida. `self`: 'declared' (this = objeto passado ao Page/SecondaryWidget) ou
// 'instance' (this = objeto separado, sem os métodos declarados; cenário NÃO verificado do runtime).
export function run(entry, { self = 'declared', storage = {}, params } = {}) {
  const log = []
  const rt = createRuntime({ storage, log })
  const kind = Object.entries(DEF).find(([d]) => entry.startsWith(d))[1]
  const defs = []
  const messaging = new Proxy({}, { get: (t, k) => (k === 'request' || k === 'call' ? () => new Promise(() => {}) : () => messaging) })
  const g = {
    console: { log: (...a) => log.push(a.map(String).join(' ')), error: (...a) => log.push(a.map(String).join(' ')), warn() {}, info() {}, debug() {} },
    setTimeout, clearTimeout, setInterval, clearInterval, Buffer,
    // O BaseApp do app.js grava messaging e fileTransferLib; o app.js não roda aqui (o harness cobre as telas).
    getApp: () => ({ _options: { globalData: { messaging, fileTransferLib: messaging } } }),
    getCurrentPage: () => null,
    [kind]: (o) => { defs.push(o); return o },
    // Internos do runtime que o zml lê (NÃO documentados; deduzidos do bundle do zml e do wrapper do zeus).
    __$$R$$__: rt.req, __$$RQR$$__: rt.req,
    __$$app$$__: { __globals__: { __scopedGlobals__: { _$mgr$_: {} } } }, __$$module$$__: { id: entry }
  }
  const ctx = vm.createContext(g)
  // Igual ao wrapper do zeus (zpm `ie`): erro na carga vai para o console e a tela nunca é registrada.
  const wrapped = `try { (() => {\n${bundle(entry)}\n})() } catch (e) { console.log('Page Error', e && e.stack || e) }`
  const errors = []
  try { vm.runInContext(wrapped, ctx, { filename: `${entry} (bundle)` }) } catch (e) { errors.push(e) }
  errors.push(...log.filter((l) => l.startsWith('Page Error')))
  const def = defs[0]
  const steps = []
  if (def) {
    const that = self === 'declared' ? def : { state: def.state }
    const call = (name, ...a) => {
      if (typeof def[name] !== 'function') return
      try { def[name].apply(that, a) } catch (e) { errors.push(`${name}: ${e && e.stack || e}`) }
      steps.push({ name, visible: rt.screen.filter(visible).length })
    }
    call('onInit', params)
    call('build', params)
    call('onResume')
    call('onPause')
    call('onResume')
  }
  const alive = rt.screen.filter((w) => w.alive)
  return { registered: !!def, def, errors, steps, alive, shown: alive.filter(visible), log, destroy: () => def && def.onDestroy && def.onDestroy.call(self === 'declared' ? def : {}) }
}

// Mensagem de falha legível: primeira linha do erro + a linha do bundle (o arquivo de origem vem no comentário do esbuild).
export function explain(entry, r) {
  if (r.shown.length && !r.errors.length) return ''
  const src = bundle(entry).split('\n')
  const where = (e) => {
    const m = /\(bundle\):(\d+)/.exec(String(e))
    if (!m) return ''
    const n = +m[1] - 1 // a 1ª linha do script é o wrapper
    const file = src.slice(0, n).reverse().find((l) => /^\/\/ [\w./-]+\.js$/.test(l))
    return ` [${file ? file.slice(3) : '?'} · linha ${n} do bundle: ${String(src[n - 1] || '').trim().slice(0, 100)}]`
  }
  const errs = r.errors.map((e) => String(e).split('\n')[0] + where(e))
  return `tela ${entry} ficou preta: ${errs.join(' | ') || 'nenhum widget visível'}${r.registered ? '' : ' (nunca registrou)'}`
}
