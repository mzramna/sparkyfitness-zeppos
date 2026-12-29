import * as hmUI from '@zos/ui'
import { push as navigate, replace } from '@zos/router'
import { showToast, onGesture, offGesture, GESTURE_LEFT } from '@zos/interaction'
import { getText as t } from '@zos/i18n'
import { BasePage } from '@zeppos/zml/base-page'
import { load, remove, catalogOrEmpty, saveCatalog, loadDay, viewDay, saveDay, selectedDate, setSel, shiftDate, dayRelation, addWater, applyPending } from '../utils/queue'
import { saveConfig, loadConfig, wifiStatus, directSync } from '../utils/direct-sync'
import { clampSyncRoute, routeOrder, runSync } from '../utils/sync-route'
import { theme, datePill } from '../utils/theme'
import { collectHealth } from '../utils/sensors'
import { scheduleReminders, topUpReminders, MAX_ALARMS } from '../utils/reminders'
import { doseText, dayLabel } from '../utils/time'
import { fmt, num, errText, phaseText } from '../utils/i18n'
import { waterText, weightText } from '../utils/units'
import { readParams } from '../utils/params'
import { withSyncLock, appState } from '../utils/sync-lock'
import { logError, logWarn, loadLogs, ackLogs } from '../utils/log'

const MACROS = ['protein', 'carbs', 'fat', 'fiber']
// Sair do painel fica marcado no app: a resposta atrasada de um dia não pode dar replace() por cima de outra página.
const open = (p) => { appState().away = true; navigate(p) }

// Layout em px (tela redonda de 480): o cabeçalho de dias fica em y 56..120, onde o círculo ainda cabe ‹ e › de 64 px.
Page(BasePage({
  onInit(p) {
    this.params = readParams(p)
    // Completa a janela de lembretes com os horários do catálogo: vale sem rede. A guarda de
    // 6 h dentro de topUpReminders evita IPC a cada abertura do painel.
    try { topUpReminders(new Date(), MAX_ALARMS) } catch (e) { logError('reminders', e) }
  },
  build() {
    appState().away = false
    const sel = selectedDate()
    const rel = dayRelation(sel)
    const isToday = rel === 'today'
    const T = viewDay(sel)
    const cat = catalogOrEmpty()
    // shortcut: VIEW_CONTAINER (API 3.6+) scroll não testado em hardware; trocar por y fixo se não rolar.
    const c = hmUI.createWidget(hmUI.widget.VIEW_CONTAINER, { x: 0, y: 0, w: 480, h: 480, scroll_enable: 1 })
    const text = (p) => c.createWidget(hmUI.widget.TEXT, { color: theme.text, text_size: 22, align_h: hmUI.align.CENTER_H, ...p })
    const btn = (y, label, color, click, p) => c.createWidget(hmUI.widget.BUTTON, { x: 50, y, w: 380, h: 64,
      radius: theme.radius, text: label, text_size: 24, color: theme.text, normal_color: color, press_color: theme.track,
      click_func: click, ...p })
    const bar = (y, pct, color, p) => {
      c.createWidget(hmUI.widget.FILL_RECT, { y, h: 10, radius: 5, color: theme.track, ...p })
      return c.createWidget(hmUI.widget.FILL_RECT, { y, h: 10, radius: 5, color, ...p, w: Math.round(p.w * Math.min(pct, 1)) })
    }
    // Cartão: ícone à esquerda num fundo da mesma cor; o botão começa em x=110 porque o texto do BUTTON é centralizado,
    // então fundo e ícone também disparam o clique (CLICK_UP: no VIEW_CONTAINER rolável, CLICK_DOWN dispararia no início do arrasto).
    const card = (y, label, src, click, color = theme.card) => {
      // Trava: se o firmware propagar o toque do ícone/botão ao fundo, ignora o 2º clique do cartão em <300 ms, em qualquer ordem.
      let last = 0
      const once = () => { const n = Date.now(); if (n - last >= 300) { last = n; click() } }
      const bg = c.createWidget(hmUI.widget.FILL_RECT, { x: 50, y, w: 380, h: 64, radius: theme.radius, color })
      const icon = c.createWidget(hmUI.widget.IMG, { x: 66, y: y + 12, src })
      bg.addEventListener(hmUI.event.CLICK_UP, once)
      icon.addEventListener(hmUI.event.CLICK_UP, once)
      return btn(y, label, color, once, { x: 110, w: 320 })
    }
    const syncLabel = (n) => `${t('dash.sync')} (${n})`

    // Cabeçalho de dias: ‹ [pílula] ›. Toque na pílula volta para hoje. Pílula: borda de 1 px = FILL_RECT atrás do botão.
    const p = datePill[rel]
    btn(56, '‹', theme.card, () => this.go(-1), { x: 92, w: 64, text_size: 40 })
    if (p.border) c.createWidget(hmUI.widget.FILL_RECT, { x: 164, y: 56, w: 152, h: 64, radius: 32, color: p.border })
    btn(57, dayLabel(sel, new Date(), t).text, p.fill, () => { setSel(null); replace({ url: 'page/index' }) },
      { x: 165, w: 150, h: 62, radius: 31, text_size: 22, color: p.text })
    btn(56, '›', theme.card, () => this.go(1), { x: 324, w: 64, text_size: 40 })

    const { water } = T
    // Dia `local` (sem leitura do servidor): no lugar do anel e dos macros fica o aviso, e o registro sobe.
    const top = T.local ? 370 : 569
    if (T.local) {
      c.createWidget(hmUI.widget.IMG, { x: 180, y: 136, src: 'logo.png' })
      text({ x: 40, y: 260, w: 400, h: 100, text: t(isToday ? 'dash.syncToDownload' : this.params?.failed === sel ? 'dash.noDay' : 'dash.loading'),
        color: theme.muted, text_style: hmUI.text_style.WRAP })
    } else {
      const { calories: cal, macros } = T
      const over = cal.remaining < 0
      c.createWidget(hmUI.widget.ARC, { x: 140, y: 136, w: 200, h: 200, start_angle: -90, end_angle: 270, line_width: 18, color: theme.track })
      c.createWidget(hmUI.widget.ARC_PROGRESS, { x: 140, y: 136, w: 200, h: 200, start_angle: -90, end_angle: 270, line_width: 18,
        level: Math.min(100, Math.round((cal.eaten / (cal.goal || 1)) * 100)), color: over ? theme.over : theme.calories })
      text({ x: 160, y: 206, w: 160, h: 50, text: String(Math.abs(cal.remaining)), text_size: 40, color: over ? theme.over : theme.text })
      text({ x: 160, y: 256, w: 160, h: 30, text: t(over ? 'dash.over' : 'dash.remaining'), text_size: 18, color: theme.muted })
      text({ x: 50, y: 346, w: 190, h: 30, text: `${t('dash.eaten')} ${cal.eaten}` })
      text({ x: 240, y: 346, w: 190, h: 30, text: `${t('dash.burned')} ${cal.burned}` })

      MACROS.forEach((m, i) => {
        const ry = 396 + i * 40
        const { value, goal } = macros[m]
        text({ x: 60, y: ry, w: 100, h: 30, text: t(`dash.${m}`), text_size: 20, color: theme.muted, align_h: hmUI.align.LEFT })
        bar(ry + 10, value / (goal || 1), theme[m], { x: 165, w: 150 })
        text({ x: 320, y: ry, w: 100, h: 30, text: `${value}/${goal}`, text_size: 20 })
      })
    }

    c.createWidget(hmUI.widget.IMG, { x: 50, y: top, src: 'icons/water.png' })
    text({ x: 96, y: top + 7, w: 84, h: 30, text: t('dash.water'), align_h: hmUI.align.LEFT })
    this.waterTxt = text({ x: 180, y: top + 7, w: 240, h: 30, text: waterText(water.ml, water.goal_ml, T.units?.water, t), color: theme.water })
    this.waterBar = water.goal_ml == null ? null : bar(top + 47, water.ml / (water.goal_ml || 1), theme.water, { x: 70, w: 340 })
    const containers = cat.containers || []
    const prim = containers.find((k) => k.is_primary) || containers[0]
    const add = (ch) => () => {
      const n = addWater(prim, ch, sel)
      const w = loadDay(sel).water
      this.waterTxt.setProperty(hmUI.prop.TEXT, waterText(w.ml, w.goal_ml, T.units?.water, t))
      this.waterBar?.setProperty(hmUI.prop.W, Math.round(340 * Math.min(w.ml / (w.goal_ml || 1), 1)))
      this.syncBtn.setProperty(hmUI.prop.TEXT, syncLabel(n))
    }
    if (prim) {
      btn(top + 67, '−', theme.card, add(-1), { x: 70, w: 160 })
      btn(top + 67, '+', theme.card, add(1), { x: 250, w: 160 })
    }

    // Coroa fica livre para rolar o VIEW_CONTAINER: somar água a cada passo da coroa gravava a fila
    // no storage dezenas de vezes por giro e travava a tela. O deslize à esquerda abre a água.
    try {
      onGesture?.({
        callback: (event) => {
          if (event === GESTURE_LEFT) {
            open({ url: 'page/list', params: JSON.stringify({ key: 'water' }) })
            return true
          }
          return false
        }
      })
    } catch (e) {}

    const next = T.doses.filter((d) => !d.done).sort((a, b) => a.scheduled_for.localeCompare(b.scheduled_for))[0]
    const go = (key) => () => open({ url: 'page/list', params: JSON.stringify({ key }) })
    // Ícones e cores como no app Android (Icon.tsx); ciclo usa folha, não gota, como no app.
    const cards = [
      [`${t('dash.meds')}: ${next ? doseText(next.scheduled_for, next.label) : T.local && !cat.medications.length ? '-' : t('dash.noDoses')}`, 'icons/medkit-outline.png', go('meds')],
      [`${t('dash.weight')}: ${T.weight && T.weight.value != null ? weightText(T.weight.value, T.units?.weight, t) : '-'}`, 'icons/medkit-outline.png', go('weight')],
      [`${t('dash.cycle')}: ${T.cycle ? `${T.cycle.phase != null ? phaseText(T.cycle.phase, t) : '-'}${T.cycle.cycleDay != null ? ` ${T.cycle.cycleDay}` : ''}` : '-'}`, 'icons/leaf-outline.png', go('cycle')],
      // Somente leitura: a glicemia é medida pelo CGM, não digitada no relógio.
      ...(T.glucose ? [[`${t('dash.glucose')}: ${num(T.glucose.value, t)} ${T.glucose.unit}`, 'icons/water.png', () => {}]] : []),
      [t('dash.mood'), 'icons/happy-outline.png', go('mood')],
      [t('dash.symptom'), 'icons/medkit-outline.png', go('symptom')],
      [`${t('dash.oral')}: ${T.oral ? `${T.oral.count}×${T.oral.last_at ? ` ${T.oral.last_at}` : ''}` : '-'}`, 'icons/timer-outline.png', () => open({ url: 'page/oral-care' })],
      [t('dash.food'), 'icons/restaurant.png', go('food')],
      [`${t('dash.fasting')}: ${T.fasting ? t('dash.active') : '-'}`, 'icons/timer-outline.png', () => open({ url: 'page/fasting' })]
    ]
    let y = top + 147
    cards.forEach(([label, src, click]) => { card(y, label, src, click); y += 72 })
    this.syncBtn = card(y, syncLabel(load().length), 'icons/sync.png', () => this.sync(), theme.brand)
    // folga para o botão não ficar preso na curva da tela
    text({ x: 0, y: y + 70, w: 480, h: 60, text: '' })
  },
  // Troca o dia (‹ ›). Reconstrói já; sem leitura do servidor, mostra 'carregando' e pede o dia ao celular.
  go(n) {
    const next = shiftDate(selectedDate(), n)
    setSel(dayRelation(next) === 'today' ? null : next)
    replace({ url: 'page/index' })
    const cached = loadDay(next)
    if (dayRelation(next) !== 'today' && (!cached || cached.local)) this.fetchDay(next)
  },
  fetchDay(date) {
    // Falha (ou sem celular) vira o texto 'sem dados' no lugar de 'carregando'; a tela só é refeita se o dia ainda for o selecionado.
    const show = (failed) => {
      if (selectedDate() !== date || appState().away) return
      replace(failed ? { url: 'page/index', params: JSON.stringify({ failed: date }) } : { url: 'page/index' })
    }
    this.request({ method: 'day', params: { date } })
      .then(({ day, error }) => {
        if (day) saveDay(applyPending(day))
        else showToast({ content: error ? `${t('dash.error')}: ${errText(error, t)}` : t('dash.disconnected') }) // erro do celular já ficou registrado lá
        show(!day)
      }, (err) => { logWarn('day', err); showToast({ content: t('dash.disconnected') }); show(true) })
  },
  // Trava (#69): o pedido leva até 60 s e cada toque reenviaria a fila inteira, duplicando registros no
  // servidor. Com um sync em andamento (mesmo iniciado por outra instância da página), o toque só repete o aviso.
  sync() {
    return withSyncLock(() => this.syncOnce(), () => showToast({ content: t('dash.syncing') }))
  },
  async syncOnce() {
    showToast({ content: t('dash.syncing') })
    // Falha de sensor não pode impedir o envio do que já está na fila.
    try { await collectHealth() } catch (e) { logWarn('sensors', e) }
    const date = selectedDate()

    // Os logs pendentes (#61) vão junto e só saem do relógio quando o celular diz que os guardou (logsOk).
    const doBleSync = () => {
      const logs = loadLogs()
      return this.request({ method: 'sync', params: logs.length ? { entries: load(), date, logs } : { entries: load(), date } }, { timeout: 60000 })
        .then((res) => {
          if (res && res.config) saveConfig(res.config)
          if (res && res.logsOk) ackLogs(logs)
          return res || {}
        })
    }

    // O tempo de adiamento é escolhido no app do celular; no Wi-Fi o sync não passa pelo
    // app-side, então buscamos só a configuração em segundo plano (não bloqueia o envio).
    // Leva os logs junto: no Wi-Fi puro é a única ida ao celular.
    const refreshConfig = () => {
      const logs = loadLogs()
      return this.request(logs.length ? { method: 'config', params: { logs } } : { method: 'config' }, { timeout: 5000 })
        .then((r) => {
          if (r && r.config) saveConfig(r.config)
          if (r && r.logsOk) ackLogs(logs)
        })
        .catch(() => {})
    }

    // Rotas: a ordem vem de config.syncRoute (padrão: celular primeiro, Wi-Fi como reserva).
    // fallback = rota indisponível. Códigos 1/2/3 da ZML (sem resposta em ≤5 s, Bluetooth caído, serviço
    // parado) ou `offline` (celular sem internet). Erro do servidor e código 4 (timeout depois do envio)
    // ficam na mesma rota: o pedido pode estar em voo e reenviar duplicaria.
    const mode = clampSyncRoute(loadConfig().syncRoute)
    let phoneRes, refreshed = false
    const phone = async () => {
      try {
        const res = await doBleSync()
        return { res: (phoneRes = res), fallback: !!res.offline }
      } catch (err) {
        logWarn('sync', err)
        return { res: (phoneRes = { synced: [], disconnected: true }), fallback: [1, 2, 3].includes(err && err.code) }
      }
    }
    const wifi = async () => {
      let st = wifiStatus()
      // Sem servidor no relógio só no Wi-Fi puro: busca a config no celular antes de desistir (só lê preferências).
      if (st === 'no-config' && mode === 'wifi-only') { refreshed = true; await refreshConfig(); st = wifiStatus() }
      // Relógio sem fetch como reserva do celular: mostra o motivo do celular, não um aviso de Wi-Fi que o modelo nem tem.
      if (st === 'no-fetch' && phoneRes) return { res: phoneRes, fallback: false }
      if (st !== 'ok') return { res: { synced: [], wifi: st }, fallback: true }
      const res = await directSync(load(), date)
      return { res, fallback: !!res.offline }
    }

    // before: o que a primeira rota confirmou antes de a reserva assumir (entra na contagem do toast).
    let before = 0
    const { res, route, unavailable } = await runSync(routeOrder(mode), { phone, wifi }, (r) => {
      before += (r.synced || []).length
      remove(r.synced || [])
    })
    // O celular não entrou na rota: busca a config em segundo plano para o relógio não ficar preso (ex.: wifi-only
    // com chave trocada, Wi-Fi fora ou relógio sem fetch). Só lê preferências; não reenvia nada.
    if (route === 'wifi' && !unavailable.includes('phone') && !refreshed) refreshConfig()
    const { synced = [], catalog, day, alarms, error } = res
    remove(synced)
    const down = unavailable.length > 1 ? t('dash.bothDown')
      : res.wifi ? (res.wifi === 'no-fetch' ? t('dash.wifiNoFetch') : t('dash.wifiNoConfig'))
        : res.disconnected ? t('dash.disconnected') : ''
    if (down) {
      showToast({ content: down })
      // A primeira rota pode ter confirmado parte da fila antes de cair: refaz a tela para o contador do botão.
      if (before) replace({ url: 'page/index' })
      return
    }
    if (catalog) saveCatalog(catalog)
    // applyPending reaplica o que foi registrado durante os até 60 s de espera (a fila já sem os confirmados).
    if (day) {
      saveDay(applyPending(day))
      if (Array.isArray(alarms)) try { scheduleReminders(alarms) } catch (e) { logError('reminders', e) }
    }
    // alarms null = busca de remédios falhou: os alarmes existentes ficam e o usuário é avisado.
    // Erro pelo celular já ficou registrado lá (s = 'p'); aqui só o do Wi-Fi direto.
    if (error && route !== 'phone') logError('sync', error)
    const stale = alarms === null ? ` (${t('dash.remindersStale')})` : ''
    showToast({ content: error ? `${t('dash.error')}: ${errText(error, t)}` : `${fmt(t('fmt.sent'), { n: before + synced.length, via: route === 'phone' ? t('dash.viaPhone') : t('dash.viaWifi') })}${stale}` })
    replace({ url: 'page/index' })
  },
  onDestroy() {
    offGesture?.()
  }
}))
