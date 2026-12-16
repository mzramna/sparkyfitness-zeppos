import { BaseApp } from '@zeppos/zml/base-app'
import { setSel } from './utils/queue'
import { logError } from './utils/log'

const app = BaseApp({
  globalData: {},
  onCreate() {},
  onDestroy() {}
})

// O onCreate do zml roda os mixins (BLE connect) antes do onCreate do usuário e abre o BLE, que o widget não suporta:
// em vez de derrubar o App (e deixar o widget preto), guarda o erro em globalData.bootError para o widget mostrar.
const boot = app.onCreate
app.onCreate = function (...a) {
  const fail = (e) => { this.globalData.bootError = String((e && e.message) || e); logError('boot', e) }
  try { boot.apply(this, a) } catch (e) { fail(e) }
  // A seleção de dia não persiste entre aberturas: todo início do app mostra hoje, mesmo se o connect lançou.
  try { setSel(null) } catch (e) { fail(e) }
}

App(app)
