import { t } from '../lib/i18n'
import { fmt, num, errText } from '../utils/i18n'
import { loadToday, saveToday, push, addWater, addWeight } from '../utils/queue'
import { markReminderDone, refreshReminders } from '../utils/reminders'
import { doseText, doseDate, doseDay } from '../utils/time'
import { theme } from '../utils/theme'
import { logError } from '../utils/log'
import { waterText, weightShown, toDisplayWeight, fromDisplayWeight } from '../utils/units'

const go = (key, extra) => () =>
  hmApp.gotoPage({ url: 'page/list', param: JSON.stringify({ key, ...extra }) })

const dose = (d) => (d.dose_amount ? `${d.dose_amount}${d.dose_unit || ''}` : '')
const waterTotal = () => {
  const T = loadToday()
  return waterText(T.water.ml, T.water.goal_ml, T.units && T.units.water, t, ' / ')
}

const markDone = (d) => {
  const T = loadToday()
  if (!T) return
  ;(T.doses || []).forEach((x) => {
    if (
      x.medication_id === d.medication_id &&
      x.schedule_id === d.schedule_id &&
      x.scheduled_for === d.scheduled_for
    ) {
      x.done = true
    }
  })
  saveToday(T)
  try { markReminderDone(d, T.doses) } catch (e) { logError('reminders', e) }
}

const round1 = (n) => Math.round(n * 10) / 10
// `T` = dia em cache, lido uma vez por ação (arquivo é lento no relógio).
const weightUnit = (T) => T && T.units && T.units.weight
// Peso guardado (kg); null quando ainda não há check-in (não inventar um valor).
const storedKg = (T) => {
  const w = T && T.weight
  const n = Number(w && (w.last != null ? w.last : w.value))
  return Number.isFinite(n) && n > 0 ? n : null
}
// O editor trabalha na unidade exibida (draft e passos); só ao salvar volta para kg.
const lastWeight = (p, T) => {
  const draft = Number(p && p.params && p.params.draft)
  if (Number.isFinite(draft) && draft > 0) return round1(draft)
  const kg = storedKg(T)
  return kg == null ? null : toDisplayWeight(kg, weightUnit(T))
}
// Só ponto de partida ao ajustar; salvar sem ajuste continua bloqueado abaixo.
const WEIGHT_SEED = 70
const weightNext = (p, delta) => {
  const T = loadToday()
  return round1((lastWeight(p, T) ?? toDisplayWeight(WEIGHT_SEED, weightUnit(T))) + delta)
}
// Valor exibido igual ao do peso guardado: grava o kg guardado, sem passar pela conversão (70 kg não vira 69,99).
const weightToSave = (T, w) => {
  const kg = storedKg(T), u = weightUnit(T)
  return kg != null && w === toDisplayWeight(kg, u) ? kg : fromDisplayWeight(w, u)
}

const SCREENS = {
  water: {
    icon: 'icons/water.png',
    head: waterTotal,
    rows: (T) =>
      (T.containers || []).flatMap((c) =>
        [1, -1].map((ch) => ({
          text: `${ch > 0 ? '+' : '−'} ${c.name} ${c.volume}${c.unit}`,
          pick: () => addWater(c, ch)
        }))
      )
  },
  meds: {
    icon: 'icons/medkit-outline.png',
    rows: (T) => {
      const now = new Date()
      return [
        ...(T.doses || []).map((d) => ({
          text: `${d.done ? '✓ ' : ''}${[doseDay(d.scheduled_for, now, t), doseText(d.scheduled_for, d.label)].filter(Boolean).join(' ')}`,
          color: d.done ? theme.muted : theme.text,
          pick: d.done ? undefined : go('dose', { dose: d })
        })),
        ...((T.medications && T.medications.length) ? [{ text: t('list.prn'), color: theme.muted }] : []),
        ...(T.medications || []).map((m) => ({
          text: `${m.name} ${dose(m)}`.trim(),
          pick: () =>
            push('meds', {
              medication_id: m.id,
              status: 'prn_taken',
              dose_amount: m.dose_amount,
              dose_unit: m.dose_unit
            })
        }))
      ]
    }
  },
  weight: {
    icon: 'icons/medkit-outline.png',
    head: (p) => {
      const T = loadToday()
      const w = lastWeight(p, T)
      return w == null ? t('weight.none') : weightShown(w, weightUnit(T), t)
    },
    rows: (T, p) => {
      const set = (delta) => () => hmApp.reloadPage({
        url: 'page/list',
        param: JSON.stringify({ key: 'weight', draft: weightNext(p, delta) })
      })
      return [
        { text: '− 1', pick: set(-1) },
        { text: `− ${num(0.1, t)}`, pick: set(-0.1) },
        { text: `+ ${num(0.1, t)}`, pick: set(0.1) },
        { text: '+ 1', pick: set(1) },
        { text: t('weight.save'), pick: () => {
          const T = loadToday()
          const w = lastWeight(p, T)
          return w == null ? undefined : addWeight(weightToSave(T, w))
        } }
      ]
    }
  },
  dose: {
    icon: 'icons/medkit-outline.png',
    leaf: 'meds',
    rows: (T, p) =>
      ['taken', 'skipped'].map((status) => ({
        text: t(`list.${status}`),
        pick: () => {
          const d = p.params.dose
          const n = push('meds', {
            medication_id: d.medication_id,
            status,
            schedule_id: d.schedule_id,
            scheduled_for: d.scheduled_for,
            dose_amount: d.dose_amount,
            dose_unit: d.dose_unit
          }, new Date(), doseDate(d.scheduled_for)) // dia da dose, não o do toque (issue #73)
          markDone(d)
          return n
        }
      }))
  },
  cycle: {
    icon: 'icons/leaf-outline.png',
    rows: (T) =>
      (T.flowLevels || []).map((f) => ({
        text: t(`flow.${f}`),
        pick: () => push('cycle', { flow_level: f })
      }))
  },
  mood: {
    icon: 'icons/happy-outline.png',
    rows: () =>
      [1, 2, 3, 4, 5].map((v) => ({
        text: t(`mood.${v}`),
        pick: () => push('mood', { mood_value: v })
      }))
  },
  symptom: {
    icon: 'icons/medkit-outline.png',
    rows: (T) =>
      (T.symptoms || []).map((s) => ({
        text: s.name,
        pick: go('symptom_severity', { symptom: s })
      }))
  },
  symptom_severity: {
    icon: 'icons/medkit-outline.png',
    leaf: 'symptom',
    rows: (T, p) =>
      [1, 2, 3, 4, 5].map((n) => ({
        text: t(`severity.${n}`),
        pick: () =>
          push('symptom', {
            symptom_id: p.params.symptom.id,
            name: p.params.symptom.name,
            severity: n
          })
      }))
  },
  food: {
    icon: 'icons/restaurant.png',
    rows: (T) =>
      (T.foods || []).map((f) => ({
        text: f.name,
        pick: go('meal', { food: f })
      }))
  },
  meal: {
    icon: 'icons/restaurant.png',
    leaf: 'food',
    rows: (T, p) =>
      (T.mealTypes || []).map((m) => ({
        text: m.name,
        pick: () => push('food', { ...p.params.food, meal_type_id: m.id })
      }))
  }
}

const TABS = ['water', 'meds', 'weight', 'cycle', 'mood', 'symptom', 'food']
const PAGE_SIZE = 5

Page({
  onInit(p) {
    let v = p
    try { if (typeof p === 'string') v = JSON.parse(p) } catch (e) { v = null }
    // Só objeto simples (como utils/params.js do modern): 'null', '5' ou '[1]' fariam this.params.page lançar (#58).
    this.params = v && typeof v === 'object' && !Array.isArray(v) ? v : {}
    this.page = Number(this.params.page) || 0
    this.navigating = false // a trava da coroa vale por um giro: cada entrada na página libera
  },
  build() {
    if (this.params && this.params.reminder) {
      try {
        if (typeof hmSensor !== 'undefined' && hmSensor.createSensor && hmSensor.id && hmSensor.id.VIBRATE) {
          const vib = hmSensor.createSensor(hmSensor.id.VIBRATE)
          if (vib && vib.start) vib.start()
        }
      } catch (e) {}
      // A página aberta pelo alarme é o gatilho do API 1.0: completa a janela sem sync.
      try { refreshReminders() } catch (e) { logError('reminders', e) }
    }
    if (typeof hmUI !== 'undefined' && hmUI.setLayerScrolling) {
      hmUI.setLayerScrolling(true)
    }
    const s = SCREENS[this.params.key]
    const T = loadToday()
    const text = (y, p) =>
      hmUI.createWidget(hmUI.widget.TEXT, {
        x: 40,
        y,
        w: 400,
        h: 50,
        text_size: 30,
        color: theme.text,
        align_h: hmUI.align.CENTER_H,
        ...p
      })
    if (s) hmUI.createWidget(hmUI.widget.IMG, { x: 220, y: 4, src: s.icon })
    text(44, { text: t(`list.${this.params.key}`), text_size: 32 })
    const allRows = (T && s) ? s.rows(T, this) : []
    if (!allRows.length) {
      text(180, {
        h: 120,
        text_size: 24,
        color: theme.muted,
        text_style: hmUI.text_style.WRAP,
        text: t(T ? 'list.empty' : 'dash.syncToDownload')
      })
      this.initInteractions(1)
      return
    }

    const totalPages = Math.max(1, Math.ceil(allRows.length / PAGE_SIZE))
    if (this.page >= totalPages) this.page = totalPages - 1
    const pagedRows = allRows.slice(this.page * PAGE_SIZE, (this.page + 1) * PAGE_SIZE)

    let y = 100
    if (s.head) {
      this.head = text(y, { text: s.head(this), color: theme.water })
      y += 50
    }

    if (totalPages > 1 || TABS.includes(this.params.key)) {
      const tabIdx = TABS.indexOf(this.params.key)
      const pageInfo = totalPages > 1 ? `${this.page + 1}/${totalPages}` : `${tabIdx + 1}/${TABS.length}`
      hmUI.createWidget(hmUI.widget.BUTTON, {
        x: 50,
        y,
        w: 70,
        h: 40,
        radius: 20,
        text: '◀',
        text_size: 22,
        color: theme.muted,
        normal_color: theme.card,
        press_color: theme.track,
        click_func: () => this.prevPage(totalPages)
      })
      text(y + 4, { x: 120, w: 240, h: 32, text_size: 20, color: theme.muted, text: pageInfo })
      hmUI.createWidget(hmUI.widget.BUTTON, {
        x: 360,
        y,
        w: 70,
        h: 40,
        radius: 20,
        text: '▶',
        text_size: 22,
        color: theme.muted,
        normal_color: theme.card,
        press_color: theme.track,
        click_func: () => this.nextPage(totalPages)
      })
      y += 50
    }

    pagedRows.forEach((r) => {
      hmUI.createWidget(hmUI.widget.BUTTON, {
        x: 50,
        y,
        w: 380,
        h: 62,
        radius: theme.radius,
        text: r.text,
        text_size: 24,
        color: r.color || theme.text,
        normal_color: theme.card,
        press_color: theme.track,
        click_func: () => {
          const n = r.pick && r.pick()
          if (typeof n !== 'number') return
          hmUI.showToast({ text: fmt(t('fmt.registered'), { n }) })
          if (this.head) this.head.setProperty(hmUI.prop.TEXT, s.head(this))
          if (s.leaf) hmApp.reloadPage({ url: 'page/list', param: JSON.stringify({ key: s.leaf }) })
        }
      })
      y += 72
    })

    this.initInteractions(totalPages)
  },
  prevPage(totalPages) {
    if (this.page > 0) {
      hmApp.reloadPage({ url: 'page/list', param: JSON.stringify({ ...this.params, page: this.page - 1 }) })
    } else {
      const idx = TABS.indexOf(this.params.key)
      if (idx > 0) {
        hmApp.reloadPage({ url: 'page/list', param: JSON.stringify({ key: TABS[idx - 1], page: 0 }) })
      } else if (idx === 0) {
        hmApp.reloadPage({ url: 'page/list', param: JSON.stringify({ key: TABS[TABS.length - 1], page: 0 }) })
      }
    }
  },
  nextPage(totalPages) {
    if (this.page < totalPages - 1) {
      hmApp.reloadPage({ url: 'page/list', param: JSON.stringify({ ...this.params, page: this.page + 1 }) })
    } else {
      const idx = TABS.indexOf(this.params.key)
      if (idx >= 0) {
        hmApp.reloadPage({ url: 'page/list', param: JSON.stringify({ key: TABS[(idx + 1) % TABS.length], page: 0 }) })
      }
    }
  },
  initInteractions(totalPages) {
    if (typeof hmApp !== 'undefined') {
      hmApp.registerGestureEvent?.((event) => {
        if (event === 3 || event === hmApp.gesture?.LEFT) { this.nextPage(totalPages); return true }
        // Na primeira página o deslize para a direita volta (padrão do sistema); interceptar prendia o usuário.
        if ((event === 4 || event === hmApp.gesture?.RIGHT) && this.page > 0) { this.prevPage(totalPages); return true }
        return false
      })
      // A coroa dispara vários eventos por giro; sem trava cada um empilhava um reloadPage.
      hmApp.registerSpinEvent?.((key, degree) => {
        if (this.navigating) return
        if (degree > 0 && this.page < totalPages - 1) { this.navigating = true; this.nextPage(totalPages) }
        else if (degree < 0 && this.page > 0) { this.navigating = true; this.prevPage(totalPages) }
      })
    }
  },
  onDestroy() {
    if (typeof hmApp !== 'undefined') {
      hmApp.unregisterGestureEvent?.()
      hmApp.unregisterSpinEvent?.()
    }
  }
})
