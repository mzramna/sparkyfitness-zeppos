import { MessageBuilder } from '../shared/message'
import { fetchToday, fetchAlarms, sendEntry } from './api'

const messageBuilder = new MessageBuilder()

function getSetting(key) {
  if (typeof settings !== 'undefined' && settings.settingsStorage) {
    return settings.settingsStorage.getItem(key)
  }
  if (typeof settingsStorage !== 'undefined') {
    return settingsStorage.getItem(key)
  }
  return null
}

AppSideService({
  onInit() {
    messageBuilder.listen(() => {})
    messageBuilder.on('request', async (ctx) => {
      // Fora do try: no erro o relógio ainda precisa saber o que o servidor já gravou (#70).
      const synced = []
      try {
        const payload = messageBuilder.buf2Json(ctx.request.payload)
        const sensorMode = getSetting('sensorMode') || 'health-connect'
        const config = {
          server: getSetting('server') || '',
          apiKey: getSetting('apiKey') || '',
          sensorMode
        }
        if (payload.method === 'sync') {
          for (const e of (payload.params && payload.params.entries) || []) {
            if (e.type !== 'health' || sensorMode === 'direct') await sendEntry(e)
            synced.push(e.id)
          }
          const [today, alarms] = await Promise.all([fetchToday(), fetchAlarms()])
          today.sensorMode = sensorMode
          ctx.response({ data: { synced, today, alarms, sensorMode, config } })
        } else {
          ctx.response({ data: { error: 'err.badMethod', config } })
        }
      } catch (err) {
        const sensorMode = getSetting('sensorMode') || 'health-connect'
        const config = {
          server: getSetting('server') || '',
          apiKey: getSetting('apiKey') || '',
          sensorMode
        }
        // Como no moderno: o relógio tira da fila o que já foi gravado antes da falha.
        ctx.response({ data: { synced, error: err.message, config } })
      }
    })
  },
  onRun() {},
  onDestroy() {}
})
