# Handoff — feat/unit-conversion

Worktree: `../sparkyfitness-zeppos-worktrees/unit-conversion` (de `origin/main` em `4b3fe8f`, i18n completo já mesclado).
Plano: `docs/plans/unit-conversion.md`. Este arquivo é apagado no último commit do PR.

## Escopo
Peso (kg/lb) e água (ml/oz) só na exibição e na entrada do relógio (modern e legacy). Servidor, fila e cache continuam em kg/ml.

## Decisões do dono
P1 servidor (`/api/user-preferences`); P2 `st_lbs`->lb e `liter`->ml; P3 rótulo do recipiente como cadastrado (sem passo 7); P4, P5, P7 fora; P6 pt-BR `lb`/`oz`, en-US `lbs`/`fl oz`.

## Estado
- [x] Plano, decisões do dono registradas no §9.
- [x] Passo 0: NÃO verificado (sem acesso ao servidor). Seguido o plano: grava 0,01 kg e envia o kg guardado quando o valor exibido não mudou. Só no relógio/servidor: conferir no web o kg gravado.
- [x] Passos 1-6 e 8 implementados (modern, widget e legacy): `utils/units.js` (+ cópia em `legacy/utils/units.js`), `Day.units`, chaves `unit.*`, água e peso, editor de peso, `addWeight` em 0,01 kg.
- [x] Code review (Opus): achados corrigidos (testes das constantes e do + do painel legacy; editor de peso lê o cache uma vez por ação; textos do CONTRACT e da tabela de planos).
- [ ] CI verde, remover este handoff no último commit.

## Só no relógio / servidor
- Largura de `154,3 lbs`, `50,7/67,6 fl oz` (en-US) e `50,7/67,6 oz` (pt-BR) no dashboard (w 240), widget (w 314) e legacy; o teste de largura segue adiado.
- Passo/toque do editor de peso em lb (0,1 lb = 2,2x mais toques); a coroa não é usada nesse editor.
- Mudar a unidade no SparkyFitness web e conferir o relógio depois do sync (celular e Wi-Fi); legacy pelo celular.
- Salvar em lb e conferir no web o kg gravado (precisão da coluna de peso no servidor: NÃO verificada).
- Permissão da rota `/api/user-preferences` para a API key do usuário: NÃO verificada.
