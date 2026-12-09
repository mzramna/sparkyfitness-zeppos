# Plano: permissões dos sensores e `debug` do legacy

Status: planejado · Branch: `fix/sensor-permissions` · Origem: review do PR #26 (publicação na loja Zepp)

## Problema

1. `utils/sensors.js` (modern, API 3.0/3.6/4.0) importa `Distance`, `BloodOxygen` e `Stress` de
   `@zos/sensor`, mas `MODERN_PERMISSIONS` (`build.config.js`) não declara as permissões deles.
   Desde a API 2.0 a permissão que não está em `app.json.permissions` é negada; a leitura cai no
   `try/catch` de `read()` e o dado some em silêncio (no modo `direct`).
2. `legacy/app.json` tem `"debug": true`. O build 1.0 copia o `legacy/` inteiro, então o pacote
   da loja sai com depuração ligada. O modern já sai com `debug: false` (`scripts/build.js`,
   só liga com `--debug`).
3. `data:os.device.info` está declarada mas nenhum arquivo do modern importa `@zos/device`
   (grep em `page/ utils/ app-service/ secondary-widget/ app.js`). Permissão sobrando também é
   apontada pela revisão da loja.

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

Outras permissões do modern continuam: `device:os.local_storage` (`@zos/storage`),
`device:os.alarm` (`@zos/alarm`), `device:os.notification` (`@zos/notification`),
`device:os.bg_service` (`@zos/app-service`). Todas aparecem nos typings.

**API 1.0 (`legacy/`)**: a doc do `app.json` 1.0 só mostra `"permissions": []` e a doc de
`hmSensor` (ex.: `STEP`) não cita permissão; o guia de permissões diz que o controle de
permissões chegou no Zepp OS 2.0. Portanto `legacy/app.json` fica com `permissions: []`.

**`debug`**: doc do `app.json` (1.0 e v3+): `boolean`, opcional, padrão `false`.

Resultado esperado:

```js
const MODERN_PERMISSIONS = [
  "device:os.local_storage",
  "data:user.hd.step", "data:user.hd.calorie", "data:user.hd.distance",
  "data:user.hd.heart_rate", "data:user.hd.spo2", "data:user.hd.stress", "data:user.hd.sleep",
  "device:os.alarm", "device:os.notification", "device:os.bg_service",
];
```
`legacy/app.json`: `"debug": false`.

## Passos

1. `build.config.js`: acrescentar `data:user.hd.distance`, `data:user.hd.spo2`,
   `data:user.hd.stress`; remover `data:os.device.info` (sem uso).
2. `legacy/app.json`: `"debug": false`.
3. `scripts/build.js`: `verifyStage(dir, args = {})` acusa `app.json: debug is true` quando
   `json.debug` e não foi pedido `--debug` (`main` passa `args`). Assim `npm run verify` (CI)
   pega o legacy e qualquer regressão.
4. Teste novo `test/permissions.test.mjs`:
   - lê os `import { ... } from '@zos/sensor'` de todos os `.js` do modern (sem `legacy/`,
     `test/`, `node_modules/`) e exige que cada classe da tabela acima tenha a permissão em
     `MODERN_PERMISSIONS`; classe desconhecida (fora da tabela) falha o teste, para forçar
     atualizar a tabela;
   - o mesmo para `@zos/alarm`, `@zos/notification`, `@zos/app-service`, `@zos/storage`;
   - nenhuma permissão declarada sem import correspondente (pega o `data:os.device.info`);
   - `legacy/app.json`: `debug === false` e `permissions` vazio;
   - `verifyStage` num diretório temporário com `debug: true` devolve o problema, e com
     `{ debug: true }` em `args` não devolve.
5. Rodar `npm test` e `node scripts/build.js --api all --verify`; conferir no
   `build/api-*/app.json` as permissões e `debug: false`.
6. `docs/plans/README.md`: status → implementado.

## Testes

- `npm test` (cobertura ≥90% linhas / ≥80% branches por arquivo continua valendo).
- `npm run verify` falha se o legacy voltar a `debug: true`.
- `test/permissions.test.mjs` falha se alguém importar um sensor novo sem declarar a permissão.

## Só valida no relógio / console da Zepp

- Diálogo de consentimento na instalação listando distância, SpO₂ e estresse (API ≥2.0).
- Com a permissão, `Distance/BloodOxygen/Stress` devolvem leitura e o sync (`sensorMode: direct`)
  envia `distance`, `oxygen_saturation` e `Stress`.
- Se o Zepp Developer Console / revisão da loja aceita o pacote sem apontar permissão faltando
  ou sobrando, e o pacote 1.0 sem depuração.
- Que remover `data:os.device.info` não quebra nada no aparelho (nenhum import, mas confirmar).

## Não verificado

- **API 4.0**: os typings locais são 3.0.1; a doc v3+ (que cobre 4.x) dá os mesmos códigos e
  "API_LEVEL 2.0", mas não há typings 4.0 aqui para conferir se algo mudou. NÃO verificado.
- **API 3.0 × 3.6**: assumido igual (mesmo `apiVersion`, mesmo typings); sem página separada
  por nível. NÃO verificado além disso.
- **API 1.0**: ausência de permissão para `hmSensor` deduzida da doc (nenhuma lista, exemplo
  `[]`); não testado no relógio. NÃO verificado em hardware.
- Comportamento exato do firmware quando falta a permissão (exceção × valor 0). NÃO verificado.

## `legacy/` (API 1.0)

Entra no plano só com `debug: false`; permissões não se aplicam (ver contrato).
