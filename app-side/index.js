import { BaseSideService, settingsLib } from '@zeppos/zml/base-side'
import { fetchCatalog, fetchDay, fetchAlarms, sendEntry } from './api'
import { dayStr } from './doses'
import { clampSnooze } from '../utils/snooze'
import { clampOralGoal } from '../utils/oral-goal'
import { clampSyncRoute } from '../utils/sync-route'
import { logPhone, mergeWatch } from './log'
import { sendOnce } from './sent'

// Preferências da página de configurações do app no celular. No sync Wi-Fi o relógio não
// passa por aqui, então o método `config` devolve só isto, sem tocar na rede.
const readConfig = () => ({
  server: settingsLib.getItem('server') || '',
  apiKey: settingsLib.getItem('apiKey') || '',
  sensorMode: settingsLib.getItem('sensorMode') || 'health-connect',
  // Escolhido no app do celular; padrão e faixa definidos em utils/snooze.js.
  snoozeMinutes: clampSnooze(settingsLib.getItem('snoozeMinutes')),
  // Meta de vibração da escovação em minutos (0 = desligada); regra em utils/oral-goal.js.
  oralGoalMinutes: clampOralGoal(settingsLib.getItem('oralGoalMinutes')),
  // Prioridade celular × Wi-Fi do relógio; regra em utils/sync-route.js.
  syncRoute: clampSyncRoute(settingsLib.getItem('syncRoute'))
})

AppSideService(BaseSideService({
  // O ZML chama onSettingsChange quando o Zepp inicia o side service por mudança de configuração; sem ele lança TypeError e o app fecha a tela.
  onSettingsChange() {},
  async onRequest(req, res) {
    const config = readConfig()
    const params = req.params || {}
    // logsOk: o celular guardou os logs que o relógio mandou (#61); sem ele o relógio os mantém para o próximo envio.
    const ok = () => (mergeWatch(params.logs) ? { logsOk: true } : {})
    if (req.method === 'config') return res(null, { config, ...ok() })
    if (req.method === 'day') {
      try {
        res(null, { day: await fetchDay(params.date) })
      } catch (err) {
        logPhone('e', 'day', err)
        res(null, { error: err.message })
      }
      return
    }
    if (req.method !== 'sync') {
      logPhone('w', 'request', 'err.badMethod')
      return res(null, { error: 'err.badMethod' })
    }
    // Logs do relógio entram antes dos registros: ficam guardados mesmo se o envio falhar (#61).
    const logsOk = ok()
    const sensorMode = config.sensorMode
    const synced = []
    const seen = new Map() // day-summary por data, para a conferência do POST de oral
    try {
      for (const e of params.entries || []) {
        // Fora do modo direto, 'health' fica no Health Connect: não envia, mas confirma o id para o relógio descartar.
        if (e.type !== 'health' || sensorMode === 'direct') await sendOnce(e.id, () => sendEntry(e, seen))
        synced.push(e.id)
      }
      res(null, {
        synced,
        catalog: await fetchCatalog(),
        day: await fetchDay(params.date || dayStr(new Date())),
        alarms: await fetchAlarms(),
        sensorMode,
        config,
        ...logsOk
      })
    } catch (err) {
      logPhone('e', 'sync', err)
      res(null, { synced, error: err.message, ...(err.offline ? { offline: true } : {}), sensorMode, config, ...logsOk })
    }
  }
}))
