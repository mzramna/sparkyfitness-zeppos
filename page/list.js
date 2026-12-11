import * as hmUI from '@zos/ui'
import { push as navigate, replace } from '@zos/router'
import { showToast } from '@zos/interaction'
import { getText as t } from '@zos/i18n'
import { BasePage } from '@zeppos/zml/base-page'
import { loadDay, loadCatalog, push, addWater, addWeight, markDone, selectedDate, dayRelation } from '../utils/queue'
import { doseText, dayLabel } from '../utils/time'
import { fmt, num } from '../utils/i18n'
import { waterText, weightShown, toDisplayWeight, fromDisplayWeight } from '../utils/units'
import { readParams } from '../utils/params'
import { theme, datePill } from '../utils/theme'
const go = (key, extra) => () => navigate({ url: 'page/list', params: JSON.stringify({ key, ...extra }) })
const dose = (d) => (d.dose_amount ? `${d.dose_amount}${d.dose_unit || ''}` : '')

const round1 = (n) => Math.round(n * 10) / 10
// `d` = Day do dia operado, lido uma vez por ação (storage é IPC lento no relógio).
// Peso guardado (kg); null quando ainda não há check-in (não inventar um valor).
const storedKg = (d) => {
  const w = d?.weight
  const n = Number(w && (w.last != null ? w.last : w.value))
  return Number.isFinite(n) && n > 0 ? n : null
}
// O editor trabalha na unidade exibida (draft e passos); só ao salvar volta para kg.
const lastWeight = (p, d) => {
  const draft = Number(p && p.params && p.params.draft)
  if (Number.isFinite(draft) && draft > 0) return round1(draft)
  const kg = storedKg(d)
  return kg == null ? null : toDisplayWeight(kg, d.units?.weight)
}
// Só ponto de partida ao ajustar; salvar sem ajuste continua bloqueado abaixo.
const WEIGHT_SEED = 70
const weightNext = (p, delta) => {
  const d = loadDay(p.sel)
  return round1((lastWeight(p, d) ?? toDisplayWeight(WEIGHT_SEED, d?.units?.weight)) + delta)
}
// Valor exibido igual ao do peso guardado: grava o kg guardado, sem passar pela conversão (70 kg não vira 69,99).
const weightToSave = (d, w) => {
  const kg = storedKg(d), u = d?.units?.weight
  return kg != null && w === toDisplayWeight(kg, u) ? kg : fromDisplayWeight(w, u)
}

// rows(D, C, p): D = Day do dia selecionado, C = catálogo, p.sel = data selecionada (todo registro vai para ela).
// pick devolve o tamanho da fila quando registra algo; leaf: tela que volta a abrir depois do registro.
const SCREENS = {
  water: { icon: 'icons/water.png', head: (p) => { const d = loadDay(p.sel); const w = d?.water; return w ? waterText(w.ml, w.goal_ml, d.units?.water, t, ' / ') : '' },
    rows: (D, C, p) => C.containers.flatMap((c) => [1, -1].map((ch) => (
      { text: `${ch > 0 ? '+' : '−'} ${c.name} ${c.volume}${c.unit}`, pick: () => addWater(c, ch, p.sel) }))) },
  meds: { icon: 'icons/medkit-outline.png', rows: (D, C, p) => [
    ...D.doses.map((d) => ({ text: `${d.done ? '✓ ' : ''}${doseText(d.scheduled_for, d.label)}`,
      color: d.done ? theme.muted : theme.text, pick: d.done ? undefined : go('dose', { dose: d }) })),
    ...(C.medications.length ? [{ text: t('list.prn'), color: theme.muted }] : []),
    ...C.medications.map((m) => ({ text: `${m.name} ${dose(m)}`.trim(),
      pick: () => push('meds', { medication_id: m.id, status: 'prn_taken', dose_amount: m.dose_amount, dose_unit: m.dose_unit }, p.sel) }))
  ] },
  // Sem teclado no relógio: parte do último peso e ajusta por toque (0,1 e 1 na unidade exibida, kg ou lb).
  weight: { icon: 'icons/medkit-outline.png', head: (p) => {
    const d = loadDay(p.sel)
    const w = lastWeight(p, d)
    return w == null ? t('weight.none') : weightShown(w, d?.units?.weight, t)
  }, rows: (D, C, p) => {
    const set = (delta) => () => replace({ url: 'page/list', params: JSON.stringify({ key: 'weight', draft: weightNext(p, delta) }) })
    return [
      { text: '− 1', pick: set(-1) },
      { text: `− ${num(0.1, t)}`, pick: set(-0.1) },
      { text: `+ ${num(0.1, t)}`, pick: set(0.1) },
      { text: '+ 1', pick: set(1) },
      { text: t('weight.save'), pick: () => {
        const d = loadDay(p.sel)
        const w = lastWeight(p, d)
        return w == null ? undefined : addWeight(weightToSave(d, w), p.sel)
      } }
    ]
  } },
  dose: { icon: 'icons/medkit-outline.png', leaf: 'meds', rows: (D, C, p) => ['taken', 'skipped'].map((status) => ({ text: t(`list.${status}`),
    pick: () => {
      const d = p.params.dose
      const n = push('meds', { medication_id: d.medication_id, status, schedule_id: d.schedule_id,
        scheduled_for: d.scheduled_for, dose_amount: d.dose_amount, dose_unit: d.dose_unit }, p.sel)
      markDone(d, p.sel)
      return n
    } })) },
  cycle: { icon: 'icons/leaf-outline.png', rows: (D, C, p) => C.flowLevels.map((f) => ({ text: t(`flow.${f}`), pick: () => push('cycle', { flow_level: f }, p.sel) })) },
  mood: { icon: 'icons/happy-outline.png', rows: (D, C, p) => [1, 2, 3, 4, 5].map((v) => ({ text: t(`mood.${v}`), pick: () => push('mood', { mood_value: v }, p.sel) })) },
  symptom: { icon: 'icons/medkit-outline.png', rows: (D, C) => C.symptoms.map((s) => ({ text: s.name,
    pick: go('symptom_severity', { symptom: s }) })) },
  // Depois do sintoma, a intensidade (1 Leve … 5 Severo), como no app Android.
  symptom_severity: { icon: 'icons/medkit-outline.png', leaf: 'symptom', rows: (D, C, p) => [1, 2, 3, 4, 5].map((n) => ({
    text: t(`severity.${n}`), pick: () => push('symptom', { symptom_id: p.params.symptom.id, name: p.params.symptom.name, severity: n }, p.sel)
  })) },
  food: { icon: 'icons/restaurant.png', rows: (D, C) => C.foods.map((f) => ({ text: f.name, pick: go('meal', { food: f }) })) },
  meal: { icon: 'icons/restaurant.png', leaf: 'food', rows: (D, C, p) => C.mealTypes.map((m) => ({ text: m.name, pick: () => push('food', { ...p.params.food, meal_type_id: m.id }, p.sel) })) }
}

Page(BasePage({
  onInit(p) { this.params = readParams(p) },
  build() {
    const s = SCREENS[this.params.key]
    const sel = selectedDate()
    const rel = dayRelation(sel)
    const isToday = rel === 'today'
    const D = loadDay(sel)
    const C = loadCatalog()
    this.sel = sel
    this.head = undefined
    const c = hmUI.createWidget(hmUI.widget.VIEW_CONTAINER, { x: 0, y: 0, w: 480, h: 480, scroll_enable: 1 })
    const text = (y, p) => c.createWidget(hmUI.widget.TEXT, { x: 40, y, w: 400, h: 50, text_size: 30, color: theme.text,
      align_h: hmUI.align.CENTER_H, ...p })
    // Ícone centralizado acima do título; no círculo da tela o topo é estreito, então fica bem junto da borda.
    if (s) c.createWidget(hmUI.widget.IMG, { x: 220, y: 4, src: s.icon })
    text(44, { text: t(`list.${this.params.key}`), text_size: 32 })
    // Dia operado embaixo do título, na cor da pílula do painel (texto só).
    text(86, { h: 30, text: dayLabel(sel, new Date(), t).text, text_size: 22, color: datePill[rel].text })
    const ok = D && C && s
    const rows = ok ? s.rows(D, C, this) : []
    if (!rows.length) {
      text(180, { h: 120, text_size: 24, color: theme.muted, text_style: hmUI.text_style.WRAP,
        text: t(!D || !C ? (isToday ? 'dash.syncToDownload' : 'dash.noDay') : 'list.empty') })
      return
    }
    let y = 124
    if (s.head) { this.head = text(y, { text: s.head(this), color: theme.water }); y += 60 }
    rows.forEach((r) => {
      c.createWidget(hmUI.widget.BUTTON, { x: 50, y, w: 380, h: 62, radius: theme.radius, text: r.text, text_size: 24,
        color: r.color || theme.text, normal_color: theme.card, press_color: theme.track,
        click_func: () => {
          const n = r.pick && r.pick()
          if (typeof n !== 'number') return
          showToast({ content: fmt(t('fmt.registered'), { n }) })
          if (this.head) this.head.setProperty(hmUI.prop.TEXT, s.head(this))
          if (s.leaf) replace({ url: 'page/list', params: JSON.stringify({ key: s.leaf }) })
        } })
      y += 72
    })
  }
}))
