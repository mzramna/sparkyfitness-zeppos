# Plano — Widget do mostrador abre só uma tela preta

**Status: implementado (pendente de validação no relógio)**
**Branch:** `fix/widget-black-screen` (base: `main`)
**Origem:** relato do usuário: "a tela do SparkyFitness nos mostradores (o atalho) não mostra
nada, só uma tela preta". O usuário esclareceu que "atalho" = o widget do mostrador
(`secondary-widget/index.js`). O PR #24 (toque no ícone do cartão) não trata disso e o PR #25
(layout/ELLIPSIS do widget) não resolveu.

> **Limite deste plano:** sem relógio e sem emulador de widget, **não dá para provar a causa raiz
> aqui**. O plano corrige as duas causas mais prováveis que o código mostra e põe uma camada de
> diagnóstico que transforma a tela preta numa mensagem de erro legível. O que o usuário deve trazer
> está em "O que trazer do relógio".

## Problema (evidência no código)

`secondary-widget/index.js`, `build()`, na ordem em que roda hoje:

1. `loadDay(todayStr())` → lê e faz `JSON.parse` de `localStorage['days']` (`utils/queue.js`).
2. `summarize(day)` → filtra/ordena doses com `a.scheduled_for.localeCompare(...)`, chama `hhmm`
   e `getText`.
3. **Só então** o primeiro `createWidget`: `FILL_RECT` de fundo (`theme.bg` = `0x0c0e12`, quase
   preto), título cinza (`theme.muted`), botão vermelho (`theme.brand`) "Abrir app".
4. Resto (ARC, ARC_PROGRESS, TEXT, IMG, FILL_RECT da água, dose).

`onResume()` apaga tudo e chama `build()` de novo. Não há `try/catch` em lugar nenhum.

Se o `build()` rodasse até o passo 3, o usuário veria pelo menos o título cinza e um botão
**vermelho**. Tela totalmente preta ⇒ (a) o `build()` lançou **antes** do primeiro
`createWidget` (passos 1–2), ou (b) lançou no próprio `FILL_RECT`/título, ou (c) o código do
widget nem chegou a rodar (falha no contexto do App).

O `app.js` roda no contexto do widget: a doc diz que adicionar o widget dispara o `onCreate` do
`app.js` antes do `onInit`/`build` do widget, e o modelo oficial do zeus
(`os2.0/app/calories/secondary-widget/index.js`) lê `getApp()._options.globalData` no topo do
módulo. O nosso `app.js` é `App(BaseApp({...}))` (zml), cujo `onCreate` faz
`messaging.connect()` → `ble.createConnect(...)` (lido em
`node_modules/@zeppos/zml/dist/3.0/module/messaging/plugin/app.js`). A doc do widget diz:
"Real-time data over Bluetooth isn't supported in widgets/cards. Initialize BLE connections such
as MessageBuilder in the Page."

## Fatos confirmados (fonte)

| Fato | Fonte |
|---|---|
| Ciclo: `onCreate` do `app.js` → `onInit` → `build` do widget; `onResume`/`onPause` no foco; App fica em "Pause" até o widget ganhar foco | [guia Secondary Widget](https://docs.zepp.com/docs/guides/framework/device/secondary-widget/) |
| Sem BLE em tempo real no widget; inicializar BLE na Page | mesmo guia |
| Sem gestos/teclas, só clique; `@zos/router` `push` para abrir o app | mesmo guia |
| Envolver o ciclo de vida em `try/catch` (o modelo oficial do `AppWidget` faz isso no `onResume`) | mesmo guia + `os2.0/app/calories/app-widget/index.js` do zeus-cli |
| i18n do widget vem de `page/i18n` (o modelo usa `getText` no widget) | guia + modelo `os2.0/app/calories` |
| `localStorage` de `@zos/storage` é o meio indicado para dados persistentes no widget | guia |
| Área de desenho = tela do aparelho; fora dela não renderiza | guia |
| `preview` obrigatório com API_LEVEL > 3.0 | guia |
| `SecondaryWidget` só em API_LEVEL ≥ 2.0; alguns aparelhos não suportam | guia |
| Ciclo `onInit/build/onResume/onPause/onDestroy` | `@zeppos/device-types` (`declare namespace SecondaryWidget`) |
| `ARC_PROGRESS`, `text_style.WRAP`, `text_style.ELLIPSIS` existem na tipagem | `@zeppos/device-types/dist/index.d.ts` |
| Só existe modelo de widget no `os2.0` (`calories`, `todo-list`); `os3.0`/`os4.0` não têm | `zeus-cli/.../template/` |
| Build 3.6 deste worktree empacota `secondary-widget/index.bin`, o bloco `secondary-widget` (path, icon, preview, runtime, name, i18n), os `preview_<lang>.png`, `logo.png`, `icons/` e `assets/raw/locale/*.btxt` | `node scripts/build.js --api 3.6` + `unzip` do `.zab` |
| `legacy/` (API 1.0) não tem widget | `legacy/app.json`; widget exige API ≥ 2.0 |

## Causas candidatas e como confirmar/descartar

| # | Hipótese | Evidência | Como confirmar ou descartar |
|---|---|---|---|
| H1 (mais provável junto com H2) | **`app.js` lança no contexto do widget**: `BaseApp.onCreate` abre BLE (`createConnect`), o que a doc diz não ser suportado no widget; se lançar, o App não sobe e o widget nunca desenha | doc + código do zml | Depois da correção: se ainda houver tela **totalmente** preta (sem título nem botão), a falha está fora do `build()` do widget → H1 (ou carga do módulo do zml). Se aparecer o texto `app: <erro>` no widget, H1 confirmada. |
| H2 | **Exceção no `build()` antes do primeiro desenho**: `loadDay`/`summarize`/`hhmm`/`getText` rodam antes do `FILL_RECT`. Ex.: dose sem `scheduled_for` (`CONTRACT.md` marca `scheduled_for?` como opcional na fila) → `undefined.localeCompare` → `TypeError` | ordem do código | Com a camada de diagnóstico o widget passa a mostrar fundo + título + botão + o texto do erro. Teste com dose sem `scheduled_for` reproduz aqui. |
| H3 | Exceção num `createWidget` (prop/constante inexistente no runtime do widget: `text_style`, `ARC_PROGRESS`, `IMG src`) | tipagem diz que existem; **NÃO verificado** no runtime do widget | A camada de diagnóstico mostra o erro; parte fixa é desenhada antes da variável, então título/botão aparecem. |
| H4 | Módulo do zml falha **na carga** no widget (`let e=Buffer` e `require('@zos/ble')` no topo de `zml-app.js`) | código do zml; **NÃO verificado** se `Buffer`/`@zos/ble` existem no runtime do widget | Não dá para pegar com `try/catch` no `onCreate`. Se, depois da correção, a tela seguir **totalmente** preta, é H1-carga/H4 → próximo passo seria tirar o zml do caminho do widget (outro plano). |
| H5 | Aparelho não suporta `SecondaryWidget` | doc | **Descartada em parte:** o usuário consegue adicionar e abrir o widget. |
| H6 | `app.json`/build perdem campos do widget | build 3.6 conferido (tabela acima); `scripts/build.js` só troca `runtime.apiVersion`/`platforms` e tira `app-service` sem a feature | **Descartada para 3.6.** 3.0 e 4.0 usam o mesmo `MODERN` → mesma saída; conferir com `--api all --verify`. 1.0 não tem widget. |
| H7 | Coordenadas de 480 em tela de 390 | pode cortar/desalinhar, **não** apaga a tela inteira | **Descartada** como causa do preto; layout 390 segue **NÃO verificado** (fora do escopo). |
| H8 | Efeito colateral no import (`utils/queue.js`, `utils/time.js`, `utils/theme.js`) | só constantes e funções; o único import de dispositivo é `localStorage` | **Descartada.** |
| H9 | `getText` sem i18n no widget | doc e modelo oficial usam `page/i18n`; chaves `widget.open` e `dash.syncToDownload` existem nos dois `.po` | **Descartada.** |

## Correção (cirúrgica) e camada de diagnóstico

### `secondary-widget/index.js`
- `build()` passa a: (1) desenhar a **parte fixa primeiro** (fundo, título, botão "Abrir app") e
  (2) só depois ler o cache e desenhar a parte variável. Uma exceção na parte variável não apaga
  a parte fixa.
- `build()` inteiro em `try/catch`. Em erro: apaga o que foi criado, redesenha fundo + título +
  botão e um `TEXT` curto (`text_style.WRAP`, cor `theme.over`, dentro do círculo de 480) com
  `String(e && e.message || e).slice(0, 80)`. O `catch` também é protegido (se até o fallback
  falhar, não há mais o que fazer — sem laço).
- Se `getApp()._options.globalData.bootError` existir (ver `app.js`), o widget mostra
  `app: <erro>` no mesmo lugar (com `typeof getApp === 'function'` antes, pois o fake de teste não
  define `getApp`).
- `onResume` continua apagando e chamando `build()`: herda a proteção.
- **Não** adicionar botão de cuidado bucal; **não** usar `applyPending` (decisões do usuário e do
  `widget-shortcut.md`).

### `app.js`
- Embrulhar o `onCreate` retornado por `BaseApp(...)` em `try/catch`; em erro, gravar
  `this.globalData.bootError = String(e && e.message || e)` em vez de derrubar o App. Pages
  continuam iguais (o `BasePage` lê `globalData.messaging`, que o mixin grava **antes** do
  `connect()`).
- Não remover o `BaseApp` (as páginas dependem de `globalData.messaging` para o sync por BLE).

### `legacy/`
- **Não se aplica**: API 1.0 não tem `SecondaryWidget` (exige API ≥ 2.0); `legacy/app.json` não
  declara widget.

## Contrato de dados

**Sem mudança** no `Day`, na fila ou no `CONTRACT.md`. Novo campo só em memória:
`globalData.bootError?: string` (não persiste, não vai para o servidor).

## Passos

1. **Teste que reproduz H2** (`test/widget.test.mjs`) — **Haiku**: `saveDay` com uma dose
   pendente sem `scheduled_for`; hoje o `build()` lança (teste falha antes da correção).
2. **Parte fixa antes da variável + `try/catch` com texto do erro** (`secondary-widget/index.js`)
   — **Sonnet**: funções pequenas `frame()` (fundo/título/botão) e `fail(e)`; parte variável
   depois do `frame()`.
3. **Testes da camada de diagnóstico** (`test/widget.test.mjs`) — **Haiku**:
   - dose sem `scheduled_for` → título, botão `widget.open` e um texto de erro na tela; toque
     no botão faz `push({ url: 'page/index' })`;
   - `createWidget` forçado a lançar para `ARC_PROGRESS` (stub no fake de `@zos/ui`) → mesma
     coisa, sem exceção para fora do `build()`;
   - `onResume` depois de erro não duplica widgets (apaga e redesenha);
   - `globalData.bootError` definido (stub de `globalThis.getApp`) → texto `app: ...` na tela;
   - texto do erro e botão dentro do círculo de 480 (cantos ≤ 232 px do centro, como no
     `widget-shortcut.md`);
   - os testes atuais do widget continuam passando.
4. **`app.js` com `onCreate` protegido** — **Haiku**: `try/catch` em volta do `onCreate` do
   `BaseApp`, grava `globalData.bootError`. Teste (`test/pages.test.mjs` ou novo
   `test/app.test.mjs`): `localStorage.setItem` forçado a lançar → `onCreate` não lança e
   `globalData.bootError` fica preenchido; caso normal → `sel` limpo e sem `bootError`.
5. **Verificação** — **Haiku**: `npm test` (cobertura por arquivo ≥90% linhas / ≥80% branches)
   e `node scripts/build.js --api all --verify`; conferir no `.zab` de 3.0/3.6/4.0 que
   `secondary-widget/index.bin` e o bloco `secondary-widget` continuam lá.
6. **Docs** — **Haiku**: status deste plano e da linha em `docs/plans/README.md`; checklist
   "Só no relógio" no corpo do PR (abaixo).

## Testes

Todos em `node --test` com o fake de `@zos/*` (`test/helpers.mjs`: `reset()`, `load()`,
`tap()`), listados no passo 3 e 4. Critério de sucesso verificável: **nenhum caminho do
`build()` termina sem fundo + título + botão na lista de widgets do fake**, inclusive quando algo
lança.

## O que só pode ser validado no relógio

- O widget aparece (Settings → Preferences → Widget → "+"; deslizar à esquerda do mostrador) e
  **não** fica preto: no mínimo título e botão vermelho "Abrir app".
- Toque em **Abrir app** abre o dashboard.
- Layout no círculo 480; quadrado 390 **NÃO verificado** (fora do escopo).
- Se aparecer texto de erro: qual é (vira o próximo `fix/`).

## O que trazer do relógio

1. Foto/print do widget depois desta versão.
2. Se aparecer texto vermelho: o texto exato (é a mensagem do erro; com `app:` na frente, o erro
   veio do `app.js`/BLE — H1).
3. Se continuar **totalmente** preto (sem título e sem botão): avisar — significa que a falha
   está fora do `build()` (H1 na carga do módulo ou H4) e o próximo passo é tirar o zml do
   caminho do widget.
4. Modelo do relógio e versão do Zepp OS.
