# Handoff — fix/legacy-coverage (refs #51)

Escopo: `legacy/**` (menos `legacy/shared/**`, cópia vendorizada do runtime 1.0) e `scripts/legacy-i18n.js` no gate de cobertura por arquivo de `scripts/test.mjs`.

- Ponto de partida com o gate ligado: 12 arquivos abaixo de 90%/80% (api.js, doses.js, lib/i18n.js, page/index.js, list.js, direct-sync.js, utils/i18n.js, queue.js, reminders.js, sensors.js, time.js, units.js); `app.js`, `app-side/index.js` e `page/fasting.js` nem eram carregados.
- Testes novos: `test/legacy-utils.test.mjs`, `test/legacy-side.test.mjs`, `test/legacy-pages.test.mjs` e o fake `test/legacy-globals.mjs`.
- `test/legacy.test.mjs`: o teste de sync carregava o dashboard com stubs (`?stubs=`); o 2º grafo do mesmo arquivo dilui a cobertura do Node e derrubava os utils do legacy. Agora troca só `messageBuilder.request`.
