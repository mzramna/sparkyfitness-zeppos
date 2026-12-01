import { BaseApp } from '@zeppos/zml/base-app'
import { setSel } from './utils/queue'

// A seleção de dia não persiste entre aberturas: todo início do app mostra hoje.
App(BaseApp({
  globalData: {},
  onCreate() { setSel(null) },
  onDestroy() {}
}))
