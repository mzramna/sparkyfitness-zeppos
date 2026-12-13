# Handoff — fix/i18n-followups (refs #54)

Escopo: o que sobrou da issue #54 sem decisão de produto.

- Já na main: 1, 2 (README seguido à risca num idioma de teste `es-ES` passa no `npm test`), 3 (`num` na glicemia; o legacy não tem cartão de glicemia, ver `docs/plans/glucose-tile.md`), 5, 6, 7, 9, 10, 12.
- Feito aqui: 4 — fase do ciclo traduzida (`phaseText` em `utils/i18n.js` e cópia no legacy, chaves `phase.*`). Valores conferidos no código do servidor: `CyclePhase` em `shared/src/cycle/types.ts` (CodeWithCJ/SparkyFitness 7a710f8). Valor desconhecido aparece como veio.
- Fora: 8 (decisão do dono, #55).

Só no relógio: cartão "Ciclo" com a fase traduzida cabe na largura (pt-BR "Menstruação", "Desconhecida").
