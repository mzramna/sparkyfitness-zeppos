import './shared/device-polyfill'
import { messageBuilder } from './utils/message'
import { logError } from './utils/log'

const appId = 1099001

if (typeof hmUI !== 'undefined' && hmUI.setStatusBarVisible) {
  hmUI.setStatusBarVisible(false)
}

App({
  globalData: {
    messageBuilder,
    appId
  },
  onCreate() {
    // Como o bootError do modern: falha ao abrir o BLE não derruba o app; o sync avisa desconexão.
    try {
      messageBuilder.connect()
    } catch (e) {
      logError('boot', e)
    }
  },
  onDestroy() {
    messageBuilder.disConnect()
  }
})
