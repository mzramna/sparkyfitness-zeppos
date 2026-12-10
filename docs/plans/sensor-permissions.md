# Plano: permissões dos sensores

Status: implementado (pendente de validação no relógio) · Branch: `fix/sensor-permissions-impl` (o PR #28 mesclou só este plano) · Origem: review do PR #26 (publicação na loja Zepp)

Branch `fix/` em vez de `feat/<slug>`: este plano assume a exceção, pois é correção e não feature.

Fora do escopo: `debug: false` do legacy e appId (usuário tratará depois).

## Problema

1. `utils/sensors.js` (modern, API 3.0/3.6/4.0) importa `Distance`, `BloodOxygen` e `Stress` de
   `@zos/sensor`, mas `MODERN_PERMISSIONS` (`build.config.js`) não declara as permissões deles.
   Desde a API 2.0 a permissão que não está em `app.json.permissions` é negada; a leitura cai no
   `try/catch` de `read()` e o dado some em silêncio (no modo `direct`).
2. `data:os.device.info` está declarada mas nenhum arquivo do modern importa `@zos/device`
   (grep em `page/ utils/ app-service/ secondary-widget/ app.js`). Porém o ZML (`@zeppos/zml`
   0.0.27, `dist/zml-app.js` e `dist/zml-page.js`, alvos do `exports` de `@zeppos/zml/base-app` e
   `@zeppos/zml/base-page`, que entram no bundle) executa `require("@zos/device").getDeviceInfo` no
   carregamento do módulo (só lê a propriedade, não chama). **Decisão (code review): a permissão
   fica.** A doc do `app.json` só diz que pedir permissão fora da lista torna o app inválido, sem
   dizer se a checagem é no `require` ou na chamada; sem provar isso, uma permissão sobrando é
   inofensiva e um app que não abre é grave.

## Decisões do usuário

- `debug: false` no `legacy/app.json` e `appId` ficam fora deste PR (o usuário trata depois).
- Um plano só: este arquivo. O `docs/plans/sensor-permissions-impl.md` citado na tarefa não
  existe na `main`; a implementação foi registrada aqui, sem plano duplicado.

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
  "data:os.device.info", // exigida pelo ZML (ver Problema 2)
  "device:os.local_storage",
  "data:user.hd.step", "data:user.hd.calorie", "data:user.hd.distance",
  "data:user.hd.heart_rate", "data:user.hd.spo2", "data:user.hd.stress", "data:user.hd.sleep",
  "device:os.alarm", "device:os.notification", "device:os.bg_service",
];
```

## Passos

1. `build.config.js` e `app.json` da raiz: acrescentar `data:user.hd.distance`,
   `data:user.hd.spo2`, `data:user.hd.stress`; manter `data:os.device.info` (ZML).
   O `app.json` da raiz tem a lista escrita à mão e é o que `zeus dev` /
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
   - nenhuma permissão declarada sem import correspondente; `data:os.device.info` conta como usada
     quando o bundle do ZML importado (`dist/zml-app.js`/`zml-page.js`) faz `require("@zos/device").getDeviceInfo`.
   - Como ficou: a tabela do teste mapeia **nome importado → permissão** por módulo
     (`@zos/sensor`, `@zos/device`, `@zos/interaction`, `@zos/storage`, `@zos/alarm`,
     `@zos/notification`, `@zos/app-service`); `@zos/ui`, `@zos/router`, `@zos/display` e `@zos/i18n` não têm
     `@permissionCode` (typings 3.0.1) e estão na tabela como módulos sem permissão. `exit` de `@zos/app-service` tem `device:os.bg_service` nos typings (l.1011).
3. Rodar `npm test` e `node scripts/build.js --api all --verify`; conferir as permissões nos
   `build/api-*/app.json`.
4. `docs/plans/README.md`: status → implementado.

## Testes

- `npm test` (cobertura ≥90% linhas / ≥80% branches por arquivo continua valendo).
- `test/permissions.test.mjs` falha se: um módulo `@zos/*` importado não está na tabela; um nome
  importado de módulo com permissão não está na tabela; há import `* as`/default de módulo com
  permissão (exige import nomeado); falta ou sobra permissão nos perfis modern (derivados de
  `build.config.js` por `tree: 'modern'`); `legacy/app.json` deixa de ter `permissions: []`.
  `require()` dinâmico não é checado.

## Só valida no relógio / console da Zepp

- Diálogo de consentimento na instalação listando distância, SpO₂ e estresse (API ≥2.0).
- Com a permissão, `Distance/BloodOxygen/Stress` devolvem leitura e o sync (`sensorMode: direct`)
  envia `distance`, `oxygen_saturation` e `Stress`.
- Se o Zepp Developer Console / revisão da loja aceita o pacote sem apontar permissão faltando
  ou sobrando.
- Lembrete do remédio (app-service) dispara e encerra normalmente.
- Instalar em um modelo sem sensor de SpO₂ ou estresse com a permissão declarada: o app instala
  e os outros sensores continuam lendo.

## Conferido na implementação

- Typings 3.0.1: `Distance` l.6272, `BloodOxygen` l.6499, `Stress` l.6616, `getDeviceInfo` l.2305
  (`data:os.device.info`). Nenhum `@zos/device` no modern (grep sem `legacy/ test/ build/`); o
  único uso é o `require` no ZML (`dist/zml-app.js`, `dist/zml-page.js`).
- docs.zepp.com v3+: `Stress` e `BloodOxygen` dão `data:user.hd.stress` / `data:user.hd.spo2`,
  "Start from API_LEVEL 2.0"; o guia de permissões diz que o controle chegou no Zepp OS 2.0.
- docs 1.0: `app.json` só tem o exemplo `"permissions": []`; a página de `hmSensor` `DISTANCE`
  não cita permissão. O legacy usa `STEP`, `CALORIE`, `DISTANCE`, `HEART`, `VIBRATE` e continua
  com `[]`.
- `npm test` (226 testes) e `node scripts/build.js --api all --verify` verdes; `build/api-3.0`,
  `3.6` e `4.0` saem com as 12 permissões; `build/api-1.0` com `[]`.

## Não verificado

- **API 4.0**: os typings locais são 3.0.1; a doc v3+ (que cobre 4.x) dá os mesmos códigos e
  "API_LEVEL 2.0", mas não há typings 4.0 aqui para conferir se algo mudou. NÃO verificado.
- **API 3.0 × 3.6**: assumido igual (mesmo `apiVersion`, mesmo typings); sem página separada
  por nível. NÃO verificado além disso.
- **API 1.0**: ausência de permissão para `hmSensor` deduzida da doc (nenhuma lista, exemplo
  `[]`); não testado no relógio. NÃO verificado em hardware.
- Comportamento exato do firmware quando falta a permissão (exceção × valor 0). NÃO verificado.
- `device:os.bg_service`: mantida porque os typings 3.0.1 marcam `exit` (`@zos/app-service`,
  l.1011) com `@permissionCode`; a doc do App Service diz que execução única via alarme não
  precisa dela. Que `exit()` exija a permissão em runtime NÃO está confirmado. NÃO verificado no relógio.

## `legacy/` (API 1.0)

Fora deste plano: permissões não se aplicam (ver contrato) e o `debug` será tratado depois.
