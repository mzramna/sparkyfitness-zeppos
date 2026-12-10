# Handoff — fix/widget-black-screen

> Sai da branch no último commit do PR (não chega à `main`).

## Escopo
Widget do mostrador (`secondary-widget/index.js`, o "atalho" do usuário) abre só uma tela preta.
Plano: `docs/plans/widget-black-screen.md`. Só esta correção; sem botão de cuidado bucal, sem
`applyPending`. `legacy/` não se aplica (API 1.0 não tem widget).

## Causa
**Não provada sem relógio.** Mais provável: H1 (`BaseApp.onCreate` abre BLE no contexto do
widget e lança). H2 (`loadDay`/`summarize` lançam) é teórica: o app nunca grava dose sem
`scheduled_for` (`app-side/doses.js:56`, `CONTRACT.md:61`). A mudança **diagnostica** (erro na
tela) e, com `bootError`, ainda mostra o resumo do cache; não corrige a causa.

## Passos
- [x] Plano + linha em `docs/plans/README.md` + este handoff
- [x] 1. Teste de injeção de falha (H2 teórica; dose sem `scheduled_for`) — Haiku
- [x] 2. Widget: parte fixa antes da variável + `try/catch` com texto do erro — Sonnet
- [x] 3. Testes da camada de diagnóstico (erro forçado no fake de `@zos/ui`, `onResume`, `bootError`, círculo 480) — Haiku
- [x] 4. `app.js`: `onCreate` do `BaseApp` em `try/catch` → `globalData.bootError` + teste — Haiku
- [x] 5. `npm test` + `node scripts/build.js --api all --verify` (conferir widget no `.zab` 3.0/3.6/4.0) — Haiku
- [x] 6. Status no plano/README; checklist "Só no relógio" no PR — Haiku
- [x] Code review Opus (rebase em origin/main; achados tratados)
- [ ] Último commit apaga este handoff

## Pendências (só no relógio)
- Widget mostra título + botão vermelho (nunca preto); toque abre o dashboard.
- Se aparecer texto de erro: trazer o texto exato (`app:` na frente = veio do `app.js`/BLE).
- Se seguir totalmente preto: falha fora do `build()` (carga do zml no widget) → próximo plano.
- Layout 480 redondo; 390 quadrado NÃO verificado.
