// Cuidado bucal: menu → histórico ou registro. Timer em memória; ao parar a sessão fica pendente
// em memória e só é enfileirada ao Salvar, ao deslizar ou ao sair da página (onDestroy). Segurar
// o Salvar 3 s pede confirmação e Descartar não grava nada. Deslizar para a direita no timer
// pausa e avisa; sair da página por outro caminho antes de parar descarta a sessão.
import * as hmUI from '@zos/ui'
import { replace } from '@zos/router'
import { getText as t } from '@zos/i18n'
import { loadDay, setSel, addOral, addOralExtra, selectedDate, dayRelation, oralGroups, deleteOralSession, setOralDuration, setOralExtra } from '../utils/queue'
import { localStorage } from '@zos/storage'
import { ORAL_GOAL_DEFAULT, clampOralGoal, clampOralSeconds } from '../utils/oral-goal'
import { readParams } from '../utils/params'
import { theme } from '../utils/theme'
import { showToast, onGesture, offGesture, onDigitalCrown, offDigitalCrown, GESTURE_RIGHT } from '@zos/interaction'
import { setPageBrightTime, pauseDropWristScreenOff, resetPageBrightTime, resetDropWristScreenOff } from '@zos/display'
import { Vibrator, VIBRATOR_SCENE_SHORT_MIDDLE, VIBRATOR_SCENE_DURATION_LONG } from '@zos/sensor'
import { fmt } from '../utils/i18n'
import { logError } from '../utils/log'

const HOLD_MS = 3000
const CROWN_LOCK_MS = 150 // coroa dispara vários eventos por giro: um passo por trava (calibrar no relógio)
// Mesma sessão da lista: por id, senão por tipo+instante, senão (cache antigo, sem ts) por tipo+hora.
const same = (a, b) => !!a && !!b && a.type === b.type && (a.id != null && b.id != null ? a.id === b.id : a.ts && b.ts ? Date.parse(a.ts) === Date.parse(b.ts) : a.at === b.at)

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
  // params (JSON) só chegam na volta de page/oral-picker: reabre o ajuste do mesmo registro com os segundos escolhidos.
  onInit(params) {
    const back = readParams(params)
    this.screen = 'menu'
    this.widgets = []
    this.timer = null
    this.hold = null
    this.startedAt = null
    this.elapsedMs = 0
    this.running = false
    this.pending = null
    this.extras = {}
    this.target = null // sessão aberta em detail/adjust
    this.confirm = null // { session, back (tela após Sim) }
    this.adj = 0
    this.crownLock = null
    this.leaving = false
    if (back && back.target && back.seconds != null) {
      // Hoje fica como seleção nula (como no index); se virou a meia-noite no seletor, a data antiga vira seleção explícita.
      if (/^\d{4}-\d{2}-\d{2}$/.test(back.date) && back.date !== selectedDate()) setSel(dayRelation(back.date) === 'today' ? null : back.date)
      this.target = back.target
      this.adj = clampOralSeconds(back.seconds)
      // Registro pode ter sumido do cache (sync, troca de dia); refresca id/ts após sync.
      const row = this.current()
      if (row) this.target = row.session
      this.screen = row ? 'adjust' : 'history'
    }
  },
  build() {
    try { onGesture?.({ callback: (e) => this.onSwipe(e) }) } catch (e) {}
    try { onDigitalCrown?.({ callback: (key, degree) => this.onCrown(degree) }) } catch (e) {}
    this.render()
  },
  // Deslizar à direita: histórico volta ao menu; timer só pausa e avisa (não descarta a sessão); complementos salvam; descarte volta aos complementos; detalhes→histórico, confirmar/ajuste→detalhes.
  onSwipe(e) {
    // Deslize que começou no Pausar não pode deixar o timer de 3 s armado (o CLICK_UP não chega).
    this.holdCancel()
    if (e !== GESTURE_RIGHT) return false
    if (this.screen === 'history') { this.open('menu'); return true }
    if (this.screen === 'timer') { this.pause(); showToast({ content: t('oral.finishFirst') }); return true }
    if (this.screen === 'detail') { this.open('history'); return true }
    if (this.screen === 'confirm') { this.open('detail'); return true }
    if (this.screen === 'adjust') { this.open('detail'); return true }
    if (this.screen === 'extras') { this.save(); return true }
    if (this.screen === 'discard') { this.open('extras'); return true }
    return false
  },
  render() {
    this.clear()
    if (this.screen === 'menu') this.renderMenu()
    else if (this.screen === 'history') this.renderHistory()
    else if (this.screen === 'timer') this.renderTimer()
    else if (this.screen === 'extras') this.renderExtras()
    else if (this.screen === 'detail') this.renderDetail()
    else if (this.screen === 'confirm') this.renderConfirm()
    else if (this.screen === 'adjust') this.renderAdjust()
    else if (this.screen === 'discard') this.renderDiscard()
  },
  // Coroa só age no ajuste: 1 s por evento, preso em 1..3600, com trava contra o giro que dispara vários eventos.
  onCrown(degree) {
    if (this.screen !== 'adjust' || this.crownLock || !degree) return
    this.crownLock = setTimeout(() => { this.crownLock = null }, CROWN_LOCK_MS)
    this.adj = clampOralSeconds(this.adj + (degree > 0 ? 1 : -1))
    if (this.adjTxt) this.adjTxt.setProperty(hmUI.prop.TEXT, clock(this.adj))
  },
  clear() {
    for (const w of this.widgets.slice().reverse()) hmUI.deleteWidget(w)
    this.widgets = []
    this.timeTxt = null
    this.adjTxt = null
  },
  add(type, props) { const w = hmUI.createWidget(type, props); this.widgets.push(w); return w },
  text(y, props) { return this.add(hmUI.widget.TEXT, { x: 40, y, w: 400, h: 60, text_size: 24, color: theme.text, align_h: hmUI.align.CENTER_H, ...props }) },
  countLabel(D) {
    if (!D || !D.oral) return t('oral.none')
    return fmt(t(D.oral.last_at ? 'fmt.oralLast' : 'fmt.oralCount'), { n: D.oral.count, last: D.oral.last_at })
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
      oralGroups(sessions).slice(-5).forEach(({ session: s, extras }, i) => {
        const brushing = s.type === 'brushing' // solta: rótulo é o nome do tipo (até ~204 px) e a direita só o horário
        const left = this.text(116 + i * 44, { x: 70, w: brushing ? 130 : 230, h: 40, align_h: hmUI.align.LEFT, text: t(TYPES[s.type] || 'oral.brushing'), text_size: 22 })
        const right = this.text(116 + i * 44, { x: brushing ? 200 : 300, w: brushing ? 210 : 110, h: 40, align_h: hmUI.align.RIGHT, text: `${s.at}${s.duration != null ? ` · ${clock(s.duration)}` : ''}${extras.length ? ` +${extras.length}` : ''}`, text_size: 22, color: theme.muted })
        for (const w of [left, right]) w.addEventListener(hmUI.event.CLICK_UP, () => { this.target = s; this.open('detail') })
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
    const secs = clampOralSeconds(this.seconds())
    const at = new Date().toISOString()
    this.running = false
    this.startedAt = null
    vibe(VIBRATOR_SCENE_DURATION_LONG)
    this.pending = { seconds: secs, at, date: selectedDate() } // complementos usam o mesmo instante da escovação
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
  renderDiscard() {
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
    if (!this.pending) return
    const p = this.pending
    const at = p.at
    addOral(p.seconds, at, p.date)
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
    this.screen = 'discard'
    this.render()
  },
  discard() {
    if (this.screen !== 'discard') return
    this.pending = null
    this.extras = {}
    this.screen = 'done'
    vibe(VIBRATOR_SCENE_SHORT_MIDDLE)
    showToast({ content: t('oral.discarded') })
    replace({ url: 'page/index' })
  },
  btn(y, text, color, fn, p = {}) {
    return this.add(hmUI.widget.BUTTON, { x: 100, y, w: 280, h: 48, radius: theme.radius, text, text_size: 24, color: theme.text,
      normal_color: color, press_color: theme.track, click_func: fn, ...p })
  },
  // Sessão aberta, atualizada do cache (ligar/desligar complemento muda o grupo).
  current() {
    const D = loadDay(selectedDate())
    const rows = oralGroups((D && D.oral && D.oral.sessions) || [])
    return rows.find((r) => same(r.session, this.target))
  },
  renderDetail() {
    const row = this.current()
    if (!row) { this.screen = 'history'; this.render(); return }
    const { session: s, extras } = row
    const editable = s.ts || s.id != null
    this.text(24, { text: t(TYPES[s.type] || 'oral.brushing'), text_size: 30 })
    this.text(68, { text: `${s.at}${s.duration != null ? ` · ${clock(s.duration)}` : ''}`, text_size: 22, color: theme.muted })
    if (!editable) { this.text(130, { text: t('oral.syncToEdit'), text_size: 22, color: theme.muted }); return }
    let y = 290
    if (s.type === 'brushing' && s.ts) {
      EXTRAS.forEach((x, i) => {
        const have = extras.find((e) => e.type === x.kind)
        this.btn(110 + i * 58, `${have ? '✓ ' : ''}${t(TYPES[x.kind] || 'oral.brushing')}`, have ? theme.success : theme.card,
          () => (have ? this.askDelete(have, 'detail') : this.toggleSaved(s, x.kind)), { x: 70, w: 340, h: 50 })
      })
      if (!s.ext) this.btn(284, t('oral.adjust'), theme.card, () => { this.adj = clampOralSeconds(s.duration); this.open('adjust') }, { h: 46 })
      y = s.ext ? 284 : 336
    }
    this.btn(y, t('oral.delete'), theme.danger, () => this.askDelete(s, 'history'), { h: 46 })
  },
  toggleSaved(brushing, kind) {
    if (!setOralExtra(selectedDate(), brushing, kind, true)) showToast({ content: t('oral.syncToEdit') })
    this.render()
  },
  askDelete(session, back) {
    this.confirm = { session, back }
    this.open('confirm')
  },
  renderConfirm() {
    const { session } = this.confirm
    const isBrush = session.type === 'brushing'
    this.text(130, { x: 30, w: 420, h: 100, text: t(isBrush ? 'oral.confirmBrushing' : 'oral.confirmExtra').replace('%s', t(TYPES[session.type] || 'oral.brushing').toLowerCase()), text_size: 30, align_v: hmUI.align.CENTER_V })
    this.btn(260, t('oral.yes'), theme.danger, () => this.doDelete(), { x: 70, w: 160 })
    this.btn(260, t('oral.no'), theme.card, () => this.open('detail'), { x: 250, w: 160 })
  },
  doDelete() {
    const { session, back } = this.confirm
    if (deleteOralSession(selectedDate(), session)) showToast({ content: t('oral.deleted') })
    else showToast({ content: t('oral.syncToEdit') })
    this.open(back)
  },
  renderAdjust() {
    this.adjTxt = this.text(100, { h: 96, text: clock(this.adj), text_size: 72, align_v: hmUI.align.CENTER_V, color: theme.water })
    this.btn(240, t('oral.pick'), theme.card, () => {
      if (this.leaving) return
      this.leaving = true
      replace({ url: 'page/oral-picker', params: JSON.stringify({ date: selectedDate(), target: this.target, adj: this.adj }) })
    }, { x: 120, w: 240 })
    this.btn(310, t('oral.save'), theme.brand, () => this.saveAdjust(), { x: 120, w: 240 })
  },
  saveAdjust() {
    if (!setOralDuration(selectedDate(), this.target, this.adj)) showToast({ content: t('oral.syncToEdit') })
    this.open('detail')
  },
  onDestroy() {
    if (this.crownLock) clearTimeout(this.crownLock)
    this.crownLock = null
    try { offDigitalCrown?.() } catch (e) {}
    this.stopTimer()
    this.holdCancel()
    try { this.commit() } catch (e) { logError('oral', e) } // falha de storage não pode deixar tela acesa nem gesto registrado
    releaseScreen()
    try { offGesture?.() } catch (e) {}
  }
})
