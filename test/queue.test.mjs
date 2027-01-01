import { test } from 'node:test'
import assert from 'node:assert/strict'
import { load, reset } from './helpers.mjs'

// Fuso com troca de horário em 29/03 e 25/10/2026: a aritmética de datas precisa valer nos dois dias.
process.env.TZ = 'Europe/Berlin'

const Z = () => globalThis.__zos
const queue = () => JSON.parse(Z().storage.getItem('queue', '[]'))
const fixed = new Date(2026, 0, 5, 9, 5) // 2026-01-05 09:05, um dígito para testar padding
const NOW = new Date(2026, 9, 24, 10, 0)
const TODAY = '2026-10-24'
// Dia com fetched_at = 2026-10-01 00:<i> UTC: i menor = mais antigo.
const at = (i) => new Date(Date.UTC(2026, 9, 1, 0, i)).toISOString()
const day = (date, i = 0, extra = {}) => ({ date, fetched_at: at(i), water: { ml: 500, goal_ml: 2000 }, doses: [], ...extra })
const item = (type, data, date = TODAY, extra = {}) => ({ id: 'x', type, data, ts: '2026-10-24T09:00:00.000Z', date, time: '09:00', ...extra })
const stored = (k) => JSON.parse(Z().storage.getItem(k, 'null'))

test('localDate e todayStr usam a data local com zero à esquerda', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  assert.equal(q.localDate(new Date(2026, 0, 5, 23, 59)), '2026-01-05')
  assert.equal(q.todayStr(new Date(2026, 11, 31, 0, 30)), '2026-12-31')
  assert.equal(q.todayStr(), TODAY)
})

test('shiftDate soma dias pelo calendário, atravessando a troca de horário, mês e ano', async () => {
  reset({ now: NOW })
  const { shiftDate } = await load('utils/queue.js')
  assert.equal(shiftDate('2026-03-28', 1), '2026-03-29') // dia de 23 h
  assert.equal(shiftDate('2026-03-29', 1), '2026-03-30')
  assert.equal(shiftDate('2026-03-30', -1), '2026-03-29')
  assert.equal(shiftDate(TODAY, 1), '2026-10-25') // dia de 25 h
  assert.equal(shiftDate('2026-10-25', 1), '2026-10-26')
  assert.equal(shiftDate('2026-10-26', -1), '2026-10-25')
  assert.equal(shiftDate(TODAY, 0), TODAY)
  assert.equal(shiftDate(TODAY, 15), '2026-11-08')
  assert.equal(shiftDate('2026-01-31', 1), '2026-02-01')
  assert.equal(shiftDate('2026-02-28', 1), '2026-03-01')
  assert.equal(shiftDate('2028-02-28', 1), '2028-02-29') // bissexto
  assert.equal(shiftDate('2026-12-31', 1), '2027-01-01')
  assert.equal(shiftDate('2027-01-01', -1), '2026-12-31')
})

test('dayRelation separa passado, hoje e futuro, e vira à meia-noite sem o cache', async () => {
  const Zs = reset({ now: new Date(2026, 9, 24, 23, 59) })
  const q = await load('utils/queue.js')
  assert.equal(q.dayRelation(TODAY), 'today')
  assert.equal(q.dayRelation('2026-10-23'), 'past')
  assert.equal(q.dayRelation('2026-10-25'), 'future')
  assert.equal(q.dayRelation(TODAY, new Date(2026, 9, 25, 0, 0)), 'past')
  Zs.clock.advance(60_000)
  assert.equal(q.dayRelation(TODAY), 'past')
  assert.equal(q.dayRelation('2026-10-25'), 'today')
})

test('load devolve [] com JSON corrompido, valor que não é fila ou ausente', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  assert.deepEqual(q.load(), [])
  for (const v of ['{nao é json', 'null', '{}', '5']) {
    Z().storage.setItem('queue', v)
    assert.deepEqual(q.load(), [])
  }
})

test('push monta o item no formato do contrato com a data passada', async () => {
  reset({ now: fixed })
  const q = await load('utils/queue.js')
  assert.equal(q.push('mood', { mood_value: 3 }, '2026-01-05', fixed), 1)
  const [it] = queue()
  assert.match(it.id, new RegExp(`^${fixed.getTime()}-0-[a-z0-9]+$`))
  assert.deepEqual({ ...it, id: 0 }, { id: 0, type: 'mood', data: { mood_value: 3 }, ts: fixed.toISOString(),
    date: '2026-01-05', time: '09:05', today: true })
})

test('push de outro dia marca today como falso', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  q.push('mood', { mood_value: 3 }, '2026-10-20', NOW)
  assert.equal(queue()[0].date, '2026-10-20')
  assert.equal(queue()[0].today, false)
})

test('push sem data usa o dia selecionado, e hoje quando não há seleção', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  q.setSel('2026-10-20')
  q.push('fast_end', {})
  assert.equal(queue()[0].date, '2026-10-20')
  assert.equal(queue()[0].today, false)
  q.setSel(null)
  q.push('fast_end', {})
  assert.equal(queue()[1].date, TODAY)
  assert.equal(queue()[1].today, true)
})

test('ids são únicos mesmo quando os itens saem no mesmo milissegundo', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  for (let i = 0; i < 20; i++) q.push('mood', { mood_value: 1 }, TODAY, NOW)
  assert.equal(new Set(queue().map((e) => e.id)).size, 20)
})

test('remove tira só os ids informados e deixa o resto', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  q.push('mood', { mood_value: 1 }, TODAY, NOW)
  q.push('mood', { mood_value: 2 }, TODAY, NOW)
  q.push('mood', { mood_value: 3 }, TODAY, NOW)
  q.remove([queue()[1].id, 'nao-existe'])
  assert.deepEqual(queue().map((e) => e.data.mood_value), [1, 3])
})

test('catálogo: saveCatalog e loadCatalog fazem round trip; sem cache ou corrompido vira null', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  assert.equal(q.loadCatalog(), null)
  Z().storage.setItem('catalog', '{quebrado')
  assert.equal(q.loadCatalog(), null)
  const c = { containers: [{ id: 3, volume_ml: 250 }], sensorMode: 'direct' }
  q.saveCatalog(c)
  assert.deepEqual(q.loadCatalog(), c)
})

test('loadDay devolve null sem o dia, com JSON corrompido ou com a forma errada', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  assert.equal(q.loadDay(TODAY), null)
  Z().storage.setItem('days', '{quebrado')
  assert.equal(q.loadDay(TODAY), null)
  Z().storage.setItem('days', '[1]')
  assert.equal(q.loadDay(TODAY), null)
})

test('saveDay guarda por data e loadDay devolve o mesmo dia', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  q.saveDay(day(TODAY))
  assert.deepEqual(q.loadDay(TODAY), day(TODAY))
  q.saveDay(day('2026-10-20', 1))
  assert.deepEqual(Object.keys(stored('days')).sort(), ['2026-10-20', TODAY])
})

test('saveDay evicta o dia de fetched_at mais antigo ao passar de 15', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  for (let i = 0; i < 15; i++) q.saveDay(day(`2026-10-${String(i + 1).padStart(2, '0')}`, i))
  assert.equal(Object.keys(stored('days')).length, 15)
  q.saveDay(day('2026-10-16', 15))
  const keys = Object.keys(stored('days')).sort()
  assert.equal(keys.length, 15)
  assert.equal(keys[0], '2026-10-02') // 2026-10-01 era o mais antigo
  assert.equal(keys.at(-1), '2026-10-16')
})

test('saveDay nunca evicta o dia selecionado nem hoje', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  q.setSel('2026-10-01')
  q.saveDay(day(TODAY, 0)) // hoje é o mais antigo de todos
  q.saveDay(day('2026-10-01', 1)) // selecionado, segundo mais antigo
  for (let i = 2; i < 15; i++) q.saveDay(day(`2026-10-${String(i + 1).padStart(2, '0')}`, i))
  assert.equal(Object.keys(stored('days')).length, 15)
  q.saveDay(day('2026-10-16', 15))
  const keys = Object.keys(stored('days'))
  assert.ok(keys.includes(TODAY))
  assert.ok(keys.includes('2026-10-01'))
  assert.ok(!keys.includes('2026-10-02')) // o mais antigo entre os que podem sair
  assert.equal(keys.length, 15)
})

test('resalvar um dia já guardado não evicta nenhum outro', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  for (let i = 0; i < 15; i++) q.saveDay(day(`2026-10-${String(i + 1).padStart(2, '0')}`, i))
  q.saveDay(day('2026-10-03', 99))
  const keys = Object.keys(stored('days'))
  assert.equal(keys.length, 15)
  assert.ok(keys.includes('2026-10-01'))
})

test('dia sem fetched_at conta como o mais antigo na eviction', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  Z().storage.setItem('days', JSON.stringify({ '2026-09-01': { date: '2026-09-01' }, ...Object.fromEntries(
    Array.from({ length: 14 }, (_, i) => [`2026-10-${String(i + 1).padStart(2, '0')}`, day(`2026-10-${String(i + 1).padStart(2, '0')}`, i + 1)])) }))
  q.saveDay(day('2026-10-20', 20))
  assert.equal(stored('days')['2026-09-01'], undefined)
})

test('getSel e setSel: sem seleção vale hoje; valor corrompido vale hoje', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  assert.equal(q.getSel(), null)
  assert.equal(q.selectedDate(NOW), TODAY)
  q.setSel('2026-10-20')
  assert.equal(q.getSel(), '2026-10-20')
  assert.equal(q.selectedDate(NOW), '2026-10-20')
  q.setSel(null)
  assert.equal(q.selectedDate(NOW), TODAY)
  Z().storage.setItem('sel', '5')
  assert.equal(q.getSel(), null)
})

test('addWater soma no dia cacheado e enfileira no formato do contrato', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  q.saveDay(day(TODAY, 0, { water: { ml: 200, goal_ml: 2000 } }))
  const n = q.addWater({ id: 7, volume_ml: 250 }, 1)
  assert.equal(q.loadDay(TODAY).water.ml, 450)
  assert.equal(n, 1)
  assert.deepEqual({ ...queue()[0], id: 0 }, { id: 0, type: 'water', data: { container_id: 7, change: 1 },
    ts: NOW.toISOString(), date: TODAY, time: '10:00', today: true })
})

test('addWater vai para o dia informado (ou selecionado) e não mexe em hoje', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  q.saveDay(day(TODAY, 0, { water: { ml: 0, goal_ml: 2000 } }))
  q.saveDay(day('2026-10-20', 1, { water: { ml: 100, goal_ml: 2000 } }))
  q.setSel('2026-10-20')
  q.addWater({ id: 1, volume_ml: 250 }, 1)
  assert.equal(q.loadDay('2026-10-20').water.ml, 350)
  assert.equal(q.loadDay(TODAY).water.ml, 0)
  assert.equal(queue()[0].date, '2026-10-20')
  assert.equal(queue()[0].today, false)
  q.addWater({ id: 1, volume_ml: 250 }, 1, TODAY)
  assert.equal(q.loadDay(TODAY).water.ml, 250)
})

test('addWater com change negativo nunca deixa o cache abaixo de zero', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  q.saveDay(day(TODAY, 0, { water: { ml: 100, goal_ml: 2000 } }))
  q.addWater({ id: 1, volume_ml: 250 }, -1)
  assert.equal(q.loadDay(TODAY).water.ml, 0)
  assert.equal(queue()[0].data.change, -1)
})

test('addWater sem o dia cacheado cria o dia local; sem água no dia, só enfileira', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  assert.equal(q.addWater({ id: 1, volume_ml: 250 }, 1), 1)
  assert.deepEqual([q.loadDay(TODAY).local, q.loadDay(TODAY).water.ml], [true, 250])
  q.saveDay(day(TODAY, 0, { water: undefined }))
  assert.equal(q.addWater({ id: 1, volume_ml: 250 }, 1), 2)
  assert.equal(q.loadDay(TODAY).water, undefined)
})

test('markDone marca só a dose igual (remédio, agenda e horário) no dia informado', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  const doses = [
    { medication_id: 'm', schedule_id: 's', scheduled_for: 'A', done: false },
    { medication_id: 'm', schedule_id: 's', scheduled_for: 'B', done: false },
    { medication_id: 'm', schedule_id: 't', scheduled_for: 'A', done: false }
  ]
  q.saveDay(day('2026-10-20', 0, { doses }))
  q.markDone({ medication_id: 'm', schedule_id: 's', scheduled_for: 'A' }, '2026-10-20')
  assert.deepEqual(q.loadDay('2026-10-20').doses.map((d) => d.done), [true, false, false])
})

test('markDone sem o dia, sem doses ou sem dose igual não muda nada; usa o dia selecionado por padrão', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  const dose = { medication_id: 'm', schedule_id: 's', scheduled_for: 'A' }
  q.markDone(dose)
  assert.equal(q.loadDay(TODAY), null)
  q.saveDay(day(TODAY, 0, { doses: undefined }))
  q.markDone(dose)
  assert.equal(q.loadDay(TODAY).doses, undefined)
  q.saveDay(day(TODAY, 0, { doses: [{ ...dose, scheduled_for: 'Z', done: false }] }))
  q.markDone(dose)
  assert.equal(q.loadDay(TODAY).doses[0].done, false)
  q.saveDay(day(TODAY, 0, { doses: [{ ...dose, done: false }] }))
  q.markDone(dose)
  assert.equal(q.loadDay(TODAY).doses[0].done, true)
})

test('applyPending reaplica água pelo volume do catálogo e nunca deixa negativa', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  q.saveCatalog({ containers: [{ id: 3, volume_ml: 250 }] })
  const d = day(TODAY, 0, { water: { ml: 500, goal_ml: 2000 } })
  const out = q.applyPending(d, [item('water', { container_id: 3, change: 1 }), item('water', { container_id: 3, change: -1 }),
    item('water', { container_id: 9, change: 1 })])
  assert.equal(out.water.ml, 500)
  assert.equal(q.applyPending(day(TODAY, 0, { water: { ml: 100, goal_ml: 2000 } }), [item('water', { container_id: 3, change: -1 })]).water.ml, 0)
  assert.equal(q.applyPending(day(TODAY, 0, { water: undefined }), [item('water', { container_id: 3, change: 1 })]).water, undefined)
  assert.equal(q.applyPending(d, [item('water', { container_id: 3, change: 1 })]).water.ml, 750)
})

test('applyPending sem catálogo: água de recipiente desconhecido não muda', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  const d = day(TODAY, 0, { water: { ml: 500, goal_ml: 2000 } })
  assert.equal(q.applyPending(d, [item('water', { container_id: 3, change: 1 })]).water.ml, 500)
})

test('applyPending marca a dose como feita em taken e skipped, ignora prn e dose que não bate', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  const dose = (s, t) => ({ medication_id: 'm', schedule_id: s, scheduled_for: t, done: false })
  const d = day(TODAY, 0, { doses: [dose('a', '08:00'), dose('b', '12:00'), dose('c', '18:00'), dose('d', '20:00')] })
  const out = q.applyPending(d, [
    item('meds', { medication_id: 'm', schedule_id: 'a', scheduled_for: '08:00', status: 'taken' }),
    item('meds', { medication_id: 'm', schedule_id: 'b', scheduled_for: '12:00', status: 'skipped' }),
    item('meds', { medication_id: 'm', status: 'prn_taken' }),
    item('meds', { medication_id: 'm', schedule_id: 'c', scheduled_for: '99:99', status: 'taken' })
  ])
  assert.deepEqual(out.doses.map((x) => x.done), [true, true, false, false])
})

test('applyPending aplica ciclo, humor e sintoma; sintoma não duplica', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  const cycle = { phase: 'follicular', cycleDay: 3, flow: null, isLate: false }
  const out = q.applyPending(day(TODAY, 0, { cycle, mood: null, symptoms: [{ id: 1, name: 'Dor' }] }), [
    item('cycle', { flow_level: 'medium' }),
    item('mood', { mood_value: 4 }),
    item('symptom', { symptom_id: 1, name: 'Dor' }),
    item('symptom', { symptom_id: 2, name: 'Cólica' })
  ])
  assert.equal(out.cycle.flow, 'medium')
  assert.equal(out.mood, 4)
  assert.deepEqual(out.symptoms, [{ id: 1, name: 'Dor' }, { id: 2, name: 'Cólica' }])
})

test('applyPending: ciclo ausente continua ausente; dia sem sintomas ganha a lista', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  const out = q.applyPending(day(TODAY, 0, { cycle: null }), [item('cycle', { flow_level: 'light' }), item('symptom', { symptom_id: 5, name: 'Enjoo' })])
  assert.equal(out.cycle, null)
  assert.deepEqual(out.symptoms, [{ id: 5, name: 'Enjoo' }])
})

test('applyPending aplica jejum só no dia de hoje', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  const start = item('fast_start', { fasting_type: '16:8', target_end_time: '2026-10-25T02:00:00.000Z' })
  const out = q.applyPending(day(TODAY, 0, { fasting: null }), [start])
  assert.deepEqual(out.fasting, { start_time: '2026-10-24T09:00:00.000Z', target_end_time: '2026-10-25T02:00:00.000Z', fasting_type: '16:8', status: 'active' })
  assert.equal(q.applyPending(day(TODAY, 0, { fasting: out.fasting }), [item('fast_end', {})]).fasting, null)
  const past = day('2026-10-20', 0, { fasting: null })
  assert.deepEqual(q.applyPending(past, [item('fast_start', { fasting_type: '16:8' }, '2026-10-20')]).fasting, null)
  assert.deepEqual(q.applyPending(past, [item('fast_end', {}, '2026-10-20')]).fasting, null)
})

test('applyPending ignora itens de outro dia, comida e saúde', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  const d = day(TODAY, 0, { mood: 2, water: { ml: 500, goal_ml: 2000 } })
  const before = JSON.stringify(d)
  const out = q.applyPending(d, [
    item('mood', { mood_value: 5 }, '2026-10-20'),
    item('food', { food_id: 1 }),
    item('health', { type: 'steps', value: 10 })
  ])
  assert.deepEqual(out, JSON.parse(before))
})

test('applyPending devolve um Day novo e não muda o recebido; a fila padrão é a do storage', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  const d = day(TODAY, 0, { mood: 2 })
  const snap = JSON.stringify(d)
  const out = q.applyPending(d, [item('mood', { mood_value: 5 })])
  assert.notEqual(out, d)
  assert.equal(JSON.stringify(d), snap)
  assert.equal(out.mood, 5)
  q.push('mood', { mood_value: 1 }, TODAY, NOW)
  assert.equal(q.applyPending(d).mood, 1)
})

test('dados corrompidos no storage viram o padrão seguro', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  for (const k of ['queue', 'catalog', 'days', 'sel']) Z().storage.setItem(k, '{x')
  assert.deepEqual(q.load(), [])
  assert.equal(q.loadCatalog(), null)
  assert.equal(q.loadDay(TODAY), null)
  assert.equal(q.selectedDate(NOW), TODAY)
})

// --- Histórico do cuidado bucal: ts, grupos, excluir/ajustar e reconciliação da fila ---
const T1 = '2026-10-24T08:00:00.000Z'
const T2 = '2026-10-24T08:00:30.000Z' // mesmo minuto, outro instante
const oralDay = (sessions, count = 0, last_at = null) => ({ ...day(TODAY, 0), oral: { count, last_at, sessions } })
const srv = (type, ts, id, duration = null) => ({ type, at: '10:00', duration, ts, id })
const setup = async (d) => { reset({ now: NOW }); const q = await load('utils/queue.js'); if (d) q.saveDay(d); return q }
const sess = (q) => q.loadDay(TODAY).oral.sessions
const kinds = (qq = queue()) => qq.map((e) => `${e.type}:${e.type === 'oral' ? e.data.kind : e.data.id}`)

test('oral: sessão local guarda ts igual ao completed_at do item da fila', async () => {
  const q = await setup(day(TODAY))
  q.addOral(120, T1, TODAY)
  q.addOralExtra('flossing', T1, TODAY)
  assert.deepEqual(sess(q).map((s) => s.ts), [T1, T1])
  assert.deepEqual(queue().map((e) => e.data.completed_at), [T1, T1])
  const out = q.applyPending(day(TODAY), queue())
  assert.deepEqual(out.oral.sessions.map((s) => s.ts), [T1, T1])
})

test('oral: addOral prende a duração em 1..3600 na sessão e na fila', async () => {
  const q = await setup(day(TODAY))
  q.addOral(9999, T1, TODAY); q.addOral(NaN, T2, TODAY)
  assert.deepEqual(sess(q).map((s) => s.duration), [3600, 1])
  assert.deepEqual(queue().map((e) => e.data.duration_seconds), [3600, 1])
})

test('oral: oralGroups junta complementos do mesmo instante à escovação e deixa os outros soltos', async () => {
  const q = await setup()
  const b = { type: 'brushing', ts: T1 }, f = { type: 'flossing', ts: T1 }, m = { type: 'mouthwash', ts: T2 }
  const rows = q.oralGroups([b, f, m])
  assert.deepEqual(rows.map((r) => [r.session, r.extras]), [[b, [f]], [m, []]])
})

test('oral: oralGroups deixa solto o complemento quando nenhuma ou mais de uma escovação tem o instante', async () => {
  const q = await setup()
  const f = { type: 'flossing', ts: T1 }
  assert.deepEqual(q.oralGroups([f]).map((r) => r.session), [f])
  const b1 = { type: 'brushing', ts: T1, id: 'a' }, b2 = { type: 'brushing', ts: T1, id: 'b' }
  const rows = q.oralGroups([b1, b2, f])
  assert.equal(rows.length, 3)
  assert.ok(rows.every((r) => r.extras.length === 0))
})

test('oral: excluir escovação mantém os complementos, que ficam soltos e não são adotados por outra escovação do mesmo minuto', async () => {
  const q = await setup(day(TODAY))
  q.addOral(100, T1, TODAY); q.addOral(90, T2, TODAY); q.addOralExtra('flossing', T1, TODAY)
  assert.ok(q.deleteOralSession(TODAY, sess(q)[0]))
  const rows = q.oralGroups(sess(q))
  assert.deepEqual(rows.map((r) => [r.session.type, r.extras.length]), [['brushing', 0], ['flossing', 0]])
  assert.deepEqual(kinds(), ['oral:brushing', 'oral:flossing'])
})

test('oral: excluir sessão ainda na fila tira só o item do mesmo kind e ajusta count/last_at', async () => {
  const q = await setup(day(TODAY))
  q.addOral(100, T1, TODAY); q.addOral(90, T2, TODAY); q.addOralExtra('flossing', T2, TODAY)
  assert.ok(q.deleteOralSession(TODAY, sess(q)[1]))
  assert.deepEqual(queue().map((e) => [e.data.kind, e.data.completed_at]), [['brushing', T1], ['flossing', T2]])
  const o = q.loadDay(TODAY).oral
  assert.equal(o.count, 1)
  assert.equal(o.last_at, sess(q)[0].at)
  q.deleteOralSession(TODAY, sess(q)[0])
  assert.equal(q.loadDay(TODAY).oral.count, 0)
  assert.equal(q.loadDay(TODAY).oral.last_at, null)
})

test('oral: excluir sessão do servidor enfileira oral_delete e descarta oral_edit pendente do mesmo id', async () => {
  const q = await setup(oralDay([srv('brushing', T1, 'S1', 100)], 1, '10:00'))
  q.setOralDuration(TODAY, sess(q)[0], 50)
  assert.deepEqual(kinds(), ['oral_edit:S1'])
  assert.ok(q.deleteOralSession(TODAY, srv('brushing', T1, 'S1', 50)))
  assert.deepEqual(queue().map((e) => [e.type, e.data]), [['oral_delete', { id: 'S1', kind: 'brushing', ts: T1, duration: 50 }]])
  assert.equal(q.loadDay(TODAY).oral.count, 0)
  assert.deepEqual(sess(q), [])
  const out = q.applyPending(oralDay([srv('brushing', T1, 'S1', 100)], 1, '10:00'))
  assert.deepEqual(out.oral.sessions, [])
})

test('oral: ajustar sessão na fila muda duration_seconds do item; do servidor enfileira um único oral_edit', async () => {
  const q = await setup(oralDay([srv('brushing', T2, 'S1', 100)], 1, '10:00'))
  q.addOral(100, T1, TODAY)
  const local = sess(q).find((s) => !s.id)
  assert.ok(q.setOralDuration(TODAY, local, 75))
  assert.equal(queue()[0].data.duration_seconds, 75)
  assert.equal(sess(q).find((s) => !s.id).duration, 75)
  assert.ok(q.setOralDuration(TODAY, sess(q).find((s) => s.id), 30))
  assert.deepEqual(kinds(), ['oral:brushing', 'oral_edit:S1'])
  assert.deepEqual(queue()[1].data, { id: 'S1', duration_seconds: 30 })
})

test('oral: ajustar prende a duração em 1..3600', async () => {
  const q = await setup(oralDay([srv('brushing', T1, 'S1', 100)], 1, '10:00'))
  q.setOralDuration(TODAY, sess(q)[0], 99999)
  assert.equal(queue()[0].data.duration_seconds, 3600)
  q.setOralDuration(TODAY, sess(q)[0], 0)
  assert.equal(queue()[0].data.duration_seconds, 1)
  assert.equal(queue().length, 1)
})

test('oral: sessão sem id nem item na fila não é editável (devolve false e não mexe em nada)', async () => {
  const old = { type: 'brushing', at: '10:00', duration: 100 }
  const q = await setup(oralDay([old], 1, '10:00'))
  assert.equal(q.setOralDuration(TODAY, old, 50), false)
  assert.equal(q.deleteOralSession(TODAY, old), false)
  assert.equal(q.setOralDuration(TODAY, { ...old, id: 'S', ext: true }, 50), false)
  assert.deepEqual(queue(), [])
  assert.equal(sess(q).length, 1)
})

test('applyPending: oral_edit troca a duração e oral_delete tira a sessão pelo id', async () => {
  await setup()
  const q = await load('utils/queue.js')
  const d = oralDay([srv('brushing', T1, 'S1', 100), srv('brushing', T2, 'S2', 80), srv('flossing', T2, 'S3')], 2, '10:05')
  const out = q.applyPending(d, [item('oral_edit', { id: 'S1', duration_seconds: 40 }), item('oral_delete', { id: 'S2' }), item('oral_edit', { id: 'nada', duration_seconds: 1 })])
  assert.deepEqual(out.oral.sessions.map((s) => [s.id, s.duration]), [['S1', 40], ['S3', null]])
  assert.equal(out.oral.count, 1)
  assert.equal(out.oral.last_at, '10:00')
})

test('oral: ligar→desligar complemento antes do sync não deixa item na fila', async () => {
  const q = await setup(day(TODAY))
  q.addOral(100, T1, TODAY)
  const b = sess(q)[0]
  q.setOralExtra(TODAY, b, 'flossing', true)
  assert.deepEqual(kinds(), ['oral:brushing', 'oral:flossing'])
  assert.ok(q.setOralExtra(TODAY, b, 'flossing', false))
  assert.deepEqual(kinds(), ['oral:brushing'])
  assert.equal(sess(q).length, 1)
  assert.equal(q.setOralExtra(TODAY, b, 'flossing', false), false)
})

test('oral: ligar duas vezes o mesmo complemento deixa um único item oral na fila', async () => {
  const q = await setup(day(TODAY))
  q.addOral(100, T1, TODAY)
  const b = sess(q)[0]
  q.setOralExtra(TODAY, b, 'mouthwash', true)
  q.setOralExtra(TODAY, b, 'mouthwash', true)
  assert.deepEqual(kinds(), ['oral:brushing', 'oral:mouthwash'])
  assert.equal(sess(q).length, 2)
  assert.equal(queue()[1].data.completed_at, T1)
})

test('oral: desligar→religar complemento do servidor desfaz o oral_delete e devolve a sessão com id ao cache', async () => {
  const q = await setup(oralDay([srv('brushing', T1, 'B', 100), srv('flossing', T1, 'F')], 1, '10:00'))
  const b = sess(q)[0]
  q.setOralExtra(TODAY, b, 'flossing', false)
  q.setOralExtra(TODAY, b, 'flossing', false) // de novo: nada muda
  assert.deepEqual(kinds(), ['oral_delete:F'])
  q.setOralExtra(TODAY, b, 'flossing', true)
  assert.deepEqual(queue(), [])
  const f = sess(q).find((s) => s.type === 'flossing')
  assert.equal(f.id, 'F')
  assert.equal(f.ts, T1)
})

test('oral: várias edições da mesma sessão deixam um único oral_edit com o último valor', async () => {
  const q = await setup(oralDay([srv('brushing', T1, 'S1', 100)], 1, '10:00'))
  for (const v of [10, 20, 30]) q.setOralDuration(TODAY, sess(q)[0], v)
  assert.deepEqual(queue().map((e) => [e.type, e.data]), [['oral_edit', { id: 'S1', duration_seconds: 30 }]])
})

test('oral: excluir depois de editar deixa só o oral_delete', async () => {
  const q = await setup(oralDay([srv('brushing', T1, 'S1', 100)], 1, '10:00'))
  q.setOralDuration(TODAY, sess(q)[0], 10)
  q.deleteOralSession(TODAY, srv('brushing', T1, 'S1', 10))
  q.deleteOralSession(TODAY, srv('brushing', T1, 'S1', 10))
  assert.deepEqual(kinds(), ['oral_delete:S1'])
})

test('oral: a fila nunca tem dois itens com a mesma identidade (date, kind, ts) ou o mesmo id', async () => {
  const q = await setup(oralDay([srv('brushing', T1, 'B', 100), srv('flossing', T1, 'F')], 1, '10:00'))
  q.addOral(60, T2, TODAY)
  const b = sess(q)[0], b2 = sess(q).find((s) => s.ts === T2)
  const kindsList = ['flossing', 'mouthwash', 'tongue_cleaning']
  let seed = 7
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n }
  for (let i = 0; i < 200; i++) {
    const br = rnd(2) ? b : b2, k = kindsList[rnd(3)]
    if (rnd(4) === 0) q.setOralDuration(TODAY, sess(q).find((s) => s.type === 'brushing' && s.ts === br.ts) || br, rnd(100) + 1)
    else q.setOralExtra(TODAY, br, k, !!rnd(2))
    const keys = queue().map((e) => (e.type === 'oral' ? `${e.date}|${e.data.kind}|${Date.parse(e.data.completed_at)}` : `${e.type === 'oral_edit' ? 'edit' : 'del'}|${e.data.id}`))
    assert.equal(new Set(keys).size, keys.length, keys.join(','))
    assert.ok(!queue().some((e) => e.type === 'oral_delete' && queue().some((o) => o.type === 'oral_edit' && o.data.id === e.data.id)))
  }
})

// POST chegou mas a resposta se perdeu: o item `oral` segue na fila e o dia do servidor já traz a sessão com id.
test('oral: item na fila cuja sessão já veio do servidor não aparece duas vezes e excluir/ajustar vão pelo id', async () => {
  const q = await setup(day(TODAY))
  q.addOral(100, T1, TODAY)
  const out = q.applyPending(oralDay([srv('brushing', T1, 'S1', 100)], 1, '10:00'))
  assert.deepEqual(out.oral.sessions.map((s) => s.id), ['S1'])
  assert.equal(out.oral.count, 1)
  q.saveDay(out)
  assert.ok(q.setOralDuration(TODAY, sess(q)[0], 40))
  assert.deepEqual(queue().map((e) => [e.type, e.data]), [['oral_edit', { id: 'S1', duration_seconds: 40 }]])
  q.addOralExtra('flossing', T1, TODAY)
  q.saveDay(q.applyPending(oralDay([srv('brushing', T1, 'S1', 40), srv('flossing', T1, 'S2')], 1, '10:00')))
  assert.ok(q.deleteOralSession(TODAY, sess(q)[1]))
  assert.deepEqual(kinds(), ['oral_edit:S1', 'oral_delete:S2'])
})

test('addWeight arredonda para 0,01 kg (0,1 lb vai e volta sem deslizar)', async () => {
  reset({ now: NOW })
  const q = await load('utils/queue.js')
  q.saveDay(day(TODAY))
  q.addWeight(70.034, TODAY)
  assert.equal(queue().at(-1).data.weight_kg, 70.03)
  assert.deepEqual(q.loadDay(TODAY).weight, { value: 70.03, date: TODAY, last: 70.03 })
})
