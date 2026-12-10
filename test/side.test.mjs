import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reset, load } from './helpers.mjs'
import { routes, sendRoutes, DAY } from './fixtures/full-routes.mjs'

const S = { server: 'https://sf.test', apiKey: 'K' }
const PAST = '2026-10-20'
const item = (id, type, data, { date = DAY, today = true } = {}) => ({ id, type, data, ts: '2026-10-24T12:00:00.000Z', date, time: '09:00', today })
const urls = (Z) => Z.fetched.map((f) => f.url)
const base = (extra = {}, settings = S, day = DAY) => reset({ settings, routes: { ...routes(day), ...sendRoutes(day), ...extra } })
// Um único load: o relatório de cobertura lê a última instância carregada, e os caminhos do service
// (fetch, settings) são lidos ao vivo de globalThis.__zos, então o mesmo objeto serve a todo reset().
const first = reset({ settings: S })
await load('app-side/index.js')
const side = first.side
const run = async (Z, method, params) => {
  let out
  await side.onRequest({ method, params }, (err, r) => { out = r })
  return out
}

test('sync ok: envia na ordem e devolve catálogo, dia, alarmes e sensorMode', async () => {
  const Z = base()
  const r = await run(Z, 'sync', { date: DAY, entries: [item('1', 'mood', { mood_value: 3 }), item('2', 'water', { container_id: 3, change: 1 })] })
  assert.deepEqual(r.synced, ['1', '2'])
  assert.equal(r.error, undefined)
  assert.deepEqual(urls(Z).slice(0, 2), ['https://sf.test/api/mood', 'https://sf.test/api/v2/measurements/water-intake'])
  assert.equal(r.day.date, DAY)
  assert.equal(r.day.water.ml, 750)
  assert.equal(r.catalog.containers.length, 1)
  assert.equal(r.catalog.sensorMode, 'health-connect')
  assert.equal(r.alarms.length, 4) // hoje e amanhã
  assert.equal(r.sensorMode, 'health-connect')
})

test('sync sem date lê o dia de hoje; sem params só atualiza', async () => {
  const Z = base()
  const r = await run(Z, 'sync', undefined)
  assert.deepEqual(r.synced, [])
  assert.equal(r.day.date, DAY)
})

test('sync de outro dia: devolve o dia pedido e envia com a data da fila', async () => {
  const Z = reset({ settings: S, routes: { ...routes(PAST), ...sendRoutes(PAST) } })
  const r = await run(Z, 'sync', { date: PAST, entries: [item('1', 'water', { container_id: 3, change: -1 }, { date: PAST, today: false })] })
  assert.equal(r.day.date, PAST)
  assert.equal(Z.fetched[0].body.entry_date, PAST)
  assert.equal(Z.fetched[0].body.change_drinks, -1)
  assert.ok(urls(Z).some((u) => u.includes(`/api/fasting/history/range/${PAST}/${PAST}`)))
})

test('falha no meio: para no primeiro erro, sem ler o resto', async () => {
  const Z = reset({ settings: S, routes: { '/api/mood': {}, '/api/v2/measurements/water-intake': { status: 500, body: '' } } })
  const r = await run(Z, 'sync', { entries: [item('1', 'mood', { mood_value: 3 }), item('2', 'water', { container_id: 3, change: 1 }), item('3', 'mood', { mood_value: 1 })] })
  assert.deepEqual(r.synced, ['1'])
  assert.match(r.error, /HTTP 500/)
  assert.equal(r.day, undefined)
  assert.equal(Z.fetched.length, 2)
})

test('falha na leitura depois do envio mantém os ids confirmados', async () => {
  const Z = reset({ settings: S, routes: { '/api/mood': {} } })
  const r = await run(Z, 'sync', { entries: [item('1', 'mood', { mood_value: 3 })] })
  assert.deepEqual(r.synced, ['1'])
  assert.match(r.error, /HTTP 404/)
  assert.equal(r.sensorMode, 'health-connect')
})

test('lembretes sem rede não derrubam a sincronização', async () => {
  const r0 = routes()
  for (const k of Object.keys(r0)) if (/medications/.test(k)) delete r0[k]
  const Z = reset({ settings: S, routes: { ...r0, ...sendRoutes() } })
  const r = await run(Z, 'sync', { entries: [] })
  assert.equal(r.error, undefined)
  assert.deepEqual(r.alarms, [])
  assert.equal(r.day.date, DAY)
})

test('método inválido e sem credenciais', async () => {
  let Z = reset({ settings: S })
  assert.deepEqual(await run(Z, 'outro'), { error: 'método inválido' })
  Z = reset({ settings: {} })
  const r = await run(Z, 'sync', { entries: [item('1', 'mood', { mood_value: 3 })] })
  assert.deepEqual(r.synced, [])
  assert.match(r.error, /configure servidor/)
  assert.equal(r.sensorMode, 'health-connect')
})

test('day: devolve o dia pedido e erros como {error}', async () => {
  let Z = reset({ settings: S, routes: routes(PAST) })
  const r = await run(Z, 'day', { date: PAST })
  assert.equal(r.day.date, PAST)
  assert.deepEqual(Object.keys(r), ['day'])
  assert.deepEqual(await run(reset({ settings: S, routes: routes() }), 'day', { date: 'amanhã' }), { error: 'data inválida' })
  assert.deepEqual(await run(reset({ settings: S, routes: routes() }), 'day', undefined), { error: 'data inválida' })
  Z = reset({ settings: S, routes: { ...routes(), [`/api/daily-summary?date=${DAY}`]: { status: 500, body: '' } } })
  assert.match((await run(Z, 'day', { date: DAY })).error, /HTTP 500/)
  Z = reset({ settings: {}, routes: routes() })
  assert.match((await run(Z, 'day', { date: DAY })).error, /configure servidor/)
})

test('sensorMode: direct vem na resposta e no catálogo', async () => {
  const Z = base({}, { ...S, sensorMode: 'direct' })
  const r = await run(Z, 'sync', { entries: [] })
  assert.equal(r.sensorMode, 'direct')
  assert.equal(r.catalog.sensorMode, 'direct')
})

test('config: oralGoalMinutes validado no celular (padrão 2, 0 = desligada)', async () => {
  for (const [saved, want] of [[undefined, 2], ['0', 0], ['3', 3], ['9', 2], ['x', 2]]) {
    const Z = base({}, { ...S, oralGoalMinutes: saved })
    assert.equal((await run(Z, 'config')).config.oralGoalMinutes, want, String(saved))
  }
})

test('modo health-connect: health não é enviado, mas o id entra em synced; demais tipos passam', async () => {
  const Z = base({ '/api/mood': {} })
  const r = await run(Z, 'sync', { entries: [item('1', 'mood', { mood_value: 3 }), item('2', 'health', { type: 'steps', value: 4200 }),
    item('3', 'water', { container_id: 3, change: 1 }), item('4', 'health', { type: 'SleepSession', value: 420 })] })
  assert.deepEqual(r.synced, ['1', '2', '3', '4'])
  assert.equal(urls(Z).filter((u) => u.includes('/api/health-data')).length, 0)
  assert.deepEqual(urls(Z).slice(0, 2), ['https://sf.test/api/mood', 'https://sf.test/api/v2/measurements/water-intake'])
  assert.equal(r.sensorMode, 'health-connect')
})

test('modo direct: health é enviado com source zepp', async () => {
  const Z = base({}, { ...S, sensorMode: 'direct' })
  const r = await run(Z, 'sync', { entries: [item('1', 'health', { type: 'steps', value: 4200 })] })
  assert.deepEqual(r.synced, ['1'])
  assert.deepEqual(Z.fetched[0].body, [{ type: 'steps', value: 4200, date: DAY, source: 'zepp' }])
  assert.equal(r.sensorMode, 'direct')
})

test('erro na sincronização também devolve sensorMode', async () => {
  const Z = reset({ settings: { ...S, sensorMode: 'direct' }, routes: { '/api/mood': {}, '/api/v2/measurements/water-intake': { status: 500, body: '' } } })
  const r = await run(Z, 'sync', { entries: [item('1', 'mood', { mood_value: 3 }), item('2', 'water', { container_id: 3, change: 1 })] })
  assert.deepEqual(r.synced, ['1'])
  assert.match(r.error, /HTTP 500/)
  assert.equal(r.sensorMode, 'direct')
})

test('config: syncRoute validado no celular (padrão phone-first)', async () => {
  for (const [saved, want] of [[undefined, 'phone-first'], ['wifi-first', 'wifi-first'], ['wifi-only', 'wifi-only'], ['x', 'phone-first']]) {
    const Z = base({}, { ...S, syncRoute: saved })
    assert.equal((await run(Z, 'config')).config.syncRoute, want, String(saved))
  }
})

test('celular sem internet (fetch rejeita) marca offline; erro HTTP não marca', async () => {
  let Z = base()
  globalThis.fetch = async () => { throw new Error('Failed to fetch') }
  let r = await run(Z, 'sync', { entries: [item('1', 'mood', { mood_value: 3 })] })
  assert.deepEqual(r.synced, [])
  assert.equal(r.offline, true)
  assert.match(r.error, /Failed to fetch/)
  globalThis.fetch = async () => { throw undefined }
  r = await run(Z, 'sync', { entries: [item('1', 'mood', { mood_value: 3 })] })
  assert.equal(r.error, 'sem rede')
  // parcial: grava a 1ª e a rede cai na 2ª (formato do qual a página depende para não duplicar)
  let n = 0
  Z = base()
  globalThis.fetch = async () => { if (++n === 2) throw new Error('Failed to fetch'); return { status: 200, ok: true, json: async () => ({}), text: async () => '{}' } }
  r = await run(Z, 'sync', { entries: [item('1', 'mood', { mood_value: 3 }), item('2', 'mood', { mood_value: 3 })] })
  assert.deepEqual(r.synced, ['1'])
  assert.equal(r.offline, true)
  Z = base({ '/api/mood': { status: 500, body: '' } })
  r = await run(Z, 'sync', { entries: [item('1', 'mood', { mood_value: 3 })] })
  assert.match(r.error, /HTTP 500/)
  assert.equal(r.offline, undefined)
  Z = reset({ settings: {} }) // sem credenciais: erro de configuração, não de rede
  assert.equal((await run(Z, 'sync', { entries: [item('1', 'mood', { mood_value: 3 })] })).offline, undefined)
})
