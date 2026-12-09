# Handoff: sensor-permissions

Plano: `docs/plans/sensor-permissions.md` · Branch: `fix/sensor-permissions` · PR #28 (plano aberto, sem código).

Estado: só o plano existe. Nada implementado.

| # | Passo | Arquivos | Modelo |
|---|---|---|---|
| 1 | Acrescentar `data:user.hd.distance`, `data:user.hd.spo2`, `data:user.hd.stress`; remover `data:os.device.info` (se confirmado sem uso) | `build.config.js`, `app.json` (raiz) | Haiku (leve) |
| 2 | Teste de coerência sensores/permissões x imports | `test/permissions.test.mjs` | Sonnet (complexo: parse dos imports, tabela fechada) |
| 3 | `npm test` + `node scripts/build.js --api all --verify`; conferir `build/api-*/app.json` | — | Haiku (leve) |
| 4 | Status na tabela → implementado | `docs/plans/README.md` | Haiku (leve) |
| 5 | Review do diff contra o plano (tabela sensor→permissão, nada fora do escopo) | — | Opus (review) |

Notas:
- Fora do escopo: `debug: false` do legacy e appId (usuário tratará depois).
- Códigos de permissão vieram de `@zeppos/device-types` 3.0.1 (`@permissionCode`) e das páginas
  `docs.zepp.com/.../sensor/{BloodOxygen,Stress,Distance}`. API 4.0 NÃO verificada nos typings.
- Depois deste plano, `docs/publicacao-loja.md` e `docs/plans/store-publication.md` (PR #26)
  precisam atualizar a lista de permissões (sai `data:os.device.info`, entram distância, SpO₂ e
  estresse) e a declaração de privacidade; não existem na `main`, então ficam fora deste diff.
- Hardware/console: consentimento na instalação, leituras de distância/SpO₂/estresse, aceite na loja.
