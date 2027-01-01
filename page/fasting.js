import * as hmUI from '@zos/ui'
import { replace } from '@zos/router'
import { showToast, onDigitalCrown, offDigitalCrown } from '@zos/interaction'
import { getText as t } from '@zos/i18n'
import { BasePage } from '@zeppos/zml/base-page'
import { viewDay, loadCatalog, saveCatalog, saveDay, push, selectedDate, dayRelation } from '../utils/queue'
import { hhmm, dayLabel } from '../utils/time'
import { theme, datePill } from '../utils/theme'

const hm = (ms) => { const m = Math.max(0, Math.floor(ms / 60000)); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}` }
const CROWN_LOCK_MS = 150 // coroa dispara vários eventos por giro: uma ação (e uma gravação) por trava
const ARC = { x: 110, y: 64, w: 260, h: 260, start_angle: -90, end_angle: 270, line_width: 24 }

Page(BasePage({
  build() {
    const sel = selectedDate()
    const rel = dayRelation(sel)
    const isToday = rel === 'today'
    const D = viewDay(sel)
    const cat = loadCatalog()
    // Antes do primeiro sync vale o protocolo 16:8; depois, o que o servidor disse (pode ser nenhum).
    const prefs = cat ? cat.fastingPrefs : { fasting_type: '16:8', hours: 16 }
    const text = (p) => hmUI.createWidget(hmUI.widget.TEXT, { x: 40, w: 400, h: 50, text_size: 24, color: theme.text,
      align_h: hmUI.align.CENTER_H, text_style: hmUI.text_style.WRAP, ...p })
    text({ y: 18, h: 40, text: dayLabel(sel, new Date(), t).text, text_size: 22, color: datePill[rel].text })
    hmUI.createWidget(hmUI.widget.IMG, { x: 224, y: 96, src: 'icons/timer-outline.png' })
    const f = D.fasting
    // Outro dia: só o histórico do jejum daquele dia, sem timer nem botões.
    if (!isToday) return text({ y: 150, text: f ? `${hhmm(f.start_time)} - ${hhmm(f.target_end_time)}` : t(D.local ? 'dash.noDay' : 'fast.none'), color: theme.muted })
    if (f) {
      const start = Date.parse(f.start_time)
      const end = Date.parse(f.target_end_time)
      const now = Date.now()
      const pct = Math.min(100, Math.round(((now - start) / (end - start)) * 100))
      hmUI.createWidget(hmUI.widget.ARC, { ...ARC, color: theme.track })
      hmUI.createWidget(hmUI.widget.ARC_PROGRESS, { ...ARC, level: pct, color: pct >= 100 ? theme.success : theme.accent })
      const elapsed = text({ y: 140, text: hm(now - start), text_size: 52 })
      const remain = text({ y: 210, text: `${t('fast.remaining')} ${hm(end - now)}`, color: theme.muted })
      // Só o texto atualiza por minuto; o anel fica como foi desenhado. Limpo em onDestroy.
      this.timer = setInterval(() => {
        const at = Date.now()
        elapsed.setProperty(hmUI.prop.TEXT, hm(at - start))
        remain.setProperty(hmUI.prop.TEXT, `${t('fast.remaining')} ${hm(end - at)}`)
      }, 60000)
    } else {
      this.protocolTxt = text({ y: 150, text: prefs ? `${t('fast.protocol')} ${prefs.fasting_type}` : t('fast.noPrefs'), color: theme.muted })
    }
    if (!f && !prefs) return
    // Sem jejum ativo a coroa escolhe as horas do protocolo, gravando no catálogo (só muda no sync).
    onDigitalCrown?.({
      callback: (key, degree) => {
        if (f || this.crownLock || !degree) return
        this.crownLock = setTimeout(() => { this.crownLock = null }, CROWN_LOCK_MS)
        const hours = Math.max(1, Math.min(48, (Number(prefs.hours) || 16) + (degree > 0 ? 1 : -1)))
        prefs.hours = hours
        prefs.fasting_type = `${hours}:${Math.max(0, 24 - hours)}`
        if (cat) saveCatalog(cat)
        if (this.protocolTxt) this.protocolTxt.setProperty(hmUI.prop.TEXT, `${t('fast.protocol')} ${prefs.fasting_type}`)
      }
    })
    hmUI.createWidget(hmUI.widget.BUTTON, { x: 90, y: 360, w: 300, h: 64, radius: theme.radius, text_size: 26,
      text: t(f ? 'fast.end' : 'fast.start'), color: theme.text, normal_color: f ? theme.danger : theme.accent, press_color: theme.track,
      click_func: () => {
        // Cache otimista: a tela já reflete a ação antes do sync confirmar. Só hoje tem ação.
        if (f) { push('fast_end', { start_time: f.start_time, target_end_time: f.target_end_time, fasting_type: f.fasting_type }, sel); D.fasting = null } else {
          const target = new Date(Date.now() + (Number(prefs.hours) || 16) * 3600e3).toISOString()
          push('fast_start', { fasting_type: prefs.fasting_type, target_end_time: target }, sel)
          D.fasting = { start_time: new Date().toISOString(), target_end_time: target, fasting_type: prefs.fasting_type, status: 'active' }
        }
        saveDay(D)
        showToast({ content: t('list.registered') })
        replace({ url: 'page/fasting' })
      } })
  },
  onDestroy() {
    clearInterval(this.timer)
    clearTimeout(this.crownLock)
    this.crownLock = null
    offDigitalCrown?.()
  }
}))
