# Handoff: sensor-permissions

Plano: `docs/plans/sensor-permissions.md` · Branch: `fix/sensor-permissions` · PR: plano aberto, sem código.

Estado: só o plano existe. Nada implementado.

| # | Passo | Arquivos | Modelo |
|---|---|---|---|
| 1 | Acrescentar `data:user.hd.distance`, `data:user.hd.spo2`, `data:user.hd.stress`; remover `data:os.device.info` | `build.config.js` | Haiku (leve) |
| 2 | `"debug": false` | `legacy/app.json` | Haiku (leve) |
| 3 | `verifyStage(dir, args)` acusa `debug: true` sem `--debug`; `main` passa `args` | `scripts/build.js` | Sonnet (complexo: não quebrar `--debug --verify` nem a cobertura) |
| 4 | Teste de coerência sensores↔permissões, legacy `debug:false`/`permissions:[]`, `verifyStage` | `test/permissions.test.mjs` | Sonnet (complexo: parse dos imports, tabela fechada) |
| 5 | `npm test` + `node scripts/build.js --api all --verify`; conferir `build/api-*/app.json` | — | Haiku (leve) |
| 6 | Status na tabela → implementado | `docs/plans/README.md` | Haiku (leve) |
| 7 | Review do diff contra o plano (tabela sensor→permissão, nada fora do escopo) | — | Opus (review) |

Notas:
- Códigos de permissão vieram de `@zeppos/device-types` 3.0.1 (`@permissionCode`) e das páginas
  `docs.zepp.com/.../sensor/{BloodOxygen,Stress,Distance}`. API 4.0 NÃO verificada nos typings.
- Hardware/console: consentimento na instalação, leituras de distância/SpO₂/estresse, aceite na loja.
