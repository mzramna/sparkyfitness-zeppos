import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { load, reset } from './helpers.mjs'
import { SYNC_ROUTE_DEFAULT, clampSyncRoute } from '../utils/sync-route.js'
import { SNOOZE_DEFAULT, clampSnooze } from '../utils/snooze.js'
import { ORAL_GOAL_DEFAULT, clampOralGoal } from '../utils/oral-goal.js'

globalThis.Section = (props, children) => ({ type: 'Section', props, children })
globalThis.Select = (props) => ({ type: 'Select', props })
globalThis.View = (props, children) => ({ type: 'View', props, children })
globalThis.Text = (props, children) => ({ type: 'Text', props, children })
globalThis.TextInput = (props) => ({ type: 'TextInput', props })

// Percorre recursivamente a árvore gerada pelo build procurando componentes que satisfaçam a condição.
function findDescendants(node, predicate) {
  const matches = []
  if (!node) return matches
  if (predicate(node)) matches.push(node)
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      matches.push(...findDescendants(child, predicate))
    }
  }
  return matches
}

// Monta a tela de configurações (setting/index.js) com o storage dado.
async function screen(m) {
  const Z = reset()
  await load('setting/index.js')
  const settingsStorage = { getItem: (k) => m.get(k), setItem: (k, v) => m.set(k, v) }
  return Z.setting.build({ settingsStorage })
}

// Cada campo é um View com um Text (rótulo) e um controle (TextInput ou Select).
const isControl = (n) => n.type === 'Select' || n.type === 'TextInput'
const fieldGroups = (root) => findDescendants(root, (n) => n.type === 'View' && Array.isArray(n.children) && n.children.some(isControl))
const findField = (root, name) => fieldGroups(root).find((g) => g.children[0]?.type === 'Text' && g.children[0].children === name)
const selectOf = (root, name) => {
  const g = findField(root, name)
  assert.ok(g, `campo "${name}" sem rótulo acima do controle`)
  return g.children.find((c) => c.type === 'Select').props
}
const cardOf = (root, name) => {
  const card = findDescendants(root, (n) => n.type === 'View' && n.props.style?.backgroundColor === '#1e293b' && findField(n, name))[0]
  assert.ok(card, `cartão do campo "${name}" não encontrado`)
  return card
}
// Contrato real do wrapper Select do Zepp: o valor exibido vem de settingsStorage[settingsKey], não de `value`.
const shownValue = (select, m) => m.get(select.settingsKey)
// Escolha pelo wrapper real (app-settings do Zepp): chama o nosso onChange e DEPOIS grava a string crua em settingsKey.
const pick = (select, m, v) => { select.onChange(v); m.set(select.settingsKey, typeof v === 'string' ? v : JSON.stringify(v)) }
const texts = (root) => findDescendants(root, (n) => n.type === 'Text' && typeof n.children === 'string').map((n) => n.children)
// Selects na ordem da página: sensor, sincronização, adiamento, meta de vibração.
const selectNodes = (root) => findDescendants(root, (n) => n.type === 'Select')
const [SENSOR, SYNC, SNOOZE, ORAL] = [0, 1, 2, 3]

// Confere que nenhum filho da árvore é falsy (ex.: `cond && View(...)` com cond falso).
const walk = (n) => {
  if (Array.isArray(n.children)) for (const c of n.children) { assert.ok(c, 'filho falsy na árvore'); walk(c) }
}

test('campos mostram o valor salvo e onChange grava sem espaços', async () => {
  const Z = reset()
  const m = new Map([['server', 'https://a.b']])
  const settingsStorage = { getItem: (k) => m.get(k), setItem: (k, v) => m.set(k, v) }
  await load('setting/index.js')
  const root = Z.setting.build({ settingsStorage })
  const inputs = findDescendants(root, (n) => n.type === 'TextInput').map((n) => n.props)
  assert.equal(inputs.length, 2)
  const [server, key] = inputs

  // Valores iniciais e estilo escuro moderno
  assert.equal(server.value, 'https://a.b')
  assert.equal(key.value, '')
  assert.equal(server.style.backgroundColor, '#0f172a')
  assert.equal(server.style.color, '#f8fafc')
  assert.equal(server.style.borderRadius, '10px')
  assert.equal(server.style.border, '1px solid #334155')
  assert.equal(key.style.borderRadius, '10px')

  // onChange grava com trim
  server.onChange('  https://x.y  ')
  key.onChange(' k ')
  assert.equal(m.get('server'), 'https://x.y')
  assert.equal(m.get('apiKey'), 'k')
})

test('seção de sensores: padrão Health Connect, escolha grava sensorMode e a ajuda muda', async () => {
  const m = new Map()
  let card = cardOf(await screen(m), 'Modo de sincronização')
  assert.equal(findDescendants(card, (n) => n.type === 'Text' && n.children === 'Dados do relógio').length, 1)

  let select = selectOf(card, 'Modo de sincronização')
  assert.equal(select.settingsKey, 'sensorMode')
  assert.deepEqual(select.options, [
    { name: 'Via Health Connect', value: 'health-connect' },
    { name: 'Direto pela API', value: 'direct' }
  ])
  assert.equal(shownValue(select, m), 'health-connect') // padrão semeado sem valor salvo

  const helpPara = findDescendants(card, (n) => n.type === 'Text' && n.props?.paragraph)[0]
  assert.ok(helpPara)
  assert.match(helpPara.children, /App Zepp/)

  // Seleciona modo direct
  select.onChange('direct')
  assert.equal(m.get('sensorMode'), 'direct')
  card = cardOf(await screen(m), 'Modo de sincronização')
  select = selectOf(card, 'Modo de sincronização')
  assert.equal(shownValue(select, m), 'direct')
  const directHelp = findDescendants(card, (n) => n.type === 'Text' && n.props?.paragraph)[0]
  assert.ok(directHelp)
  assert.match(directHelp.children, /em dobro/)
  const directTitle = findDescendants(card, (n) => n.type === 'Text' && n.props?.bold && /Atenção/.test(n.children))[0]
  assert.ok(directTitle)

  // Volta para Health Connect
  select.onChange('health-connect')
  assert.equal(m.get('sensorMode'), 'health-connect')
  card = cardOf(await screen(m), 'Modo de sincronização')
  const revertedHelp = findDescendants(card, (n) => n.type === 'Text' && n.props?.paragraph)[0]
  assert.match(revertedHelp.children, /App Zepp/)
  const hcTitle = findDescendants(card, (n) => n.type === 'Text' && n.props?.bold && /Recomendado/.test(n.children))[0]
  assert.ok(hcTitle)
})

test('adiamento configurável no app do celular: 5/10/15/30, padrão 10 e grava snoozeMinutes', async () => {
  const Z = reset()
  const m = new Map([['server', 'https://a.b']])
  const settingsStorage = { getItem: (k) => m.get(k), setItem: (k, v) => m.set(k, v) }
  await load('setting/index.js')
  const snoozeSelect = () => selectOf(Z.setting.build({ settingsStorage }), 'Adiar lembrete por')

  let select = snoozeSelect()
  assert.equal(shownValue(select, m), '10') // padrão semeado sem valor salvo
  assert.deepEqual(select.options.map((o) => o.value), ['5', '10', '15', '30'])
  select.onChange('15')
  assert.equal(m.get('snoozeMinutes'), '15')
  select = snoozeSelect()
  assert.equal(shownValue(select, m), '15')
  select.onChange(30) // grava sempre string, mesmo se o componente devolver número
  assert.equal(m.get('snoozeMinutes'), '30')
  // Sem campo no relógio: a página é a mesma do app no celular e só grava a preferência.
  assert.equal(findDescendants(Z.setting.build({ settingsStorage }), (n) => n.type === 'TextInput').length, 2)
})

test('meta de vibração da escovação: desligada/1/2/3, padrão 2, valida o valor salvo', async () => {
  const Z = reset()
  const m = new Map([['oralGoalMinutes', '99']])
  const settingsStorage = { getItem: (k) => m.get(k), setItem: (k, v) => m.set(k, v) }
  await load('setting/index.js')
  const sel = () => selectOf(Z.setting.build({ settingsStorage }), 'Vibrar ao atingir')
  assert.equal(shownValue(sel(), m), '2') // valor salvo inválido → padrão
  assert.deepEqual(sel().options.map((o) => o.value), ['0', '1', '2', '3'])
  sel().onChange('0')
  assert.equal(m.get('oralGoalMinutes'), '0')
  assert.equal(shownValue(sel(), m), '0')
  sel().onChange('9') // o nosso onChange faz clamp
  assert.equal(m.get('oralGoalMinutes'), '2')
  pick(sel(), m, '9') // mas o wrapper real regrava cru depois (só se a opção existisse)...
  assert.equal(m.get('oralGoalMinutes'), '9')
  assert.equal(shownValue(sel(), m), '2') // ...e o rebuild semeia o padrão de volta
})

test('estética do tema escuro: cartões estilizados, cabeçalho e dicas', async () => {
  const Z = reset()
  const m = new Map([['server', 'https://sparky.io'], ['apiKey', 'sec-123'], ['sensorMode', 'direct']])
  const settingsStorage = { getItem: (k) => m.get(k) || '', setItem: (k, v) => m.set(k, v) }
  await load('setting/index.js')
  const root = Z.setting.build({ settingsStorage })

  // Exercita callbacks do último load para cobertura completa de funções e branches
  const inputs = findDescendants(root, (n) => n.type === 'TextInput').map((n) => n.props)
  inputs[0].onChange(' https://sparky.io/new ')
  inputs[1].onChange(' key-456 ')
  const select = findDescendants(root, (n) => n.type === 'Select')[0].props
  select.onChange('health-connect')
  Z.setting.build({ settingsStorage }) // cobre o ramo health-connect nesta instância

  // Página raiz com fundo escuro e padding confortável
  assert.equal(root.props.style.backgroundColor, '#0f172a')
  assert.ok(Array.isArray(root.children))
  assert.equal(root.children.length, 8)

  // 1. Header Card
  const headerCard = root.children[0]
  assert.equal(headerCard.props.style.backgroundColor, '#1e293b')
  assert.equal(headerCard.props.style.borderRadius, '14px')
  assert.equal(headerCard.props.style.border, '1px solid #334155')
  const headerTexts = findDescendants(headerCard, (n) => n.type === 'Text')
  assert.ok(headerTexts.some((t) => typeof t.children === 'string' && t.children.includes('SparkyFitness')))
  assert.ok(headerTexts.some((t) => typeof t.children === 'string' && t.children.includes('App do relógio')))

  // 2. Server Card
  const serverCard = root.children[1]
  assert.equal(serverCard.props.style.backgroundColor, '#1e293b')
  assert.equal(serverCard.props.style.borderRadius, '14px')

  // 3. Sensor Section
  const sensorSection = root.children[2]
  assert.equal(sensorSection.props.style.backgroundColor, '#1e293b')

  // 4. Reminders Card (o tempo é escolhido no celular, não no relógio)
  const remindersCard = root.children[4]
  assert.equal(remindersCard.props.style.backgroundColor, '#1e293b')
  assert.equal(remindersCard.props.style.borderRadius, '14px')
  const remindersTexts = findDescendants(remindersCard, (n) => n.type === 'Text')
  assert.ok(remindersTexts.some((t) => typeof t.children === 'string' && t.children.includes('app do celular')))

  // 6. Diagnóstico (logs), no mesmo estilo de cartão
  const logsCard = root.children[6]
  assert.equal(logsCard.props.style.backgroundColor, '#1e293b')
  assert.equal(logsCard.props.style.borderRadius, '14px')
  assert.equal(logsCard.children[0].children, 'Diagnóstico')

  // 7. Tips Card
  const tipsCard = root.children[7]
  assert.equal(tipsCard.props.style.backgroundColor, '#1e293b')
  const tipsTexts = findDescendants(tipsCard, (n) => n.type === 'Text')
  assert.ok(tipsTexts.some((t) => typeof t.children === 'string' && t.children.includes('Configurações')))
})

test('paridade: versão legada legacy/setting/index.js possui os mesmos campos e estilos', async () => {
  const Z = reset()
  const m = new Map([['server', 'https://legacy.server'], ['sensorMode', 'direct']])
  const settingsStorage = { getItem: (k) => m.get(k), setItem: (k, v) => m.set(k, v) }
  await load('legacy/setting/index.js')
  const root = Z.setting.build({ settingsStorage })
  assert.equal(root.props.style.backgroundColor, '#0f172a')

  const inputs = findDescendants(root, (n) => n.type === 'TextInput').map((n) => n.props)
  assert.equal(inputs.length, 2)
  assert.equal(inputs[0].value, 'https://legacy.server')
  assert.equal(inputs[0].style.backgroundColor, '#0f172a')
  assert.equal(inputs[0].style.borderRadius, '10px')

  const select = findDescendants(root, (n) => n.type === 'Select')[0].props
  assert.equal(select.settingsKey, 'sensorMode')
  assert.equal(shownValue(select, m), 'direct')
})

for (const file of ['setting/index.js', 'legacy/setting/index.js']) {
  test(`API key mascarada e sem overflow (${file})`, async () => {
    const Z = reset()
    const m = new Map([['server', 'https://muito-longo.exemplo.com/' + 'x'.repeat(200)], ['apiKey', 'sk-abcdefghijklmnop1234']])
    const settingsStorage = { getItem: (k) => m.get(k), setItem: (k, v) => m.set(k, v) }
    await load(file)
    let [server, key] = findDescendants(Z.setting.build({ settingsStorage }), (n) => n.type === 'TextInput').map((n) => n.props)
    assert.equal(key.value, '••••••••1234')
    assert.ok(!key.value.includes('abcdefgh'))
    for (const inp of [server, key]) {
      assert.equal(inp.style.overflow, 'hidden')
      assert.equal(inp.style.whiteSpace, 'nowrap')
      assert.equal(inp.style.textOverflow, 'ellipsis')
      assert.equal(inp.style.width, '100%')
      assert.equal(inp.style.boxSizing, 'border-box')
    }
    // valor mascarado inalterado (ou editado parcialmente) não substitui a chave
    key.onChange('••••••••1234')
    key.onChange(' ••••••••12 ')
    assert.equal(m.get('apiKey'), 'sk-abcdefghijklmnop1234')
    key.onChange(' nova-chave ')
    assert.equal(m.get('apiKey'), 'nova-chave')
    key.onChange(null)
    assert.equal(m.get('apiKey'), '')
    // chave curta: totalmente mascarada; vazia: campo vazio
    m.set('apiKey', 'abc')
    ;[, key] = findDescendants(Z.setting.build({ settingsStorage }), (n) => n.type === 'TextInput').map((n) => n.props)
    assert.equal(key.value, '••••••••')
    m.delete('apiKey')
    ;[, key] = findDescendants(Z.setting.build({ settingsStorage }), (n) => n.type === 'TextInput').map((n) => n.props)
    assert.equal(key.value, '')
    // nenhum filho falsy na árvore
    walk(Z.setting.build({ settingsStorage }))
  })
}

test('prioridade da sincronização: 4 modos, padrão celular primeiro e valida o valor salvo', async () => {
  const Z = reset()
  const m = new Map([['syncRoute', 'lixo']])
  const settingsStorage = { getItem: (k) => m.get(k), setItem: (k, v) => m.set(k, v) }
  await load('setting/index.js')
  const sel = () => selectOf(Z.setting.build({ settingsStorage }), 'Sincronizar')
  assert.equal(shownValue(sel(), m), 'phone-first')
  assert.deepEqual(sel().options.map((o) => o.value), ['phone-first', 'wifi-first', 'phone-only', 'wifi-only'])
  assert.deepEqual(sel().options.map((o) => o.name), ['Celular, depois Wi-Fi (padrão)', 'Wi-Fi, depois celular', 'Só celular', 'Só Wi-Fi do relógio'])
  sel().onChange('wifi-only')
  assert.equal(m.get('syncRoute'), 'wifi-only')
  assert.equal(shownValue(sel(), m), 'wifi-only')
  sel().onChange('qualquer')
  assert.equal(m.get('syncRoute'), 'phone-first')
  pick(sel(), m, 'qualquer') // regravação crua do wrapper é desfeita pelo seed do rebuild
  assert.equal(shownValue(sel(), m), 'phone-first')
})

test('sobreposição: rótulo claro acima de cada campo, controle sem label e Select sem altura/padding fixos', async () => {
  const names = ['URL do servidor', 'API key', 'Modo de sincronização', 'Sincronizar', 'Adiar lembrete por', 'Vibrar ao atingir']
  for (const m of [new Map(), new Map([['sensorMode', 'direct']])]) {
    const groups = fieldGroups(await screen(m))
    assert.deepEqual(groups.map((g) => g.children[0].children), names)
    for (const g of groups) {
      const [label, control] = g.children
      assert.equal(label.type, 'Text')
      assert.equal(label.props.style.color, '#f8fafc')
      assert.equal(control.props.label, undefined)
      if (control.type === 'TextInput') assert.equal(control.props.subStyle, undefined)
      if (control.type === 'Select') {
        assert.equal(control.props.style?.height, undefined)
        assert.equal(control.props.style?.padding, undefined)
        // largura igual à do TextInput + texto do valor claro dentro da caixa (o padrão sai preto sobre o cartão escuro)
        assert.deepEqual(control.props.style, { width: '100%', select: { color: '#f8fafc' } })
        // sem título: ele repetia o rótulo em preto dentro da caixa; o espaço vira gap maior no grupo
        assert.equal(control.props.title, undefined)
        assert.equal(g.props.style.gap, '16px')
      }
    }
  }
})

test('valor visível dentro da caixa: settingsKey correto em cada Select e nenhuma linha "Atual"', async () => {
  const root = await screen(new Map())
  assert.deepEqual(selectNodes(root).map((n) => n.props.settingsKey), ['sensorMode', 'syncRoute', 'snoozeMinutes', 'oralGoalMinutes'])
  assert.ok(!texts(root).some((x) => /Atual/.test(x)))
})

test('valor padrão semeado quando a chave não existe e nunca re-semeado nem sobrescrito', async () => {
  const keys = ['sensorMode', 'syncRoute', 'snoozeMinutes', 'oralGoalMinutes']
  const Z = reset()
  await load('setting/index.js')
  const writes = []
  const m = new Map()
  const settingsStorage = { getItem: (k) => m.get(k), setItem: (k, v) => { writes.push(k); m.set(k, v) } }
  Z.setting.build({ settingsStorage })
  assert.deepEqual(keys.map((k) => m.get(k)), ['health-connect', 'phone-first', '10', '2'])
  assert.equal(writes.length, 4)
  Z.setting.build({ settingsStorage }) // rebuild disparado pela própria semeadura: não escreve de novo
  assert.equal(writes.length, 4)
  const salvo = new Map([['sensorMode', 'direct'], ['syncRoute', 'wifi-only'], ['snoozeMinutes', '7'], ['oralGoalMinutes', '0']])
  const antes = new Map(salvo)
  await screen(salvo)
  assert.deepEqual(salvo, antes) // valores válidos já salvos (mesmo fora das opções) ficam como estão
})

test('regravação crua do wrapper depois do onChange deixa o mesmo valor que o nosso onChange grava, em toda opção', async () => {
  const opts = selectNodes(await screen(new Map())).map((n) => n.props.options.map((o) => o.value))
  for (const [i, values] of opts.entries()) {
    for (const v of values) {
      const ours = new Map()
      selectNodes(await screen(ours))[i].props.onChange(v)
      const real = new Map()
      const s = selectNodes(await screen(real))[i].props
      pick(s, real, v)
      assert.equal(real.get(s.settingsKey), ours.get(s.settingsKey), `${s.settingsKey}=${v}`)
      assert.equal(shownValue(selectNodes(await screen(real))[i].props, real), v) // rebuild não troca o valor exibido
    }
  }
})

test('adiamento salvo válido fora das opções (7, 1) aparece na caixa como opção extra', async () => {
  for (const [v, nome] of [['7', '7 minutos'], ['1', '1 minuto']]) {
    const m = new Map([['snoozeMinutes', v]])
    const s = selectNodes(await screen(m))[SNOOZE].props
    assert.equal(shownValue(s, m), v)
    // o MUI deixa a caixa vazia quando o valor não está nas opções
    assert.deepEqual(s.options.find((o) => o.value === v), { name: nome, value: v })
  }
  assert.equal(selectNodes(await screen(new Map()))[SNOOZE].props.options.length, 4) // sem extra no caso comum
})

test('nomes das opções de todos os Selects cabem no popup (até 30 caracteres)', async () => {
  const root = await screen(new Map())
  const nomes = selectNodes(root).flatMap((n) => n.props.options.map((o) => o.name))
  assert.equal(nomes.length, 14)
  for (const n of nomes) assert.ok(n.length <= 30, `"${n}" tem ${n.length} caracteres`)
})

test('padrões: storage vazio e com lixo caem no padrão e o valor exibido pertence às opções', async () => {
  for (const raw of [undefined, '', 'lixo', 'abc', '99']) {
    const m = new Map()
    if (raw !== undefined) for (const k of ['sensorMode', 'syncRoute', 'snoozeMinutes', 'oralGoalMinutes']) m.set(k, raw)
    const root = await screen(m)
    const [sensor, sync, snooze, oral] = selectNodes(root).map((n) => n.props)
    assert.equal(shownValue(sync, m), clampSyncRoute(raw))
    assert.equal(shownValue(snooze, m), String(clampSnooze(raw)))
    assert.equal(shownValue(oral, m), String(clampOralGoal(raw)))
    assert.equal(shownValue(sensor, m), 'health-connect')
    for (const s of [sync, snooze, oral, sensor]) assert.ok(s.options.some((o) => o.value === shownValue(s, m)), `valor ${shownValue(s, m)} fora das opções`)
    // a opção "(padrão)" de cada Select é exatamente o valor padrão da regra
    for (const [s, def] of [[sync, SYNC_ROUTE_DEFAULT], [snooze, String(SNOOZE_DEFAULT)], [oral, String(ORAL_GOAL_DEFAULT)]]) {
      const padrao = s.options.filter((o) => o.name.includes('(padrão)'))
      assert.equal(padrao.length, 1)
      assert.equal(padrao[0].value, def)
    }
  }
})

test('sem "cond && X" em filhos: árvore sem filho falsy com sensorMode e storage variados, e fonte sem o padrão', async () => {
  const cheio = new Map([['server', 'https://a.b'], ['apiKey', 'sk-abcdefghijklmnop1234'], ['syncRoute', 'wifi-only'], ['snoozeMinutes', '15'], ['oralGoalMinutes', '3']])
  for (const base of [new Map(), cheio]) {
    for (const mode of ['direct', 'health-connect']) {
      walk(await screen(new Map([...base, ['sensorMode', mode]])))
    }
  }
  for (const f of ['../setting/index.js', '../legacy/setting/index.js']) {
    assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), 'utf8'), /&&\s*(View|Text|Select|TextInput|Section)\(/)
  }
})

test('sem caminho de repositório: nenhum texto mostrado ao usuário cita docs/ ou .md', async () => {
  for (const mode of ['health-connect', 'direct']) {
    for (const t of texts(await screen(new Map([['sensorMode', mode]])))) {
      assert.doesNotMatch(t, /docs\/|\.md\b/, t)
    }
  }
})

test('configurações seguem o idioma do app (en-US) com os mesmos campos', async () => {
  const Z = reset()
  Z.lang = 'en-US'
  await load('setting/index.js')
  const root = Z.setting.build({ settingsStorage: { getItem: () => undefined, setItem() {} } })
  const all = texts(root)
  assert.ok(all.includes('Server & Authentication'), all.join(' | '))
  assert.ok(!all.some((x) => /Servidor|Atual|Current/.test(x)))
})

// Layout do legacy (API 1.0): só tem servidor, API key e modo dos sensores (sem prioridade, adiamento nem vibração).
async function legacyScreen(m) {
  const Z = reset()
  await load('legacy/setting/index.js')
  return Z.setting.build({ settingsStorage: { getItem: (k) => m.get(k), setItem: (k, v) => m.set(k, v) } })
}

test('legacy: rótulo próprio acima de cada controle, Select sem label/title e valor dentro da caixa', async () => {
  const m = new Map()
  let root = await legacyScreen(m)
  for (const name of ['URL do servidor', 'API key', 'Modo de sincronização']) assert.ok(findField(root, name), `campo "${name}" sem rótulo acima do controle`)
  for (const n of findDescendants(root, (x) => x.type === 'TextInput')) assert.equal(n.props.label, undefined)
  assert.equal(findDescendants(root, (n) => n.type === 'Section').length, 0)

  const select = selectOf(root, 'Modo de sincronização')
  for (const k of ['label', 'title', 'subStyle']) assert.equal(select[k], undefined)
  assert.deepEqual(select.style, { width: '100%', select: { color: '#f8fafc' } })
  assert.equal(select.settingsKey, 'sensorMode')
  assert.equal(shownValue(select, m), 'health-connect') // padrão semeado
  assert.ok(!texts(root).some((x) => /Atual/.test(x)))

  pick(select, m, 'direct')
  assert.equal(m.get('sensorMode'), 'direct')
  root = await legacyScreen(m)
  assert.equal(shownValue(selectOf(root, 'Modo de sincronização'), m), 'direct')
  walk(root)
})

test('legacy: sem caminho de repositório nos dois modos e sensorMode inválido cai em Health Connect', async () => {
  for (const mode of ['health-connect', 'direct']) {
    for (const t of texts(await legacyScreen(new Map([['sensorMode', mode]])))) assert.doesNotMatch(t, /docs\/|\.md\b/, t)
  }
  const m = new Map([['sensorMode', 'lixo']])
  assert.equal(shownValue(selectOf(await legacyScreen(m), 'Modo de sincronização'), m), 'health-connect')
  const salvo = new Map([['sensorMode', 'direct']])
  await legacyScreen(salvo)
  assert.equal(salvo.get('sensorMode'), 'direct') // seed não sobrescreve valor válido
})

test('legacy: textos do modo direto e do subtítulo só citam o que o legacy envia', async () => {
  const t = texts(await legacyScreen(new Map([['sensorMode', 'direct']])))
  assert.ok(t.includes('Passos, calorias, distância e FC (sono só via Health Connect).'))
  assert.ok(t.some((x) => /distância e FC de repouso\./.test(x)))
  assert.ok(!t.some((x) => x.includes('FC e FC de repouso')))
})
