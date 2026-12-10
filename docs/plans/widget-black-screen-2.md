# Plano — Widget do mostrador e Cuidado bucal pretos no relógio

**Status: implementado (validação das interações no relógio pendente)**
**Branch:** `fix/widget-black-screen-2` (base: `origin/main`, com o PR #31)
**Antecessor:** `docs/plans/widget-black-screen.md` (hipóteses H1–H9, camada de diagnóstico).

> **Causa encontrada por teste, sem instalar nada:** `page/oral-care.js` e `secondary-widget/index.js` eram
> as únicas entradas do relógio com `export`. O zeus empacota cada entrada em CommonJS (rollup `format: "cjs"`)
> e a 1ª linha do bundle passa a ser `Object.defineProperty(exports, Symbol.toStringTag, ...)`. O relógio não tem
> `exports` (não está entre os globais documentados; o zpm só reescreve `require`), a entrada lança **antes** de
> `Page()`/`SecondaryWidget()` e o wrapper do zeus só faz `console.log` do erro: tela preta, sem erro de runtime
> nos logs da bridge. Ver "Harness do runtime" e "Causa (H13)". A escada D0–D8 fica como reserva, só se a
> correção não resolver no aparelho.

## Problema

**Atualização (build 1.1.1 = `main` 04d4980):** o usuário confirmou que **duas** telas ficam pretas: o widget e
a tela de **Cuidado bucal** (`page/oral-care.js`). Painel, lista e jejum abrem com conteúdo. Os 276 testes da
época passavam: o fake de `@zos/*` importa o ESM direto no Node (onde `export` é válido) e não empacota nada.

Relato original (widget):

Amazfit Balance (redondo, 480×480), build da `main` com o PR #31 instalada pela bridge às 12:29.
Captura pela bridge às 12:32:50, com o usuário na tela do widget do SparkyFitness: imagem
480×480 **inteiramente preta**. O usuário confirmou duas vezes que a tela estava acesa. Capturas
antes/depois mostram o mostrador normal, então a captura funciona.

O PR #31 desenha fundo (`theme.bg`), título cinza e botão **vermelho** "Abrir app" antes de ler
dados, dentro de `try/catch`, e mostra o erro na tela. Nada disso apareceu.

### O que a evidência descarta

- **Erro dentro de `loadDay`/`summarize`/`body` (H2, H3 do plano anterior)**: o `catch` de
  `build()` redesenharia título e botão com o texto do erro. Descartado **desde que** `build()`
  tenha rodado e nada depois tenha apagado a tela (ver H10).
- **Erro em tempo de execução no `onCreate` do `app.js` (H1 em runtime)**: o PR #31 grava em
  `globalData.bootError` e o widget desenha mesmo assim. Descartado **se** o `App` chega a ser
  registrado.
- **Aparelho sem suporte a widget (H5)**: o usuário adiciona e abre o widget.
- **Captura quebrada**: capturas antes/depois mostram o mostrador.

### O que a evidência NÃO descarta

| # | Hipótese | Por que segue em pé |
|---|---|---|
| H4 | **O módulo do zml falha na carga** no contexto do widget. `node_modules/@zeppos/zml/dist/zml-app.js` importa no topo `@zos/ble`, `@zos/device`, `@zos/app`, `@zos/timer`, `@zos/utils`, `@zos/router`, `@zos/ui` e usa `Buffer` | Falha de `import` não é pega por `try/catch`; se o `app.js` não carrega, o widget pode nem ser instanciado. O guia diz que BLE não é suportado no widget. |
| H1-carga | `App(...)` lança antes de registrar o App (o `BaseApp` executa código no `App()`) | Mesmo efeito de H4; `try/catch` do PR #31 só envolve o `onCreate`. |
| H10 (nova) | **`onResume` apaga a tela e falha ao redesenhar.** `onResume() { clear(); this.build() }`: o `clear()` roda **fora** de `try/catch` e apaga tudo; se `this` não for o objeto de opções no runtime do widget, `this.build` é `undefined` → `TypeError` → tela preta. O guia diz que o widget recebe `onResume` ao ganhar foco, logo depois de `build`. | O fake de teste chama `w.onResume()` com `this` = objeto de opções, então os testes passam. **NÃO verificado** como o runtime chama os ciclos (o próprio código já registra a dúvida em `secondary-widget/index.js`: "NÃO verificado se o runtime expõe métodos próprios em `this`"). Também explica a tela preta **mesmo com** o PR #31. |
| H11 | Um import do próprio widget falha na carga: `@zos/router`, `@zos/i18n`, `../utils/queue` (puxa `@zos/storage`), `../utils/theme`, `../utils/time` | Falha de carga do módulo do widget = nada roda. O plano anterior descartou efeito colateral (H8), mas não testou no aparelho. |
| H12 | Empacotamento/configuração: bloco `secondary-widget` do `app.json`, `targets.common.platforms` usa `{st, dw}` e a referência de `app.json` só documenta `st`/`sr` (não há `dw`); pasta de recursos (`assets/common.r` × `assets/default.w480-r`) | O app abre, então o pacote não está todo quebrado; mas o widget pode procurar recursos ou o código por outro caminho. Baixa probabilidade; só a bisseção (degraus 0/1) separa isso de H4. |

**Indícios fracos (não provam nada sozinhos):** logs do side service no celular no minuto medido:
`workerRuntimeError=0`, `workerUnhandledError=0`, `launchStarted=0`, e às 12:32:35
`ble.close status=ignored reason=process-not-found appId=1099001`. Compatível com "o processo do
app no relógio não estava de pé quando o widget foi aberto", mas também com o comportamento
normal do widget (sem BLE).

## Fontes oficiais

| Afirmação | Fonte | Status |
|---|---|---|
| `onCreate` do `app.js` dispara ao voltar ao mostrador depois de adicionar o widget; depois rodam `onInit` e `build` do widget; o `app.js` fica em "Pause" | [guia Secondary Widget](https://docs.zepp.com/docs/guides/framework/device/secondary-widget/) | confirmado |
| Foco no widget dispara `onResume`; perder o foco dispara `onPause` e o widget entra em "Pause" | mesmo guia | confirmado |
| BLE em tempo real não é suportado no widget; inicializar BLE (MessageBuilder) na Page | mesmo guia | confirmado |
| Recomenda `try catch` nos ciclos de vida do widget | mesmo guia | confirmado |
| Área de desenho = tela do aparelho (exemplo 466×466 no GTR 4) | mesmo guia | confirmado |
| `preview` obrigatório com API_LEVEL > 3.0, com `preview_<idioma>.png` | mesmo guia | confirmado |
| Arquivo `secondary-widget/index.js`; `app.json` com `path`, `icon`, `preview`, `runtime: {type: "js"}`, nome por idioma | mesmo guia; [referência app.json](https://docs.zepp.com/docs/reference/app-json/) | confirmado |
| Widget só em aparelhos com API_LEVEL ≥ 2.0 | guia; [referência SecondaryWidget](https://docs.zepp.com/docs/reference/device-app-api/newAPI/global/SecondaryWidget/) | confirmado |
| Ciclo `state`/`onInit`/`build`/`onResume`/`onPause`/`onDestroy`; `build` depois de `onInit`; um `SecondaryWidget()` por arquivo | referência SecondaryWidget | confirmado |
| `platforms` documenta `st` e `sr` (sem `dw`) | referência app.json | confirmado (o efeito de `dw` no aparelho: **NÃO verificado**) |
| Widget roda em contexto JS separado do `app.js`/páginas | — | **NÃO verificado** (nenhuma das páginas cita) |
| `getApp()` disponível no widget | — | **NÃO verificado** (o guia só fala em "global app object") |
| `this` dentro de `onResume` é o objeto de opções | — | **NÃO verificado** |
| Limite de memória do widget | — | **NÃO verificado** (nenhuma página cita) |
| Tamanho/forma exigidos do `icon` do widget | — | **NÃO verificado** |
| `localStorage` do widget é o mesmo das páginas | — | **NÃO verificado** no aparelho (o plano anterior cita o guia como meio de dados persistentes) |

## Harness do runtime (`test/device-runtime.mjs`, roda no `npm test`)

| Item | Como | Fonte / status |
|---|---|---|
| Empacotamento | esbuild (já em `node_modules`), `format: cjs`, `@zos/*` externos, `require(` → `__$$RQR$$__(`, sem `__toESM` (o rollup do zeus também não copia o módulo) | zeus-cli 1.10.3 / zpm: rollup `format:"cjs"`, `interop:"compat"`, externos `@zos/*`, `require` reescrito; conferido lendo o `628.node.js` do zpm e gerando o bundle real com o rollup do zeus-cli (sem rodar o zeus) |
| Globais | `App`, `Page`, `SecondaryWidget`, `getApp`, `getCurrentPage`, `console`, `Buffer`, `set/clearTimeout`, `set/clearInterval` | referência "Frame Interface" (`docs.zepp.com/.../newAPI/global/*`): confirmado. `exports`, `module`, `require`, `process`, `window`, `document` ausentes |
| Internos do zml | `__$$R$$__`, `__$$app$$__.__globals__.__scopedGlobals__`, `__$$module$$__`; `getApp()._options.globalData` com `messaging`/`fileTransferLib` falsos | **NÃO verificado** (deduzido do `zml-page.js` e do wrapper do zeus; o `app.js` não roda no harness) |
| `@zos/*` estritos | nomes de `@zeppos/device-types` (`declare module`; `@zos/ui` = `IHmUI` + funções + enums `widget`/`prop`/`event`/`align`/`text_style`); nome inexistente **lança**. `createWidget` valida tipo, cores inteiras e x/y/w/h numéricos; `deleteWidget` só aceita widget vivo; `push`/`replace` só URL do `app.json` | tipagens oficiais; regras de argumento são do harness |
| Erro na carga | igual ao wrapper `ie()` do zpm: `try { ... } catch (e) { console.log('Page Error', e) }` | zpm |
| Ciclo | `onInit` → `build` → `onResume` → `onPause` → `onResume`, com `this` = objeto declarado; cenário alternativo `this` separado só para as páginas BasePage | `this` real: **NÃO verificado**; a amostra oficial `calories/secondary-widget` usa `this.state` e `this.getData()` no `onResume`, então o provável é o objeto declarado |
| Tela preta | depois do `onInit`, cada passo precisa de ≥1 widget visível (IMG, ARC_PROGRESS, TEXT com texto e cor ≠ 0, BUTTON com cor, FILL_RECT com cor ≠ 0); widget: fundo 480×480 + título + botão `widget.open`, um fundo só após os `onResume` | — |
| Guarda estática | nenhuma entrada do relógio (app.js, páginas, widget, app-service, `legacy/` app.js e páginas) tem `export` | — |

**Não cobre:** QuickJS real e bytecode (`.bin`), desenho em pixels, memória, assets, o `app.js`/BLE real, o `this`
real do runtime, aparelho quadrado. O emulador `zeppos-mcp-emulator` (ZeppPlayer) não serve de segundo nível
aqui: não tem `SecondaryWidget` e chama o ciclo com o objeto declarado (mesmo buraco do fake antigo).

Saída vermelha no código antigo (commit 5878a66): painel, lista e jejum ✔; Cuidado bucal e widget ✖ com
`ReferenceError: module is not defined` na linha `module.exports = __toCommonJS(...)` (no bundle do zeus o mesmo
erro aparece como `exports is not defined`), "nunca registrou"; guarda estática ✖ com as duas entradas.

## Causa (H13) — confirmada pelo harness

| # | Hipótese | Resultado |
|---|---|---|
| H13 | `export` numa entrada do relógio: o bundle CommonJS acessa `exports` antes de registrar a tela | **Confirmada**: separa exatamente as 2 telas pretas das 3 que abrem; correção = tirar os `export` (ninguém importava `summarize`, `clock`, `HOLD_MS`, `configuredOralGoalSeconds`) |
| H10 | `onResume` com `this` sem `build` | Não é a causa provada; com `this` = objeto declarado o widget redesenha. Sem mudança no código |
| H4/H1-carga, H11, H12, permissões | — | Descartadas pela evidência do usuário (as páginas BasePage abrem) e pelo harness (todos os nomes importados existem nas tipagens) |
| `deleteWidget`, `align.CENTER_V/RIGHT`, `event.CLICK_DOWN`, `text_style.ELLIPSIS` | — | Existem nas tipagens (autoteste do harness); não são a causa |

## Escada de diagnóstico no aparelho (reserva; só se H13 não resolver no relógio)

### Regras comuns

- Cada degrau é um diff **não commitado** sobre esta branch, buildado com
  `node scripts/build.js --api 3.6 --shape r` (o orquestrador roda o build e a bridge), instalado
  pela bridge (`install`) e verificado com `screenshot` enquanto o usuário está no widget. Depois
  `git checkout -- .` (nenhum código de diagnóstico entra em commit).
- **Antes do degrau 0:** o usuário abre o app e sincroniza (a fila offline não pode estar
  pendente): reinstalação pode apagar o storage (**NÃO verificado**). Não usar `uninstall`.
- Depois de cada instalação, o usuário **remove e adiciona de novo** o widget (**NÃO verificado**
  se a reinstalação recarrega o widget já adicionado; assim não há dúvida).
- **Como saber se o widget carregou ou só não desenhou:** todo degrau desenha, como primeira
  linha do `build()`, um `FILL_RECT` de tela cheia **magenta (`0xff00ff`)** e um texto grande
  branco com o nome do degrau (`D0`, `D1`...). Preto = o `build()` não desenhou nada visível
  (não carregou, não foi instanciado, ou algo apagou depois). Magenta = carregou e desenhou.
- **Separar "build não rodou" de "onResume apagou" (H10):** nos degraus 0–6 o `onResume`
  **não apaga nada**; só acrescenta um texto amarelo
  `R <n> this.build=<typeof (this && this.build)>` (contador `n` em variável de módulo,
  dentro de `try/catch` que escreve o erro em amarelo). Se aparecer `this.build=undefined`, H10
  está confirmada sem precisar de outro degrau.
- O resultado de cada degrau (hora, captura, cor, textos) vai para o handoff.

### Degraus

| Degrau | Widget | `app.js` | Magenta (resultado A) | Preto (resultado B) |
|---|---|---|---|---|
| **D0** | Mínimo: só `import * as hmUI from '@zos/ui'`; `build()` = magenta + `D0`; `onResume` = texto amarelo (acima) | **normal** (o da `main`) | O `app.js` com zml **não** impede o widget → H4/H1-carga descartadas. Vá para D2. Se `this.build=undefined` → H10 confirmada, pule para a correção de H10 e rode D8. | O widget não desenha nem sem imports → vá para **D1**. |
| **D1** | Igual a D0 (texto `D1`) | **mínimo**: `App({ globalData: {}, onCreate() {}, onDestroy() {} })`, sem zml, sem `utils/queue` | O zml no `app.js` mata o widget → **H4/H1-carga confirmadas**. Correção de H4. Avisar o usuário: nesse build as páginas podem não sincronizar por BLE (o `BasePage` lê `globalData.messaging`). | Nem widget mínimo com App mínimo desenha → **H12** (configuração/pacote/aparelho). Vá para **D1b**. |
| **D1b** | Igual a D1 | mínimo | — | Comparar o `app.json` gerado e o `.zab` com o modelo do guia: (1) `platforms` com `sr: "w480"` em vez de `dw`; (2) `secondary-widget` só com `path`, `icon`, `preview`, `runtime` (como no exemplo); (3) listar `unzip -l` do `.zab`/`.bin` do aparelho para confirmar `secondary-widget/index.js` e `preview*`. Uma variação por instalação. Se nenhuma resolver: parar e perguntar ao usuário (pode ser limite do aparelho/firmware). |
| **D2** | D0 + `import { push } from '@zos/router'` (usado num `BUTTON` que faz `push`) | o que passou em D0/D1 | ok → D3 | `@zos/router` quebra a carga (H11) |
| **D3** | D2 + `import { getText as t } from '@zos/i18n'`; mostra `t('widget.open')` | idem | ok → D4; se o texto aparecer como a chave crua, registrar (i18n não carregado no widget) | `@zos/i18n` quebra (H11) |
| **D4** | D3 + `import { theme } from '../utils/theme'` | idem | ok → D5 | `utils/theme` quebra (H11) |
| **D5** | D4 + `import { hhmm } from '../utils/time'` | idem | ok → D6 | `utils/time` quebra (H11) |
| **D6** | D5 + `import { loadDay, todayStr } from '../utils/queue'`; mostra `loadDay(todayStr()) ? 'dia ok' : 'sem dia'` | idem | ok → D7; registrar se viu `dia ok` (prova que o storage é o mesmo das páginas) | `utils/queue`/`@zos/storage` quebra (H11) |
| **D7** | Arquivo da `main`, mas com o `onResume` do D0 (não apaga, não chama `this.build`) | idem | `build()` real funciona; a falha está no `onResume` → **H10** | A lógica do `build()` real deixa preto sem cair no `catch`: comparar com D6 linha a linha (bisseção dentro do `build()`, metade das chamadas por vez) |
| **D8** | Arquivo da `main` sem mudança (controle) | idem | — (se magenta/conteúdo aparecer aqui, a falha original não é reproduzível: registrar e perguntar ao usuário) | Esperado: preto. Confirma que o build de controle reproduz o problema. |

Limite: 1 instalação por degrau; no pior caso ~10 instalações. A escada para no primeiro degrau
que isolar a causa; o degrau D8 (controle) roda **antes** da correção só se D0 der magenta e nada
mais explicar.

## Correção por hipótese (desenho, sem implementar)

Só a hipótese confirmada entra no diff. Contrato de dados: **sem mudança** em `Day`, fila,
`CONTRACT.md` ou storage.

### H10 — `onResume` apaga e não redesenha
- `secondary-widget/index.js`: tirar `this` dos ciclos. Uma função de módulo `render()` faz
  `clear()` + o conteúdo atual de `build()` **dentro do mesmo `try`** (o `catch` já chama
  `fail(e)`). `build()` e `onResume()` chamam `render()`.
- Testes (`test/widget.test.mjs`):
  - `const r = w.onResume; r()` (sem `this`) → fundo, título e botão `widget.open` presentes;
    `w.onResume.call(undefined)` idem.
  - `onResume` depois de `build` não duplica widgets (o teste atual continua).
  - Teste estático: o código-fonte de `secondary-widget/index.js` não contém `this.` (impede
    reintroduzir).

### H4 / H1-carga — zml no caminho do widget
- `app.js` deixa de importar `@zeppos/zml/base-app`: vira `App({ globalData: {}, onCreate() {
  try { setSel(null) } catch (e) { this.globalData.bootError = ... } } })`.
- As páginas (`page/index.js`, `page/list.js`, `page/fasting.js`) usam `BasePage` do zml, que lê
  `getApp()._options.globalData.messaging` na carga. Desenho: criar o messaging do lado da
  página (mixin de app do zml aplicado na página, ou instância própria criada no `onInit` da
  página e gravada em `getApp()._options.globalData.messaging` **antes** do `BasePage` usar).
  A forma exata exige ler `zml-page.js` e `zml-app.js` (bundles minificados) e vira passo
  **Sonnet** com teste; se o zml não permitir isso sem hack, parar e perguntar ao usuário.
- Testes:
  - `test/app.test.mjs`: o código-fonte de `app.js` não importa `@zeppos/zml` nem `@zos/ble`
    (impede reintroduzir); `onCreate` limpa a seleção.
  - Testes de página existentes continuam passando (sync BLE pelo fake).
- **Só no relógio:** sync por BLE pelo dashboard continua funcionando.

### H11 — um import do widget quebra a carga
- Remover o import culpado do widget e trocar pelo mínimo equivalente sem ele (ex.: ler
  `localStorage` direto se for `utils/queue`; texto fixo/`getText` alternativo se for i18n). O
  desenho exato depende do degrau que falhou.
- Teste estático: `secondary-widget/index.js` não importa o módulo culpado.

### H12 — configuração/pacote
- Ajustar `build.config.js` (de onde saem os `platforms`), `app.template.json` (bloco do widget) e/ou `scripts/build.js` para a variação que funcionou no D1b; o
  `--verify` passa a exigir o formato certo. Teste em `test/` do build, se já houver; senão,
  `node scripts/build.js --api all --verify`.

## Passos

**Feito:** harness `test/device-runtime.mjs` vermelho no código antigo (5878a66), correção H13 (18ef980),
`npm test` e `--verify` verdes. **No relógio (Amazfit Balance, capturas pela bridge):** Cuidado bucal desenha
(ícone, "Escovação", "Hoje: 0", Histórico, Registrar) e o widget desenha (título, anel, Consumidas/Queimadas,
barra de água, "Abrir app"). Os passos 1–5 abaixo (escada) não foram necessários. Falta validar as interações
(ver "Só no relógio").

**Achado da validação, corrigido aqui:** a linha da dose mostrava "Remédios: 09:00 consiv 09:00" porque o
app-side já grava a hora no rótulo (`app-side/doses.js`). `doseText()` em `utils/time.js` (e no `legacy/`) só
prefixa a hora quando o rótulo não a contém; usado no widget, no painel e na lista (moderno e `legacy/`).

| # | Passo | Modelo | Critério de sucesso verificável |
|---|---|---|---|
| 1 | Pedir ao usuário para sincronizar a fila antes de começar | — (orquestrador) | Usuário confirma; dashboard sem pendentes |
| 2 | Gerar o diff do degrau (D0, D1, ...), sem commit | **Haiku** | `git status` mostra só o diff do degrau; `node scripts/build.js --api 3.6 --shape r --verify` passa |
| 3 | Build, instalar pela bridge, usuário re-adiciona e abre o widget, `screenshot` | — (orquestrador) | Captura salva; resultado (cor/textos) registrado no handoff; `git checkout -- .` depois |
| 4 | Repetir 2–3 seguindo a tabela até isolar a causa | Haiku | Uma linha da tabela explica a captura |
| 5 | Implementar **só** a correção da hipótese confirmada, com os testes da seção acima | **Haiku** (H10, H11) / **Sonnet** (H4, H12) | Testes novos falham antes e passam depois; `npm test` verde com a cobertura por arquivo do projeto |
| 6 | `node scripts/build.js --api all --verify` | Haiku | "verified" em 1.0/3.0/3.6/4.0 |
| 7 | Instalar o build da correção e capturar o widget | — (orquestrador) | Captura com fundo, título, anel/convite e botão vermelho; **não** preta |
| 8 | Atualizar este plano (causa confirmada, status) e a linha em `docs/plans/README.md` | Haiku | Status = implementado |
| 9 | Code review **Opus**, tratar todos os achados, remover o handoff no último commit, CI verde | Opus | `ci/test` e `ci/build` verdes |

## Testes

`node --test` com o fake de `@zos/*` (`test/helpers.mjs`). Critério: nenhum caminho do
`build()`/`onResume()` termina sem fundo + título + botão; o `export` que causou a falha não pode voltar
(guarda estática no código-fonte). Os testes de H10 (`onResume` sem `this`) não foram escritos: H10 não se
confirmou.

**Limite:** o fake não carrega o zml real nem o runtime do widget; falha de carga de módulo
(H4/H11) e o `this` real (H10) só se provam no aparelho.

**Novo:** `test/device-runtime.test.mjs` (14 testes) roda as 5 telas empacotadas no runtime estrito, com e sem o
dia em cache, mais o autoteste dos stubs, o cenário de `this` separado e a guarda estática "nenhuma entrada do
relógio exporta nada". Detalhes na seção "Harness do runtime".

## Só no relógio

- [x] **Cuidado bucal** abre com o menu (ícone, título, contagem, Histórico, Registrar), não preto (captura).
- [x] Widget com conteúdo (fundo, título, anel, botão "Abrir app"), **não** preto, no Amazfit Balance (captura).
- [ ] Cuidado bucal: tocar Registrar inicia o timer; toque curto pausa; segurar 3 s para; vibração na meta
      (2 min padrão); "Desligada" não vibra.
- [ ] Sair e voltar ao widget (onResume) mantém o conteúdo; abrir o widget com e sem dia em cache.
- [ ] Toque em **Abrir app** abre o dashboard.
- [ ] Linha da dose sem hora repetida no widget, no painel e na lista (moderno e `legacy/`).
- [ ] Quadrado 390: **NÃO verificado** (sem aparelho).

## Fora de escopo

Botão de cuidado bucal no widget, `applyPending` no widget, `debug: false`/`appId` definitivo,
layout 390/466, qualquer outra feature. Ideia nova vira outro plano.

## `legacy/` (API 1.0)

**Não se aplica:** `SecondaryWidget` exige API_LEVEL ≥ 2.0 (referência SecondaryWidget) e
`legacy/app.json` não declara widget; `legacy/` também não tem Cuidado bucal. A guarda estática cobre
`legacy/app.js` e as páginas de `legacy/` (nenhuma exporta nada). O harness de execução não roda o `legacy/`
(API 1.0 usa `hmUI` global e outro empacotamento).
