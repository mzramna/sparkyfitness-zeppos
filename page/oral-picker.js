// Seletor nativo de minutos/segundos do ajuste do histórico oral. Fica em página própria porque um
// WIDGET_PICKER não pode ser apagado nem escondido (deixa a tela preta): só sai quando a página é
// destruída. Volta a page/oral-care por replace, com o contexto todo em params (a anterior não é preservada).
import * as hmUI from '@zos/ui'
import { replace } from '@zos/router'
import { getText as t } from '@zos/i18n'
import { onGesture, offGesture, GESTURE_RIGHT } from '@zos/interaction'
import { theme } from '../utils/theme'
import { clampOralSeconds as clamp } from '../utils/oral-goal'

const nums = (n) => Array.from({ length: n }, (_, i) => String(i))

Page({
  onInit(params) {
    let c = {}
    try { c = (typeof params === 'string' ? JSON.parse(params) : params) || {} } catch (e) {}
    this.ctx = c
    this.orig = clamp(c.adj)
    this.pick = [Math.floor(this.orig / 60), this.orig % 60]
  },
  build() {
    try { onGesture?.({ callback: (e) => this.onSwipe(e) }) } catch (e) {}
    hmUI.createWidget(hmUI.widget.WIDGET_PICKER, { nb_of_columns: 2, title: t('oral.adjust'),
      data_config: [
        { data_array: nums(61), init_val_index: this.pick[0], unit: t('oral.min'), support_loop: true },
        { data_array: nums(60), init_val_index: this.pick[1], unit: t('oral.sec'), support_loop: true }
      ],
      // Doc (API 3.0+): (picker, event_type, column_index, select_index), 2 = item escolhido. Só validável no relógio.
      picker_cb: (picker, event, col, idx) => { if (event === 2 && (col === 0 || col === 1) && Number.isInteger(idx) && idx >= 0) this.pick[col] = idx } })
    // Acima da barra nativa com ✓ (a partir de y≈383 no 480x480).
    hmUI.createWidget(hmUI.widget.BUTTON, { x: 140, y: 305, w: 200, h: 56, radius: theme.radius, text: t('oral.ok'), text_size: 24,
      color: theme.text, normal_color: theme.brand, press_color: theme.track,
      click_func: () => this.back(this.pick[0] * 60 + this.pick[1]) })
  },
  back(seconds) {
    const { date, target } = this.ctx
    replace({ url: 'page/oral-care', params: JSON.stringify({ date, target, seconds: clamp(seconds) }) })
  },
  // Deslizar à direita sai sem alterar os segundos.
  onSwipe(e) {
    if (e !== GESTURE_RIGHT) return false
    this.back(this.orig)
    return true
  },
  onDestroy() {
    try { offGesture?.() } catch (e) {}
  }
})
