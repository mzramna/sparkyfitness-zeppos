# Handoff — fix/legacy-coverage (refs #51)

Escopo: `legacy/**` (menos `legacy/shared/**`, cópia vendorizada do runtime 1.0) e `scripts/legacy-i18n.js` no gate de cobertura por arquivo de `scripts/test.mjs`.

- Ponto de partida com o gate ligado: 12 arquivos abaixo de 90%/80% (api.js, doses.js, lib/i18n.js, page/index.js, list.js, direct-sync.js, utils/i18n.js, queue.js, reminders.js, sensors.js, time.js, units.js); `app.js`, `app-side/index.js` e `page/fasting.js` nem eram carregados.
- Testes novos: `test/legacy-utils.test.mjs`, `test/legacy-side.test.mjs`, `test/legacy-pages.test.mjs` e o fake `test/legacy-globals.mjs`.
- `test/legacy.test.mjs`: o teste de sync carregava o dashboard com stubs (`?stubs=`); o 2º grafo do mesmo arquivo dilui a cobertura do Node e derrubava os utils do legacy. Agora troca só `messageBuilder.request`.
- Após rebase na main (#76, #77): os 2 testes novos da trava de sync em `test/legacy.test.mjs` usavam `?stubs=` e voltaram a derrubar o gate (11 arquivos do legacy); trocados pelo mesmo padrão (só `messageBuilder.request`, restaurado em `finally`). `legacy-side.test.mjs` passa a esperar `synced: []` no erro (#76).
- Review: N1 (`finally` ao trocar `messageBuilder.request`), N2 (coroa do jejum com asserção; título da lista aberta pelo alarme corrigido), N4 (`type` dos itens na fila). Fora (follow-up): D1 fakes duplicados entre `legacy.test.mjs` e `legacy-globals.mjs`; D2 arquivo do legacy órfão (nunca importado) fica fora do gate.
