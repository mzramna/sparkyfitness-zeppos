import { t } from '../lib/i18n'
import { fmt, num, errText, phaseText } from '../utils/i18n'
import { waterText, weightText } from '../utils/units'
import { load, remove, loadToday, saveToday, addWater, applyPending } from '../utils/queue'
import { saveConfig } from '../utils/direct-sync'
import { theme } from '../utils/theme'
import { collectHealth } from '../utils/sensors'
import { withSyncLock } from '../utils/sync-lock'
import { scheduleReminders } from '../utils/reminders'
import { doseText } from '../utils/time'
import { messageBuilder } from '../utils/message'
import { loadLogs, ackLogs, logError, logWarn } from '../utils/log'

const MACROS = ['protein', 'carbs', 'fat', 'fiber']

Page({
  build() {
    if (typeof hmUI !== 'undefined' && hmUI.setLayerScrolling) {
      hmUI.setLayerScrolling(true)
    }
    const T = loadToday()
    const text = (p) => hmUI.createWidget(hmUI.widget.TEXT, {
      color: theme.text,
      text_size: 22,
      align_h: hmUI.align.CENTER_H,
      ...p
    })
    const btn = (y, label, color, click, p) => hmUI.createWidget(hmUI.widget.BUTTON, {
      x: 50,
      y,
      w: 380,
      h: 64,
      radius: theme.radius,
      text: label,
      text_size: 24,
      color: theme.text,
      normal_color: color,
      press_color: theme.track,
      click_func: click,
      ...p
    })
    const bar = (y, pct, color, p) => {
      hmUI.createWidget(hmUI.widget.FILL_RECT, { y, h: 10, radius: 5, color: theme.track, ...p })
      return hmUI.createWidget(hmUI.widget.FILL_RECT, {
        y,
        h: 10,
        radius: 5,
        color,
        ...p,
        w: Math.round(p.w * Math.min(pct, 1))
      })
    }
    const card = (y, label, src, click, color = theme.card) => {
      // Trava: se o firmware propagar o toque do ícone/botão ao fundo, ignora o 2º clique do cartão em <300 ms, em qualquer ordem.
      let last = 0
      const once = () => { const n = Date.now(); if (n - last >= 300) { last = n; click() } }
      const bg = hmUI.createWidget(hmUI.widget.FILL_RECT, { x: 50, y, w: 380, h: 64, radius: theme.radius, color })
      const icon = hmUI.createWidget(hmUI.widget.IMG, { x: 66, y: y + 12, src })
      // Fundo e ícone também disparam o clique (o BUTTON começa em x=110); CLICK_UP por causa da rolagem.
      bg.addEventListener?.(hmUI.event.CLICK_UP, once)
      icon.addEventListener?.(hmUI.event.CLICK_UP, once)
      return btn(y, label, color, once, { x: 110, w: 320 })
    }
    const syncLabel = (n) => `${t('dash.sync')} (${n})`
    let y = 332

    if (T) {
      // Alarmes só são reagendados no sync ou ao registrar dose: fazê-lo a cada build() custava
      // IPC de storage/alarme e travava a tela ao abrir (mesmo bug do modern).
      hmUI.createWidget(hmUI.widget.IMG, { x: 216, y: 8, w: 48, h: 48, auto_scale: true, src: 'logo.png' })
      const { calories: cal, macros, water } = T
      const over = (cal && cal.remaining < 0) || false
      hmUI.createWidget(hmUI.widget.ARC, {
        x: 140,
        y: 72,
        w: 200,
        h: 200,
        start_angle: -90,
        end_angle: 270,
        line_width: 18,
        color: theme.track
      })
      hmUI.createWidget(hmUI.widget.ARC_PROGRESS, {
        x: 140,
        y: 72,
        w: 200,
        h: 200,
        start_angle: -90,
        end_angle: 270,
        line_width: 18,
        level: Math.min(100, Math.round(((cal?.eaten || 0) / (cal?.goal || 1)) * 100)),
        color: over ? theme.over : theme.calories
      })
      text({
        x: 160,
        y: 142,
        w: 160,
        h: 50,
        text: String(Math.abs(cal?.remaining ?? 0)),
        text_size: 40,
        color: over ? theme.over : theme.text
      })
      text({
        x: 160,
        y: 192,
        w: 160,
        h: 30,
        text: t(over ? 'dash.over' : 'dash.remaining'),
        text_size: 18,
        color: theme.muted
      })
      text({ x: 50, y: 282, w: 190, h: 30, text: `${t('dash.eaten')} ${cal?.eaten ?? 0}` })
      text({ x: 240, y: 282, w: 190, h: 30, text: `${t('dash.burned')} ${cal?.burned ?? 0}` })

      MACROS.forEach((m, i) => {
        const ry = 332 + i * 40
        const mInfo = (macros && macros[m]) || { value: 0, goal: 0 }
        const { value = 0, goal = 0 } = mInfo
        text({
          x: 60,
          y: ry,
          w: 100,
          h: 30,
          text: t(`dash.${m}`),
          text_size: 20,
          color: theme.muted,
          align_h: hmUI.align.LEFT
        })
        bar(ry + 10, value / (goal || 1), theme[m], { x: 165, w: 150 })
        text({ x: 320, y: ry, w: 100, h: 30, text: `${value}/${goal}`, text_size: 20 })
      })

      const go = (key) => () => hmApp.gotoPage({ url: 'page/list', param: JSON.stringify({ key }) })
      const waterClick = go('water')
      btn(502, '', 0, waterClick, { x: 50, w: 380, h: 44, normal_color: 0, press_color: theme.track, click_func: waterClick })
      const wImg = hmUI.createWidget(hmUI.widget.IMG, { x: 50, y: 505, src: 'icons/water.png', click_func: waterClick })
      wImg.addEventListener?.(hmUI.event.CLICK_DOWN, waterClick)
      const wTitle = text({ x: 96, y: 512, w: 84, h: 30, text: t('dash.water'), align_h: hmUI.align.LEFT, click_func: waterClick })
      wTitle.addEventListener?.(hmUI.event.CLICK_DOWN, waterClick)
      this.waterTxt = text({
        x: 180,
        y: 512,
        w: 240,
        h: 30,
        text: waterText(water?.ml ?? 0, water?.goal_ml ?? 0, T.units && T.units.water, t),
        color: theme.water,
        click_func: waterClick
      })
      this.waterTxt.addEventListener?.(hmUI.event.CLICK_DOWN, waterClick)
      this.waterBar = bar(552, (water?.ml ?? 0) / (water?.goal_ml || 1), theme.water, { x: 70, w: 340 })
      const prim = (T.containers || []).find((k) => k.is_primary) || (T.containers && T.containers[0])
      const add = (ch) => () => {
        const n = addWater(prim, ch)
        const w = loadToday().water
        this.waterTxt.setProperty(hmUI.prop.TEXT, waterText(w.ml, w.goal_ml, T.units && T.units.water, t))
        this.waterBar.setProperty(hmUI.prop.W, Math.round(340 * Math.min(w.ml / (w.goal_ml || 1), 1)))
        this.syncBtn.setProperty(hmUI.prop.TEXT, syncLabel(n))
      }
      if (prim) {
        btn(572, '−', theme.card, add(-1), { x: 70, w: 160 })
        btn(572, '+', theme.card, add(1), { x: 250, w: 160 })
      }

      if (typeof hmApp !== 'undefined') {
        hmApp.registerGestureEvent?.((event) => {
          if (event === 3 || event === hmApp.gesture?.LEFT) {
            waterClick()
            return true
          }
          return false
        })
      }

      const next = (T.doses || []).filter((d) => !d.done).sort((a, b) => a.scheduled_for.localeCompare(b.scheduled_for))[0]
      const cards = [
        [`${t('dash.meds')}: ${next ? doseText(next.scheduled_for, next.label) : t('dash.noDoses')}`, 'icons/medkit-outline.png', go('meds')],
        [`${t('dash.weight')}: ${T.weight && T.weight.value != null ? weightText(T.weight.value, T.units && T.units.weight, t) : '-'}`, 'icons/medkit-outline.png', go('weight')],
        [`${t('dash.cycle')}: ${T.cycle ? `${T.cycle.phase != null ? phaseText(T.cycle.phase, t) : '-'}${T.cycle.cycleDay != null ? ` ${T.cycle.cycleDay}` : ''}` : '-'}`, 'icons/leaf-outline.png', go('cycle')],
        [t('dash.mood'), 'icons/happy-outline.png', go('mood')],
        [t('dash.symptom'), 'icons/medkit-outline.png', go('symptom')],
        [t('dash.food'), 'icons/restaurant.png', go('food')],
        [`${t('dash.fasting')}: ${T.fasting ? t('dash.active') : '-'}`, 'icons/timer-outline.png', () => hmApp.gotoPage({ url: 'page/fasting' })]
      ]
      y = 652
      cards.forEach(([label, src, click]) => {
        card(y, label, src, click)
        y += 72
      })
    } else {
      hmUI.createWidget(hmUI.widget.IMG, { x: 180, y: 16, src: 'logo.png' })
      text({
        x: 40,
        y: 160,
        w: 400,
        h: 120,
        text: t('dash.syncToDownload'),
        color: theme.muted,
        text_style: hmUI.text_style.WRAP
      })
    }
    this.syncBtn = card(y, syncLabel(load().length), 'icons/sync.png', () => this.sync(), theme.brand)
    text({ x: 0, y: y + 70, w: 480, h: 60, text: '' })
  },
  // Trava (#69): igual ao modern; um 2º toque durante o pedido (até 60 s) reenviaria a fila e duplicaria registros.
  sync() {
    return withSyncLock(() => this.syncOnce(), () => hmUI.showToast({ text: t('dash.syncing') }))
  },
  async syncOnce() {
    hmUI.showToast({ text: t('dash.syncing') })
    try {
      await collectHealth()
    } catch (e) {
      logWarn('sensors', e)
    }
    // Logs vão junto (#61), só quando há pendentes, e só saem do relógio quando o celular diz que os guardou (logsOk).
    const logs = loadLogs()
    return messageBuilder
      .request({ method: 'sync', params: logs.length ? { entries: load(), logs } : { entries: load() } }, { timeout: 60000 })
      .then((res = {}) => {
        const { synced = [], today, alarms, error, config } = res
        if (config) saveConfig(config)
        if (res.logsOk) ackLogs(logs)
        // Erro devolvido pelo celular: o próprio celular já registrou (s = 'p'), não duplica aqui.
        remove(synced || [])
        if (today) {
          saveToday(applyPending(today))
          // alarms null = busca falhou: os alarmes existentes ficam
          if (Array.isArray(alarms)) {
            try {
              scheduleReminders(alarms)
            } catch (e) {
              logError('reminders', e)
            }
          }
        }
        const stale = alarms === null ? ` (${t('dash.remindersStale')})` : ''
        hmUI.showToast({
          text: error ? `${t('dash.error')}: ${errText(error, t)}` : `${fmt(t('fmt.sent'), { n: (synced || []).length, via: t('dash.viaPhone') })}${stale}`
        })
        if (today) {
          hmApp.reloadPage({ url: 'page/index' })
        } else if (this.syncBtn) {
          this.syncBtn.setProperty(hmUI.prop.TEXT, `${t('dash.sync')} (${load().length})`)
        }
      })
      .catch((e) => {
        logWarn('sync', e)
        hmUI.showToast({ text: t('dash.disconnected') })
      })
  },
  onDestroy() {
    if (typeof hmApp !== 'undefined') {
      hmApp.unregisterGestureEvent?.()
    }
  }
})
