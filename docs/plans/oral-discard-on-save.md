# Plano — Segurar Salvar 3 s descarta a escovação

**Status: implementado (validação no relógio pendente)**
**Branch:** `feat/oral-discard-on-save` (a partir da `main`)
**Origem:** pedido do usuário: "adicione uma funcionalidade que ao segurar por 3s o botão de salvar ele exclua o registro e não salve ele".

## Problema

Hoje (`page/oral-care.js`) parar a sessão (segurar 3 s o Pausar ou tocar em Parar) chama `stop()`, que **já grava** a escovação com `addOral(secs, at, selectedDate())` (l. 201) no cache do dia e na fila offline. Depois abre a tela de complementos, cujo Salvar só grava os complementos marcados (`addOralExtra`) e volta ao painel. Não existe como desistir de uma sessão.

Pedido: **segurar o Salvar 3 s** → pedir confirmação → descartar a sessão inteira (escovação + complementos marcados) sem gravar nada. Toque curto continua salvando.

## Decisões do usuário

1. **A escovação só é gravada ao Salvar ou ao deslizar** (não mais no `stop()`). O `stop()` deixa a sessão pendente em memória. Descartar não apaga nada da fila nem do cache, porque nada foi gravado.
2. **Confirmação antes de descartar:** depois dos 3 s abre a tela "Descartar esta escovação?" com **Voltar** e **Descartar**. Voltar retorna aos complementos sem perder nada (marcações mantidas). Descartar vibra, mostra o aviso e volta ao painel.
3. **Dica sempre visível** abaixo do Salvar: "Segure 3 s para descartar".
4. **Só um "Descartar" confirmado apaga.** Deslizar à direita nos complementos (com ou sem marcados) grava e volta. Sair sem decidir (botão físico, mostrador, app fechado, `replace` do sync do painel) **grava ao sair**: o `onDestroy` grava a sessão pendente uma única vez.
5. **Botão que cancela a confirmação:** "Voltar" (reaproveita `oral.back`).
6. **Risco residual aceito:** se o sistema matar o app sem rodar o `onDestroy`, ou o relógio reiniciar/ficar sem bateria na tela de complementos ou na confirmação, a escovação **se perde** (só existia em memória).

## Fatos conferidos no código (`main`)

| Fato | Onde |
|---|---|
| `stop()` grava a escovação e guarda só `{ seconds }` em `this.pending` | `page/oral-care.js` l. 192–207 |
| `save()` grava os complementos com o horário do toque e faz `replace({ url: 'page/index' })`; `this.extras = {}` evita gravar duas vezes | l. 237–244 |
| Deslize à direita nos complementos: com algum marcado salva e devolve `true`; sem marcado devolve `false` (o sistema volta, e hoje a escovação já está gravada) | l. 63–65 |
| O Salvar é um `BUTTON` com `click_func`; o toque longo do Pausar usa `FILL_RECT` + `TEXT` com `CLICK_DOWN`/`CLICK_UP` (o `BUTTON` só documenta `click_func`/`longpress_func`) | l. 135–143, 232–234 |
| `holdStart` hoje já sabe que a ação é `stop()`; `onSwipe` e `onDestroy` chamam `holdCancel()` | l. 59, 167–176, 247 |
| O painel abre o cuidado bucal com `navigate`; o `sync()` do painel termina com `replace({ url: 'page/index' })`, que pode rodar com o cuidado bucal aberto por cima | `page/index.js` l. 120, 156–228 |
| Não há chaves `sim`/`não` no i18n; `oral.back` = "Voltar" existe | `page/i18n/*.po` |
| `tap()` dos testes acha widget por `text` com `startsWith`: nenhuma chave nova pode ser prefixo de outra | `test/helpers.mjs` l. 105–109 |
| `legacy/` não tem cuidado bucal (grep `oral` vazio) | — |

## Estado pendente

- Campo: `this.pending` em `page/oral-care.js`, só em memória (nada no storage).
- Tipo: `null` ou `{ seconds: number, at: string, date: string }`
  - `seconds`: inteiro `1..3600` (mesma conta de hoje: `Math.min(3600, Math.max(1, Math.round(this.seconds())))`);
  - `at`: ISO do momento do `stop()` (vira o `completed_at` da escovação);
  - `date`: `selectedDate()` no `stop()` (o dia em que a escovação será gravada).
- Criado em `stop()` (que deixa de chamar `addOral`; continua vibrando, liberando a tela e indo para `extras`).
- Limpo (`this.pending = null`, `this.extras = {}`) **só** depois de gravar (`commit()`) ou de um descarte confirmado (`discard()`). `onInit()` só inicializa `null` (página nova, nada a perder). `startSession()` **não** limpa `pending`: só é alcançável pelo menu, e com sessão pendente a página está em `extras`/`discard`, nunca no menu. Nenhuma limpeza apaga escovação não gravada sem antes gravá-la.
- `renderExtras` continua mostrando `clock(this.pending.seconds)`.

## Gravar uma única vez

- Telas: `menu`, `history`, `timer`, `extras`, **`discard`** (nova, render em `renderDiscard`) e **`done`** (nova, sem render: marca que a sessão já foi resolvida).
- `commit()` (interna, sem navegação): `if (!this.pending || this.screen === 'done') return`; grava `addOral(p.seconds, p.at, p.date)` e cada complemento marcado com `addOralExtra(k, agora, p.date)`; limpa o estado; `this.screen = 'done'`.
- `save()`: `if (this.screen !== 'extras') return`; `commit()`; `replace({ url: 'page/index' })`.
- `discard()`: `if (this.screen !== 'discard') return`; limpa o estado; `this.screen = 'done'`; `vibe(VIBRATOR_SCENE_SHORT_MIDDLE)`; `showToast({ content: t('oral.discarded') })`; `replace({ url: 'page/index' })`.
- `onDestroy()`: `holdCancel()` e depois `commit()`: grava se ainda pendente, em `extras` **ou** `discard`. Depois de `save()`/`discard()` o `replace` destrói a página com `screen === 'done'`, e o `commit()` não faz nada. Continua parando o timer, liberando a tela e chamando `offGesture`.
- Qualquer evento depois de `done` (`CLICK_UP` atrasado, deslize, segundo toque, `onDestroy`, `save()` chamado de novo) não grava nem descarta: as guardas acima retornam.
- Ressalva: o `onDestroy` pode não rodar se o sistema matar o app; aí a escovação se perde (risco residual aceito, decisão 6).

## Toque no Salvar

- O Salvar vira `FILL_RECT` + `TEXT` (mesmo padrão do Pausar): `CLICK_DOWN` → `holdStart(() => this.askDiscard())`; `CLICK_UP` → `releaseSave()`.
- `holdStart(action)` passa a receber a ação: `setTimeout(() => { this.hold = null; action() }, HOLD_MS)`. O timer chama `holdStart(() => { if (this.running && this.screen === 'timer') this.stop() })`.
- `releaseSave()`: `if (this.screen !== 'extras' || !this.hold) return; this.holdCancel(); this.save()`. Toque curto (DOWN + UP antes de 3 s) salva; UP sem DOWN **não** salva (o `hold` só é armado pelo `CLICK_DOWN` do Salvar), para o dedo que segurou o Pausar 3 s e solta sobre o Salvar recém-desenhado não gravar na hora.
- `askDiscard()`: `if (this.screen !== 'extras') return; this.screen = 'discard'; this.render()`. O `CLICK_UP` que chega depois cai em `releaseSave()` com `screen === 'discard'` e não faz nada.
- Tela `discard`: texto `oral.discardAsk` (y ≈ 110) e dois `BUTTON` **acima** da área do Salvar, para o dedo que solta depois dos 3 s não acertar nenhum deles: **Voltar** (`oral.back`, `x 60, y 200, w 150, h 80`, `theme.card`) e **Descartar** (`oral.discardYes`, `x 270, y 200, w 150, h 80`, `theme.danger`). Cantos: (60, 200) e (420, 280) ficam a ≤ 185 do centro.
- Voltar: `this.screen = 'extras'; this.render()` (marcações e `pending` intactos).

## Caminhos de saída da tela de complementos

| Caminho | O que acontece |
|---|---|
| Toque curto em Salvar | **grava** escovação + marcados, volta ao painel |
| Segurar Salvar 3 s → Descartar | **descarta** (nada gravado), vibra, aviso, volta ao painel |
| Segurar Salvar 3 s → Voltar | volta aos complementos, nada perdido |
| Deslize à direita nos complementos | **grava** escovação + marcados e devolve `true`, **com ou sem marcados** (mudança: hoje sem marcados o sistema volta, mas a escovação já estava gravada; sem essa mudança o deslize passaria a perder a escovação) |
| Deslize à direita na confirmação | igual a Voltar (devolve `true`) |
| Deslize para outros lados | nada (devolve `false`; `holdCancel()` já roda antes) |
| Dedo no Salvar e deslize | `onSwipe` cancela o toque longo (já é assim) e segue a linha do deslize |
| `onDestroy` (botão físico voltar, ir para o mostrador, app fechado normalmente), nos complementos ou na confirmação | **grava** escovação + marcados uma vez (`commit()`), sem navegação |
| Sync do painel que já estava rodando e termina com `replace({ url: 'page/index' })` | a página do cuidado bucal é destruída → `onDestroy` → **grava** (NÃO VERIFICADO no relógio se o `replace` atinge a página de cima) |
| Sistema mata o app sem `onDestroy` / relógio reinicia / bateria acaba | perde (risco residual aceito) |

O botão físico de voltar pode chegar como `GESTURE_RIGHT` ou fechar a página direto (**NÃO VERIFICADO**); os dois caminhos gravam.

## Contrato de dados

Nenhuma mudança no `CONTRACT.md` nem em `utils/queue.js`: a escovação é gravada pelo mesmo `addOral(seconds, at, date)` de hoje, só que mais tarde. O `completed_at` continua sendo o horário do `stop()`; o dos complementos também: `commit()` usa `pending.at` nos complementos (mesmo instante da escovação, plano do histórico).

i18n (`page/i18n/pt-BR.po` e `en-US.po`), sem uma chave ser prefixo de outra:
- `oral.discardHint`: "Segure 3 s para descartar" / "Hold 3 s to discard"
- `oral.discardAsk`: "Descartar esta escovação?" / "Discard this brushing?"
- `oral.discardYes`: "Descartar" / "Discard"
- `oral.discarded`: "Escovação descartada" / "Brushing discarded"

## Layout (círculo 480, raio 240)

Complementos sobem para a dica caber (sugestão; o teste de círculo decide):
- linhas y 120 / 188 / 256 (`x 70, w 340, h 60`);
- Salvar `x 100, y 326, w 280, h 64`;
- dica `x 94, y 396, w 292, h 30`, `text_size 18`, `theme.muted` (canto (94, 426): distância ≈ 237 < 240).

## Passos

| # | Passo | Modelo |
|---|---|---|
| 1 | `page/oral-care.js`: `stop()` sem `addOral` e com `pending` completo; `commit()`/`save()`/`discard()`/`askDiscard()`/`releaseSave()`; `onDestroy` chama `commit()`; `holdStart(action)`; telas `discard`/`done`; deslize nos complementos sempre salva; layout e dica; comentário do topo (l. 1–3) atualizado | Sonnet |
| 2 | Testes em `test/oral-care.test.mjs` (novos e ajustes abaixo) | Sonnet |
| 3 | i18n nas duas línguas | Haiku |
| 4 | `npm test` e `node scripts/build.js --api all --verify` verdes | Haiku |

`legacy/` (API 1.0): **não se aplica**, não tem cuidado bucal.

## Testes (nomes literais)

Novos em `test/oral-care.test.mjs`:
- `oral care: parar não grava; Salvar grava a escovação com o horário do stop` — depois do `stop()` a fila não tem item `oral` e `day.oral.count` não mudou; depois de `tap(Z, 'oral.save')` há um `brushing` com `completed_at` igual ao do `stop()` e `count` +1.
- `oral care: segurar Salvar 3 s pede confirmação e Descartar não grava nada` — marcar fio dental, `on_CLICK_DOWN` no Salvar, `runTimeouts()`: tela mostra `oral.discardAsk`; `on_CLICK_UP` do Salvar não grava; `tap(Z, 'oral.discardYes')`: fila sem `oral`, cache igual, toast `oral.discarded`, `replace` para `page/index`, vibração nova.
- `oral care: Voltar na confirmação mantém a sessão e as marcações` — hold → `tap(Z, 'oral.back')`: volta a `extras` com fio dental marcado; depois `tap(Z, 'oral.save')` grava escovação + fio dental uma vez.
- `oral care: deslizar na confirmação volta aos complementos` — `Z.gesture.callback(4) === true`, `screen === 'extras'`, nada gravado.
- `oral care: toque curto no Salvar salva e não abre a confirmação` — DOWN + UP antes de 3 s: grava, `timeouts.size === 0`, sem `oral.discardAsk`.
- `oral care: deslizar com o dedo no Salvar cancela a confirmação` — DOWN, deslize à direita, `runTimeouts()`: grava uma vez, nunca abre `discard`.
- `oral care: deslizar nos complementos sem marcar salva a escovação` — devolve `true`, um `brushing` na fila.
- `oral care: onDestroy grava uma vez` — `onDestroy()` em `extras` com fio dental marcado: fila com `brushing` + `flossing`, `timeouts.size === 0`; segundo `onDestroy()` não muda a fila.
- `oral care: onDestroy na confirmação grava` — hold → `discard` → `onDestroy()`: um `brushing` na fila.
- `oral care: salvar ou descartar uma única vez` — depois de `save()`, novos `save()`, `discard()` e `onDestroy()` não mudam a fila; depois de `discard()`, `save()` e `onDestroy()` não gravam nada (fila sem `oral`).
- `oral care: confirmação e dica dentro do círculo` — `assertRound` na tela `discard`; os quatro cantos da dica `oral.discardHint` dentro do círculo; botões da confirmação não cruzam a área do Salvar.

Ajustes em testes existentes (o comportamento mudou de propósito):
- `oral care: sessão completa com pausa, continuar, parar e complementos`: as asserções de fila/cache logo após `oral.stop` passam para depois de `oral.save`.
- `oral care: gesto de voltar por tela e offGesture no onDestroy`: em `extras` o deslize passa a devolver `true` (salva).
- `oral care: deslizar nos complementos salva os marcados uma única vez` e `oral care: complementos sem marcação salvam só a escovação`: continuam verdes sem mudar a expectativa final.
- `test/device-runtime.test.mjs` e `test/i18n.test.mjs` verdes (sem `export` na entrada; chaves nas duas línguas).

## Critérios de sucesso verificáveis

- `npm test` verde, sem queda de cobertura em `page/oral-care.js`.
- `node scripts/build.js --api all --verify` verde.
- `grep -n "^\s*export" page/oral-care.js` vazio.
- `utils/queue.js` e `CONTRACT.md` sem diff.

## Só no relógio

- [ ] O `FILL_RECT`+`TEXT` do Salvar recebe `CLICK_DOWN`/`CLICK_UP` (mesmo mecanismo do Pausar).
- [ ] Toque curto no Salvar salva sem atraso perceptível; o cartão do painel conta +1.
- [ ] Segurar o Pausar 3 s e soltar o dedo: continua nos complementos, sem salvar.
- [ ] Segurar 3 s abre a confirmação; soltar o dedo depois **não** aciona Voltar nem Descartar.
- [ ] Descartar: vibra, aviso "Escovação descartada", painel com a contagem anterior e o contador do Sincronizar igual ao de antes.
- [ ] Voltar na confirmação preserva as marcações.
- [ ] A dica "Segure 3 s para descartar" cabe sem corte.
- [ ] Botão físico de voltar e ir ao mostrador nos complementos: a escovação aparece no painel ao reabrir o app.
- [ ] Sync do painel terminando com o cuidado bucal aberto: a escovação pendente é gravada.
