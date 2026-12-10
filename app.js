import { BaseApp } from '@zeppos/zml/base-app'
import { setSel } from './utils/queue'

const app = BaseApp({
  globalData: {},
  onCreate() { setSel(null) },
  onDestroy() {}
})

// O onCreate do zml abre o BLE, que o widget não suporta: em vez de derrubar o App (e deixar o widget preto),
// guarda o erro em globalData.bootError para o widget mostrar.
const boot = app.onCreate
app.onCreate = function (...a) {
  try { return boot.apply(this, a) } catch (e) { this.globalData.bootError = String((e && e.message) || e) }
}

// A seleção de dia não persiste entre aberturas: todo início do app mostra hoje.
App(app)
