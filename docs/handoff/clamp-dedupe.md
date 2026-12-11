# fix/clamp-dedupe (issue #47)

Escopo: unificar a conta `Math.min(3600, Math.max(1, Math.round(Number(s) || 0)))` em `clampOralSeconds` (`utils/oral-goal.js`, puro, sem `@zos/*`), usada por `utils/queue.js` (`addOral` e ajuste), `utils/direct-sync.js`, `app-side/api.js`, `page/oral-care.js` (clamp local, `stop()` e botão Ajustar) e `page/oral-picker.js` (`onInit`). Semântica igual: 1..3600, arredonda, NaN -> 1.

Estado: função e chamadores trocados; `addOral` agora grava a duração presa na sessão local e no item da fila. Testes de limite em todos os chamadores (queue, api, direct-sync POST e `oral_edit`, oral-care `stop()` e Ajustar, oral-picker `onInit`), cada um provado por mutação (tirar o clamp derruba).

`legacy/`: sem cuidado bucal (grep "oral" vazio), nada a fazer.

Pendências: nenhuma (a de coordenar com `fix/oral-picker-page` já foi resolvida; #49 mergeou). Este handoff sai no último commit do PR.
