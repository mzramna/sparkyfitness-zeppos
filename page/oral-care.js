// Timer de escovação: conta o tempo em memória e só enfileira ao concluir.
// Fechar a página antes de concluir descarta a sessão (nada vai para o servidor).
import * as hmUI from '@zos/ui'
import { replace } from '@zos/router'
import { getText as t } from '@zos/i18n'
import { loadToday, saveToday, push } from '../utils/queue'
import { theme } from '../utils/theme'

const GOAL_SECONDS = 120

const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
// Hora local do relógio (completed_at é ISO em UTC, como o resto da fila).
const hhmmOf = (iso) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null
    : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

Page({
  onInit() {
    this.startedAt = null
    this.timer = null
  },
  build() {
    const T = loadToday()
    const c = hmUI.createWidget(hmUI.widget.VIEW_CONTAINER, { x: 0, y: 0, w: 480, h: 480, scroll_enable: 1 })
    const text = (y, p) => c.createWidget(hmUI.widget.TEXT, { x: 40, y, w: 400, h: 60, text_size: 30,
      color: theme.text, align_h: hmUI.align.CENTER_H, ...p })
    c.createWidget(hmUI.widget.IMG, { x: 220, y: 4, src: 'icons/timer-outline.png' })
    text(44, { text: t('oral.title'), text_size: 32 })
    this.countTxt = text(104, { text: this.countLabel(T), text_size: 22, color: theme.muted })
    this.timeTxt = text(160, { text: clock(0), text_size: 56, color: theme.water })
    this.btn = c.createWidget(hmUI.widget.BUTTON, { x: 50, y: 260, w: 380, h: 70, radius: theme.radius,
      text: t('oral.start'), text_size: 26, color: theme.text, normal_color: theme.brand, press_color: theme.track,
      click_func: () => this.toggle() })
    text(350, { text: t('oral.hint'), text_size: 20, color: theme.muted, text_style: hmUI.text_style.WRAP })
  },
  countLabel(T) {
    if (!T || !T.oral) return t('oral.none')
    return `${t('oral.count')}: ${T.oral.count}${T.oral.last_at ? ` · ${T.oral.last_at}` : ''}`
  },
  toggle() {
    if (this.startedAt) return this.finish()
    this.startedAt = Date.now()
    this.btn.setProperty(hmUI.prop.TEXT, t('oral.done'))
    this.timer = setInterval(() => this.tick(), 1000)
  },
  tick() {
    const seconds = Math.floor((Date.now() - this.startedAt) / 1000)
    this.timeTxt.setProperty(hmUI.prop.TEXT, clock(Math.max(0, seconds)))
    return seconds
  },
  finish() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    const seconds = Math.min(3600, Math.max(1, Math.round((Date.now() - this.startedAt) / 1000)))
    const completedAt = new Date().toISOString()
    this.startedAt = null
    const n = push('oral', { kind: 'brushing', duration_seconds: seconds, completed_at: completedAt })
    const T = loadToday()
    if (T) {
      T.oral = { count: (Number(T.oral && T.oral.count) || 0) + 1, last_at: hhmmOf(completedAt) }
      saveToday(T)
    }
    replace({ url: 'page/index' })
    return n
  },
  onDestroy() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }
})

export { GOAL_SECONDS, clock }
