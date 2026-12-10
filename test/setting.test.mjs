import { test } from 'node:test'
import assert from 'node:assert/strict'
import { load, reset } from './helpers.mjs'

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
  const Z = reset()
  const m = new Map()
  const settingsStorage = { getItem: (k) => m.get(k), setItem: (k, v) => m.set(k, v) }
  await load('setting/index.js')
  const getSection = () => findDescendants(Z.setting.build({ settingsStorage }), (n) => n.type === 'Section')[0]
  let sec = getSection()
  assert.equal(sec.props.title, 'Dados medidos pelo relógio (passos, calorias, distância, FC, SpO₂, estresse, sono)')

  const select = findDescendants(sec, (n) => n.type === 'Select')[0].props
  assert.deepEqual(select.options, [
    { name: 'Via Health Connect', value: 'health-connect' },
    { name: 'Direto pela API', value: 'direct' }
  ])
  assert.equal(select.value, 'health-connect') // padrão sem valor salvo
  assert.equal(select.style.borderRadius, '10px')
  assert.equal(select.style.backgroundColor, '#0f172a')

  const helpPara = findDescendants(sec, (n) => n.type === 'Text' && n.props?.paragraph)[0]
  assert.ok(helpPara)
  assert.match(helpPara.children, /docs\/health-connect\.md/)

  // Seleciona modo direct
  select.onChange('direct')
  assert.equal(m.get('sensorMode'), 'direct')
  sec = getSection()
  const directSelect = findDescendants(sec, (n) => n.type === 'Select')[0].props
  assert.equal(directSelect.value, 'direct')
  const directHelp = findDescendants(sec, (n) => n.type === 'Text' && n.props?.paragraph)[0]
  assert.ok(directHelp)
  assert.match(directHelp.children, /em dobro/)
  const directTitle = findDescendants(sec, (n) => n.type === 'Text' && n.props?.bold)[0]
  assert.match(directTitle.children, /Atenção/)

  // Volta para Health Connect
  directSelect.onChange('health-connect')
  assert.equal(m.get('sensorMode'), 'health-connect')
  sec = getSection()
  const revertedHelp = findDescendants(sec, (n) => n.type === 'Text' && n.props?.paragraph)[0]
  assert.match(revertedHelp.children, /docs\/health-connect\.md/)
  const hcTitle = findDescendants(sec, (n) => n.type === 'Text' && n.props?.bold)[0]
  assert.match(hcTitle.children, /Recomendado/)
})

test('adiamento configurável no app do celular: 5/10/15/30, padrão 10 e grava snoozeMinutes', async () => {
  const Z = reset()
  const m = new Map([['server', 'https://a.b']])
  const settingsStorage = { getItem: (k) => m.get(k), setItem: (k, v) => m.set(k, v) }
  await load('setting/index.js')
  const snoozeSelect = () => findDescendants(Z.setting.build({ settingsStorage }), (n) => n.type === 'Select')
    .map((n) => n.props).find((p) => p.label === 'Adiar lembrete por')

  let select = snoozeSelect()
  assert.equal(select.value, '10') // padrão sem valor salvo (comportamento do PR #8)
  assert.deepEqual(select.options.map((o) => o.value), ['5', '10', '15', '30'])
  select.onChange('15')
  assert.equal(m.get('snoozeMinutes'), '15')
  select = snoozeSelect()
  assert.equal(select.value, '15')
  // Sem campo no relógio: a página é a mesma do app no celular e só grava a preferência.
  assert.equal(findDescendants(Z.setting.build({ settingsStorage }), (n) => n.type === 'TextInput').length, 2)
})

test('meta de vibração da escovação: desligada/1/2/3, padrão 2, valida o valor salvo', async () => {
  const Z = reset()
  const m = new Map([['oralGoalMinutes', '99']])
  const settingsStorage = { getItem: (k) => m.get(k), setItem: (k, v) => m.set(k, v) }
  await load('setting/index.js')
  const sel = () => findDescendants(Z.setting.build({ settingsStorage }), (n) => n.type === 'Select')
    .map((n) => n.props).find((p) => p.label === 'Vibrar ao atingir')
  assert.equal(sel().value, '2') // valor salvo inválido → padrão
  assert.deepEqual(sel().options.map((o) => o.value), ['0', '1', '2', '3'])
  sel().onChange('0')
  assert.equal(m.get('oralGoalMinutes'), '0')
  assert.equal(sel().value, '0')
  sel().onChange('9') // valor fora da faixa nunca é gravado como está
  assert.equal(m.get('oralGoalMinutes'), '2')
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
  assert.equal(root.children.length, 7)

  // 1. Header Card
  const headerCard = root.children[0]
  assert.equal(headerCard.props.style.backgroundColor, '#1e293b')
  assert.equal(headerCard.props.style.borderRadius, '14px')
  assert.equal(headerCard.props.style.border, '1px solid #334155')
  const headerTexts = findDescendants(headerCard, (n) => n.type === 'Text')
  assert.ok(headerTexts.some((t) => typeof t.children === 'string' && t.children.includes('SparkyFitness')))
  assert.ok(headerTexts.some((t) => typeof t.children === 'string' && t.children.includes('Zepp OS Companion')))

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

  // 5. Tips Card
  const tipsCard = root.children[6]
  assert.equal(tipsCard.props.style.backgroundColor, '#1e293b')
  const tipsTexts = findDescendants(tipsCard, (n) => n.type === 'Text')
  assert.ok(tipsTexts.some((t) => typeof t.children === 'string' && t.children.includes('Configurações Móveis')))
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
  assert.equal(select.value, 'direct')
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
    const walk = (n) => { if (Array.isArray(n.children)) for (const c of n.children) { assert.ok(c); walk(c) } }
    walk(Z.setting.build({ settingsStorage }))
  })
}

test('prioridade da sincronização: 4 modos, padrão celular primeiro e valida o valor salvo', async () => {
  const Z = reset()
  const m = new Map([['syncRoute', 'lixo']])
  const settingsStorage = { getItem: (k) => m.get(k), setItem: (k, v) => m.set(k, v) }
  await load('setting/index.js')
  const sel = () => findDescendants(Z.setting.build({ settingsStorage }), (n) => n.type === 'Select')
    .map((n) => n.props).find((p) => p.label === 'Sincronizar')
  assert.equal(sel().value, 'phone-first')
  assert.deepEqual(sel().options.map((o) => o.value), ['phone-first', 'wifi-first', 'phone-only', 'wifi-only'])
  sel().onChange('wifi-only')
  assert.equal(m.get('syncRoute'), 'wifi-only')
  assert.equal(sel().value, 'wifi-only')
  sel().onChange('qualquer')
  assert.equal(m.get('syncRoute'), 'phone-first')
})
