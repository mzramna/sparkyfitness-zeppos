# Handoff: review-nits (issue #67, itens 6 e 7)

Branch: `fix/review-nits` (slug `review-nits`). Sem plano (`fix/`).

## Escopo
- Item 7: remover `export const SNOOZE_MINUTES` de `utils/reminders.js` e a asserção/import correspondente em `test/reminders.test.mjs` (código morto, sem uso fora do teste).
- Item 6: trocar `i ? (entries || []).filter((e) => e.entry_date) : entries` por `entries` em `utils/direct-sync.js` e `app-side/api.js`. **Não aplicado**: muda comportamento (ver pendências).

## Passos
1. Handoff (este arquivo) no primeiro commit.
2. Item 7 com teste ajustado.
3. `npm test` verde.
4. Último commit: apagar este handoff (`git rm`).

## Pendências
- Item 6: entrada sem `entry_date` passa a contar como feita em todos os dias da janela (`isDone` em `app-side/doses.js` aceita `!e.entry_date`). Com o filtro removido, uma dose futura ficaria marcada como feita. Precisa de decisão de produto/revisão do issue #67 antes de mudar.
