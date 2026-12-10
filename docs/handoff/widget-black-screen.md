# Handoff — fix/widget-black-screen

> Sai da branch no último commit do PR (não chega à `main`).

## Escopo
Widget do mostrador (`secondary-widget/index.js`, o "atalho" do usuário) abre só uma tela preta.
Plano: `docs/plans/widget-black-screen.md`. Só esta correção; sem botão de cuidado bucal, sem
`applyPending`. `legacy/` não se aplica (API 1.0 não tem widget).

## Causa
**Não provada sem relógio.** Mais prováveis: H1 (`BaseApp.onCreate` abre BLE no contexto do
widget e lança) e H2 (`loadDay`/`summarize` lançam antes do primeiro `createWidget`, ex.: dose
sem `scheduled_for`). A correção cobre as duas e mostra o erro na tela.

## Passos
- [x] Plano + linha em `docs/plans/README.md` + este handoff
- [ ] 1. Teste que reproduz H2 (dose sem `scheduled_for`) — Haiku
- [ ] 2. Widget: parte fixa antes da variável + `try/catch` com texto do erro — Sonnet
- [ ] 3. Testes da camada de diagnóstico (erro forçado no fake de `@zos/ui`, `onResume`, `bootError`, círculo 480) — Haiku
- [ ] 4. `app.js`: `onCreate` do `BaseApp` em `try/catch` → `globalData.bootError` + teste — Haiku
- [ ] 5. `npm test` + `node scripts/build.js --api all --verify` (conferir widget no `.zab` 3.0/3.6/4.0) — Haiku
- [ ] 6. Status no plano/README; checklist "Só no relógio" no PR — Haiku
- [ ] Code review Opus; tratar achados; último commit apaga este handoff

## Pendências (só no relógio)
- Widget mostra título + botão vermelho (nunca preto); toque abre o dashboard.
- Se aparecer texto de erro: trazer o texto exato (`app:` na frente = veio do `app.js`/BLE).
- Se seguir totalmente preto: falha fora do `build()` (carga do zml no widget) → próximo plano.
- Layout 480 redondo; 390 quadrado NÃO verificado.
