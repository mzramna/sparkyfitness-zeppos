# Plano — Fluxo de trabalho com worktrees, handoff por branch e subagentes

**Status: implementado**
**Branch:** `docs/fluxo-trabalho`
**Origem:** pedido do usuário.

## Problema

O fluxo antigo exigia uma branch `feat/` de cada vez. O usuário quer branches em paralelo,
isoladas, e regras fixas de handoff, subagentes e code review.

## Contrato

Só documentação: seção "Fluxo de trabalho (obrigatório)" no `CLAUDE.md`, ajustes em
`docs/plans/README.md` e `docs/agentic/planning-and-handoff.md`. Sem mudança de código.

## Passos

1. Cada feature em branch própria (`feat/`, `fix/`, `docs/`) e git worktree próprio.
2. Handoff por branch em `docs/handoff/<slug>.md`, apagado no último commit do PR.
3. Todas as etapas por subagentes com Opus como advisor; modelo por tipo de trabalho.
4. Code review por subagentes Opus antes de aprovar qualquer PR.
5. Um workflow por branch/worktree, isolado até o merge.

## Testes

`npm test` e `node scripts/build.js --api all --verify` seguem verdes (nenhum código mudou).

## Só no relógio

Nada.
