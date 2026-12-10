# Handoff — `fix/widget-black-screen-2`

Plano: `docs/plans/widget-black-screen-2.md`. Este arquivo é apagado no último commit do PR.

## Escopo

O widget do mostrador (`secondary-widget/index.js`) e a tela de **Cuidado bucal** (`page/oral-care.js`) ficam
**totalmente pretos** no Amazfit Balance (build 1.1.1); painel, lista e jejum abrem. A branch traz um harness que
roda cada tela empacotada como no relógio (`test/device-runtime.mjs`, no `npm test`) e corrige a causa que ele
provou: **H13 — `export` na entrada** (o bundle CommonJS do zeus acessa `exports`, que o relógio não tem, antes de
registrar a tela). A bisseção no aparelho (D0–D8) fica como reserva, só se a captura ainda vier preta.

Fora: botão de cuidado bucal, `applyPending`, `debug:false`/`appId`, layout 390/466, outras
features. `legacy/` não tem widget (API 1.0).

## Passos

| # | Passo | Modelo | Estado |
|---|---|---|---|
| 0a | Harness `test/device-runtime.mjs` + teste vermelho no código antigo (saída no commit 5878a66) | Opus | feito |
| 0b | Correção H13: tirar `export` de `page/oral-care.js` e `secondary-widget/index.js` (18ef980) | Opus | feito |
| 0c | Plano, README dos planos e este handoff cobrindo Cuidado bucal e o harness | Opus | feito |
| 1 | Usuário sincroniza a fila antes dos reinstalls | orquestrador | pendente |
| 2 | (reserva, só se a captura vier preta) Degraus D0 → D8 (tabela do plano), um diff não commitado por degrau, build `--api 3.6 --shape r`, install + `screenshot` pela bridge, usuário re-adiciona o widget | Haiku (diff) / orquestrador (bridge) | pendente |
| 3 | Correção da hipótese confirmada + testes (inclui teste estático contra reintrodução) | Opus | feito (H13) |
| 4 | `npm test` e `node scripts/build.js --api all --verify` | Opus | feito |
| 5 | Instalar a correção e capturar o widget **e o Cuidado bucal** com conteúdo | orquestrador | pendente |
| 6 | Atualizar plano e `docs/plans/README.md` | Opus | feito (status final depois da captura) |
| 7 | Code review Opus, tratar todos os achados, apagar este handoff, CI verde | Opus | pendente |

## Resultados dos degraus

| Degrau | Hora | Captura | Cor / textos vistos | Conclusão |
|---|---|---|---|---|
| D0 | | | | |

## Pendências / dúvidas

- `this` real do runtime nos ciclos: **NÃO verificado**. Com `this` separado do objeto declarado, Cuidado bucal
  (`this.render`) e o `onResume` do widget (`this.build`) quebrariam; a amostra oficial usa `this.getData()` no
  `onResume`, então não foi mexido. Se a captura vier preta de novo, é o próximo suspeito (H10, degrau D0).
- O harness não roda `app.js`/BLE, QuickJS, pixels nem assets (ver plano).

- Reinstalar pela bridge apaga o `localStorage`? **NÃO verificado** — por isso o passo 1.
- Reinstalar recarrega um widget já adicionado? **NÃO verificado** — por isso re-adicionar.
- Se H4 for confirmada, a correção mexe nas três páginas com `BasePage` (sync BLE): decisão de
  forma com o usuário se o zml não aceitar o messaging criado pela página.

## Só no relógio (copiar para o corpo do PR)

- [ ] Widget com conteúdo, não preto (captura pela bridge).
- [ ] Cuidado bucal abre com o menu (ícone, título, contagem, Histórico, Registrar), não preto.
- [ ] Cuidado bucal: Registrar → timer; toque pausa; segurar 3 s para; complementos e Salvar voltam ao painel.
- [ ] Sair/voltar ao widget mantém o conteúdo.
- [ ] **Abrir app** abre o dashboard.
- [ ] Se mexer no `app.js`: sync por BLE pelo dashboard funciona.
