import { test } from 'node:test'
import assert from 'node:assert/strict'
import { load, reset } from './helpers.mjs'

test('saveConfig e loadConfig gravam e recuperam config do localStorage', async () => {
  reset()
  const { saveConfig, loadConfig } = await load('utils/direct-sync.js')
  assert.deepEqual(loadConfig(), {})
  saveConfig({ server: 'https://sparkyfitness.example.com', apiKey: 'secret', sensorMode: 'direct' })
  assert.deepEqual(loadConfig(), { server: 'https://sparkyfitness.example.com', apiKey: 'secret', sensorMode: 'direct' })
  saveConfig(null)
  globalThis.__zos.storage.setItem('config', 'invalid json')
  assert.deepEqual(loadConfig(), {})
})

test('wifiStatus: no-fetch, no-config ou ok', async () => {
  reset()
  const { saveConfig, wifiStatus } = await load('utils/direct-sync.js')
  const originalFetch = globalThis.fetch
  try {
    delete globalThis.fetch
    assert.equal(wifiStatus(), 'no-fetch')

    globalThis.fetch = async () => {}
    assert.equal(wifiStatus(), 'no-config')

    saveConfig({ server: 'https://example.com' })
    assert.equal(wifiStatus(), 'no-config')

    saveConfig({ server: 'https://example.com', apiKey: 'key123' })
    assert.equal(wifiStatus(), 'ok')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('directSync envia entradas por Wi-Fi e monta o today do servidor', async () => {
  reset()
  const { saveConfig, directSync } = await load('utils/direct-sync.js')
  saveConfig({ server: 'https://sparky.test', apiKey: 'key-abc', sensorMode: 'direct' })
  const pad = (n) => String(n).padStart(2, '0')
  const now = new Date()
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`

  const calls = []
  globalThis.fetch = async ({ url, method, headers, body }) => {
    calls.push({ url, method, headers, body: body ? JSON.parse(body) : undefined })
    const path = url.replace('https://sparky.test', '')

    if (method === 'GET' && path === '/api/fasting/current') {
      return { status: 200, body: JSON.stringify({ id: 99, start_time: '2026-10-24T12:00:00Z', target_end_time: '2026-10-25T04:00:00Z', fasting_type: '16:8', status: 'active' }) }
    }
    if (method === 'GET' && path.startsWith('/api/daily-summary')) {
      return { status: 200, body: JSON.stringify({
        calorieBalance: { eaten: 1500, burned: 400, remaining: 100, goal: 2000 },
        goals: { calories: 2000, protein: 120, carbs: 200, fat: 60, dietary_fiber: 25, water_goal_ml: 2500 },
        waterIntake: 1800,
        foodEntries: [{ protein: 30, carbs: 50, fat: 10, dietary_fiber: 5, quantity: 1, serving_size: 1 }]
      }) }
    }
    if (method === 'GET' && path === '/api/water-containers') {
      return { status: 200, body: JSON.stringify([
        { id: 1, name: 'Garrafa L', volume: 1, unit: 'L', is_primary: true },
        { id: 2, name: 'Copo Oz', volume: 8, unit: 'oz', is_primary: false },
        { id: 3, name: 'Copo Cup', volume: 1, unit: 'cup', is_primary: false },
        { id: 4, name: 'Copo Ml', volume: 200, unit: 'ml', is_primary: false }
      ]) }
    }
    if (method === 'GET' && path.startsWith('/api/v2/medications/entries')) {
      return { status: 200, body: JSON.stringify([
        { id: 'e1', medication_id: 'm1', schedule_id: 's1', status: 'taken', entry_date: today },
        { id: 'e2', medication_id: 'm1', schedule_id: 's2', status: 'taken', entry_date: '2000-01-01' }
      ]) }
    }
    if (method === 'GET' && path.startsWith('/api/v2/medications')) {
      return { status: 200, body: JSON.stringify([
        { id: 'm1', name: 'Med1', dose_amount: 500, dose_unit: 'mg',
          schedules: [{ id: 's1', schedule_type_id: 'daily', time_of_day: '08:00:00' }] },
        { id: 'm2', name: 'Med2', strength_value: 10, strength_unit: 'ml' }
      ]) }
    }
    if (method === 'GET' && path === '/api/fasting/preferences') {
      return { status: 200, body: JSON.stringify({ default_protocol: '18-6', target_fasting_hours: 18 }) }
    }
    if (method === 'GET' && path.startsWith('/api/v2/cycle/overview')) {
      return { status: 200, body: JSON.stringify({ settings: { id: 1 }, phase: 'luteal', cycleDay: 12, late: { isLate: true } }) }
    }
    if (method === 'GET' && path === '/api/v2/symptoms/custom') {
      return { status: 200, body: JSON.stringify([
        { id: 'y1', name: 'headache', display_name: 'Dor de cabeça', is_archived: false },
        { id: 'y2', name: 'old', display_name: null, is_archived: true },
        { id: 'y3', name: 'Só nome', is_archived: false }
      ]) }
    }
    if (method === 'GET' && path === '/api/favorites') {
      return { status: 200, body: JSON.stringify({ favoriteFoods: [
        { id: 'f1', name: 'Arroz', default_variant: { id: 'v1', serving_size: 100, serving_unit: 'g' } }
      ] }) }
    }
    if (method === 'GET' && path === '/api/foods') {
      return { status: 200, body: JSON.stringify({
        recentFoods: [
          { id: 'f1', name: 'Arroz', default_variant: { id: 'v1', serving_size: 100, serving_unit: 'g' } },
          { id: 'f2', name: 'Sem variante' }
        ],
        topFoods: [{ id: 'f3', name: 'Ovo', default_variant: { id: 'v3', serving_size: 1, serving_unit: 'un' } }]
      }) }
    }
    if (method === 'GET' && path === '/api/meal-types') {
      return { status: 200, body: JSON.stringify([
        { id: 'b', name: 'Café', is_visible: true },
        { id: 'x', name: 'Oculta', is_visible: false }
      ]) }
    }
    return { status: 200, body: JSON.stringify({ ok: true }) }
  }

  const entries = [
    { id: 'e1', type: 'water', date: '2026-10-25', data: { change: 1, container_id: 1 } },
    { id: 'e2', type: 'meds', date: '2026-10-25', ts: '2026-10-25T08:00:00Z', data: { medication_id: 'm1', status: 'taken', schedule_id: 's1', scheduled_for: '2026-10-25T08:00:00Z' } },
    { id: 'e3', type: 'meds', date: '2026-10-25', ts: '2026-10-25T09:00:00Z', data: { medication_id: 'm2', status: 'prn_taken' } },
    { id: 'e4', type: 'cycle', date: '2026-10-25', data: { flow_level: 'medium' } },
    { id: 'e5', type: 'food', date: '2026-10-25', time: '12:30', data: { food_id: 'f1', name: 'Almoço' } },
    { id: 'e6', type: 'mood', date: '2026-10-25', data: { mood_value: 4 } },
    { id: 'e7', type: 'symptom', date: '2026-10-25', ts: '2026-10-25T14:00:00Z', data: { symptom_id: 'y1', name: 'Cansaço' } },
    { id: 'e8', type: 'fast_start', ts: '2026-10-25T20:00:00Z', data: { fasting_type: '16:8', target_end_time: '2026-10-26T12:00:00Z' } },
    { id: 'e9', type: 'fast_end', ts: '2026-10-25T12:00:00Z', data: {} },
    { id: 'e10', type: 'health', date: '2026-10-25', data: { type: 'steps', value: 5000 } }
  ]

  const res = await directSync(entries)
  assert.deepEqual(res.synced, ['e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7', 'e8', 'e9', 'e10'])
  assert.equal(res.day.calories.eaten, 1500)
  assert.equal(res.day.water.ml, 1800)
  assert.equal(res.catalog.fastingPrefs.fasting_type, '18:6')
  assert.equal(res.catalog.containers[0].volume_ml, 1000)
  assert.equal(res.catalog.containers[1].volume_ml, 237)
  assert.equal(res.catalog.containers[2].volume_ml, 240)
  assert.equal(res.catalog.containers[3].volume_ml, 200)
  assert.equal(res.catalog.medications[1].dose_amount, 10)
  assert.deepEqual(res.catalog.medications[0].schedules.map((s) => s.id), ['s1'])
  assert.deepEqual([res.catalog.medications[0].is_active, res.catalog.medications[1].schedules], [true, []])
  // paridade com app-side/api.js: catálogo no sync, doses/ciclo só do dia pedido
  assert.equal(res.day.doses.length, 1) // só o dia (a fixture traz a dose de hoje)
  assert.equal(res.day.doses[0].done, true)
  assert.deepEqual(res.day.cycle, { phase: 'luteal', cycleDay: 12, flow: null, isLate: true })
  assert.deepEqual(res.day.symptoms, []) // nenhum registro de sintoma nesse dia
  assert.deepEqual(res.catalog.symptoms, [{ id: 'y1', name: 'Dor de cabeça' }, { id: 'y3', name: 'Só nome' }])
  assert.deepEqual(res.catalog.foods.map((f) => f.food_id), ['f1', 'f3'])
  assert.deepEqual(res.catalog.mealTypes, [{ id: 'b', name: 'Café' }])
  assert.deepEqual(res.catalog.flowLevels, ['none', 'spotting', 'light', 'medium', 'heavy'])
})

test('regressão: o today do sync Wi-Fi mantém os alarmes de remédio agendados', async () => {
  const Z = reset()
  const { saveConfig, directSync } = await load('utils/direct-sync.js')
  const { scheduleReminders } = await load('utils/reminders.js')
  saveConfig({ server: 'https://sparky.test', apiKey: 'k' })
  globalThis.fetch = async ({ url }) => {
    if (url.includes('/api/daily-summary')) return { status: 200, body: '{}' }
    if (url.includes('/api/v2/medications/entries')) return { status: 200, body: '[]' }
    if (url.includes('/api/v2/medications')) {
      return { status: 200, body: JSON.stringify([
        { id: 'm1', name: 'Losartana', dose_amount: 50, dose_unit: 'mg',
          schedules: [{ id: 's1', schedule_type_id: 'daily', time_of_day: '08:00:00' }] }
      ]) }
    }
    return { status: 200, body: 'null' }
  }

  // mesma ordem do page/index.js: sync Wi-Fi, depois reagendar com os alarmes resultantes
  const res = await directSync([])
  assert.equal(Z.alarm._map.size, 0)
  const ids = scheduleReminders(res.alarms)

  // antes da correção today.doses era [] e este trecho não criava alarme nenhum
  assert.ok(ids.length > 0)
  const criados = [...Z.alarm._map.values()]
  assert.equal(criados.length, ids.length)
  assert.ok(criados.every((a) => a.url === 'app-service/med_reminder' && a.store === true))
  const params = criados.map((a) => JSON.parse(a.param))
  assert.ok(params.every((d) => d.schedule_id === 's1' && d.done === false))
  criados.forEach((a) => assert.equal(a.time, Math.floor(new Date(JSON.parse(a.param).scheduled_for).getTime() / 1000)))

  // amanhã continua no futuro mesmo perto da meia-noite, então sempre entra no agendamento
  const pad = (n) => String(n).padStart(2, '0')
  const amanha = new Date()
  amanha.setDate(amanha.getDate() + 1)
  const dia = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  assert.ok(params.some((d) => dia(new Date(d.scheduled_for)) === dia(amanha)))

  // ids guardados: o sync seguinte cancela os antigos e agenda os novos, sem ficar sem alarme
  assert.deepEqual(JSON.parse(Z.storage.getItem('alarms', '')), ids)
  const depois = await directSync([])
  const ids2 = scheduleReminders(depois.alarms)
  assert.ok(ids2.length > 0)
  assert.deepEqual([...Z.alarm._map.keys()], ids2)
})

test('alarmes: janela de 7 dias e null quando remédios ou entradas falham', async () => {
  reset()
  const { saveConfig, directSync } = await load('utils/direct-sync.js')
  saveConfig({ server: 'https://sparky.test', apiKey: 'k' })
  const urls = []
  const meds = [{ id: 'm1', name: 'L', dose_amount: 5, dose_unit: 'mg', schedules: [{ id: 's1', schedule_type_id: 'daily', time_of_day: '23:59:00' }] }]
  const mk = (falha) => async ({ url }) => {
    urls.push(url)
    if (falha && url.includes(falha)) return { status: 500, body: 'erro' }
    if (url.includes('/api/daily-summary')) return { status: 200, body: '{}' }
    if (url.includes('/api/v2/medications/entries')) return { status: 200, body: '[]' }
    if (url.includes('/api/v2/medications')) return { status: 200, body: JSON.stringify(meds) }
    return { status: 200, body: 'null' }
  }
  globalThis.fetch = mk()
  const ok = await directSync([])
  const pad = (n) => String(n).padStart(2, '0')
  const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  const n = new Date()
  const hoje = dayOf(n), fim = dayOf(new Date(n.getFullYear(), n.getMonth(), n.getDate() + 6))
  assert.equal(ok.alarms.length, 7)
  assert.equal(new Set(ok.alarms.map((a) => dayOf(new Date(a.scheduled_for)))).size, 7)
  assert.ok(urls.some((u) => u.endsWith(`/medications/entries?fromDate=${hoje}&toDate=${fim}`)))
  for (const falha of ['/api/v2/medications/entries', '/api/v2/medications?']) {
    globalThis.fetch = mk(falha)
    assert.equal((await directSync([])).alarms, null)
  }
  globalThis.fetch = async ({ url }) => ({ status: 200, body: url.includes('/api/v2/medications') ? '[]' : url.includes('/api/daily-summary') ? '{}' : 'null' })
  assert.deepEqual((await directSync([])).alarms, [])
  // entrada sem entry_date vale só para hoje
  globalThis.fetch = async ({ url }) => ({ status: 200, body: url.includes('/medications/entries') ? JSON.stringify([{ medication_id: 'm1', schedule_id: 's1', status: 'taken' }])
    : url.includes('/api/v2/medications') ? JSON.stringify(meds) : url.includes('/api/daily-summary') ? '{}' : 'null' })
  assert.deepEqual((await directSync([])).alarms.map((a) => a.done), [true, false, false, false, false, false, false])
})

test('directSync trata erros de HTTP e ausência de config', async () => {
  reset()
  const { saveConfig, directSync } = await load('utils/direct-sync.js')
  assert.match((await directSync([])).error, /err.noConfig/)

  saveConfig({ server: 'https://sparky.test', apiKey: 'key-abc' })
  globalThis.fetch = async () => ({ status: 401, body: JSON.stringify({ message: 'Unauthorized' }) })
  assert.match((await directSync([{ id: '1', type: 'water', date: '2026-10-25', data: { change: 1, container_id: 1 } }])).error, /HTTP 401 - Unauthorized/)

  globalThis.fetch = async () => ({ status: 500, body: 'Internal Error' })
  assert.match((await directSync([{ id: '1', type: 'water', date: '2026-10-25', data: { change: 1, container_id: 1 } }])).error, /HTTP 500/)
})

test('directSync em modo health-connect não envia health mas inclui no synced', async () => {
  reset()
  const { saveConfig, directSync } = await load('utils/direct-sync.js')
  saveConfig({ server: 'https://sparky.test', apiKey: 'key-abc', sensorMode: 'health-connect' })

  const sent = []
  globalThis.fetch = async ({ url, method, body }) => {
    sent.push({ url, method, body })
    if (url.includes('/api/daily-summary')) {
      return { status: 200, body: JSON.stringify({}) }
    }
    if (url.includes('/api/water-containers') || url.includes('/api/v2/medications') ||
      url.includes('/api/v2/symptoms') || url.includes('/api/meal-types')) {
      return { status: 200, body: JSON.stringify([]) }
    }
    return { status: 200, body: JSON.stringify({}) }
  }

  const res = await directSync([{ id: 'h1', type: 'health', date: '2026-10-25', data: { steps: 1000 } }])
  assert.deepEqual(res.synced, ['h1'])
  assert.equal(sent.some((s) => s.url.includes('/api/health-data')), false)
})

// #71: falha no GET do jejum atual não pode tirar o fim do jejum da fila sem o POST /api/fasting/end.
test('directSync: fast_end com GET do jejum atual falhando fica na fila (HTTP, sem rede, prazo)', async () => {
  reset()
  const { saveConfig, directSync } = await load('utils/direct-sync.js')
  saveConfig({ server: 'https://sparky.test', apiKey: 'k' })
  const queue = [
    { id: 'w', type: 'water', date: '2026-10-25', data: { ml: 250 } },
    { id: 'f', type: 'fast_end', ts: '2026-10-25T12:00:00Z', data: {} },
    { id: 'm', type: 'mood', date: '2026-10-25', data: { mood_value: 3 } }
  ]
  const run = async (current) => {
    const sent = []
    globalThis.fetch = async ({ url, method }) => {
      sent.push(`${method} ${url}`)
      if (method === 'GET' && url.endsWith('/api/fasting/current')) return current()
      return { status: 200, body: '{}' }
    }
    return { res: await directSync(queue), sent }
  }

  for (const status of [500, 401, 404]) { // 404 também fica na fila: o servidor não usa 404 para "sem jejum"
    const { res, sent } = await run(async () => ({ status, body: '' }))
    assert.deepEqual(res.synced, ['w']) // o que veio antes já foi; fast_end e o resto ficam
    assert.match(res.error, new RegExp(`^HTTP ${status}`))
    assert.equal(res.offline, undefined)
    assert.equal(sent.some((s) => s.includes('/api/fasting/end')), false)
    assert.equal(sent.some((s) => s.includes('/api/mood')), false)
  }

  const off = await run(async () => { throw new Error('network down') })
  assert.deepEqual(off.res.synced, ['w'])
  assert.equal(off.res.offline, true)

  const realTimeout = globalThis.setTimeout
  globalThis.setTimeout = (fn) => realTimeout(fn, 0) // prazo do sync estoura na hora
  try {
    const late = await run(() => new Promise(() => {}))
    assert.deepEqual(late.res.synced, ['w'])
    assert.ok(late.res.error)
  } finally { globalThis.setTimeout = realTimeout }

  const ok = await run(async () => ({ status: 200, body: JSON.stringify({ id: 7, start_time: '2026-10-24T20:00:00Z' }) }))
  assert.deepEqual(ok.res.synced, ['w', 'f', 'm'])
  assert.ok(ok.sent.includes('POST https://sparky.test/api/fasting/end'))
})

test('directSync: janela de alimentação do jejum automático não trava a fila nem vira jejum (#83)', async () => {
  reset()
  const { saveConfig, directSync } = await load('utils/direct-sync.js')
  saveConfig({ server: 'https://sparky.test', apiKey: 'k' })
  const sent = []
  globalThis.fetch = async ({ url, method }) => {
    sent.push(`${method} ${url}`)
    if (url.endsWith('/api/fasting/current')) return { status: 200, body: JSON.stringify({ id: 'auto-eating-window-1', start_time: 'S', is_eating_window: true, status: 'ACTIVE' }) }
    if (url.endsWith('/api/fasting/end')) return { status: 400, body: { error: 'Cannot end an eating window as a fast' } }
    if (url.includes('/api/daily-summary')) return { status: 200, body: { foodEntries: [] } }
    if (url.includes('/api/v2/symptoms') || url.includes('/api/meal-types')) return { status: 200, body: '[]' }
    if (url.includes('/api/favorites') || url.includes('/api/foods')) return { status: 200, body: '{}' }
    return { status: 200, body: '' }
  }
  const res = await directSync([
    { id: 'f', type: 'fast_end', ts: 't', data: {} },
    { id: 'h', type: 'health', date: '2026-10-25', data: { type: 'steps', value: 1 } }
  ])
  assert.deepEqual(res.synced, ['f', 'h'], 'o que vem depois do fast_end também sai')
  assert.equal(sent.some((s) => s.includes('/api/fasting/end')), false)
  assert.equal(res.day.fasting, null)
})

test('directSync: fast_end sem jejum ativo, erros sem corpo e respostas vazias', async () => {
  reset()
  const { saveConfig, directSync } = await load('utils/direct-sync.js')
  saveConfig({ server: 'https://sparky.test///', apiKey: 'k' })
  const sent = []
  globalThis.fetch = async ({ url, method }) => {
    sent.push(`${method} ${url}`)
    if (url.endsWith('/api/fasting/current')) return { status: 200, body: 'null' } // servidor: 200 null sem jejum
    if (url.includes('/api/fasting/')) return { status: 404, body: '' }
    if (url.includes('/api/daily-summary')) return { status: 200, body: { foodEntries: [{ protein: 10, quantity: 2 }] } }
    if (url.includes('/api/v2/symptoms') || url.includes('/api/meal-types')) return { status: 200, body: '[]' }
    if (url.includes('/api/favorites') || url.includes('/api/foods')) return { status: 200, body: '{}' }
    return { status: 200, body: '' }
  }
  const res = await directSync([
    { id: 'f', type: 'fast_end', ts: 't', data: {} },
    { id: 'u', type: 'desconhecido', data: {} }
  ])
  assert.deepEqual(res.synced, ['f', 'u'])
  assert.equal(sent.some((s) => s.includes('/api/fasting/end')), false)
  assert.equal(sent[0], 'GET https://sparky.test/api/fasting/current')

  globalThis.fetch = async () => ({ status: 503, body: '{invalid' })
  assert.match((await directSync([])).error, /^HTTP 503$/)
  globalThis.fetch = async () => ({ status: 400, body: { error: 'bad' } })
  assert.match((await directSync([])).error, /HTTP 400 - bad/)
  globalThis.fetch = async () => ({ status: 418, body: '"teapot"' })
  assert.match((await directSync([])).error, /HTTP 418 - teapot/)
  globalThis.fetch = async () => ({ status: 500, body: 'null' }) // corpo JSON null: sem mensagem
  assert.match((await directSync([])).error, /HTTP 500$/)
  globalThis.fetch = async () => ({ status: 500, body: JSON.stringify({ other: 1 }) }) // objeto sem message/error
  assert.match((await directSync([])).error, /HTTP 500$/)
})

test('directSync tolera catálogos nulos, recipiente sem volume e dose sem unidade', async () => {
  reset()
  const { saveConfig, directSync } = await load('utils/direct-sync.js')
  saveConfig({ server: 'https://sparky.test', apiKey: 'k' })
  globalThis.fetch = async ({ url }) => {
    if (url.includes('/api/daily-summary')) return { status: 200, body: JSON.stringify({}) }
    if (url.includes('/api/v2/medications/entries')) return { status: 200, body: '[]' }
    if (url.includes('/api/v2/medications')) return { status: 200, body: JSON.stringify([{ id: 'm', name: 'M' }]) }
    if (url.includes('/api/v2/cycle')) return { status: 200, body: JSON.stringify({ phase: 'p' }) } // sem settings
    if (url.includes('/api/water-containers')) {
      return { status: 200, body: JSON.stringify([{ id: 1, name: 'Sem volume' }, { id: 2, volume: 0, volume_ml: 0 }]) }
    }
    return { status: 200, body: 'null' } // symptoms, favorites, foods, meal-types, fasting: catálogo nulo
  }
  const res = await directSync([])
  assert.deepEqual([res.catalog.medications[0].dose_amount, res.catalog.medications[0].dose_unit], [null, null])
  assert.deepEqual(res.catalog.symptoms, [])
  assert.equal(res.day.cycle, null)
  assert.deepEqual([res.catalog.foods, res.catalog.mealTypes, res.day.doses], [[], [], []])
  assert.deepEqual(res.catalog.containers.map((c) => c.volume_ml), [0, 0])
})

test('saveConfig ignora falha de storage e loadConfig aceita JSON null', async () => {
  const Z = reset()
  const { saveConfig, loadConfig } = await load('utils/direct-sync.js')
  const real = Z.storage.setItem
  Z.storage.setItem = () => { throw new Error('io') }
  saveConfig({ server: 's' })
  Z.storage.setItem = real
  Z.storage.setItem('config', 'null')
  assert.deepEqual(loadConfig(), {})
})

test('glicemia: pega a amostra mais recente e converte para a unidade salva', async () => {
  reset()
  const { saveConfig, directSync } = await load('utils/direct-sync.js')
  saveConfig({ server: 'https://sparky.test', apiKey: 'k' })
  globalThis.fetch = async ({ url, method }) => {
    if (url.includes('/api/user-preferences')) {
      return { status: 200, body: JSON.stringify({ default_glucose_unit: 'mg/dL' }) }
    }
    if (url.includes('/api/generic-health/samples')) {
      // linhas por dia/fonte, amostras fora de ordem: a última é a de maior `t`
      return { status: 200, body: JSON.stringify({ data: [
        { entry_date: '2026-10-25', source_provider: 'garmin', samples: [
          { t: '2026-10-25T12:00:00Z', mmol_l: 6.7 }, { t: '2026-10-25T09:00:00Z', mmol_l: 5.5 }] },
        { entry_date: '2026-10-25', source_provider: 'manual', samples: [
          { t: '2026-10-25T10:00:00Z', mmol_l: 6.1 }] }] }) }
    }
    return { status: 200, body: method === 'GET' ? '[]' : '{}' }
  }
  const res = await directSync([])
  assert.deepEqual(res.day.glucose, { value: 121, unit: 'mg/dL', at: '2026-10-25T12:00:00Z', trend: null })
})

test('peso: envia o check-in e lê o último peso do servidor', async () => {
  reset()
  const { saveConfig, directSync } = await load('utils/direct-sync.js')
  saveConfig({ server: 'https://sparky.test', apiKey: 'k' })
  const now = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  const calls = []
  globalThis.fetch = async ({ url, method, body }) => {
    calls.push({ url, method, body })
    if (url.includes('/api/measurements/check-in/latest-on-or-before-date')) {
      return { status: 200, body: JSON.stringify({ entry_date: today, weight: 68.4 }) }
    }
    return { status: 200, body: method === 'GET' ? '[]' : '{}' }
  }
  const res = await directSync([{ id: 'e1', type: 'weight', date: today, data: { weight_kg: 68.4, unit: 'kg' } }])
  const post = calls.find((c) => c.method === 'POST')
  assert.deepEqual(JSON.parse(post.body), { entry_date: today, weight: 68.4 })
  assert.deepEqual(res.day.weight, { value: 68.4, date: today, last: 68.4 })
})

test('sintoma com severidade envia o campo no sync Wi-Fi', async () => {
  reset()
  const { saveConfig, directSync } = await load('utils/direct-sync.js')
  saveConfig({ server: 'https://sparky.test', apiKey: 'k' })
  const calls = []
  globalThis.fetch = async ({ url, method, body }) => {
    calls.push({ url, method, body })
    return { status: 200, body: method === 'GET' ? '[]' : '{}' }
  }
  await directSync([{ id: 'e1', type: 'symptom', date: '2026-10-25', today: true, ts: '2026-10-25T14:00:00Z',
    data: { symptom_id: 'y1', name: 'Cansaço', severity: 4 } }])
  const post = calls.find((c) => c.method === 'POST')
  assert.deepEqual(JSON.parse(post.body), { symptom_id: 'y1', symptom_name_snapshot: 'Cansaço',
    entry_date: '2026-10-25', logged_at: '2026-10-25T14:00:00Z', source: 'zepp', severity: 4 })
})

test('cuidado bucal: envia a sessão e lê o resumo do dia no sync Wi-Fi', async () => {
  reset()
  const { saveConfig, directSync } = await load('utils/direct-sync.js')
  saveConfig({ server: 'https://sparky.test', apiKey: 'k' })
  const calls = []
  globalThis.fetch = async ({ url, method, body }) => {
    calls.push({ url, method, body })
    if (url.includes('/api/v2/oral-care/day-summary')) {
      return { status: 200, body: JSON.stringify({ settings: { id: 1 }, brushing_count: 2,
        sessions: [{ end_time: '2026-10-25T07:30:00Z' }, { start_time: '2026-10-25T21:00:00Z' }] }) }
    }
    return { status: 200, body: method === 'GET' ? '[]' : '{}' }
  }
  const res = await directSync([{ id: 'e1', type: 'oral', date: '2026-10-25',
    data: { kind: 'brushing', duration_seconds: 120, completed_at: '2026-10-25T07:32:00Z' } }])
  const post = calls.find((c) => c.method === 'POST')
  assert.deepEqual(JSON.parse(post.body), { entry_date: '2026-10-25', care_type: 'brushing',
    duration_seconds: 120, end_time: '2026-10-25T07:32:00Z' })
  assert.equal(res.day.oral.count, 2)
  assert.match(res.day.oral.last_at, /^\d{2}:\d{2}$/)
})

const W = [1, 2, 3].map((n) => ({ id: String(n), type: 'mood', date: '2026-10-25', data: { mood_value: 3 } }))

test('directSync: falha no meio devolve o que já foi gravado (sem lançar) e HTTP não é offline', async () => {
  reset()
  const { saveConfig, directSync } = await load('utils/direct-sync.js')
  saveConfig({ server: 'https://sparky.test', apiKey: 'k', sensorMode: 'direct' })
  let n = 0
  globalThis.fetch = async () => (++n === 3 ? { status: 500, body: 'x' } : { status: 200, body: '{}' })
  const r = await directSync(W)
  assert.deepEqual(r.synced, ['1', '2'])
  assert.match(r.error, /HTTP 500/)
  assert.equal(r.offline, undefined)
  assert.equal(r.sensorMode, 'direct')
})

test('directSync: fetch rejeitado = offline (com o que já foi gravado); sem mensagem vira err.offline', async () => {
  reset()
  const { saveConfig, directSync } = await load('utils/direct-sync.js')
  saveConfig({ server: 'https://sparky.test', apiKey: 'k' })
  let n = 0
  globalThis.fetch = async () => { if (++n === 2) throw new Error('network'); return { status: 200, body: '{}' } }
  let r = await directSync(W)
  assert.deepEqual([r.synced, r.error, r.offline], [['1'], 'network', true])
  globalThis.fetch = () => { throw undefined } // lançamento síncrono também conta
  r = await directSync(W)
  assert.deepEqual([r.synced, r.error, r.offline], [[], 'err.offline', true])
})

test('directSync: prazo de 15 s por pedido; estourar não é offline', async () => {
  reset()
  const { saveConfig, directSync, WIFI_TIMEOUT_MS } = await load('utils/direct-sync.js')
  saveConfig({ server: 'https://sparky.test', apiKey: 'k' })
  assert.equal(WIFI_TIMEOUT_MS, 15000)
  const realSet = globalThis.setTimeout
  const waits = []
  globalThis.setTimeout = (fn, ms) => { waits.push(ms); return realSet(fn, 0) } // o prazo dispara na hora
  try {
    globalThis.fetch = () => new Promise(() => {}) // nunca responde
    const r = await directSync(W)
    assert.deepEqual([r.synced, r.error, r.offline], [[], 'err.timeout', undefined])
    assert.equal(waits[0], 15000)
  } finally { globalThis.setTimeout = realSet }
})

// ---- cuidado bucal: conferência, id/ts/ext, oral_edit/oral_delete (mesmo contrato do app-side) ----

const ORAL_DAY = '2026-10-25'
const oralSetup = async (handler) => {
  reset()
  const m = await load('utils/direct-sync.js')
  m.saveConfig({ server: 'https://sparky.test', apiKey: 'k' })
  const calls = []
  globalThis.fetch = async (req) => {
    calls.push({ url: req.url.replace('https://sparky.test', ''), method: req.method, body: req.body ? JSON.parse(req.body) : undefined })
    return (handler && handler(req)) || { status: 200, body: req.method === 'GET' ? '[]' : '{}' }
  }
  return { directSync: m.directSync, calls }
}
const oralEntry = (data, id = 'e1', type = 'oral') => ({ id, type, date: ORAL_DAY, data })
const writes = (calls) => calls.filter((c) => c.method !== 'GET' || c.url.includes('oral-care/entries'))

test('oral: day-summary repassa id, ts e ext de cada sessão', async () => {
  const { directSync } = await oralSetup((req) => req.url.includes('oral-care/day-summary') && { status: 200, body: JSON.stringify({ settings: { id: 1 }, brushing_count: 1,
    sessions: [{ id: 's1', care_type: 'brushing', end_time: `${ORAL_DAY}T07:30:00Z`, provider: 'timer' },
      { id: 's2', care_type: 'flossing', start_time: `${ORAL_DAY}T08:00:00Z`, provider: 'apple_health' },
      { id: 's3', care_type: 'brushing', end_time: `${ORAL_DAY}T09:00:00Z`, provider: 'timer' }] }) })
  const { day } = await directSync([], ORAL_DAY)
  assert.deepEqual(day.oral.sessions.map(({ id, ts, ext }) => [id, ts, ext]), [['s1', `${ORAL_DAY}T07:30:00Z`, undefined], ['s2', `${ORAL_DAY}T08:00:00Z`, true], ['s3', `${ORAL_DAY}T09:00:00Z`, undefined]])
})

test('oral_edit/oral_delete: PUT e DELETE em /api/v2/oral-care/entries/:id com o mesmo corpo no BLE e no Wi-Fi', async () => {
  const { directSync, calls } = await oralSetup()
  const res = await directSync([oralEntry({ id: 'o1', duration_seconds: 9999 }, 'a', 'oral_edit'),
    oralEntry({ id: 'o1', duration_seconds: 0 }, 'b', 'oral_edit'),
    oralEntry({ id: 'o2', kind: 'brushing', ts: 'T', duration: 1 }, 'c', 'oral_delete')], ORAL_DAY)
  assert.deepEqual(res.synced, ['a', 'b', 'c'])
  assert.deepEqual(writes(calls), [
    { url: '/api/v2/oral-care/entries/o1', method: 'PUT', body: { duration_seconds: 3600 } },
    { url: '/api/v2/oral-care/entries/o1', method: 'PUT', body: { duration_seconds: 1 } },
    { url: '/api/v2/oral-care/entries/o2', method: 'DELETE', body: undefined }])
})

test('oral: POST de escovação prende duration_seconds em 1..3600 no Wi-Fi', async () => {
  const { directSync, calls } = await oralSetup()
  const res = await directSync([oralEntry({ kind: 'brushing', duration_seconds: 9999, completed_at: 'C' }, 'a'),
    oralEntry({ kind: 'brushing', duration_seconds: 0, completed_at: 'D' }, 'b')], ORAL_DAY)
  assert.deepEqual(res.synced, ['a', 'b'])
  assert.deepEqual(writes(calls).filter((c) => c.method === 'POST').map((c) => c.body.duration_seconds), [3600, 1])
})

test('oral_edit/oral_delete: 404 conta como confirmado; 500 para a fila', async () => {
  for (const type of ['oral_edit', 'oral_delete']) {
    let { directSync } = await oralSetup((req) => req.url.includes('/entries/x') && { status: 404, body: '' })
    assert.deepEqual((await directSync([oralEntry({ id: 'x', duration_seconds: 5 }, 'a', type)], ORAL_DAY)).synced, ['a'])
    ;({ directSync } = await oralSetup((req) => req.url.includes('/entries/x') && { status: 500, body: '' }))
    const res = await directSync([oralEntry({ id: 'x', duration_seconds: 5 }, 'a', type)], ORAL_DAY)
    assert.deepEqual(res.synced, [])
    assert.match(res.error, /HTTP 500/)
  }
})

test('oral: POST já gravado (resposta perdida) não é reenviado; o item entra em synced sem segundo POST', async () => {
  const { directSync, calls } = await oralSetup((req) => req.url.includes('oral-care/day-summary') && { status: 200, body: JSON.stringify({
    settings: { id: 1 }, sessions: [{ care_type: 'brushing', end_time: '2026-10-25T07:32:00.000000Z' }] }) })
  const res = await directSync([oralEntry({ kind: 'brushing', duration_seconds: 120, completed_at: '2026-10-25T07:32:00.000Z' })], ORAL_DAY)
  assert.deepEqual(res.synced, ['e1'])
  assert.equal(calls.filter((c) => c.method === 'POST').length, 0)
})

test('oral: um GET de day-summary por data por sync, mesmo com vários itens oral', async () => {
  const { directSync, calls } = await oralSetup()
  await directSync([oralEntry({ kind: 'brushing', duration_seconds: 120, completed_at: '2026-10-25T07:32:00.000Z' }, 'a'),
    oralEntry({ kind: 'flossing', completed_at: '2026-10-25T07:32:00.000Z' }, 'b')], ORAL_DAY)
  // o GET do fetchDay (fim do sync) é outro; até o último POST só há um
  const lastPost = calls.map((c) => c.method).lastIndexOf('POST')
  assert.equal(calls.slice(0, lastPost).filter((c) => c.url.includes('oral-care/day-summary')).length, 1)
  assert.equal(calls.filter((c) => c.method === 'POST').length, 2)
})

test('oral: falha no GET de conferência para o sync sem POST', async () => {
  const { directSync, calls } = await oralSetup((req) => req.url.includes('oral-care/day-summary') && { status: 500, body: '' })
  const res = await directSync([oralEntry({ kind: 'brushing', duration_seconds: 120, completed_at: '2026-10-25T07:32:00.000Z' })], ORAL_DAY)
  assert.deepEqual(res.synced, [])
  assert.match(res.error, /HTTP 500/)
  assert.equal(calls.filter((c) => c.method === 'POST').length, 0)
})

test('units: o Wi-Fi devolve as mesmas unidades do celular para a mesma preferência', async () => {
  for (const [prefs, units] of [[{ default_weight_unit: 'lbs', water_display_unit: 'oz' }, { weight: 'lb', water: 'oz' }],
    [{ default_weight_unit: 'st_lbs', water_display_unit: 'liter' }, { weight: 'lb', water: 'ml' }], [null, { weight: 'kg', water: 'ml' }]]) {
    reset()
    const { saveConfig, directSync } = await load('utils/direct-sync.js')
    saveConfig({ server: 'https://sparky.test', apiKey: 'k' })
    globalThis.fetch = async ({ url, method }) => (url.includes('/api/user-preferences') && prefs
      ? { status: 200, body: JSON.stringify(prefs) } : { status: 200, body: method === 'GET' ? '[]' : '{}' })
    assert.deepEqual((await directSync([])).day.units, units)
  }
})
