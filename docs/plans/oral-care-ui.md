# Plano — Correções de UI do cuidado bucal (layout redondo, toque de 3 s, gesto, tela acesa)

**Status: implementado (pendente de validação no relógio)**
**Branch:** `fix/oral-care-ui` (a partir da `main`)
**Origem:** revisão de `page/oral-care.js` (feature `oral-care-recording`) contra a
especificação original do usuário.

## Especificação que a página deve obedecer (do usuário)

1. Ao abrir: escolher entre **só ver o histórico** ou **registrar**.
2. Registro: inicia a sessão de escovação com contador na tela e botão pausar/continuar.
3. Em execução: contador no **centro** da tela; botão **Pausar abaixo** dele.
4. Ao pausar: o contador **sobe cerca de metade da distância entre o topo e o centro**;
   Pausar some e dá lugar a **Continuar**, que se desloca um pouco para o lado, e ao lado
   dele aparece **Parar**. Os dois ficam equidistantes das laterais, o centro entre eles é
   o centro horizontal da tela, e ficam **no mesmo y** do Pausar original.
5. **Segurar Pausar por 3 s** encerra o registro automaticamente.
6. **Vibração** no início e no fim do registro.
7. Ao parar: lista de complementos (fio dental, enxaguante, limpeza de língua) registrados
   **adicionalmente** à escovação, sem alterá-la.

Os itens 1, 2, 6 e 7 já estão certos e não mudam. Este plano corrige 3, 4 e 5 e os
problemas de recorte, gesto e tela apagando encontrados na revisão.

## Achados (conferidos no código desta branch)

Tela: 480×480, círculo de raio 240 centrado em (240, 240). Largura útil na altura y:
`2·√(240² − (y − 240)²)`.

| # | Achado | Situação |
|---|---|---|
| 1 | `text()` fixa `h: 60` (l. 50) e o contador usa `text_size: 72` (l. 102): os dígitos não cabem na caixa. Em execução a caixa é y 190–250 (centro 220, não 240). Pausado y 70–130 (centro 100) e **sobrepõe o título** (y 30–90). | **confirmado** no código; o corte do glifo é a confirmar no relógio |
| 2 | Salvar (`x 50, y 350, w 380, h 70`, l. 188) e Voltar (`x 50, y 404, w 380, h 56`, l. 86) ficam fora do círculo: em y=420 cabem ~317 px, em y=460 ~192 px. A dica "segure" (`y 400, h 60`, l. 109) vai até y=460. As linhas do histórico (até 6, `y 120 + i·44`, coluna esquerda em x=40, l. 81–83) cortam a 6ª linha (em y=400 a borda esquerda está em x≈61). | **confirmado** pela geometria |
| 3 | O Pausar é um `BUTTON` com `click_func` (pausa) **e** `addEventListener(CLICK_DOWN/CLICK_UP)` (timer de 3 s, l. 104–108). A doc oficial do BUTTON só lista `click_func` e `longpress_func` (700 ms) e não cita `addEventListener` nem `CLICK_DOWN/UP` (https://docs.zepp.com/docs/reference/device-app-api/newAPI/ui/widget/BUTTON/). | **hipótese não confirmada**: que o firmware não entregue esses eventos num BUTTON. A doc não os garante. |
| 4 | Não há `onGesture` na página: deslizar para a direita durante o timer sai da página e **descarta a sessão sem aviso** (comentário da l. 1–2 assume isso). `onDestroy` não chama `offGesture`. `page/index.js` usa `onGesture`/`offGesture` de `@zos/interaction` (l. 92–100, 190). | **confirmado** |
| 5 | `GOAL_SECONDS` (120) é exportado e nunca usado: nada acontece aos 2 min. Nada mantém a tela acesa: não há `setPageBrightTime` nem `pauseDropWristScreenOff` no projeto (grep vazio). | **confirmado** |
| 6 | `render()` apaga e recria todos os widgets a cada toque (pausar, continuar, marcar complemento). | **confirmado** no código; o "pisca" é **hipótese** até ver no relógio |

## Contrato de dados

**Fila e `Day.oral` sem mudança; o `config` ganha `oralGoalMinutes` (ver P3, `CONTRACT.md`).** Continua `addOral(seconds, at, date)` para a escovação e
`addOralExtra(kind, at, date)` para cada complemento (`utils/queue.js` l. 80–101), com os
mesmos itens `oral` na fila e o mesmo `Day.oral` do `CONTRACT.md`. A sessão só vai para a
fila ao parar, como hoje.

## Decisões de layout (valores para o código)

| Elemento | Hoje | Novo | Por quê |
|---|---|---|---|
| Título do timer | `y 30, h 60, size 30` | **removido** da tela do timer | sobrepõe o contador pausado; em y=30 cabem ~232 px. Ver pergunta P1. |
| Contador em execução | `y 190, h 60, size 72` | `x 40, y 192, w 400, h 96, size 72` | centro em y=240 (centro da tela) |
| Contador pausado | `y 70, h 60` | `y 72, h 96` | centro em y=120 = metade entre topo (0) e centro (240) |
| Pausar | `x 140, y 310, w 200, h 80` | igual (centro y=350) | já está abaixo do contador |
| Continuar / Parar | `x 60 / 270, y 310, w 150, h 80` | **igual** | margens 60/60, centro entre eles x=240, mesmo y do Pausar; em y=390 cabem 374 px (x 53–427) |
| Dica "segure 3 s" | `y 400, h 60` | `x 90, y 398, w 300, h 30, size 18` | em y=428 cabem ~293 px |
| Salvar (complementos) | `x 50, y 350, w 380, h 70` | `x 100, y 344, w 280, h 64` | em y=408 cabem ~342 px (x 69–411) |
| Voltar (histórico) | `x 50, y 404, w 380, h 56` | `x 120, y 380, w 240, h 56` | em y=436 cabem ~277 px (x 101–379) |
| Linhas do histórico | 6 linhas, `y 120 + i·44`, `h 60`, cols x 40/260 | **5** linhas (`slice(-5)`), `y 116 + i·44`, `h 40`, cols `x 70 w 200` / `x 270 w 140` | última linha termina em y=332 (cabem ~443 px) |

## Passos

1. **Layout** (`page/oral-care.js`): aplicar a tabela acima. `text()` ganha `h` por
   chamada (o contador passa `h: 96`); o default continua 60 para não mexer nas outras
   telas.
2. **Toque de 3 s sem depender de evento não documentado no BUTTON.** Trocar o `BUTTON`
   Pausar por `FILL_RECT` (`radius`, `color: theme.brand`) + `TEXT` por cima, com os
   mesmos handlers nos dois widgets (o TEXT por cima pode receber o toque):
   - `CLICK_DOWN` → `holdStart()` (timer de 3 s, como hoje).
   - `CLICK_UP` → se `running && screen === 'timer'`: `holdCancel()` e `pause()`.
     Toque curto = pausa; segurar 3 s = o timeout chama `stop()` e o `CLICK_UP` que chega
     depois é ignorado porque `screen` já é `'extras'`.
   - Sem `click_func`: um único caminho para toque e segurar, sem pausar duas vezes.
   - **Fallback** (se no relógio o `CLICK_UP` não chegar ao soltar): voltar ao `BUTTON`
     com `click_func: pause` e `longpress_func` (700 ms, documentado) iniciando um timeout
     de `HOLD_MS − 700`; não dá para cancelar ao soltar, então a dica muda para
     "segure para parar". Só aplicar se o passo de validação falhar (ver abaixo).
3. **Gesto** (`@zos/interaction`, como em `page/index.js`): registrar `onGesture` em
   `build()` com um callback que:
   - `GESTURE_RIGHT` em `history` → `open('menu')`, `return true`;
   - `GESTURE_RIGHT` em `timer` → pausa se estiver rodando, `showToast(t('oral.finishFirst'))`,
     `return true` (não descarta a sessão);
   - qualquer outro caso (`menu`, `extras`) → `return false` (sistema volta; em `extras` com algum
     complemento marcado, substituído por P2: salva e devolve `true`; sem marcados, a escovação já
     está na fila — ver P2).
   - `onDestroy` chama `offGesture?.()`. Envolver em `try`, como o index.
4. **Tela acesa durante o timer** (`@zos/display`, API ≥ 2.0/2.1; o modern é ≥ 3.0):
   - em `startSession()`: `setPageBrightTime({ brightTime: 3600000 })` e
     `pauseDropWristScreenOff({ duration: 0 })`;
   - em `stop()` e `onDestroy()`: `resetPageBrightTime()` e `resetDropWristScreenOff()`.
   - Envolver em `try` (firmware sem a função não pode quebrar a página).
   - Docs: https://docs.zepp.com/docs/reference/device-app-api/newAPI/display/setPageBrightTime/
     e https://docs.zepp.com/docs/reference/device-app-api/newAPI/display/pauseDropWristScreenOff/
     (a página do `pause...` cita `resetPalmScreenOff` para `duration: 0`; o par correto
     `resetDropWristScreenOff` confirmado (ver seção de verificação); no firmware, só no relógio).
5. **Meta de 2 min** (substituído por P3: meta configurável via `oralGoalMinutes`): no tick do `setInterval`, quando `seconds() >= GOAL_SECONDS` pela
   primeira vez na sessão (`this.goalHit`), `vibe(VIBRATOR_SCENE_SHORT_MIDDLE)`. Não para
   a sessão (ver P3).
6. **i18n**: chave nova `oral.finishFirst` em `page/i18n/pt-BR.po` ("Pare a sessão para
   salvar") e `en-US.po` ("Stop the session to save").
7. **Testes** (`test/hooks.mjs` + `test/oral-care.test.mjs`), ver seção abaixo.
8. **Re-render (achado 6)**: só se o "pisca" for visto no relógio. Em `toggleExtra`,
   atualizar o próprio botão (`setProperty(hmUI.prop.MORE, {...})`) em vez de `render()`.
   Se não for visto, fica fora desta branch.
9. Atualizar o comentário do topo do arquivo e `docs/plans/README.md` (status).

## Testes

- `test/hooks.mjs`: módulo fake `@zos/display` registrando chamadas em `Z.calls`
  (`setPageBrightTime`, `pauseDropWristScreenOff`, `resetPageBrightTime`,
  `resetDropWristScreenOff`).
- **Geometria**: helper no teste que, para cada tela (menu, histórico com 6 sessões,
  timer rodando, timer pausado, complementos), verifica que os quatro cantos de todo
  `BUTTON`/`FILL_RECT` ficam dentro do círculo de raio 240 (com o `radius` do canto como
  folga opcional). TEXT centralizado fica fora da verificação (a caixa pode passar da borda).
- Contador: rodando `y + h/2 === 240`, pausado `y + h/2 === 120`, `h >= 96`.
- Continuar/Parar: mesmo `y` do Pausar; `x` esquerdo de um = 480 − (x + w) do outro.
- Toque curto (DOWN + UP) pausa uma vez; DOWN + 3 s para, vibra, e o UP depois não faz nada;
  UP sem DOWN (firmware não entrega DOWN) ainda pausa.
- Gesto: direita no histórico volta ao menu (`true`); no timer pausa, mostra toast e
  devolve `true`, fila continua vazia; no menu devolve `false`; nos complementos (substituído por P2):
  com algum marcado salva e devolve `true`, sem marcados devolve `false`;
  `onDestroy` chama `offGesture`.
- Tela: `startSession` chama as duas funções de manter acesa; `stop` e `onDestroy`
  chamam os resets; exceção no fake não quebra a página.
- (substituído por P3) Meta: tick em 119 s não vibra; em 120 s vibra uma vez; tick em 121 s não vibra de novo.
- Os testes atuais que conferem `y 70/190` mudam para os valores novos; os de fila e
  complementos ficam como estão (contrato igual).
- Cobertura do arquivo ≥90% linhas / ≥80% branches (`npm test`).

## O que só pode ser validado no relógio (ou no emulador ZeppPlayer, depois no relógio)

- **Achado 3**: se `CLICK_DOWN`/`CLICK_UP` chegam no `FILL_RECT`/`TEXT`. Roteiro:
  build de debug com `console.log` nos handlers; tocar curto (espera DOWN+UP → pausa) e
  segurar 3 s (espera parar com vibração, sem pausar antes). Primeiro no
  `zeppos-mcp-emulator`, depois no relógio real. Se falhar no relógio, aplicar o fallback
  do passo 2.
- Se o `setTimeout` de 3 s e o `setInterval` continuam com a tela acesa forçada, e se
  `setPageBrightTime`/`pauseDropWristScreenOff` realmente mantêm a tela ligada ao baixar
  o pulso; se os resets devolvem o comportamento normal ao sair.
- Vibração no início, aos 2 min e no fim (intensidade perceptível com a mão escovando).
- Recorte real dos dígitos 72 px e dos botões em 480 e 390 (o build 390 escala as
  coordenadas? conferir se há layout próprio para `common.s`).
- Se o "pisca" do achado 6 existe.
- Gesto de deslizar no timer: se o `return true` realmente segura a página.

## Fora do escopo

- `legacy/` (API 1.0): não tem a página de cuidado bucal (`legacy/page` só tem
  `index.js`, `list.js`, `fasting.js`); continua como plano próprio
  (`legacy-oral-care-recording`), como já diz `oral-care-recording.md`. Além disso
  `@zos/display` e `onGesture` são APIs 2.0+.
- Mudar o contrato de dados ou o servidor.
- Tecla física de voltar (`onKey`), coroa e salvar a sessão ao fechar a página.
- Pausar automaticamente ao atingir 2 min.

## Decisões do usuário (P1–P3)

- **P1**: sem título "Cuidado bucal" na tela do timer (só contador + botões), como está.
- **P2**: deslizar para voltar na tela de complementos **salva** os complementos marcados
  (igual ao botão Salvar; a escovação já foi salva ao parar) e navega para `page/index`.
  Nenhum marcado: devolve `false` e o sistema volta. `save()` zera `this.extras` depois de
  gravar, então Salvar + deslize não grava duas vezes. Teste:
  `test/oral-care.test.mjs` ("deslizar nos complementos salva os marcados uma única vez").
- **P3**: a vibração na meta **não é fixa**. É configurável no app do celular
  (`setting/index.js`, Select "Vibrar ao atingir": Desligada / 1 / 2 (padrão) / 3 min),
  gravada como `oralGoalMinutes`, validada por `clampOralGoal` (`utils/oral-goal.js`,
  0..3, lixo → 2), repassada pelo `app-side` em `config` e lida por `page/oral-care.js` ao
  iniciar a sessão (`configuredOralGoalSeconds`; `GOAL_SECONDS` foi removida). 0 = sem
  vibração. Contrato em `CONTRACT.md`. Testes: `test/oral-goal.test.mjs`, `setting`,
  `side` e `oral-care` (1/2/3 min, desligada, config inválida). `legacy/` não muda (sem
  página de cuidado bucal). Só no relógio: sentir a vibração na meta escolhida e que a
  nova meta vale só depois de sincronizar.

## Fatos verificados e NÃO verificados

- **Verificado**: o nome do reset de `pauseDropWristScreenOff` é `resetDropWristScreenOff`
  (sem parâmetros). Fonte: `node_modules/@zeppos/device-types/dist/index.d.ts`
  (`namespace resetDropWristScreenOff`, ~l. 2627, com exemplo
  `import { pauseDropWristScreenOff, resetDropWristScreenOff } from '@zos/display'`).
  Observação: os comentários de `duration: 0` nessas typings citam `resetPalmScreenOff`
  (nome do par do palm), mas o par do drop-wrist é `resetDropWristScreenOff`. Se o
  firmware real aceita o nome: NÃO verificado (só no relógio).
- **NÃO verificado**: o build 390 (`st: "s"`, `build.config.js` l. 22) usa as **mesmas
  coordenadas fixas de 480** (a página não tem layout próprio para 390). Fato: o código
  usa x/y/w/h absolutos de 480. NÃO validado: se o sistema escala (ou se corta/estoura)
  em 390; os testes de geometria só cobrem 480.
