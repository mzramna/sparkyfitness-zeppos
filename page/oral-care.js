// Cuidado bucal: menu → histórico ou registro. Timer em memória; ao parar a sessão fica pendente
// em memória e só é enfileirada ao Salvar, ao deslizar ou ao sair da página (onDestroy). Segurar
// o Salvar 3 s pede confirmação e Descartar não grava nada. Deslizar para a direita no timer
// pausa e avisa; sair da página por outro caminho antes de parar descarta a sessão.
import * as hmUI from '@zos/ui'
import { replace } from '@zos/router'
import { getText as t } from '@zos/i18n'
import { loadDay, addOral, addOralExtra, selectedDate, dayRelation } from '../utils/queue'
import { localStorage } from '@zos/storage'
import { ORAL_GOAL_DEFAULT, clampOralGoal } from '../utils/oral-goal'
import { theme } from '../utils/theme'
import { showToast, onGesture, offGesture, GESTURE_RIGHT } from '@zos/interaction'
import { setPageBrightTime, pauseDropWristScreenOff, resetPageBrightTime, resetDropWristScreenOff } from '@zos/display'
import { Vibrator, VIBRATOR_SCENE_SHORT_MIDDLE, VIBRATOR_SCENE_DURATION_LONG } from '@zos/sensor'

const HOLD_MS = 3000

// Meta de vibração em segundos (config em localStorage['config']); 0 = sem aviso.
const configuredOralGoalSeconds = () => {
  try { return clampOralGoal(JSON.parse(localStorage.getItem('config', '')).oralGoalMinutes) * 60 } catch (e) { return ORAL_GOAL_DEFAULT * 60 }
}

const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

const TYPES = { brushing: 'oral.brushing', flossing: 'oral.floss', mouthwash: 'oral.mouthwash', tongue_cleaning: 'oral.tongue' }
const EXTRAS = [
  { label: 'oral.floss', kind: 'flossing' },
  { label: 'oral.mouthwash', kind: 'mouthwash' },
  { label: 'oral.tongue', kind: 'tongue_cleaning' }
]

const vibe = (mode) => { try { new Vibrator().start({ mode }) } catch (e) {} }

// Tela acesa durante o timer; firmware sem a função não pode quebrar a página.
const safe = (f, o) => { try { f(o) } catch (e) {} }
// lit evita resetar de novo no onDestroy depois do stop (ou sem nunca ter ligado).
let lit = false
const keepOn = () => { lit = true; safe(setPageBrightTime, { brightTime: 3600000 }); safe(pauseDropWristScreenOff, { duration: 0 }) }
const releaseScreen = () => { if (!lit) return; lit = false; safe(resetPageBrightTime); safe(resetDropWristScreenOff) }

Page({
  onInit() {
    this.screen = 'menu'
    this.widgets = []
    this.timer = null
    this.hold = null
    this.startedAt = null
    this.elapsedMs = 0
    this.running = false
    this.pending = null
    this.extras = {}
  },
  build() {
    try { onGesture?.({ callback: (e) => this.onSwipe(e) }) } catch (e) {}
    this.render()
  },
  // Deslizar à direita: histórico volta ao menu; timer só pausa e avisa (não descarta a sessão); complementos salvam; confirmação volta aos complementos.
  onSwipe(e) {
    // Deslize que começou no Pausar não pode deixar o timer de 3 s armado (o CLICK_UP não chega).
    this.holdCancel()
    if (e !== GESTURE_RIGHT) return false
    if (this.screen === 'history') { this.open('menu'); return true }
    if (this.screen === 'timer') { this.pause(); showToast({ content: t('oral.finishFirst') }); return true }
    if (this.screen === 'extras') { this.save(); return true }
    if (this.screen === 'confirm') { this.open('extras'); return true }
    return false
  },
  render() {
    this.clear()
    if (this.screen === 'menu') this.renderMenu()
    else if (this.screen === 'history') this.renderHistory()
    else if (this.screen === 'timer') this.renderTimer()
    else if (this.screen === 'extras') this.renderExtras()
    else if (this.screen === 'confirm') this.renderConfirm()
  },
  clear() {
    for (const w of this.widgets.slice().reverse()) hmUI.deleteWidget(w)
    this.widgets = []
    this.timeTxt = null
  },
  add(type, props) { const w = hmUI.createWidget(type, props); this.widgets.push(w); return w },
  text(y, props) { return this.add(hmUI.widget.TEXT, { x: 40, y, w: 400, h: 60, text_size: 24, color: theme.text, align_h: hmUI.align.CENTER_H, ...props }) },
  countLabel(D) {
    if (!D || !D.oral) return t('oral.none')
    return `${t('oral.count')}: ${D.oral.count}${D.oral.last_at ? ` · ${D.oral.last_at}` : ''}`
  },
  renderMenu() {
    const D = loadDay(selectedDate())
    const today = dayRelation(selectedDate()) === 'today'
    this.add(hmUI.widget.IMG, { x: 220, y: 4, src: 'icons/timer-outline.png' })
    this.text(44, { text: t('oral.title'), text_size: 32 })
    this.text(104, { text: this.countLabel(D), text_size: 22, color: theme.muted })
    this.add(hmUI.widget.BUTTON, { x: 50, y: 170, w: 380, h: 70, radius: theme.radius,
      text: t('oral.history'), text_size: 26, color: theme.text, normal_color: theme.card, press_color: theme.track,
      click_func: () => this.open('history') })
    if (today) {
      this.add(hmUI.widget.BUTTON, { x: 50, y: 260, w: 380, h: 70, radius: theme.radius,
        text: t('oral.record'), text_size: 26, color: theme.text, normal_color: theme.brand, press_color: theme.track,
        click_func: () => this.startSession() })
    } else {
      this.text(260, { text: t('oral.onlyToday'), text_size: 22, color: theme.muted })
    }
  },
  open(screen) { this.screen = screen; this.render() },
  renderHistory() {
    const D = loadDay(selectedDate())
    const sessions = (D && D.oral && D.oral.sessions) || []
    this.text(20, { text: t('oral.history'), text_size: 30 })
    this.text(64, { text: selectedDate(), text_size: 20, color: theme.muted })
    if (!sessions.length) {
      this.text(120, { text: D && D.oral ? this.countLabel(D) : t('oral.empty'), text_size: 22, color: theme.muted })
    } else {
      sessions.slice(-5).forEach((s, i) => {
        this.text(116 + i * 44, { x: 70, w: 200, h: 40, align_h: hmUI.align.LEFT, text: t(TYPES[s.type] || 'oral.brushing'), text_size: 22 })
        this.text(116 + i * 44, { x: 270, w: 140, h: 40, align_h: hmUI.align.RIGHT, text: `${s.at}${s.duration != null ? ` · ${clock(s.duration)}` : ''}`, text_size: 22, color: theme.muted })
      })
    }
    this.add(hmUI.widget.BUTTON, { x: 120, y: 380, w: 240, h: 56, radius: theme.radius,
      text: t('oral.back'), text_size: 22, color: theme.text, normal_color: theme.card, press_color: theme.track,
      click_func: () => this.open('menu') })
  },
  startSession() {
    this.screen = 'timer'
    this.startedAt = Date.now()
    this.elapsedMs = 0
    this.running = true
    this.goalHit = false
    this.goalSeconds = configuredOralGoalSeconds() // lido uma vez por sessão, fora do tick
    vibe(VIBRATOR_SCENE_SHORT_MIDDLE)
    keepOn()
    this.render()
    this.startTimer()
  },
  renderTimer() {
    this.timeTxt = this.text(this.running ? 192 : 72, { h: 96, text: clock(this.seconds()), text_size: 72, align_v: hmUI.align.CENTER_V, color: theme.water })
    if (this.running) {
      // FILL_RECT + TEXT (BUTTON só documenta click_func/longpress): toque curto pausa, segurar 3 s para.
      const area = { x: 140, y: 310, w: 200, h: 80 }
      const rect = this.add(hmUI.widget.FILL_RECT, { ...area, radius: theme.radius, color: theme.brand })
      const label = this.add(hmUI.widget.TEXT, { ...area, text: t('oral.pause'), text_size: 26, color: theme.text,
        align_h: hmUI.align.CENTER_H, align_v: hmUI.align.CENTER_V })
      for (const w of [rect, label]) {
        w.addEventListener(hmUI.event.CLICK_DOWN, () => this.holdStart(() => { if (this.running && this.screen === 'timer') this.stop() }))
        w.addEventListener(hmUI.event.CLICK_UP, () => this.release())
      }
      this.text(398, { x: 90, w: 300, h: 30, text: t('oral.hold'), text_size: 18, color: theme.muted })
    } else {
      this.add(hmUI.widget.BUTTON, { x: 60, y: 310, w: 150, h: 80, radius: theme.radius,
        text: t('oral.resume'), text_size: 22, color: theme.text, normal_color: theme.success, press_color: theme.track,
        click_func: () => this.resume() })
      this.add(hmUI.widget.BUTTON, { x: 270, y: 310, w: 150, h: 80, radius: theme.radius,
        text: t('oral.stop'), text_size: 22, color: theme.text, normal_color: theme.danger, press_color: theme.track,
        click_func: () => this.stop() })
    }
  },
  seconds() {
    return Math.floor((this.elapsedMs + (this.running ? Date.now() - this.startedAt : 0)) / 1000)
  },
  startTimer() {
    this.stopTimer()
    this.timer = setInterval(() => {
      const s = this.seconds()
      if (this.timeTxt) this.timeTxt.setProperty(hmUI.prop.TEXT, clock(s))
      // Meta configurada no celular (0 = desligada): vibra uma vez por sessão e não para o registro.
      if (!this.goalHit && this.goalSeconds > 0 && s >= this.goalSeconds) { this.goalHit = true; vibe(VIBRATOR_SCENE_SHORT_MIDDLE) }
    }, 1000)
  },
  stopTimer() { if (this.timer) clearInterval(this.timer); this.timer = null },
  holdStart(action) {
    this.holdCancel()
    this.hold = setTimeout(() => { this.hold = null; action() }, HOLD_MS)
  },
  release() {
    if (!this.running || this.screen !== 'timer') return
    this.holdCancel()
    this.pause()
  },
  holdCancel() { if (this.hold) clearTimeout(this.hold); this.hold = null },
  pause() {
    if (!this.running || this.screen !== 'timer') return
    this.holdCancel()
    this.elapsedMs += Date.now() - this.startedAt
    this.running = false
    this.stopTimer()
    this.render()
  },
  resume() {
    if (this.running) return
    this.startedAt = Date.now()
    this.running = true
    this.render()
    this.startTimer()
  },
  stop() {
    if (this.screen !== 'timer') return
    this.holdCancel()
    this.stopTimer()
    releaseScreen()
    const secs = Math.min(3600, Math.max(1, Math.round(this.seconds())))
    const at = new Date().toISOString()
    this.running = false
    this.startedAt = null
    vibe(VIBRATOR_SCENE_DURATION_LONG)
    this.pending = { seconds: secs, at, date: selectedDate() }
    this.extras = {}
    this.screen = 'extras'
    this.render()
  },
  renderExtras() {
    this.text(30, { text: t('oral.extras'), text_size: 30 })
    this.text(80, { h: 36, text: clock((this.pending && this.pending.seconds) || 0), text_size: 22, color: theme.muted })
    {
      const on = !!this.extras.flossing
      this.add(hmUI.widget.BUTTON, { x: 70, y: 120, w: 340, h: 60, radius: theme.radius,
        text: `${on ? '✓ ' : ''}${t('oral.floss')}`, text_size: 24, color: theme.text,
        normal_color: on ? theme.success : theme.card, press_color: theme.track,
        click_func: () => this.toggleExtra('flossing') })
    }
    {
      const on = !!this.extras.mouthwash
      this.add(hmUI.widget.BUTTON, { x: 70, y: 188, w: 340, h: 60, radius: theme.radius,
        text: `${on ? '✓ ' : ''}${t('oral.mouthwash')}`, text_size: 24, color: theme.text,
        normal_color: on ? theme.success : theme.card, press_color: theme.track,
        click_func: () => this.toggleExtra('mouthwash') })
    }
    {
      const on = !!this.extras.tongue_cleaning
      this.add(hmUI.widget.BUTTON, { x: 70, y: 256, w: 340, h: 60, radius: theme.radius,
        text: `${on ? '✓ ' : ''}${t('oral.tongue')}`, text_size: 24, color: theme.text,
        normal_color: on ? theme.success : theme.card, press_color: theme.track,
        click_func: () => this.toggleExtra('tongue_cleaning') })
    }
    // FILL_RECT + TEXT (como o Pausar): toque curto salva, segurar 3 s pede para descartar.
    const area = { x: 100, y: 326, w: 280, h: 64 }
    const rect = this.add(hmUI.widget.FILL_RECT, { ...area, radius: theme.radius, color: theme.brand })
    const label = this.add(hmUI.widget.TEXT, { ...area, text: t('oral.save'), text_size: 26, color: theme.text,
      align_h: hmUI.align.CENTER_H, align_v: hmUI.align.CENTER_V })
    for (const w of [rect, label]) {
      w.addEventListener(hmUI.event.CLICK_DOWN, () => this.holdStart(() => this.askDiscard()))
      w.addEventListener(hmUI.event.CLICK_UP, () => this.releaseSave())
    }
    this.text(396, { x: 94, w: 292, h: 30, text: t('oral.discardHint'), text_size: 18, color: theme.muted })
  },
  renderConfirm() {
    this.text(110, { text: t('oral.discardAsk'), text_size: 26 })
    this.add(hmUI.widget.BUTTON, { x: 60, y: 200, w: 150, h: 80, radius: theme.radius,
      text: t('oral.back'), text_size: 22, color: theme.text, normal_color: theme.card, press_color: theme.track,
      click_func: () => this.open('extras') })
    this.add(hmUI.widget.BUTTON, { x: 270, y: 200, w: 150, h: 80, radius: theme.radius,
      text: t('oral.discardYes'), text_size: 22, color: theme.text, normal_color: theme.danger, press_color: theme.track,
      click_func: () => this.discard() })
  },
  toggleExtra(kind) { this.extras[kind] = !this.extras[kind]; this.render() },
  // Grava a sessão pendente (escovação + complementos marcados) uma única vez, sem navegar.
  commit() {
    if (!this.pending || this.screen === 'done') return
    const p = this.pending
    const at = new Date().toISOString()
    addOral(p.seconds, p.at, p.date)
    for (const k of Object.keys(this.extras)) {
      if (this.extras[k]) addOralExtra(k, at, p.date)
    }
    this.pending = null
    this.extras = {}
    this.screen = 'done'
  },
  save() {
    if (this.screen !== 'extras') return
    this.commit()
    replace({ url: 'page/index' })
  },
  releaseSave() {
    // só salva se o toque começou no Salvar (o hold só é armado pelo CLICK_DOWN dele); o dedo do Pausar não conta
    if (this.screen !== 'extras' || !this.hold) return
    this.holdCancel()
    this.save()
  },
  askDiscard() {
    if (this.screen !== 'extras') return
    this.screen = 'confirm'
    this.render()
  },
  discard() {
    if (this.screen !== 'confirm') return
    this.pending = null
    this.extras = {}
    this.screen = 'done'
    vibe(VIBRATOR_SCENE_SHORT_MIDDLE)
    showToast({ content: t('oral.discarded') })
    replace({ url: 'page/index' })
  },
  onDestroy() {
    this.stopTimer()
    this.holdCancel()
    this.commit()
    releaseScreen()
    try { offGesture?.() } catch (e) {}
  }
})
