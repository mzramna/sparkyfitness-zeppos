import { BaseSideService, settingsLib } from '@zeppos/zml/base-side'
import { fetchCatalog, fetchDay, fetchAlarms, sendEntry } from './api'
import { dayStr } from './doses'

AppSideService(BaseSideService({
  async onRequest(req, res) {
    const params = req.params || {}
    if (req.method === 'day') {
      try {
        res(null, { day: await fetchDay(params.date) })
      } catch (err) {
        res(null, { error: err.message })
      }
      return
    }
    if (req.method !== 'sync') return res(null, { error: 'método inválido' })
    const synced = []
    const sensorMode = settingsLib.getItem('sensorMode') || 'health-connect'
    try {
      for (const e of params.entries || []) {
        // Fora do modo direto, 'health' fica no Health Connect: não envia, mas confirma o id para o relógio descartar.
        if (e.type !== 'health' || sensorMode === 'direct') await sendEntry(e)
        synced.push(e.id)
      }
      res(null, {
        synced,
        catalog: await fetchCatalog(),
        day: await fetchDay(params.date || dayStr(new Date())),
        alarms: await fetchAlarms(),
        sensorMode
      })
    } catch (err) {
      res(null, { synced, error: err.message, sensorMode })
    }
  }
}))
