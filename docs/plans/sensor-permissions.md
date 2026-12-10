# Plano: permissões dos sensores

Status: planejado · Branch: `fix/sensor-permissions` · Origem: review do PR #26 (publicação na loja Zepp)

Branch `fix/` em vez de `feat/<slug>`: este plano assume a exceção, pois é correção e não feature.

Fora do escopo: `debug: false` do legacy e appId (usuário tratará depois).

## Problema

1. `utils/sensors.js` (modern, API 3.0/3.6/4.0) importa `Distance`, `BloodOxygen` e `Stress` de
   `@zos/sensor`, mas `MODERN_PERMISSIONS` (`build.config.js`) não declara as permissões deles.
   Desde a API 2.0 a permissão que não está em `app.json.permissions` é negada; a leitura cai no
   `try/catch` de `read()` e o dado some em silêncio (no modo `direct`).
2. `data:os.device.info` está declarada mas nenhum arquivo do modern importa `@zos/device`
   (grep em `page/ utils/ app-service/ secondary-widget/ app.js`). Permissão sobrando também é
   apontada pela revisão da loja. O ZML (`@zeppos/zml` 0.0.27, `zml-page.js` e `zml-app.js`,
   que entram no bundle) referencia `require("@zos/device").getDeviceInfo`, mas só lê a
   propriedade e descarta o valor (conferido: nunca é chamada), então a remoção deve ser segura;
   a conferência no relógio continua necessária.

## Contrato (sensor → permissão)

Fonte: `node_modules/@zeppos/device-types` 3.0.1 (`dist/index.d.ts`, `@permissionCode`) e
docs.zepp.com (páginas do sensor, v3+).

| Classe `@zos/sensor` | Usada em | Permissão | API mínima | Verificado em |
|---|---|---|---|---|
| `Step` | `utils/sensors.js` | `data:user.hd.step` | 2.0 | typings (já declarada) |
| `Calorie` | `utils/sensors.js` | `data:user.hd.calorie` | 2.0 | typings (já declarada) |
| `HeartRate` | `utils/sensors.js` | `data:user.hd.heart_rate` | 2.0 | typings (já declarada) |
| `Sleep` | `utils/sensors.js` | `data:user.hd.sleep` | 2.0 | typings (já declarada) |
| `Distance` | `utils/sensors.js` | `data:user.hd.distance` | 2.0 | typings + docs (**falta**) |
| `BloodOxygen` | `utils/sensors.js` | `data:user.hd.spo2` | 2.0 (`getLastFewHour` 3.0) | typings + docs (**falta**) |
| `Stress` | `utils/sensors.js` | `data:user.hd.stress` | 2.0 | typings + docs (**falta**) |
| `Vibrator` | `page/oral-care.js` | nenhuma | — | typings (sem `@permissionCode`) |
| `VIBRATOR_SCENE_*` (constantes) | `page/oral-care.js` | nenhuma | — | typings (sem `@permissionCode`) |

Outras permissões do modern continuam: `device:os.local_storage` (`@zos/storage`),
`device:os.alarm` (`@zos/alarm`), `device:os.notification` (`@zos/notification`),
`device:os.bg_service` (`@zos/app-service`). Todas aparecem nos typings.

**API 1.0 (`legacy/`)**: a doc do `app.json` 1.0 só mostra `"permissions": []` e a doc de
`hmSensor` (ex.: `STEP`) não cita permissão; o guia de permissões diz que o controle de
permissões chegou no Zepp OS 2.0. Portanto `legacy/app.json` fica com `permissions: []`
(nada muda no legacy neste plano).

Resultado esperado:

```js
const MODERN_PERMISSIONS = [
  "device:os.local_storage",
  "data:user.hd.step", "data:user.hd.calorie", "data:user.hd.distance",
  "data:user.hd.heart_rate", "data:user.hd.spo2", "data:user.hd.stress", "data:user.hd.sleep",
  "device:os.alarm", "device:os.notification", "device:os.bg_service",
];
```

## Passos

1. `build.config.js` e `app.json` da raiz: acrescentar `data:user.hd.distance`,
   `data:user.hd.spo2`, `data:user.hd.stress`; remover `data:os.device.info` (se o grep confirmar
   que não há uso). O `app.json` da raiz tem a lista escrita à mão e é o que `zeus dev` /
   `zeus preview` usam; o build só gera `build/api-*/app.json`.
2. Teste novo `test/permissions.test.mjs`: lê `profiles['3.0' | '3.6' | '4.0'].permissions` de
   `build.config.js` (sem export novo) e exige que `app.json.permissions` seja igual às do
   perfil padrão;
   - lê os `import { ... } from '@zos/sensor'` de todos os `.js` do modern (mesmo `SKIP` de
     `test/i18n.test.mjs`: sem `legacy/`, `test/`, `node_modules/`, `build/`, `dist/`,
     `coverage/`; `build/` tem cópias do código depois do build) e exige que cada classe da tabela acima tenha a permissão em
     `MODERN_PERMISSIONS`; nome importado desconhecido (fora da tabela, incluindo constantes
     como `VIBRATOR_SCENE_*`) falha o teste, para forçar atualizar a tabela;
   - o mesmo para `@zos/alarm`, `@zos/notification`, `@zos/app-service`, `@zos/storage`;
   - nenhuma permissão declarada sem import correspondente (pega o `data:os.device.info`).
3. Rodar `npm test` e `node scripts/build.js --api all --verify`; conferir as permissões nos
   `build/api-*/app.json`.
4. `docs/plans/README.md`: status → implementado.

## Testes

- `npm test` (cobertura ≥90% linhas / ≥80% branches por arquivo continua valendo).
- `test/permissions.test.mjs` falha se alguém importar um sensor novo sem declarar a permissão.

## Só valida no relógio / console da Zepp

- Diálogo de consentimento na instalação listando distância, SpO₂ e estresse (API ≥2.0).
- Com a permissão, `Distance/BloodOxygen/Stress` devolvem leitura e o sync (`sensorMode: direct`)
  envia `distance`, `oxygen_saturation` e `Stress`.
- Se o Zepp Developer Console / revisão da loja aceita o pacote sem apontar permissão faltando
  ou sobrando.
- Que remover `data:os.device.info` não quebra nada no aparelho (nenhum import direto, mas o ZML
  referencia `getDeviceInfo`; se o app não abrir sem a permissão, ela volta).
- Instalar em um modelo sem sensor de SpO₂ ou estresse com a permissão declarada: o app instala
  e os outros sensores continuam lendo.

## Não verificado

- **API 4.0**: os typings locais são 3.0.1; a doc v3+ (que cobre 4.x) dá os mesmos códigos e
  "API_LEVEL 2.0", mas não há typings 4.0 aqui para conferir se algo mudou. NÃO verificado.
- **API 3.0 × 3.6**: assumido igual (mesmo `apiVersion`, mesmo typings); sem página separada
  por nível. NÃO verificado além disso.
- **API 1.0**: ausência de permissão para `hmSensor` deduzida da doc (nenhuma lista, exemplo
  `[]`); não testado no relógio. NÃO verificado em hardware.
- Comportamento exato do firmware quando falta a permissão (exceção × valor 0). NÃO verificado.

## `legacy/` (API 1.0)

Fora deste plano: permissões não se aplicam (ver contrato) e o `debug` será tratado depois.
