# Handoff — docs/handoff-refresh (issue #42)

## Escopo
Reescrever o `HANDOFF.md` da raiz como estado geral do projeto, só com fatos verificáveis no repositório. Só documentação; nenhum código muda.

## Passos
1. Criar este handoff (primeiro commit).
2. Reescrever `HANDOFF.md` (versão, PRs mesclados, páginas, rotas de sync, validação no relógio, pendências, comandos).
3. Rodar `node scripts/build.js --api all --verify` e `npm test`; conferir `git status`.
4. Último commit: apagar `docs/handoff/handoff-refresh.md`.

## Pendências
- Push e PR: não feitos (fora do escopo deste agente).
- Conferir se o PR ficou verde no CI (`ci/test`, `ci/build`).
