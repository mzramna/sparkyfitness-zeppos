import { BaseSideService, settingsLib } from '@zeppos/zml/base-side'
import { fetchToday, sendEntry } from './api'

// Preferências da página de configurações do app no celular. No sync Wi-Fi o relógio não
// passa por aqui, então o método `config` devolve só isto, sem tocar na rede.
const readConfig = () => ({
  server: settingsLib.getItem('server') || '',
  apiKey: settingsLib.getItem('apiKey') || '',
  sensorMode: settingsLib.getItem('sensorMode') || 'health-connect',
  // Escolhido no app do celular (página de configurações do Zepp); 10 é o padrão.
  snoozeMinutes: Number(settingsLib.getItem('snoozeMinutes')) || 10
})

AppSideService(BaseSideService({
  async onRequest(req, res) {
    const config = readConfig()
    if (req.method === 'config') return res(null, { config })
    if (req.method !== 'sync') return res(null, { error: 'método inválido' })
    const sensorMode = config.sensorMode
    const synced = []
    try {
      for (const e of (req.params && req.params.entries) || []) {
        // Fora do modo direto, 'health' fica no Health Connect: não envia, mas confirma o id para o relógio descartar.
        if (e.type !== 'health' || sensorMode === 'direct') await sendEntry(e)
        synced.push(e.id)
      }
      const today = await fetchToday()
      today.sensorMode = sensorMode
      res(null, { synced, today, sensorMode, config })
    } catch (err) {
      res(null, { synced, error: err.message, sensorMode, config })
    }
  }
}))
