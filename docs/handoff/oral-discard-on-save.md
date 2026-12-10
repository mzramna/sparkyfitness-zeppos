# Handoff — feat/oral-discard-on-save

**Escopo:** a escovação passa a ser gravada só ao Salvar ou deslizar; segurar o Salvar dos complementos 3 s abre "Descartar esta escovação?" (Voltar/Descartar); Descartar não grava nada e volta ao painel. Dica "Segure 3 s para descartar" sempre visível. Plano: `docs/plans/oral-discard-on-save.md`.

**Worktree:** `../sparkyfitness-zeppos-worktrees/oral-discard-on-save` (da `origin/main`).

## Decisões do usuário (já respondidas)
1. Gravar só ao Salvar/deslizar; `stop()` deixa `this.pending = { seconds, at, date }` em memória.
2. Confirmação antes de descartar (tela própria, sem depender do plano paralelo do histórico).
3. Dica sempre visível abaixo do Salvar.
4. Só "Descartar" confirmado apaga: deslize (com ou sem marcados) grava; `onDestroy` grava a sessão pendente uma vez (`commit()` com trava `done`).
5. Cancelar a confirmação = "Voltar" (`oral.back`).
6. Risco residual aceito: sistema mata o app sem `onDestroy` ou relógio reinicia → escovação perdida.

## Feito
- [x] Plano e linha na tabela de `docs/plans/README.md` (status "plano").

## Pendente
- [x] Passos 1–2: `page/oral-care.js` + testes.
- [x] Passo 3: i18n `oral.discardHint`, `oral.discardAsk`, `oral.discardYes`, `oral.discarded`.
- [x] Passo 4: `npm test` e `node scripts/build.js --api all --verify` verdes.
- [ ] Code review Opus; tratar todos os achados.
- [x] Status 'implementado (validação no relógio pendente)' no plano e na tabela.
- [ ] Último commit do PR apaga este handoff; checklist "Só no relógio" (do plano) no corpo do PR.

## Notas
- `legacy/` não tem cuidado bucal.
- `utils/queue.js` e `CONTRACT.md` não mudam.
- Plano paralelo "editar/excluir pelo histórico": outra branch, não usar nem copiar.
