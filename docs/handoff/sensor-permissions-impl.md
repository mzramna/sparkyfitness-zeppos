# Handoff: `fix/sensor-permissions-impl`

Plano: `docs/plans/sensor-permissions.md` (o PR #28 mesclou só o plano).

## Escopo

- `build.config.js` (`MODERN_PERMISSIONS`) e `app.json` da raiz: + `data:user.hd.distance`,
  `data:user.hd.spo2`, `data:user.hd.stress`. `data:os.device.info` fica (o ZML faz
  `require("@zos/device").getDeviceInfo` ao carregar; decisão do code review).
- `test/permissions.test.mjs`: perfis 3.0/3.6/4.0 iguais ao padrão e ao `app.json` da raiz;
  módulo `@zos/*` fora da tabela falha; import nomeado de módulo com permissão checado contra a
  tabela (namespace/default falha); nenhuma permissão sobrando (`data:os.device.info` derivada do
  bundle do ZML); perfis modern derivados do config;
  `legacy/app.json` com `permissions: []`.
- `legacy/` (API 1.0): sem mudança, `permissions: []` (controle de permissões só a partir do 2.0).
- Fora: `debug: false` no legacy e `appId`.

## Passos

1. [x] Permissões em `build.config.js` e `app.json`.
2. [x] Teste de coerência (confirmado que falha com a lista antiga: "falta data:user.hd.distance").
3. [x] `npm test` e `node scripts/build.js --api all --verify` verdes; `build/api-*/app.json` conferidos.
4. [x] Plano e `docs/plans/README.md` atualizados.
5. [x] Code review (Opus), tratar achados (`data:os.device.info` mantida).
6. [ ] Último commit apaga este handoff; PR com o checklist "Só no relógio".

## Só no relógio

- Diálogo de consentimento lista distância, SpO₂ e estresse.
- `Distance/BloodOxygen/Stress` leem e o sync `direct` envia os valores.
- Modelo sem sensor de SpO₂/estresse instala e os outros sensores continuam lendo.
- Lembrete do remédio (app-service) dispara e encerra normalmente (`bg_service`).
- Console da Zepp/loja aceita o pacote sem apontar permissão faltando ou sobrando.

## Não verificado

- API 4.0: sem typings 4.0 locais; doc v3+ dá os mesmos códigos.
- API 1.0: ausência de permissão deduzida da doc, não testada em hardware.
