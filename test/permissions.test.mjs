import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const read = (p) => readFileSync(join(ROOT, p), 'utf8')
const config = createRequire(import.meta.url)('../build.config.js')
// Mesma lista de test/i18n.test.mjs: build/ tem cópias do código e legacy/ (API 1.0) não tem permissões.
const SKIP = new Set(['node_modules', 'test', 'build', 'dist', 'coverage', 'legacy'])
const jsFiles = (d) => readdirSync(join(ROOT, d), { withFileTypes: true }).flatMap((e) => {
  const p = join(d, e.name)
  if (e.isDirectory()) return SKIP.has(e.name) || e.name.startsWith('.') ? [] : jsFiles(p)
  return e.name.endsWith('.js') ? [p] : []
})

// Módulo -> nome importado -> @permissionCode (@zeppos/device-types 3.0.1); null no nome = sem permissão.
// Módulo null = nenhuma função do módulo tem @permissionCode (typings 3.0.1). Módulo fora da tabela falha:
// confira os typings e acrescente aqui.
const TABLE = {
  '@zos/ui': null, '@zos/router': null, '@zos/display': null, '@zos/i18n': null,
  '@zos/sensor': {
    Step: 'data:user.hd.step', Calorie: 'data:user.hd.calorie', Distance: 'data:user.hd.distance',
    HeartRate: 'data:user.hd.heart_rate', BloodOxygen: 'data:user.hd.spo2', Stress: 'data:user.hd.stress',
    Sleep: 'data:user.hd.sleep', Vibrator: null,
    VIBRATOR_SCENE_SHORT_MIDDLE: null, VIBRATOR_SCENE_DURATION_LONG: null,
  },
  '@zos/device': { getDeviceInfo: 'data:os.device.info' },
  '@zos/interaction': {
    showToast: null, onGesture: null, offGesture: null, GESTURE_LEFT: null, GESTURE_RIGHT: null,
    onDigitalCrown: null, offDigitalCrown: null,
  },
  '@zos/storage': { localStorage: 'device:os.local_storage' },
  '@zos/alarm': { set: 'device:os.alarm', cancel: 'device:os.alarm', getAllAlarms: 'device:os.alarm' },
  '@zos/notification': { notify: 'device:os.notification' },
  // bg_service: typings marcam `exit` com @permissionCode; a doc do App Service diz que execução única via alarme não precisa (NÃO verificado no relógio).
  '@zos/app-service': { exit: 'device:os.bg_service' },
}

// Qualquer forma de import (nomeado, namespace, default); `[^;'"]` impede atravessar outro import.
const imports = jsFiles('.').flatMap((f) =>
  [...read(f).matchAll(/import\s+([^;'"]*?)\s*from\s*['"](@zos\/[\w-]+)['"]/g)].flatMap(([, clause, mod]) => {
    const names = /\{([^}]*)\}/.exec(clause)
    const bare = !names || /[*]|^\s*\w+\s*,/.test(clause)
    return [{ f, mod, bare, names: names ? names[1].split(',').map((n) => n.trim().split(/\s+as\s+/)[0]).filter(Boolean) : [] }]
  }))

const modern = Object.entries(config.profiles).filter(([, p]) => p.tree === 'modern').map(([api, p]) => [api, p.permissions])

test('perfis modern e app.json da raiz declaram a mesma lista', () => {
  const def = config.profiles[config.default].permissions
  assert.ok(Array.isArray(def) && def.length, `perfil padrão ${config.default} sem permissões`)
  for (const [api, perms] of modern) assert.deepEqual(perms, def, `perfil ${api}`)
  assert.ok(modern.length >= 3, 'esperava os perfis modern 3.0, 3.6 e 4.0')
  assert.deepEqual(JSON.parse(read('app.json')).permissions, def, 'app.json da raiz (zeus dev/preview)')
  assert.deepEqual(JSON.parse(read('legacy/app.json')).permissions, [], 'legacy (API 1.0) sem permissões')
})

test('todo import de @zos/* com permissão está declarado, e nada sobra', () => {
  assert.ok(imports.some((i) => i.names.includes('Stress')), 'não achei os imports de @zos/sensor; regex quebrou?')
  const needed = new Set()
  for (const { f, mod, bare, names } of imports) {
    assert.ok(mod in TABLE, `${f}: módulo ${mod} fora da tabela de test/permissions.test.mjs`)
    if (!TABLE[mod]) continue
    assert.ok(!bare, `${f}: use import nomeado de ${mod} (namespace/default escapa da checagem de permissões)`)
    for (const name of names) {
      assert.ok(name in TABLE[mod], `${f}: ${name} de ${mod} fora da tabela de test/permissions.test.mjs`)
      if (TABLE[mod][name]) needed.add(TABLE[mod][name])
    }
  }
  // ZML (zml-app.js/zml-page.js, alvo de base-app/base-page) faz require("@zos/device").getDeviceInfo ao
  // carregar; a doc não diz se a permissão é checada no require ou na chamada, então ela fica declarada.
  const zml = jsFiles('.').flatMap((f) => [...read(f).matchAll(/from\s*['"]@zeppos\/zml\/base-(app|page)['"]/g)].map((m) => m[1]))
  assert.ok(zml.length, 'não achei import de @zeppos/zml/base-app|base-page')
  for (const kind of new Set(zml)) {
    if (/\("@zos\/device"\)\.getDeviceInfo/.test(read(`node_modules/@zeppos/zml/dist/zml-${kind}.js`))) needed.add('data:os.device.info')
  }
  for (const [api, perms] of modern) {
    for (const p of needed) assert.ok(perms.includes(p), `perfil ${api}: falta ${p}`)
    for (const p of perms) assert.ok(needed.has(p), `perfil ${api}: ${p} declarada sem import que a use`)
  }
})
