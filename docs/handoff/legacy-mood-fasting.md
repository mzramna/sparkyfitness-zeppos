# Handoff — fix/legacy-mood-fasting

Escopo: itens 1 e 2 da issue #67, só no pacote 1.0 (`legacy/`).
- Humor: `legacy/app-side/api.js` manda `mood_value` na escala do servidor (`v * 20 - 10`), como o moderno e o `CONTRACT.md`.
- Jejum: a coroa em `legacy/page/fasting.js` atualiza `fasting_type` junto com as horas (`horas:24-horas`), como `page/fasting.js`.

Passos: correção -> testes em `test/legacy.test.mjs` -> `npm test` + `build --verify` -> code review -> PR -> commit final apaga este arquivo.

Fora do escopo: trava da coroa (item 4 da #67, inclusive no legacy), teto de alarmes, sync do legacy.
