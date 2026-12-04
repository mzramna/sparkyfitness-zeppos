# Handoff — sparkyfitness-zeppos (branch `feat/zepp-crown-wifi-reminders-and-fixes`, PR #4)

Estado em 2026-10-27. Trabalho interrompido por limite de cota dos agentes.

## Pedidos do usuário
1. Notificar remédios a tomar (alarme por dose + `app-service/med_reminder` com ações Tomado/Pular).
2. Wi-Fi direto: com Wi-Fi no relógio, sync/envio/leitura vão direto ao servidor SparkyFitness (`utils/direct-sync.js`); celular (BLE → `app-side`) é fallback.
3. Coroa digital, deslize lateral entre abas, recipientes de água.
4. Cobertura de testes completa.
5. **Chave de API nunca exibida inteira** e sem estourar o campo nas configurações.

## Feito
- `47716f8`: multi-API (modern + `legacy/` API 1.0), coroa, deslize, Wi-Fi direto, recipientes, lembretes.
- `789096f`: correção do **travamento ao abrir** (relatado pelo usuário):
  - `page/index.js` não reagenda alarmes em todo `build()` (só no sync/dose); coroa não soma água (gravava storage a cada passo).
  - `page/list.js` coroa com trava `this.navigating` (evita `replace()` em rajada); deslize à direita na pág. 0 fica com o sistema (voltar).
  - `test/helpers.mjs` importa cada página uma vez → cobertura total 99.9% linhas / 100% funções.
- **Commitado junto com este handoff**: `maskSecret()` em `setting/index.js` e `legacy/setting/index.js` (só últimos 4; chave curta totalmente mascarada), estilos de input com `overflow:hidden/nowrap/ellipsis`, testes em `test/setting.test.mjs`. 133/133 testes.

## Continuação (2026-12-02)
- **Corrigido**: sync Wi-Fi que falhava no meio da fila (ou ao baixar o `today`) caía para o BLE com `load()` inteiro e gravava de novo água, refeições e humor já aceitos pelo servidor (`POST` sem idempotência). `directSync` agora devolve `{ synced, today, error }` e não lança depois de gravar; o BLE recebe só as entradas fora de `synced` e as confirmações do Wi-Fi saem da fila mesmo se o BLE falhar. Testes de falha no meio da fila em `test/direct-sync.test.mjs` e `test/pages.test.mjs`.
- **Corrigido**: o sync Wi-Fi direto (`utils/direct-sync.js`) gravava o cache do dia sem `doses`, `cycle`, `symptoms`, `foods` e `mealTypes`. Como `page/index.js` chama `scheduleReminders(today.doses)`, cada sync direto cancelava todos os alarmes de remédio e esvaziava as abas. Agora baixa os mesmos endpoints do `app-side` e monta o mesmo `Today` (doses via `dueDoses`). Teste de paridade em `test/direct-sync.test.mjs`.
- **Cobertura**: 100% de linhas, branches e funções em todos os arquivos do app (147 testes).
- **Build**: `node scripts/build.js --api all` gerou os 4 `.zab` (1.0, 3.0, 3.6 e 4.0); `--verify` passou nos quatro perfis. Neste ambiente o `zeus` global não instala (permissão), então rodei com `ZEUS_BIN`/`NODE_PATH` apontando para uma instalação em `/tmp`.
- **Paridade `legacy/` (API 1.0)**: o legacy ainda tinha os gatilhos do travamento já corrigidos no modern. `legacy/page/index.js` reagendava os alarmes em todo `build()` e somava água a cada passo da coroa (gravação de storage em rajada); `legacy/page/list.js` navegava a cada evento da coroa sem trava e interceptava o deslize à direita na primeira página, prendendo o usuário. Ambos agora seguem o comportamento do modern. Coberto por `test/legacy.test.mjs` (fakes de `hmUI`/`hmApp`/`hmFS`).

## Falta / verificar
- [ ] Usuário ainda não confirmou no relógio que o travamento sumiu. Se persistir, pedir log do `zeus` e se trava ao abrir ou após interação.
- [ ] Mudança de UX a confirmar: aba anterior agora só pelo botão ◀ (deslize à direita = voltar).
- [ ] `gh pr checks 4 --repo mzramna/sparkyfitness-zeppos` verdes depois do push (CI não roda neste ambiente).
