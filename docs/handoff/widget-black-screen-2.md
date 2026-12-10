# Handoff — `fix/widget-black-screen-2`

Plano: `docs/plans/widget-black-screen-2.md`. Este arquivo é apagado no último commit do PR.

## Escopo

O widget do mostrador (`secondary-widget/index.js`) segue **totalmente preto** no Amazfit Balance
depois do PR #31. Causa raiz **não provada**. A branch faz uma bisseção no aparelho (builds de
diagnóstico, não commitados) e depois corrige **só** a hipótese confirmada (H10 `onResume`,
H4/H1-carga zml no `app.js`, H11 import do widget, H12 configuração/pacote).

Fora: botão de cuidado bucal, `applyPending`, `debug:false`/`appId`, layout 390/466, outras
features. `legacy/` não tem widget (API 1.0).

## Passos

| # | Passo | Modelo | Estado |
|---|---|---|---|
| 1 | Usuário sincroniza a fila antes dos reinstalls | orquestrador | pendente |
| 2 | Degraus D0 → D8 (tabela do plano), um diff não commitado por degrau, build `--api 3.6 --shape r`, install + `screenshot` pela bridge, usuário re-adiciona o widget | Haiku (diff) / orquestrador (bridge) | pendente |
| 3 | Correção da hipótese confirmada + testes (inclui teste estático contra reintrodução) | Haiku (H10/H11) / Sonnet (H4/H12) | pendente |
| 4 | `npm test` e `node scripts/build.js --api all --verify` | Haiku | pendente |
| 5 | Instalar a correção e capturar o widget com conteúdo | orquestrador | pendente |
| 6 | Atualizar plano e `docs/plans/README.md` | Haiku | pendente |
| 7 | Code review Opus, tratar todos os achados, apagar este handoff, CI verde | Opus | pendente |

## Resultados dos degraus

| Degrau | Hora | Captura | Cor / textos vistos | Conclusão |
|---|---|---|---|---|
| D0 | | | | |

## Pendências / dúvidas

- Reinstalar pela bridge apaga o `localStorage`? **NÃO verificado** — por isso o passo 1.
- Reinstalar recarrega um widget já adicionado? **NÃO verificado** — por isso re-adicionar.
- Se H4 for confirmada, a correção mexe nas três páginas com `BasePage` (sync BLE): decisão de
  forma com o usuário se o zml não aceitar o messaging criado pela página.

## Só no relógio (copiar para o corpo do PR)

- [ ] Widget com conteúdo, não preto (captura pela bridge).
- [ ] Sair/voltar ao widget mantém o conteúdo.
- [ ] **Abrir app** abre o dashboard.
- [ ] Se mexer no `app.js`: sync por BLE pelo dashboard funciona.
