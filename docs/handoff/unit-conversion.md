# Handoff — feat/unit-conversion

Worktree: `../sparkyfitness-zeppos-worktrees/unit-conversion` (de `origin/main` em `4b3fe8f`, i18n completo já mesclado).
Plano: `docs/plans/unit-conversion.md`. Este arquivo é apagado no último commit do PR.

## Escopo
Peso (kg/lb) e água (ml/oz) só na exibição e na entrada do relógio (modern e legacy). Servidor, fila e cache continuam em kg/ml.

## Estado
- [x] Plano escrito (Opus), com mapa de todos os pontos, regra anti-deslize (peso em 0,01 kg) e fontes.
- [ ] Respostas do dono às perguntas P1–P7 (§9 do plano). **Não implementar antes.**
- [ ] Passo 0: conferir no código do servidor a precisão da coluna de peso do check-in.
- [ ] Passos 1–8 do plano.
- [ ] Code review (Opus), CI verde, remover este handoff.

## Pendências e riscos
- Recomendação para P1: preferência do servidor (`default_weight_unit`, `water_display_unit` de `GET /api/user-preferences`, que o `fetchDay` já busca).
- NÃO VERIFICADO: precisão do peso no servidor; permissão da rota de preferências para API key só de leitura; valores numéricos de `@zos/settings` na API 2.0.
- Só no relógio: largura de `50,7/67,6 oz` e `154,3 lb`; troca de unidade no web refletida após sync; peso em lb conferido no web.
