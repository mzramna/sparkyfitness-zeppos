import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reset, load } from './helpers.mjs'

reset()
const { dueDoses } = await load('app-side/doses.js')

const D = '2026-10-24' // sábado
const NEXT = '2026-10-25' // domingo
const med = (schedules, extra = {}) => ({ id: 'm', name: 'Med', dose_amount: 5, dose_unit: 'mg', is_active: true, schedules, ...extra })
const sch = (o) => ({ id: 's', schedule_type_id: 'daily', time_of_day: '08:00:00', ...o })
const days = (meds, e = [], day = D) => dueDoses(meds, e, day)
const count = (s, day = D) => days([med([s])], [], day).length
const localDay = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

test('daily: uma dose por horário do dia, ordenada, sem hora por último, com label e dose', () => {
  const r = days([med([sch({ id: 'a', time_of_day: null }), sch({ id: 'b', time_of_day: '09:30:00', dose_amount: 2 }), sch({ id: 'c' })])])
  assert.deepEqual(r.map((d) => d.schedule_id), ['c', 'b', 'a'])
  assert.equal(r[1].label, 'Med 09:30')
  assert.deepEqual([r[1].dose_amount, r[0].dose_amount, r[1].dose_unit], [2, 5, 'mg'])
  assert.equal(new Date(r[0].scheduled_for).getHours(), 8)
  assert.equal(r[2].label, 'Med')
})

test('um dia só: as doses são do dia pedido e nenhuma do dia seguinte', () => {
  const r = days([med([sch()])])
  assert.equal(r.length, 1)
  assert.equal(localDay(r[0].scheduled_for), D)
  const tomorrow = days([med([sch()])], [], NEXT)
  assert.equal(localDay(tomorrow[0].scheduled_for), NEXT)
})

test('weekly e specific_days usam o dia da semana do dia pedido', () => {
  assert.equal(count(sch({ schedule_type_id: 'weekly', days_of_week: [6] })), 1) // sábado
  assert.equal(count(sch({ schedule_type_id: 'specific_days', days_of_week: [6] })), 1)
  assert.equal(count(sch({ schedule_type_id: 'weekly', days_of_week: [0] })), 0) // domingo não é hoje
  assert.equal(count(sch({ schedule_type_id: 'weekly', days_of_week: [0] }), NEXT), 1)
  assert.equal(count(sch({ schedule_type_id: 'weekly', days_of_week: [] })), 0)
  assert.equal(count(sch({ schedule_type_id: 'weekly' })), 0)
})

test('every_n_days ancora no start_date', () => {
  const n = (start, interval) => count(sch({ schedule_type_id: 'every_n_days', interval_days: interval, start_date: start }))
  assert.equal(n('2026-10-22', 2), 1) // dois dias depois do início, a cada 2
  assert.equal(n('2026-10-23', 2), 0)
  assert.equal(n('2026-10-25', 1), 0) // antes do início
  assert.equal(n('2026-10-24', 0), 0)
  assert.equal(n(null, 1), 1)
})

test('monthly inclui o último dia de mês curto quando o dia configurado não existe', () => {
  const n = (dom, day = D) => count(sch({ schedule_type_id: 'monthly', day_of_month: dom }), day)
  assert.equal(n(24), 1)
  assert.equal(n(25), 0)
  assert.equal(n(10), 0)
  assert.equal(n(null), 0)
  assert.equal(n(31, '2026-04-30'), 1) // 30/abr é o último dia de abril
  assert.equal(n(31, '2026-04-29'), 0)
  assert.equal(n(31, '2026-02-28'), 1) // fevereiro sem 29
})

test('cyclic: 2 dias on, 2 off', () => {
  const n = (start, on = 2, off = 2) => count(sch({ schedule_type_id: 'cyclic', cycle_on_days: on, cycle_off_days: off, start_date: start }))
  assert.equal(n('2026-10-24'), 1) // posição 0: on
  assert.equal(n('2026-10-23'), 1) // posição 1: on
  assert.equal(n('2026-10-22'), 0) // posição 2: off
  assert.equal(n('2026-10-26'), 0) // antes do início
  assert.equal(n('2026-10-24', 0), 0)
})

test('taper conta como diário; prn, inativos, desconhecidos e datas fora do período não', () => {
  assert.equal(count(sch({ schedule_type_id: 'taper' })), 1)
  assert.equal(count(sch({ schedule_type_id: 'prn' })), 0)
  assert.equal(count(sch({ schedule_type_id: 'zzz' })), 0)
  assert.equal(days([med([sch()], { is_active: false })]).length, 0)
  assert.equal(count(sch({ active: false })), 0)
  assert.equal(count(sch({ start_date: '2026-10-25' })), 0)
  assert.equal(count(sch({ start_date: D })), 1)
  assert.equal(count(sch({ end_date: '2026-10-23' })), 0)
  assert.equal(count(sch({ end_date: D })), 1)
  assert.equal(count(sch({ created_at: '2026-10-25T09:00:00' })), 0) // criado depois do dia: não existe nele
  assert.equal(count(sch({ created_at: '2026-10-23T09:00:00' })), 1)
  assert.equal(count(sch({ created_at: '2026-10-25T09:00:00', start_date: D })), 1) // com start_date, created_at não conta
})

test('campos ausentes: dose e unidade viram null; sem registros; sem hora ordena estável; cyclic sem folga', () => {
  const m = med([sch({ id: 'a', time_of_day: null, dose_amount: null }), sch({ id: 'b', time_of_day: null }),
    sch({ id: 'c', schedule_type_id: 'cyclic', cycle_on_days: 1 })], { dose_amount: undefined, dose_unit: undefined })
  assert.deepEqual(dueDoses([m], null, D).map((d) => [d.schedule_id, d.dose_amount, d.dose_unit, d.done]),
    [['c', null, null, false], ['a', null, null, false], ['b', null, null, false]])
})

test('sem medicamentos ou sem agenda, não há doses', () => {
  assert.deepEqual(dueDoses(null, [], D), [])
  assert.deepEqual(days([{ id: 'x', name: 'x' }]), [])
})

test('done vem de taken/skipped do mesmo schedule no dia; snoozed e prn não contam', () => {
  const m = [med([sch({ id: 's1' }), sch({ id: 's2', time_of_day: '20:00:00' })])]
  const e = (o) => ({ medication_id: 'm', entry_date: D, status: 'taken', ...o })
  assert.deepEqual(days(m, [e({ schedule_id: 's1' })]).map((d) => d.done), [true, false])
  assert.equal(days(m, [e({ schedule_id: 's1', status: 'skipped', entry_date: `${D}T00:00:00.000Z` })])[0].done, true)
  assert.equal(days(m, [e({ schedule_id: 's1', status: 'snoozed' })])[0].done, false)
  assert.equal(days(m, [e({ schedule_id: 's1', status: 'prn_taken' })])[0].done, false)
  assert.equal(days(m, [e({ schedule_id: 's1', entry_date: NEXT })])[0].done, false) // registro de outro dia não vale
  assert.deepEqual(days(m, [e({})]).map((d) => d.done), [true, true]) // sem schedule_id vale para o remédio no dia
  assert.equal(days(m, [{ medication_id: 'm', schedule_id: 's1', status: 'taken' }])[0].done, true) // sem entry_date
})
