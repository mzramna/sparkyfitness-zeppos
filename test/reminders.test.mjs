import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reset, load } from './helpers.mjs'

const NOW = new Date(2026, 9, 24, 10, 0)
const at = (h, d = 24) => new Date(2026, 9, d, h).toISOString()
const dose = (o) => ({ medication_id: 'm', schedule_id: 's', scheduled_for: at(12), label: 'Med 12:00', dose_amount: 5, dose_unit: 'mg', done: false, ...o })

test('pickReminders: só futuras e não feitas', async () => {
  reset()
  const { pickReminders } = await load('utils/reminders.js')
  const r = pickReminders([dose({ schedule_id: 'past', scheduled_for: at(8) }), dose({ schedule_id: 'done', done: true }),
    dose({ schedule_id: 'now', scheduled_for: at(10) }), dose({ schedule_id: 'ok' }), dose({ schedule_id: 'tmrw', scheduled_for: at(8, 25) })], NOW)
  assert.deepEqual(r.map((d) => d.schedule_id), ['ok', 'tmrw'])
  assert.deepEqual(pickReminders(undefined, NOW), [])
})

test('scheduleReminders cancela os antigos, cria alarmes com param e guarda ids', async () => {
  const Z = reset()
  Z.storage.setItem('alarms', JSON.stringify([101, 102]))
  Z.alarm._map.set(101, {}); Z.alarm._map.set(102, {})
  const { scheduleReminders } = await load('utils/reminders.js')
  const d = dose()
  const ids = scheduleReminders([d, dose({ done: true })], NOW)
  assert.equal(ids.length, 1)
  assert.equal(Z.alarm._map.has(101) || Z.alarm._map.has(102), false)
  const a = Z.alarm._map.get(ids[0])
  assert.deepEqual([a.url, a.store, a.time], ['app-service/med_reminder', true, Math.floor(new Date(d.scheduled_for).getTime() / 1000)])
  assert.deepEqual(JSON.parse(a.param), d)
  assert.deepEqual(JSON.parse(Z.storage.getItem('alarms')), ids)
})

test('scheduleReminders cancela fantasmas do sistema mesmo com o storage vazio', async () => {
  const Z = reset()
  Z.alarm._map.set(201, {}); Z.alarm._map.set(202, {})
  const { scheduleReminders } = await load('utils/reminders.js')
  const ids = scheduleReminders([dose()], NOW)
  assert.deepEqual([...Z.alarm._map.keys()], ids)
})

test('scheduleReminders: com getAllAlarms não cancela id guardado que não está mais vivo (já disparou)', async () => {
  const Z = reset()
  Z.storage.setItem('alarms', JSON.stringify([401]))
  const canceled = []
  const cancel = Z.alarm.cancel
  Z.alarm.cancel = (id) => { canceled.push(id); return cancel(id) }
  Z.alarm._map.set(402, {})
  const { scheduleReminders } = await load('utils/reminders.js')
  scheduleReminders([], NOW)
  assert.deepEqual(canceled, [402])
})

test('scheduleReminders: sem getAllAlarms usa os ids guardados; teto de MAX_ALARMS nos mais próximos', async () => {
  const Z = reset()
  Z.alarm.getAll = () => { throw new Error('indisponível') }
  Z.storage.setItem('alarms', JSON.stringify([301]))
  Z.alarm._map.set(301, {})
  const { scheduleReminders, MAX_ALARMS } = await load('utils/reminders.js')
  const muitas = Array.from({ length: MAX_ALARMS + 5 }, (_, i) => dose({ schedule_id: `s${i}`, scheduled_for: new Date(2026, 9, 25, 0, MAX_ALARMS + 5 - i).toISOString() }))
  const ids = scheduleReminders(muitas, NOW)
  assert.equal(ids.length, MAX_ALARMS)
  assert.equal(Z.alarm._map.has(301), false)
  const tempos = ids.map((id) => Z.alarm._map.get(id).time)
  assert.deepEqual(tempos, [...tempos].sort((a, b) => a - b))
  assert.equal(JSON.parse(Z.alarm._map.get(ids[0]).param).schedule_id, `s${MAX_ALARMS + 4}`)
})

test('storage corrompido e alarme que falha (id 0) são tolerados', async () => {
  const Z = reset()
  Z.storage.setItem('alarms', '{ruim')
  Z.alarm.set = () => 0
  const { scheduleReminders } = await load('utils/reminders.js')
  assert.deepEqual(scheduleReminders([dose()], NOW), [])
  assert.equal(Z.storage.getItem('alarms'), '[]')
})

test('serviço: disparo notifica com ações; ação enfileira taken/skipped', async () => {
  const Z = reset()
  await load('app-service/med_reminder.js')
  const d = dose()
  Z.service.onInit(JSON.stringify(d))
  const n = Z.notified[0]
  assert.deepEqual([n.title, n.content, n.actions.map((a) => a.text)], ['Med 12:00', '5 mg', ['taken', 'skip', 'snooze']])
  assert.equal(Z.calls.at(-1)[0], 'exit')
  for (const [i, status] of [[0, 'taken'], [1, 'skipped']]) {
    Z.service.onInit(n.actions[i].param)
    const q = JSON.parse(Z.storage.getItem('queue'))
    assert.deepEqual(q.at(-1).data, { medication_id: 'm', schedule_id: 's', scheduled_for: d.scheduled_for, status, dose_amount: 5, dose_unit: 'mg' })
    assert.equal(q.at(-1).type, 'meds')
  }
})

test('serviço: param inválido não quebra e sai', async () => {
  const Z = reset()
  await load('app-service/med_reminder.js')
  Z.service.onInit('{x')
  Z.service.onInit(JSON.stringify({ label: 'Sem dose' })) // sem dose_amount: content amigável
  assert.equal(Z.notified[0].content, 'list.dose')
  assert.equal(Z.calls.filter((c) => c[0] === 'exit').length, 2)
})

// Mesmo motivo do teste de cobertura em api.test.mjs: o relatório lê só a última instância carregada.
test('cobertura: reminders percorre os ramos numa instância', async () => {
  const Z = reset()
  const { pickReminders, scheduleReminders } = await load('utils/reminders.js')
  assert.deepEqual(pickReminders(undefined), []) // now padrão
  Z.storage._map.clear()
  assert.equal(scheduleReminders([dose()], NOW).length, 1) // sem cache salvo: getItem devolve o padrão vazio
  Z.storage.setItem('alarms', 'null')
  const futureDose = dose({ scheduled_for: new Date(Date.now() + 3600000).toISOString() })
  assert.equal(scheduleReminders([futureDose]).length, 1) // cache 'null' vira [] e testa now padrão futuro
  Z.alarm.set = () => 0
  assert.deepEqual(scheduleReminders([dose({ schedule_id: 'x' })], NOW), [])
})

test('cobertura: med_reminder percorre os ramos numa instância', async () => {
  const Z = reset()
  await load('app-service/med_reminder.js')
  const d = dose()
  // O cache agora é por dia: a dose pertence a 2026-10-24 (scheduled_for da fixture).
  const dayKey = { '2026-10-24': { date: '2026-10-24', doses: [d] } }
  Z.storage.setItem('days', JSON.stringify(dayKey))
  Z.service.onInit(JSON.stringify(d))
  Z.service.onInit(Z.notified[0].actions[0].param) // Tomei atualiza done no cache do dia da dose
  assert.equal(JSON.parse(Z.storage.getItem('days'))['2026-10-24'].doses[0].done, true)
  Z.service.onInit(Z.notified[0].actions[1].param) // Pular
  Z.service.onInit('{x')
  Z.service.onInit(JSON.stringify({ dose_unit: 'mg' })) // sem label, com unidade
  Z.service.onInit(JSON.stringify({})) // sem dose nem label: fallback para títulos padrão
  assert.equal(Z.storage.getItem('queue').length > 0, true)
  assert.equal(Z.calls.filter((c) => c[0] === 'exit').length, 6)
})

test('serviço: dose já feita no cache do dia não notifica; sem cache continua notificando', async () => {
  const Z = reset()
  await load('app-service/med_reminder.js')
  const d = dose()
  Z.service.onInit(JSON.stringify(d))
  assert.equal(Z.notified.length, 1)
  Z.storage.setItem('days', JSON.stringify({ '2026-10-24': { date: '2026-10-24', doses: [{ ...d, done: true }] } }))
  Z.service.onInit(JSON.stringify(d))
  assert.equal(Z.notified.length, 1)
  assert.equal(Z.calls.at(-1)[0], 'exit')
  Z.storage.setItem('days', JSON.stringify({ '2026-10-24': { date: '2026-10-24', doses: [{ ...d, done: false }] } }))
  Z.service.onInit(JSON.stringify(d))
  assert.equal(Z.notified.length, 2)
})

test('snoozeReminder cria alarme novo; o sync o mantém com a dose pendente e cancela quando ela vem feita', async () => {
  const Z = reset()
  Z.storage.setItem('alarms', JSON.stringify([7]))
  Z.alarm._map.set(7, {})
  const { snoozeReminder, scheduleReminders, SNOOZE_MINUTES } = await load('utils/reminders.js')
  const d = dose()
  assert.equal(SNOOZE_MINUTES, 10)
  // A dose das 12:00 tocou e foi adiada às 12:01.
  const t1 = new Date(2026, 9, 24, 12, 1)
  const id = snoozeReminder(d, 10, t1)
  const a = Z.alarm._map.get(id)
  assert.deepEqual([a.url, a.store, a.time], ['app-service/med_reminder', true, Math.floor(t1.getTime() / 1000) + 600])
  assert.deepEqual(JSON.parse(a.param), d)
  assert.deepEqual(JSON.parse(Z.storage.getItem('alarms')), [7, id]) // id antigo preservado
  // Sync às 12:05: a dose já passou e não ganha alarme novo, então o adiado fica.
  const t2 = new Date(2026, 9, 24, 12, 5)
  assert.deepEqual(scheduleReminders([d], t2), [])
  assert.equal(Z.alarm._map.has(id), true)
  assert.equal(Z.alarm._map.has(7), false)
  assert.deepEqual(JSON.parse(Z.storage.getItem('alarms')), [id])
  // A dose veio feita do servidor: o adiado sai.
  scheduleReminders([{ ...d, done: true }], t2)
  assert.equal(Z.alarm._map.has(id), false)
  assert.equal(Z.storage.getItem('snoozes'), '[]')
  // Adiado vencido (já disparou) também sai; storage de adiados corrompido é tolerado.
  const id2 = snoozeReminder(d, 10, t1)
  scheduleReminders([d], new Date(t1.getTime() + 11 * 60000))
  assert.equal(Z.alarm._map.has(id2), false)
  Z.storage.setItem('snoozes', '{"x":1}')
  assert.equal(scheduleReminders([d], NOW).length, 1)
})

test('snoozeReminder ignora dose feita, dose ausente e alarme que falha', async () => {
  const Z = reset()
  const { snoozeReminder } = await load('utils/reminders.js')
  assert.equal(snoozeReminder(dose({ done: true }), 10, NOW), 0)
  assert.equal(snoozeReminder(null, 10, NOW), 0)
  Z.storage.setItem('alarms', '{ruim')
  const id = snoozeReminder(dose(), 10, NOW)
  assert.deepEqual(JSON.parse(Z.storage.getItem('alarms')), [id]) // cache corrompido vira lista nova
  Z.alarm.set = () => 0
  assert.equal(snoozeReminder(dose(), 10, NOW), 0)
})

test('adiamento usa o tempo salvo pelo app do celular e o padrão continua 10', async () => {
  const Z = reset()
  const { snoozeReminder, configuredSnoozeMinutes } = await load('utils/reminders.js')
  assert.equal(configuredSnoozeMinutes(), 10) // sem config: comportamento do PR #8
  const d = dose()

  Z.storage.setItem('config', JSON.stringify({ server: 'https://sf.test', snoozeMinutes: 5 }))
  assert.equal(configuredSnoozeMinutes(), 5)
  assert.equal(Z.alarm._map.get(snoozeReminder(d, undefined, NOW)).time, Math.floor(NOW.getTime() / 1000) + 300)

  Z.storage.setItem('config', JSON.stringify({ snoozeMinutes: 30 }))
  assert.equal(configuredSnoozeMinutes(), 30)
  assert.equal(Z.alarm._map.get(snoozeReminder(d, undefined, NOW)).time, Math.floor(NOW.getTime() / 1000) + 1800)

  // Parâmetro explícito continua vencendo a configuração.
  assert.equal(Z.alarm._map.get(snoozeReminder(d, 7, NOW)).time, Math.floor(NOW.getTime() / 1000) + 420)
  assert.equal(JSON.parse(Z.storage.getItem('alarms')).length, 3)
})

test('configuredSnoozeMinutes: valor ausente, fora de 1..60 ou corrompido cai em 10', async () => {
  const Z = reset()
  const { configuredSnoozeMinutes } = await load('utils/reminders.js')
  for (const cfg of ['{ruim', 'null', '"5"', '{}', JSON.stringify({ snoozeMinutes: 0 }),
    JSON.stringify({ snoozeMinutes: -1 }), JSON.stringify({ snoozeMinutes: 999 }), JSON.stringify({ snoozeMinutes: 'abc' })]) {
    Z.storage.setItem('config', cfg)
    assert.equal(configuredSnoozeMinutes(), 10, cfg)
  }
  // Extremos aceitos e arredondamento de valor fracionário.
  Z.storage.setItem('config', JSON.stringify({ snoozeMinutes: 1 }))
  assert.equal(configuredSnoozeMinutes(), 1)
  Z.storage.setItem('config', JSON.stringify({ snoozeMinutes: 60 }))
  assert.equal(configuredSnoozeMinutes(), 60)
  Z.storage.setItem('config', JSON.stringify({ snoozeMinutes: '20' }))
  assert.equal(configuredSnoozeMinutes(), 20)
})

test('serviço: ação Adiar cria alarme, não enfileira e não marca a dose', async () => {
  const Z = reset()
  await load('app-service/med_reminder.js')
  const d = dose()
  Z.service.onInit(JSON.stringify(d))
  const snooze = Z.notified[0].actions[2]
  assert.equal(snooze.text, 'snooze')
  Z.service.onInit(snooze.param)
  const a = [...Z.alarm._map.values()][0]
  assert.equal(a.url, 'app-service/med_reminder')
  assert.deepEqual(JSON.parse(a.param), d)
  assert.equal(Z.storage.getItem('queue'), undefined) // nada vai para o servidor
  assert.equal(JSON.parse(Z.storage.getItem('alarms')).length, 1)
  assert.equal(Z.calls.filter((c) => c[0] === 'exit').length, 2)
})

test('serviço: Adiar não reagenda dose já respondida nem cache sem doses', async () => {
  const Z = reset()
  await load('app-service/med_reminder.js')
  const d = dose()
  const days = (v) => JSON.stringify({ '2026-10-24': v })
  Z.storage.setItem('days', days({ date: '2026-10-24', doses: [{ ...d, done: true }] }))
  Z.service.onInit(JSON.stringify({ dose: d, status: 'snooze' }))
  assert.equal(Z.alarm._map.size, 0)
  Z.storage.setItem('days', days({ date: '2026-10-24' })) // dia sem `doses`
  Z.service.onInit(JSON.stringify({ dose: d, status: 'snooze' }))
  assert.equal(Z.alarm._map.size, 1)
})

// Última carga de app-service/med_reminder.js: a cobertura lê esta instância, então cobre
// notificar, adiar (dia livre e dose já feita), tomar, pular e param inválido numa só página.
test('cobertura: med_reminder notifica, adia, toma, pula e ignora param inválido', async () => {
  const Z = reset()
  await load('app-service/med_reminder.js')
  const d = dose()
  Z.service.onInit(JSON.stringify(d)) // disparo: notifica com as três ações
  Z.service.onInit(Z.notified[0].actions[2].param) // adiar sem dia em cache: reagenda
  assert.equal(Z.alarm._map.size, 1)
  Z.storage.setItem('days', JSON.stringify({ '2026-10-24': { date: '2026-10-24', doses: [{ ...d, done: true }] } }))
  Z.service.onInit(JSON.stringify({ dose: { ...d, scheduled_for: at(13) }, status: 'snooze' })) // outra dose: adia
  const antes = Z.alarm._map.size
  Z.service.onInit(JSON.stringify({ dose: d, status: 'snooze' })) // dose feita: não adia
  assert.equal(Z.alarm._map.size, antes)
  Z.service.onInit(Z.notified[0].actions[0].param) // tomar
  Z.service.onInit(Z.notified[0].actions[1].param) // pular
  Z.service.onInit('{x') // param inválido
  Z.service.onInit(JSON.stringify({ dose_unit: 'mg' })) // sem label e com unidade
  Z.service.onInit(JSON.stringify({})) // sem dose nem label: títulos padrão
  assert.equal(Z.notified.at(-1).title, 'dash.meds')
  assert.equal(Z.notified.at(-1).content, 'list.dose')
  assert.equal(Z.calls.filter((c) => c[0] === 'exit').length, 9)
  assert.equal(JSON.parse(Z.storage.getItem('queue')).length, 2)
})

// ---- janela offline (plano offline-reminder-window) ----

const medCat = (o = {}) => ({ medications: [{ id: 'm', name: 'Med', dose_amount: 5, dose_unit: 'mg', is_active: true,
  schedules: [{ id: 's', schedule_type_id: 'daily', time_of_day: '12:00:00' }], ...o }] })
const withCat = (Z, cat = medCat()) => Z.storage.setItem('catalog', JSON.stringify(cat))

test('localDoses: 7 dias pelo catálogo; feito no servidor, no cache do dia ou na fila não volta', async () => {
  const Z = reset()
  const { localDoses } = await load('utils/reminders.js')
  assert.equal(localDoses(NOW), null) // sem catálogo: só a lista do servidor
  withCat(Z)
  const all = localDoses(NOW)
  assert.deepEqual(all.map((d) => d.scheduled_for), [at(12), at(12, 25), at(12, 26), at(12, 27), at(12, 28), at(12, 29), at(12, 30)])
  assert.equal(localDoses(NOW, 1).length, 1)
  Z.storage.setItem('days', JSON.stringify({ '2026-10-24': { date: '2026-10-24', doses: [{ ...dose(), done: true }] } }))
  assert.equal(localDoses(NOW).length, 6)
  Z.storage.setItem('queue', JSON.stringify([{ id: 'q1', type: 'meds', date: '2026-10-25', data: { ...all[1], status: 'skipped' } }]))
  assert.equal(localDoses(NOW).length, 5)
  Z.storage.setItem('queue', '[]')
  Z.storage.setItem('serverDoses', JSON.stringify([{ ...all[2], done: true }]))
  assert.equal(localDoses(NOW).length, 5)
  // Storage corrompido e catálogo sem horários são tolerados.
  Z.storage.setItem('days', '{ruim')
  Z.storage.setItem('serverDoses', '{ruim')
  assert.equal(localDoses(NOW).length, 7)
  withCat(Z, { medications: [{ id: 'x' }] })
  assert.equal(localDoses(NOW), null)
  withCat(Z, { medications: [{ id: 'm', name: 'M', schedules: [{ id: 's', schedule_type_id: 'daily', time_of_day: 5 }] }] })
  assert.equal(localDoses(NOW), null) // horário inválido não derruba o sync
  Z.storage.setItem('catalog', '{ruim')
  assert.equal(localDoses(NOW), null)
})

test('scheduleReminders: sem sync, agenda a janela do catálogo e respeita o done do servidor', async () => {
  const Z = reset()
  withCat(Z)
  const { scheduleReminders } = await load('utils/reminders.js')
  assert.equal(scheduleReminders([], NOW).length, 7)
  const plan = JSON.parse(Z.storage.getItem('plan'))
  assert.equal(plan.length, 7)
  assert.ok(plan.every((p) => p.id && p.key.startsWith('m|s|')))
  assert.equal(scheduleReminders([{ ...dose(), done: true }], NOW).length, 6)
  assert.equal(JSON.parse(Z.storage.getItem('serverDoses')).length, 1)
  assert.equal(JSON.parse(Z.storage.getItem('alarms')).length, 6)
})

test('topUpReminders: completa o que falta, com teto, sem duplicar e sem ressuscitar alarme já disparado', async () => {
  const Z = reset()
  withCat(Z)
  const { topUpReminders } = await load('utils/reminders.js')
  assert.equal(topUpReminders(NOW, 2), 2)
  assert.equal(topUpReminders(NOW, 2), 0) // guarda de 6 h
  assert.equal(topUpReminders(NOW, 2, { force: true }), 2)
  assert.equal(topUpReminders(NOW, 30, { force: true }), 3)
  assert.equal(Z.alarm._map.size, 7)
  const id = [...Z.alarm._map.keys()][0]
  Z.alarm.cancel(id)
  Z.storage.setItem('alarms', JSON.stringify([...Z.alarm._map.keys()]))
  assert.equal(topUpReminders(NOW, 1, { force: true }), 1) // o id morto sai do plano
  assert.equal(Z.alarm._map.size, 7)
  Z.alarm.getAll = () => { throw new Error('indisponível') }
  assert.equal(topUpReminders(NOW, 30, { force: true }), 0) // sem getAllAlarms confia no plano
})

test('topUpReminders: dose adiada não ganha alarme novo; storage antigo migra só quando permitido', async () => {
  let Z = reset()
  withCat(Z)
  let { topUpReminders, localDoses } = await load('utils/reminders.js')
  const first = localDoses(NOW)[0]
  Z.storage.setItem('snoozes', JSON.stringify([{ id: 50, time: NOW.getTime() / 1000 + 600, dose: first }]))
  Z.alarm._map.set(50, {})
  assert.equal(topUpReminders(NOW, 30, { force: true }), 6)

  Z = reset()
  withCat(Z)
  Z.storage.setItem('alarms', JSON.stringify([99]))
  Z.alarm._map.set(99, {})
  ;({ topUpReminders } = await load('utils/reminders.js'))
  assert.equal(topUpReminders(NOW, 2, { force: true, migrate: false }), 0)
  assert.equal(Z.alarm._map.has(99), true)
  assert.equal(topUpReminders(NOW, 2, { force: true }), 7) // scheduleReminders da migração
  assert.equal(Z.alarm._map.has(99), false)
  // plano e ids válidos: nada a migrar; plano corrompido vira lista vazia
  Z.storage.setItem('plan', '{ruim')
  Z.storage.setItem('alarms', '{ruim')
  assert.equal(topUpReminders(NOW, 1, { force: true }), 1)
})

test('serviço: o disparo completa a janela pelo catálogo, sem sync', async () => {
  const Z = reset({ now: new Date(2026, 9, 24, 12, 1) })
  withCat(Z)
  await load('app-service/med_reminder.js')
  Z.service.onInit(JSON.stringify(dose())) // 12:00 já passou: agenda as próximas
  assert.equal(Z.notified.length, 1)
  assert.equal(Z.alarm._map.size, 6)
  assert.ok([...Z.alarm._map.values()].every((a) => a.url === 'app-service/med_reminder'))
})

test('snoozeReminder no teto de MAX_ALARMS cancela o adiado mais antigo', async () => {
  const Z = reset()
  const { snoozeReminder, MAX_ALARMS } = await load('utils/reminders.js')
  const d = dose()
  const ids = []
  for (let i = 0; i < MAX_ALARMS; i++) ids.push(snoozeReminder(d, 10, new Date(NOW.getTime() + i * 1000)))
  assert.equal(JSON.parse(Z.storage.getItem('alarms')).length, MAX_ALARMS)
  const novo = snoozeReminder(d, 10, new Date(NOW.getTime() + 99000))
  assert.ok(novo)
  assert.equal(Z.alarm._map.has(ids[0]), false)
  assert.equal(Z.alarm._map.has(ids[1]), true)
  const alarms = JSON.parse(Z.storage.getItem('alarms'))
  assert.equal(alarms.length, MAX_ALARMS)
  assert.equal(alarms.at(-1), novo)
  assert.equal(JSON.parse(Z.storage.getItem('snoozes')).length, MAX_ALARMS)
})

test('snoozeReminder no teto sem adiados não cancela nada', async () => {
  const Z = reset()
  const { snoozeReminder, MAX_ALARMS } = await load('utils/reminders.js')
  const ids = Array.from({ length: MAX_ALARMS }, (_, i) => 500 + i)
  ids.forEach((i) => Z.alarm._map.set(i, {}))
  Z.storage.setItem('alarms', JSON.stringify(ids))
  const id = snoozeReminder(dose(), 10, NOW)
  assert.ok(id)
  assert.equal(ids.every((i) => Z.alarm._map.has(i)), true)
})

test('snoozeReminder no teto ignora adiado vencido (id reaproveitado) e cede o pendente', async () => {
  const Z = reset()
  const canceled = []
  const cancel = Z.alarm.cancel
  Z.alarm.cancel = (id) => { canceled.push(id); return cancel(id) }
  const { snoozeReminder, MAX_ALARMS } = await load('utils/reminders.js')
  const t = Math.floor(NOW.getTime() / 1000)
  // 7: adiado que já disparou; o sistema reaproveitou o id para o alarme de outra dose, vivo.
  const vivos = [7, 8, ...Array.from({ length: MAX_ALARMS - 2 }, (_, i) => 100 + i)]
  vivos.forEach((i) => Z.alarm._map.set(i, {}))
  Z.storage.setItem('alarms', JSON.stringify(vivos))
  Z.storage.setItem('snoozes', JSON.stringify([{ id: 7, time: t - 60, dose: dose() }, null, { id: 8, time: t + 300, dose: dose() }]))
  const id = snoozeReminder(dose(), 10, NOW)
  assert.ok(id)
  assert.deepEqual(canceled, [8])
  assert.equal(Z.alarm._map.has(7), true)
  assert.deepEqual(JSON.parse(Z.storage.getItem('snoozes')).map((s) => s.id), [id])
})

test('snoozeReminder tolera item null em snoozes abaixo do teto', async () => {
  const Z = reset()
  Z.storage.setItem('snoozes', JSON.stringify([null]))
  const { snoozeReminder } = await load('utils/reminders.js')
  assert.ok(snoozeReminder(dose(), 10, NOW))
})
