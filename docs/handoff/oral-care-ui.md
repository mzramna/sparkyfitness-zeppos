# Handoff — `fix/oral-care-ui`

> **Este arquivo é temporário: deve ser EXCLUÍDO no último commit do PR, antes do merge.**
> O plano que fica é `docs/plans/oral-care-ui.md` — leia-o primeiro (valores, achados,
> perguntas em aberto).

Modelos: **Haiku** = passo leve/mecânico; **Sonnet** = lógica com estado/eventos;
**Opus** = code review final. Rodar `npm test` ao fim de cada passo.

Estado: passos 1–6 implementados; P1–P3 respondidas (ver plano). P2: deslizar nos
complementos salva os marcados (feito, com teste). Falta o passo 7 (emulador/relógio,
incluindo layout em 390 não validado) e o passo 8 (review + apagar este arquivo).

## Passo 1 — Layout redondo (Haiku)
Arquivo: `page/oral-care.js`.
- `text(y, props)`: manter `h: 60` como default (já é sobrescrito por `props`).
- `renderTimer`: remover o título; contador `{ y: this.running ? 192 : 72, h: 96 }`.
- Dica: `this.text(398, { x: 90, w: 300, h: 30, text: t('oral.hold'), text_size: 18, ... })`.
- `renderExtras`: Salvar `x 100, y 344, w 280, h 64`.
- `renderHistory`: `sessions.slice(-5)`, linhas em `116 + i * 44`, `h: 40`,
  colunas `x 70 w 200` e `x 270 w 140`; Voltar `x 120, y 380, w 240, h 56`.
- Continuar/Parar e Pausar: **não mudar** posições.
Testes: atualizar as asserções `counter.props.y` (70→72, 190→192) em
`test/oral-care.test.mjs`; adicionar o teste de geometria (cantos de BUTTON/FILL_RECT
dentro do círculo r=240 em todas as telas, histórico com 6 sessões) e o de centro do
contador (`y + h/2` = 240 rodando, 120 pausado).

## Passo 2 — Toque curto/segurar 3 s no Pausar (Sonnet)
Arquivo: `page/oral-care.js`.
- Trocar o `BUTTON` Pausar por `FILL_RECT` (`x 140, y 310, w 200, h 80, radius: theme.radius,
  color: theme.brand`) + `TEXT` (`text: t('oral.pause')`, mesmo retângulo, centralizado
  vertical e horizontal).
- Nos **dois** widgets: `CLICK_DOWN → this.holdStart()`; `CLICK_UP → this.release()`.
- Novo `release()`: `if (!this.running || this.screen !== 'timer') return; this.holdCancel(); this.pause()`.
- Sem `click_func` no Pausar.
Testes (o `tap()` de `test/helpers.mjs` já chama `on_CLICK_UP` quando não há `click_func`):
- DOWN+UP pausa uma vez; DOWN + `runTimeouts()` para e vibra (2 vibrações), UP depois não
  muda nada (continua em `extras`, fila com 1 escovação); UP sem DOWN pausa.
- Reescrever o teste "soltar antes cancela": agora soltar antes **pausa** (é um toque).
- Fallback (só se a validação no relógio falhar): ver passo 2 do plano.

## Passo 3 — Gesto de voltar (Sonnet)
Arquivo: `page/oral-care.js`; modelo em `page/index.js` l. 92–100 e 190.
- `import { showToast, onGesture, offGesture, GESTURE_RIGHT } from '@zos/interaction'`.
- Em `build()`, `try { onGesture?.({ callback: (e) => this.onSwipe(e) }) } catch (e) {}`.
- `onSwipe(e)`: se `e !== GESTURE_RIGHT` → `false`; `history` → `open('menu')`, `true`;
  `timer` → `pause()` (já ignora se parado), `showToast({ content: t('oral.finishFirst') })`,
  `true`; senão `false`.
- `onDestroy`: `offGesture?.()`.
- i18n (Haiku): `oral.finishFirst` em `page/i18n/pt-BR.po` ("Pare a sessão para salvar")
  e `page/i18n/en-US.po` ("Stop the session to save").
Testes: chamar `Z.gesture.callback(4)` (GESTURE_RIGHT = 4 no fake de `test/hooks.mjs`) em
cada tela; conferir retorno, toast em `Z.calls`, fila vazia no timer; `onDestroy` gera
`['offGesture']` em `Z.calls`. Conferir se `test/i18n.test.mjs` exige a chave nos dois idiomas.

## Passo 4 — Tela acesa durante o timer (Sonnet)
Arquivos: `page/oral-care.js`, `test/hooks.mjs`.
- **Antes de codar**, confirmar na doc oficial o nome do reset de
  `pauseDropWristScreenOff` (`resetDropWristScreenOff`?) e de `resetPageBrightTime`:
  https://docs.zepp.com/docs/reference/device-app-api/newAPI/display/pauseDropWristScreenOff/
- Helpers `keepOn()` / `releaseScreen()` (nomes livres), cada um em `try {} catch {}`:
  - `keepOn`: `setPageBrightTime({ brightTime: 3600000 })`, `pauseDropWristScreenOff({ duration: 0 })`.
  - liberar: `resetPageBrightTime()`, `resetDropWristScreenOff()`.
- `startSession` chama `keepOn`; `stop` e `onDestroy` chamam liberar.
- `test/hooks.mjs`: adicionar `'@zos/display'` com as quatro funções fazendo
  `Z.calls.push([nome, arg])`.
Testes: chamadas na ordem certa; com o fake lançando exceção (flag `Z.throwDisplay = true`
lida pelo fake em `test/hooks.mjs`), a página não quebra.

## Passo 5 — Vibração na meta (Haiku) — ATUALIZADO: meta configurável
Implementado como configuração (`oralGoalMinutes`: 0=desligada,1,2 padrão,3), ver P3 no
plano; `GOAL_SECONDS` não existe mais, a página usa `this.goalSeconds` (lido no
`startSession`). Texto original abaixo para referência:
- `startSession`: `this.goalHit = false`.
- No tick do `setInterval`: `if (!this.goalHit && this.seconds() >= GOAL_SECONDS) { this.goalHit = true; vibe(VIBRATOR_SCENE_SHORT_MIDDLE) }`.
Testes: com `Z.clock.advance`/`Date.now`, tick em 119 s (sem vibração extra), 120 s
(+1), 121 s (sem nova).

## Passo 6 — Fechamento (Haiku)
- Comentário do topo de `page/oral-care.js` (deslize no timer não descarta mais).
- `docs/plans/oral-care-ui.md` e linha do `docs/plans/README.md`: status `implementado`.
- `npm test` (cobertura ≥90% linhas / ≥80% branches em `page/oral-care.js`) e
  `node scripts/build.js --api all --verify`.

## Passo 7 — Validação no emulador/relógio (humano + Sonnet)
- Emulador: `/home/mzramna/Documentos/zeppos-mcp-emulator` — conferir DOWN/UP no
  Pausar, layout pausado/rodando, gesto no timer.
- Relógio real: lista "O que só pode ser validado no relógio" do plano. Se DOWN/UP não
  chegarem, aplicar o fallback (`BUTTON` + `longpress_func`) e ajustar testes (Sonnet).
- Passo 8 do plano (re-render) só se o "pisca" for visto.

## Passo 8 — Code review (Opus)
Revisar o diff contra a especificação do usuário (itens 1–7 do plano) e contra o
`CLAUDE.md` (gesto, `onDestroy`, nada pesado em `build()`). Último commit do PR: apagar
este arquivo.

## Não fazer nesta branch
`legacy/`, contrato de dados/`utils/queue.js`, tecla física, coroa, re-render geral.
