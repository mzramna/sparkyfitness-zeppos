import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reset, load } from './helpers.mjs'
import { routes, sendRoutes, DAY, next, addDays } from './fixtures/full-routes.mjs'

const S = { server: 'https://sf.test/', apiKey: 'K' }
const PAST = '2026-10-20'
const FUTURE = '2026-10-30'
const setup = async (opts = {}) => { const Z = reset({ settings: S, ...opts }); return { Z, api: await load('app-side/api.js') } }
const paths = (Z) => Z.fetched.map((f) => f.url.replace('https://sf.test', ''))
const dates = (u) => u.match(/\d{4}-\d{2}-\d{2}/g) || []
const pad = (n) => String(n).padStart(2, '0')
const localDay = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
const summaryOf = (day) => routes(day)[`/api/daily-summary?date=${day}`]
const without = (pattern) => { const r = routes(); for (const k of Object.keys(r)) if (pattern.test(k)) delete r[k]; return r }
const last = (Z) => Z.fetched.at(-1)

// ---- catálogo ----

test('catálogo: containers, remédios, tipos, alimentos sem duplicata, sintomas sem arquivados, jejum e sensorMode', async () => {
  const { api } = await setup({ routes: routes() })
  const c = await api.fetchCatalog()
  assert.deepEqual(c.containers, [{ id: 3, name: 'Copo', volume: 250, unit: 'ml', volume_ml: 250, is_primary: true }])
  assert.deepEqual(c.medications.map((m) => m.id), ['m1', 'm2'])
  // Horários no catálogo: o relógio completa a janela de lembretes sem sync.
  assert.deepEqual(c.medications[0].schedules.map((s) => [s.id, s.time_of_day, s.dose_amount]),
    [['s1', '08:00:00', null], ['s2', '20:00:00', 250]])
  assert.deepEqual([c.medications[0].is_active, c.medications[0].created_at, c.medications[1].schedules], [true, null, []])
  assert.deepEqual(c.mealTypes, [{ id: 'b', name: 'Breakfast' }]) // o oculto fica de fora
  assert.deepEqual(c.foods.map((f) => f.food_id), ['f1', 'f3']) // f1 aparece em favoritos e recentes; f2 não tem variante
  assert.deepEqual(c.symptoms, [{ id: 'sy1', name: 'Dor de cabeça' }])
  assert.deepEqual(c.fastingPrefs, { fasting_type: '16:8', hours: 16 })
  assert.deepEqual(c.flowLevels, ['none', 'spotting', 'light', 'medium', 'heavy'])
  assert.equal(c.sensorMode, 'health-connect')
})

test('catálogo: sensorMode vem da configuração e leituras opcionais falhando viram vazio', async () => {
  let { api } = await setup({ settings: { ...S, sensorMode: 'direct' }, routes: routes() })
  assert.equal((await api.fetchCatalog()).sensorMode, 'direct')
  const r = without(/medications|meal-types|favorites|foods|symptoms|fasting\/preferences/)
  ;({ api } = await setup({ routes: r }))
  const c = await api.fetchCatalog()
  assert.deepEqual([c.medications, c.mealTypes, c.foods, c.symptoms, c.fastingPrefs], [[], [], [], [], null])
  const broken = routes(); broken['/api/water-containers'] = { status: 500, body: '' }
  ;({ api } = await setup({ routes: broken }))
  await assert.rejects(api.fetchCatalog(), /HTTP 500/) // recipientes são obrigatórios
})

// ---- dia ----

test('dia de hoje: monta o Day a partir das respostas reais', async () => {
  const { Z, api } = await setup({ routes: routes() })
  const d = await api.fetchDay(DAY)
  assert.equal(d.date, DAY)
  assert.equal(d.fetched_at, new Date().toISOString())
  assert.deepEqual(d.calories, { eaten: 350, burned: 1800, remaining: 1650, goal: 2000 })
  assert.deepEqual(d.macros.protein, { value: 15, goal: 150 }) // 2.5*200/100 + 10
  assert.equal(d.macros.carbs.value, 56)
  assert.deepEqual(d.water, { ml: 750, goal_ml: 2500 })
  assert.deepEqual(d.cycle, { phase: 'luteal', cycleDay: 20, flow: 'light', isLate: false })
  assert.equal(d.mood, 4) // 70 no servidor; o registro sem humor de cima é pulado
  assert.deepEqual(d.symptoms, [{ id: 'sy1', name: 'headache' }]) // dois registros do mesmo sintoma viram um
  assert.equal(d.fasting.status, 'ACTIVE')
  assert.deepEqual(d.doses.map((x) => [x.schedule_id, x.done]), [['s1', true], ['s2', false]])
  // features da main portadas para o Day: última glicemia do dia, peso do dia e escovações do dia
  assert.deepEqual(d.glucose, { value: 121, unit: 'mg/dL', at: `${DAY}T12:00:00Z`, trend: null })
  assert.deepEqual(d.weight, { value: 68.4, date: DAY, last: 68.4 })
  assert.equal(d.oral.count, 2)
  assert.match(d.oral.last_at, /^\d{2}:\d{2}$/)
  assert.ok(d.doses.every((x) => localDay(x.scheduled_for) === DAY))
  assert.equal(last(Z).headers.Authorization, 'Bearer K')
})

test('todas as leituras usam a data pedida (passado, hoje, futuro)', async () => {
  for (const day of [PAST, DAY, FUTURE]) {
    const { Z, api } = await setup({ routes: routes(day) })
    const d = await api.fetchDay(day)
    assert.equal(d.date, day)
    for (const u of paths(Z)) for (const x of dates(u)) assert.equal(x, day, u)
    assert.notEqual(d.cycle, null, day) // a rota existe para o dia, então não caiu no opcional
    assert.equal(d.mood, 4, day)
    assert.ok(d.fasting, day)
    assert.ok(d.doses.every((x) => localDay(x.scheduled_for) === day), day)
    assert.equal(paths(Z).some((u) => u.includes('/fasting/current')), day === DAY) // "hoje" = relógio do aparelho
    assert.equal(paths(Z).some((u) => u.includes('/fasting/history/range/')), day !== DAY)
  }
})

test('metas: adjustedGoals tem prioridade sobre goals; sem o campo de água cai para goals', async () => {
  const adjusted = { ...summaryOf(DAY), adjustedGoals: { calories: 2340, protein: 176, carbs: 234, fat: 78, water_goal_ml: 2800 } }
  let r = routes(); r[`/api/daily-summary?date=${DAY}`] = adjusted
  let { api } = await setup({ routes: r })
  let d = await api.fetchDay(DAY)
  assert.equal(d.calories.goal, 2340)
  assert.equal(d.calories.remaining, 2340 - (d.calories.eaten - d.calories.burned)) // recalculado contra a meta ajustada
  assert.deepEqual([d.macros.protein.goal, d.macros.carbs.goal, d.macros.fat.goal], [176, 234, 78])
  assert.equal(d.macros.fiber.goal, 30) // fibra não tem ajuste
  assert.equal(d.water.goal_ml, 2800)
  const partial = { ...summaryOf(DAY), adjustedGoals: { calories: 2100, protein: 160, carbs: 230, fat: 80 } }
  r = routes(); r[`/api/daily-summary?date=${DAY}`] = partial
  ;({ api } = await setup({ routes: r }))
  d = await api.fetchDay(DAY)
  assert.equal(d.water.goal_ml, 2500)
})

test('resumo sem metas nem balanço: zeros; porção ausente conta como 1; histórico de jejum vazio é null', async () => {
  const r = routes(PAST); r[`/api/daily-summary?date=${PAST}`] = { waterIntake: 0, foodEntries: [{ protein: 10, quantity: 2 }] }
  r[`/api/fasting/history/range/${PAST}/${PAST}`] = []
  const { api } = await setup({ routes: r })
  const d = await api.fetchDay(PAST)
  assert.deepEqual(d.calories, { eaten: 0, burned: 0, remaining: 0, goal: 0 })
  assert.deepEqual(d.macros, { protein: { value: 20, goal: 0 }, carbs: { value: 0, goal: 0 }, fat: { value: 0, goal: 0 }, fiber: { value: 0, goal: 0 } })
  assert.deepEqual(d.water, { ml: 0, goal_ml: 0 })
  assert.equal(d.fasting, null)
})

test('catálogo: sintoma sem nome de exibição usa o nome', async () => {
  const r = routes(); r['/api/v2/symptoms/custom'] = [{ id: 's9', name: 'nausea', display_name: null, is_archived: false }]
  const { api } = await setup({ routes: r })
  assert.deepEqual((await api.fetchCatalog()).symptoms, [{ id: 's9', name: 'nausea' }])
})

test('isLate só é verdadeiro quando o dia pedido é hoje', async () => {
  for (const [day, expected] of [[DAY, true], [PAST, false], [FUTURE, false]]) {
    const r = routes(day)
    r[`/api/v2/cycle/overview?date=${day}`].late = { isLate: true, daysLate: 3 }
    const { api } = await setup({ routes: r })
    assert.equal((await api.fetchDay(day)).cycle.isLate, expected, day)
  }
})

test('ciclo: null sem configuração; flow nulo sem registro do dia', async () => {
  let r = routes(); r[`/api/v2/cycle/overview?date=${DAY}`] = { settings: null, phase: 'unknown', cycleDay: null }
  let { api } = await setup({ routes: r })
  assert.equal((await api.fetchDay(DAY)).cycle, null)
  r = routes(); r[`/api/v2/cycle/overview?date=${DAY}`] = { settings: {}, phase: 'follicular', cycleDay: 3, log: null }
  ;({ api } = await setup({ routes: r }))
  assert.deepEqual((await api.fetchDay(DAY)).cycle, { phase: 'follicular', cycleDay: 3, flow: null, isLate: false })
})

test('humor: servidor 10-100 volta para 1-5; cabeçalho v2 na leitura', async () => {
  for (const [server, app] of [[10, 1], [30, 2], [50, 3], [70, 4], [90, 5]]) {
    const r = routes(); r[`/api/mood?startDate=${DAY}&endDate=${DAY}`] = [{ mood_value: server }]
    const { Z, api } = await setup({ routes: r })
    assert.equal((await api.fetchDay(DAY)).mood, app)
    const mood = Z.fetched.find((f) => f.url.includes('/api/mood?'))
    assert.equal(mood.headers['X-Mood-Model-Version'], '2')
  }
  const r = routes(); r[`/api/mood?startDate=${DAY}&endDate=${DAY}`] = []
  const { api } = await setup({ routes: r })
  assert.equal((await api.fetchDay(DAY)).mood, null)
})

test('sintomas: sem id, o nome identifica; sem duplicar', async () => {
  const r = routes()
  r[`/api/v2/symptoms/entries?fromDate=${DAY}&toDate=${DAY}`] = [
    { id: 'a', symptom_id: null, symptom_name_snapshot: 'Tontura' }, { id: 'b', symptom_id: null, symptom_name_snapshot: 'Tontura' }]
  const { api } = await setup({ routes: r })
  assert.deepEqual((await api.fetchDay(DAY)).symptoms, [{ id: null, name: 'Tontura' }])
})

test('leituras opcionais falhando viram vazio; resumo falhando rejeita', async () => {
  const { api } = await setup({ routes: without(/medications|cycle|fasting|mood|symptoms\/entries/) })
  const d = await api.fetchDay(DAY)
  assert.deepEqual([d.cycle, d.fasting, d.mood, d.symptoms, d.doses], [null, null, null, [], []])
  for (const status of [500, 404]) {
    const r = routes(); r[`/api/daily-summary?date=${DAY}`] = { status, body: '' }
    const bad = await setup({ routes: r })
    await assert.rejects(bad.api.fetchDay(DAY), new RegExp(`HTTP ${status}`))
  }
  const missing = await setup({ routes: without(/daily-summary/) })
  await assert.rejects(missing.api.fetchDay(DAY), /HTTP 404/)
})

test('glicemia/peso/escovação: leituras opcionais ausentes viram null; unidade segue a preferência', async () => {
  const { api } = await setup({ routes: without(/generic-health|user-preferences|measurements|oral-care/) })
  const d = await api.fetchDay(DAY)
  assert.deepEqual([d.glucose, d.weight, d.oral], [null, null, null])
  // sem preferência de unidade o relógio mostra mmol/L, como o servidor guarda
  const { api: semPrefs } = await setup({ routes: without(/user-preferences/) })
  assert.deepEqual((await semPrefs.fetchDay(DAY)).glucose,
    { value: 6.7, unit: 'mmol/L', at: `${DAY}T12:00:00Z`, trend: null })
  // peso de outro dia: value nulo, último conhecido preservado
  const r = { ...routes(), ...routes(PAST) }
  r[`/api/measurements/check-in/latest-on-or-before-date?date=${PAST}`] = { entry_date: DAY, weight: 70 }
  const { api: outroDia } = await setup({ routes: r })
  assert.deepEqual((await outroDia.fetchDay(PAST)).weight, { value: null, date: DAY, last: 70 })
})

test('data inválida lança sem chamar a rede', async () => {
  for (const bad of [undefined, '', '2026-1-5', '24/10/2026']) {
    const { Z, api } = await setup({ routes: routes() })
    await assert.rejects(api.fetchDay(bad), /err.badDate/)
    assert.equal(Z.fetched.length, 0)
  }
})

// ---- alarmes ----

test('alarmes: 7 dias numa chamada só; o dia visto continua de um dia só', async () => {
  const { Z, api } = await setup({ routes: routes() })
  const alarms = await api.fetchAlarms()
  assert.deepEqual(paths(Z).filter((u) => u.includes('/medications/entries')),
    [`/api/v2/medications/entries?fromDate=${DAY}&toDate=${addDays(DAY, 6)}`])
  assert.deepEqual([...new Set(alarms.map((a) => localDay(a.scheduled_for)))], [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(DAY, i)))
  assert.equal(alarms.length, 14)
  assert.equal((await api.fetchDay(DAY)).doses.length, 2)
})

test('alarmes: falha na busca de remédios ou de entradas devolve null (não apagar alarmes)', async () => {
  const { api } = await setup({ routes: without(/medications\?activeOnly/) })
  assert.equal(await api.fetchAlarms(), null)
  const { api: semEntradas } = await setup({ routes: without(/medications\/entries/) })
  assert.equal(await semEntradas.fetchAlarms(), null)
})

test('alarmes: sem remédios devolve []', async () => {
  const r = routes(); r['/api/v2/medications?activeOnly=true'] = []
  const { api } = await setup({ routes: r })
  assert.deepEqual(await api.fetchAlarms(), [])
})

test('alarmes: entrada sem entry_date vale só para hoje, não apaga os outros 6 dias', async () => {
  const r = routes()
  r[`/api/v2/medications/entries?fromDate=${DAY}&toDate=${addDays(DAY, 6)}`] = [{ id: 'e9', medication_id: 'm1', schedule_id: 's1', status: 'taken' }]
  const { api } = await setup({ routes: r })
  const s1 = (await api.fetchAlarms()).filter((a) => a.schedule_id === 's1')
  assert.deepEqual(s1.map((a) => a.done), [true, false, false, false, false, false, false])
})

// ---- envio ----

const send = async (e, extra = {}) => {
  const { Z, api } = await setup({ routes: { ...sendRoutes(e.date), ...extra } })
  await api.sendEntry(e)
  return Z.fetched.map((f) => [f.method, f.url.replace('https://sf.test', ''), f.body])
}
const item = (type, data, { date = DAY, today = true } = {}) => ({ id: '1', type, data, ts: '2026-10-24T12:00:00.000Z', date, time: '09:00', today })
const omits = (body, keys) => keys.every((k) => !(k in body))

test('envio: água +1 e -1 vai para o dia da fila', async () => {
  for (const change of [1, -1]) {
    assert.deepEqual(await send(item('water', { container_id: 3, change }, { date: PAST, today: false })),
      [['POST', '/api/v2/measurements/water-intake', { entry_date: PAST, change_drinks: change, container_id: 3 }]])
  }
})

test('envio: remédio agendado leva schedule_id; taken_at: instante do toque em hoje, meio-dia nos outros dias', async () => {
  for (const status of ['taken', 'skipped', 'snoozed']) {
    const data = { medication_id: 'm1', status, schedule_id: 's1', scheduled_for: '2026-10-24T11:00:00Z', dose_amount: 500, dose_unit: 'mg' }
    const [[m, u, b]] = await send(item('meds', data))
    assert.deepEqual([m, u], ['POST', '/api/v2/medications/entries'])
    assert.deepEqual(b, { medication_id: 'm1', status, schedule_id: 's1', scheduled_for: '2026-10-24T11:00:00Z', taken_at: '2026-10-24T12:00:00.000Z',
      entry_date: DAY, dose_amount_snapshot: 500, dose_unit_snapshot: 'mg', source: 'zepp' })
    const [[, , past]] = await send(item('meds', data, { date: PAST, today: false }))
    assert.equal(past.taken_at, new Date(2026, 9, 20, 12).toISOString()) // meio-dia do dia da fila
    assert.equal(past.entry_date, PAST)
    assert.equal(past.schedule_id, 's1')
  }
})

test('envio: remédio avulso ou agendado incompleto vira prn_taken', async () => {
  for (const data of [{ medication_id: 'm1', status: 'prn_taken', schedule_id: 's1', scheduled_for: 'x' }, { medication_id: 'm1', status: 'taken', schedule_id: 's1' }, { medication_id: 'm1' }]) {
    const [[, , b]] = await send(item('meds', data))
    assert.deepEqual([b.status, b.schedule_id, b.scheduled_for, b.dose_amount_snapshot], ['prn_taken', null, null, null])
  }
})

test('envio: alimento leva entry_time só no dia de hoje', async () => {
  const food = { food_id: 'f1', name: 'Arroz', variant_id: 'v1', quantity: 100, unit: 'g', meal_type_id: 'b' }
  const [[, , hoje]] = await send(item('food', food))
  assert.deepEqual(hoje, { food_id: 'f1', variant_id: 'v1', quantity: 100, unit: 'g', meal_type_id: 'b', entry_date: DAY, entry_time: '09:00' })
  const [[, , outro]] = await send(item('food', food, { date: PAST, today: false }))
  assert.equal(omits(outro, ['entry_time']), true)
  assert.equal(outro.entry_date, PAST)
})

test('envio: humor converte 1-5 para 10-90 e usa o dia da fila', async () => {
  for (const v of [1, 2, 3, 4, 5]) {
    const [[, , b]] = await send(item('mood', { mood_value: v }, { date: PAST, today: false }))
    assert.deepEqual(b, { mood_value: v * 20 - 10, entry_date: PAST })
  }
})

test('envio: sintoma: logged_at é o instante em hoje e meio-dia nos outros dias; ciclo usa o dia da fila', async () => {
  const sym = { symptom_id: 'sy1', name: 'Dor' }
  const [[, , hoje]] = await send(item('symptom', sym))
  assert.deepEqual(hoje, { symptom_id: 'sy1', symptom_name_snapshot: 'Dor', entry_date: DAY, logged_at: '2026-10-24T12:00:00.000Z', source: 'zepp' })
  const [[, , outro]] = await send(item('symptom', sym, { date: PAST, today: false }))
  assert.equal(outro.logged_at, new Date(2026, 9, 20, 12).toISOString())
  assert.equal(outro.entry_date, PAST)
  assert.deepEqual(await send(item('cycle', { flow_level: 'light' }, { date: PAST, today: false })),
    [['PUT', `/api/v2/cycle/logs/${PAST}`, { flow_level: 'light' }]])
})

test('envio: sintoma com severidade manda o campo', async () => {
  const [[, , b]] = await send(item('symptom', { symptom_id: 'sy1', name: 'Dor', severity: 4 }))
  assert.equal(b.severity, 4)
})

test('envio: peso e escovação vão para o dia da fila', async () => {
  assert.deepEqual(await send(item('weight', { weight_kg: 68.4, unit: 'kg' }, { date: PAST, today: false })),
    [['POST', '/api/measurements/check-in', { entry_date: PAST, weight: 68.4 }]])
  const posts = async (e) => (await send(e)).filter(([m]) => m === 'POST')
  const [[m, u, b]] = await posts(item('oral', { kind: 'brushing', duration_seconds: 120, completed_at: 'C' }))
  assert.deepEqual([m, u], ['POST', '/api/v2/oral-care/entries'])
  assert.deepEqual(b, { entry_date: DAY, care_type: 'brushing', duration_seconds: 120, end_time: 'C' })
  // duração presa em 1..3600 s e sem `completed_at` vira end_time nulo
  const [[, , longa]] = await posts(item('oral', { duration_seconds: 9999 }))
  assert.deepEqual([longa.duration_seconds, longa.end_time], [3600, null])
  const [[, , zero]] = await posts(item('oral', {}))
  assert.equal(zero.duration_seconds, 1)
})

test('envio: jejum: início e fim (fim busca o id do jejum ativo)', async () => {
  assert.deepEqual(await send(item('fast_start', { fasting_type: '16:8', target_end_time: 'T' }), { '/api/fasting/current': { status: 200, body: 'null' } }),
    [['GET', '/api/fasting/current', undefined],
      ['POST', '/api/fasting/start', { start_time: '2026-10-24T12:00:00.000Z', target_end_time: 'T', fasting_type: '16:8' }]])
  assert.deepEqual(await send(item('fast_end', {})), [['GET', '/api/fasting/current', undefined],
    ['POST', '/api/fasting/end', { id: 'f1', start_time: 'S', end_time: '2026-10-24T12:00:00.000Z' }]])
  assert.equal((await send(item('fast_end', {}), { '/api/fasting/current': { status: 200, body: 'null' } })).length, 1)
})

// #83: com jejum automático, /fasting/current pode ser a janela de alimentação; não é jejum ativo.
test('envio: fast_end na janela de alimentação do jejum automático não chama /end', async () => {
  const EW = { status: 200, body: JSON.stringify({ id: 'auto-eating-window-2026-10-24', start_time: '2026-10-24T12:00:00Z', is_eating_window: true, status: 'ACTIVE' }) }
  assert.deepEqual(await send(item('fast_end', {}), { '/api/fasting/current': EW }), [['GET', '/api/fasting/current', undefined]])
  // só o prefixo do id também basta
  const byId = { status: 200, body: JSON.stringify({ id: 'auto-eating-window-x', start_time: 'S' }) }
  assert.equal((await send(item('fast_end', {}), { '/api/fasting/current': byId })).length, 1)
  const r = routes(); r['/api/fasting/current'] = EW
  const { api } = await setup({ routes: r })
  assert.equal((await api.fetchDay(DAY)).fasting, null, 'janela de alimentação não vira jejum ativo no relógio')
})

test('envio: health vai como array com source zepp; tipo desconhecido é ignorado', async () => {
  assert.deepEqual(await send(item('health', { type: 'steps', value: 5000 })),
    [['POST', '/api/health-data', [{ type: 'steps', value: 5000, date: DAY, source: 'zepp' }]]])
  assert.deepEqual(await send(item('nada', {})), [])
})

test('envio: erro HTTP rejeita', async () => {
  const { api } = await setup({ routes: { '/api/mood': { status: 503, body: '' } } })
  await assert.rejects(api.sendEntry(item('mood', { mood_value: 3 })), /HTTP 503/)
})

// ---- HTTP e credenciais ----

test('erro HTTP leva a mensagem do servidor e o cabeçalho x-api-key vai em toda chamada', async () => {
  const { Z, api } = await setup({ routes: {
    '/x': { status: 401, body: JSON.stringify({ message: 'Unauthorized' }) },
    '/y': { status: 400, body: JSON.stringify({ error: 'bad' }) },
    '/z': { status: 500, body: '{oops' }
  } })
  await assert.rejects(api.call('GET', '/x'), /HTTP 401 - Unauthorized/)
  await assert.rejects(api.call('GET', '/y'), /HTTP 400 - bad/)
  await assert.rejects(api.call('GET', '/z'), /HTTP 500$/)
  assert.equal(Z.fetched.at(-1).headers['x-api-key'], 'K')
})

test('credencial ausente, 4xx, corpo vazio e barra final', async () => {
  let { Z, api } = await setup({ settings: {} })
  await assert.rejects(api.call('GET', '/x'), /err.noConfig/)
  ;({ api, Z } = await setup({ routes: { '/a': { status: 401, body: '' }, '/b': { status: 204, body: '' }, '/c': { status: 200, body: '' }, '/x': {} } }))
  await assert.rejects(api.call('GET', '/a'), /HTTP 401/)
  assert.equal(await api.call('GET', '/b'), '')
  assert.equal(await api.call('GET', '/c'), '')
  await api.call('GET', '/x')
  assert.equal(last(Z).url, 'https://sf.test/x')
})

// ---- cuidado bucal: conferência, id/ts/ext, oral_edit/oral_delete ----

const SUMMARY = `/api/v2/oral-care/day-summary?date=${DAY}`
const oralItem = (completed_at, kind = 'brushing') => item('oral', { kind, duration_seconds: 120, completed_at })

test('oral: day-summary repassa id, ts e ext de cada sessão', async () => {
  const r = routes()
  r[SUMMARY] = { settings: { id: 1 }, brushing_count: 2, sessions: [
    { id: 's1', care_type: 'brushing', end_time: `${DAY}T07:30:00Z`, duration_seconds: 120, provider: 'manual' },
    { id: 's2', care_type: 'flossing', start_time: `${DAY}T08:00:00Z`, provider: 'apple_health' },
    { id: 's3', care_type: 'brushing', end_time: `${DAY}T09:00:00Z`, provider: 'timer' }] }
  const { api } = await setup({ routes: r })
  const { sessions } = (await api.fetchDay(DAY)).oral
  assert.deepEqual(sessions.map(({ id, ts, ext }) => [id, ts, ext]), [['s1', `${DAY}T07:30:00Z`, undefined], ['s2', `${DAY}T08:00:00Z`, true], ['s3', `${DAY}T09:00:00Z`, undefined]])
})

test('oral_edit/oral_delete: PUT e DELETE em /api/v2/oral-care/entries/:id com o mesmo corpo no BLE e no Wi-Fi', async () => {
  const run = (type, data) => send(item(type, data), { '/api/v2/oral-care/entries/o1': {} })
  assert.deepEqual(await run('oral_edit', { id: 'o1', duration_seconds: 90 }), [['PUT', '/api/v2/oral-care/entries/o1', { duration_seconds: 90 }]])
  assert.deepEqual((await run('oral_edit', { id: 'o1', duration_seconds: 9999 }))[0][2], { duration_seconds: 3600 })
  assert.deepEqual((await run('oral_edit', { id: 'o1' }))[0][2], { duration_seconds: 1 })
  assert.deepEqual(await run('oral_delete', { id: 'o1', kind: 'brushing', ts: 'T', duration: 1 }), [['DELETE', '/api/v2/oral-care/entries/o1', undefined]])
})

test('oral_edit/oral_delete: 404 conta como confirmado; 500 para a fila', async () => {
  for (const type of ['oral_edit', 'oral_delete']) {
    await send(item(type, { id: 'x', duration_seconds: 5 })) // rota ausente = 404: não lança
    const { api } = await setup({ routes: { '/api/v2/oral-care/entries/x': { status: 500, body: '' } } })
    await assert.rejects(api.sendEntry(item(type, { id: 'x', duration_seconds: 5 })), (e) => e.status === 500)
  }
})

test('oral: POST já gravado (resposta perdida) não é reenviado; o item entra em synced sem segundo POST', async () => {
  const done = { [SUMMARY]: { sessions: [{ care_type: 'brushing', end_time: '2026-10-24T07:30:00.000000Z' }] } }
  assert.deepEqual(await send(oralItem('2026-10-24T07:30:00.000Z'), done), [['GET', SUMMARY, undefined]])
})

test('oral: um GET de day-summary por data por sync, mesmo com vários itens oral', async () => {
  const { Z, api } = await setup({ routes: sendRoutes() })
  const seen = new Map()
  await api.sendEntry(oralItem('2026-10-24T07:30:00.000Z'), seen)
  await api.sendEntry(oralItem('2026-10-24T07:30:00.000Z', 'flossing'), seen)
  assert.deepEqual(Z.fetched.map((f) => f.method), ['GET', 'POST', 'POST'])
})

test('oral: falha no GET de conferência para o sync sem POST', async () => {
  const { Z, api } = await setup({ routes: { ...sendRoutes(), [SUMMARY]: { status: 500, body: '' } } })
  await assert.rejects(api.sendEntry(oralItem('2026-10-24T07:30:00.000Z')), /HTTP 500/)
  assert.deepEqual(Z.fetched.map((f) => f.method), ['GET'])
})

test('units: lbs/oz do servidor viram lb/oz; ausente, desconhecido ou GET com erro viram kg/ml', async () => {
  const withPrefs = (p) => { const r = routes(); r['/api/user-preferences'] = p; return r }
  const dayOf = async (r) => (await (await setup({ routes: r })).api.fetchDay(DAY)).units
  assert.deepEqual(await dayOf(withPrefs({ default_weight_unit: 'lbs', water_display_unit: 'oz' })), { weight: 'lb', water: 'oz' })
  assert.deepEqual(await dayOf(withPrefs({ default_weight_unit: 'st_lbs', water_display_unit: 'liter' })), { weight: 'lb', water: 'ml' })
  assert.deepEqual(await dayOf(withPrefs({ default_weight_unit: 'stone' })), { weight: 'kg', water: 'ml' })
  assert.deepEqual(await dayOf(without(/user-preferences/)), { weight: 'kg', water: 'ml' })
  assert.deepEqual(await dayOf(withPrefs({ status: 500 })), { weight: 'kg', water: 'ml' })
})
