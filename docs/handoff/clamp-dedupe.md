# fix/clamp-dedupe (issue #47)

Escopo: unificar a conta `Math.min(3600, Math.max(1, Math.round(Number(s) || 0)))` em `clampOralSeconds` (`utils/oral-goal.js`, puro, sem `@zos/*`), usada por `utils/queue.js`, `utils/direct-sync.js`, `app-side/api.js` e `page/oral-care.js` (clamp local + `stop()`). Semântica igual: 1..3600, arredonda, NaN -> 1.

Passos: teste da função (falhava: export ausente) -> função -> troca dos 4 chamadores. Chamadores já tinham testes de limite (queue, api, direct-sync `oral_edit` 9999 -> 3600).

`legacy/`: sem cuidado bucal (grep "oral" vazio), nada a fazer.

Pendências: se `fix/oral-picker-page` mergear antes e também criar `clampOralSeconds` em `utils/oral-goal.js`, rebase com conflito trivial (manter uma só definição).
