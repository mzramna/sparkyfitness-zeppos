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

// Nome importado -> @permissionCode (@zeppos/device-types 3.0.1); null = sem permissão.
// Nome fora desta tabela falha o teste: confira os typings e acrescente aqui.
const TABLE = {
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
  '@zos/alarm': { set: 'device:os.alarm', cancel: 'device:os.alarm' },
  '@zos/notification': { notify: 'device:os.notification' },
  '@zos/app-service': { exit: 'device:os.bg_service' },
}

const imports = jsFiles('.').flatMap((f) =>
  [...read(f).matchAll(/import\s*\{([^}]*)\}\s*from\s*['"](@zos\/[\w-]+)['"]/g)]
    .filter(([, , mod]) => mod in TABLE)
    .flatMap(([, names, mod]) => names.split(',').map((n) => n.trim().split(/\s+as\s+/)[0]).filter(Boolean)
      .map((name) => ({ f, mod, name }))))

const modern = ['3.0', '3.6', '4.0'].map((api) => [api, config.profiles[api].permissions])

test('perfis modern e app.json da raiz declaram a mesma lista', () => {
  const def = config.profiles[config.default].permissions
  assert.ok(Array.isArray(def) && def.length, `perfil padrão ${config.default} sem permissões`)
  for (const [api, perms] of modern) assert.deepEqual(perms, def, `perfil ${api}`)
  assert.deepEqual(JSON.parse(read('app.json')).permissions, def, 'app.json da raiz (zeus dev/preview)')
})

test('todo import de @zos/* com permissão está declarado, e nada sobra', () => {
  assert.ok(imports.some((i) => i.name === 'Stress'), 'não achei os imports de @zos/sensor; regex quebrou?')
  const needed = new Set()
  for (const { f, mod, name } of imports) {
    assert.ok(name in TABLE[mod], `${f}: ${name} de ${mod} fora da tabela de test/permissions.test.mjs`)
    if (TABLE[mod][name]) needed.add(TABLE[mod][name])
  }
  for (const [api, perms] of modern) {
    for (const p of needed) assert.ok(perms.includes(p), `perfil ${api}: falta ${p}`)
    for (const p of perms) assert.ok(needed.has(p), `perfil ${api}: ${p} declarada sem import que a use`)
  }
})
