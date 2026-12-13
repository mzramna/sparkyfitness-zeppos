// Fakes dos globais da API 1.0 (hmFS/hmUI/hmApp/DeviceRuntimeCore) sobre o estado de test/helpers.mjs,
// para os testes de cobertura do legacy em arquivos próprios (mesmo desenho de test/legacy.test.mjs).
export const files = new Map()
globalThis.DeviceRuntimeCore = {
  HmLogger: { getLogger: () => ({ log() {} }) },
  HmUtils: { getLanguage: () => 'pt-BR' }
}

// hmFS em memória suficiente para shared/fs.js (strings em Uint16Array, como no runtime).
export function legacyGlobals(Z) {
  files.clear()
  globalThis.hmFS = {
    O_CREAT: 1, O_RDWR: 2, O_TRUNC: 4, O_RDONLY: 8, SEEK_SET: 0,
    stat(f) { return files.has(f) ? [{ size: files.get(f).length * 2 }, 0] : [null, -1] },
    open(f) { return f },
    seek() {},
    close() {},
    read(f, buf, off, len) {
      const s = files.get(f) || ''
      const u = new Uint16Array(buf, off, len >> 1)
      for (let i = 0; i < u.length && i < s.length; i++) u[i] = s.charCodeAt(i)
    },
    write(f, buf, off, len) { files.set(f, String.fromCharCode(...new Uint16Array(buf, off, len >> 1))) },
    SysProGetChars(k) { return files.get(`sp:${k}`) },
    SysProSetChars(k, v) { files.set(`sp:${k}`, v) }
  }
  globalThis.hmUI = {
    createWidget: (t, p) => Z.ui.createWidget(t, p), deleteWidget: (w) => Z.ui.deleteWidget(w), widget: Z.ui.widget, prop: Z.ui.prop,
    align: Z.ui.align, text_style: Z.ui.text_style, event: Z.ui.event,
    setLayerScrolling() {}, showToast: ({ text }) => Z.calls.push(['toast', text])
  }
  globalThis.hmApp = {
    gotoPage: (o) => Z.calls.push(['push', o]),
    reloadPage: (o) => Z.calls.push(['reloadPage', o]),
    goBack: () => Z.calls.push(['back']),
    gesture: { LEFT: 3, RIGHT: 4 },
    registerGestureEvent(fn) { Z.gesture = fn },
    unregisterGestureEvent() { Z.gesture = null },
    registerSpinEvent(fn) { Z.crown = fn },
    unregisterSpinEvent() { Z.crown = null },
    alarmNew: (o) => Z.alarm.set(o),
    alarmCancel: (id) => Z.alarm.cancel(id)
  }
}
