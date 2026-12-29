// Atalho no mostrador: resumo do dia em cache e um botão que abre o app.
// Widget não sincroniza (sem dados em tempo real por BLE): lê o Day que as páginas já gravaram (utils/queue.js).
import * as hmUI from '@zos/ui'
import { push } from '@zos/router'
import { getText as t } from '@zos/i18n'
import { loadDay, todayStr } from '../utils/queue'
import { theme } from '../utils/theme'
import { doseText } from '../utils/time'
import { waterText } from '../utils/units'
import { logError } from '../utils/log'

const W = 480, H = 480

// Resumo do dia em números/rótulos prontos. Sem `export`: entrada do relógio vira CommonJS e `exports` não existe lá.
function summarize(day) {
  if (!day || day.local) return null // sem leitura do servidor não há resumo
  const cal = day.calories || { eaten: 0, burned: 0, remaining: 0, goal: 0 }
  const water = day.water || { ml: 0, goal_ml: 0 }
  const next = (day.doses || []).filter((d) => !d.done)
    .sort((a, b) => a.scheduled_for.localeCompare(b.scheduled_for))[0]
  return {
    over: cal.remaining < 0,
    remaining: Math.abs(cal.remaining || 0),
    pct: Math.min(100, Math.round(((cal.eaten || 0) / (cal.goal || 1)) * 100)),
    eaten: cal.eaten || 0,
    burned: cal.burned || 0,
    water,
    waterUnit: day.units && day.units.water,
    waterPct: Math.min(1, (water.ml || 0) / (water.goal_ml || 1)),
    dose: next ? `${t('dash.meds')}: ${doseText(next.scheduled_for, next.label)}` : `${t('dash.meds')}: ${t('dash.noDoses')}`
  }
}

const msg = (e) => String((e && e.message) || e).slice(0, 80)

// Helpers de módulo (não métodos do SecondaryWidget): NÃO verificado se o runtime expõe métodos próprios em `this`.
let widgets = []
const add = (type, p) => { const w = hmUI.createWidget(type, p); widgets.push(w); return w }
const text = (p) => add(hmUI.widget.TEXT, { color: theme.text, text_size: 22, align_h: hmUI.align.CENTER_H, ...p })
const clear = () => { widgets.forEach((w) => hmUI.deleteWidget(w)); widgets = [] }

// Parte fixa: desenhada antes de qualquer leitura de dados, para o widget nunca ficar todo preto.
function frame() {
  add(hmUI.widget.FILL_RECT, { x: 0, y: 0, w: W, h: H, color: theme.bg })
  text({ x: 0, y: 26, w: W, h: 28, text: 'SparkyFitness', text_size: 20, color: theme.muted })
  // O botão existe em todos os estados: é a saída para registrar/consultar no app.
  add(hmUI.widget.BUTTON, { x: 130, y: 392, w: 220, h: 44, radius: 22, text: t('widget.open'),
    text_size: 22, color: theme.text, normal_color: theme.brand, press_color: theme.over,
    click_func: () => push({ url: 'page/index' }) })
}

// Erro na parte variável (ou no App): mantém a parte fixa e mostra o texto. Sem laço se o próprio fallback falhar.
function fail(e) {
  logError('widget', e)
  try {
    clear()
    frame()
    text({ x: 70, y: 150, w: 340, h: 120, text: msg(e), color: theme.over, text_style: hmUI.text_style.WRAP })
  } catch (_) { /* nada mais a fazer */ }
}

// Parte variável: depende do cache do dia.
function body(s) {
  if (!s) {
    add(hmUI.widget.IMG, { x: 190, y: 160, src: 'logo.png' })
    text({ x: 40, y: 260, w: 400, h: 96, text: t('dash.syncToDownload'), color: theme.muted, text_style: hmUI.text_style.WRAP })
    return
  }

  // Anel de calorias, como no dashboard: gasto/consumo sobre a meta.
  add(hmUI.widget.ARC, { x: 150, y: 80, w: 180, h: 180, start_angle: -90, end_angle: 270, line_width: 16, color: theme.track })
  add(hmUI.widget.ARC_PROGRESS, { x: 150, y: 80, w: 180, h: 180, start_angle: -90, end_angle: 270, line_width: 16,
    level: s.pct, color: s.over ? theme.over : theme.calories })
  text({ x: 150, y: 134, w: 180, h: 56, text: String(s.remaining), text_size: 44, color: s.over ? theme.over : theme.text })
  text({ x: 150, y: 190, w: 180, h: 26, text: t(s.over ? 'dash.over' : 'dash.remaining'), text_size: 20, color: theme.muted })
  text({ x: 40, y: 268, w: 190, h: 28, text: `${t('dash.eaten')} ${s.eaten}` })
  text({ x: 250, y: 268, w: 190, h: 28, text: `${t('dash.burned')} ${s.burned}` })

  add(hmUI.widget.IMG, { x: 62, y: 306, src: 'icons/water.png' })
  text({ x: 104, y: 308, w: 314, h: 28, text: waterText(s.water.ml, s.water.goal_ml, s.waterUnit, t), color: theme.water })
  add(hmUI.widget.FILL_RECT, { x: 70, y: 340, w: 340, h: 8, radius: 4, color: theme.track })
  add(hmUI.widget.FILL_RECT, { x: 70, y: 340, w: Math.round(340 * s.waterPct), h: 8, radius: 4, color: theme.water })

  // Uma linha com reticências pela largura real (ELLIPSIS existe em @zos/ui): a corda do círculo é curta aqui.
  text({ x: 70, y: 352, w: 340, h: 28, text: s.dose, text_style: hmUI.text_style.ELLIPSIS })
}

// Erro de boot gravado pelo app.js. Se o próprio getApp() lançar (App não subiu), isso vira a linha `app:` e o resumo segue.
function bootError() {
  try {
    const app = typeof getApp === 'function' ? getApp() : null
    return app && app._options && app._options.globalData && app._options.globalData.bootError
  } catch (e) { return e }
}

SecondaryWidget({
  state: {},
  build() {
    widgets = []
    try {
      frame()
      const boot = bootError()
      body(summarize(loadDay(todayStr())))
      // O cache do dia não depende do BLE: os dados aparecem mesmo com o App em erro; o erro vai numa linha discreta no topo.
      if (boot) text({ x: 110, y: 58, w: 260, h: 24, text: 'app: ' + msg(boot), text_size: 18, color: theme.over, text_style: hmUI.text_style.ELLIPSIS })
    } catch (e) { fail(e) }
  },
  // Sai do foco e volta: os números podem ter mudado no app enquanto isso.
  onResume() {
    clear()
    this.build()
  },
  onDestroy() {
    clear()
  }
})
