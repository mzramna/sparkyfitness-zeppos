# Plano — Correção do atalho no mostrador (widget)

**Status: implementado** (o botão condicional para `page/oral-care` ficou pendente: pergunta em aberto do usuário)
**Branch:** `fix/widget-shortcut` (base: `main`)
**Origem:** relato do usuário após testar no relógio — "o atalho não funciona direito" (sem
detalhe). Base: `docs/plans/watch-widget.md` (widget atual, `secondary-widget/index.js`).

## Problema

O widget mostra o resumo do dia em cache e um botão **Abrir app**. O relato não diz o que
falha; a revisão levantou seis suspeitas. Verificadas no código e na documentação oficial:

| # | Suspeita | Resultado | Decisão |
|---|---|---|---|
| 1 | Widget não aplica a fila offline (`applyPending`), então água/escovação offline não aparecem | **Refutada.** `addWater`, `addOral`, `addOralExtra`, `addWeight` e `markDone` (`utils/queue.js`) já gravam no `Day` em cache na hora, além de enfileirar. `applyPending` só é chamado em `page/index.js` sobre um `Day` **recém-baixado** (linhas 145 e 181), logo o cache é sempre "servidor + pendentes". Aplicar `applyPending` no widget **contaria duas vezes** a água e as escovações. | Não mudar. Adicionar teste de regressão que trava o "sem dupla contagem". |
| 2 | Sem dia em cache só mostra o convite para sincronizar | **Confirmada, e é comportamento previsto.** `saveDay` mantém só os dias recentes; na virada do dia o `Day` de hoje não existe até o app sincronizar, então todo começo de dia o widget mostra o convite. O widget não tem BLE ([guia](https://docs.zepp.com/docs/guides/framework/device/secondary-widget/): "cannot display some real-time data through Bluetooth connection"). | Manter o convite + botão. Mostrar o dia anterior seria dado errado. `fetch` por Wi-Fi dentro do widget: **NÃO verificado** se é permitido — fora do escopo. |
| 3 | Layout no limite do círculo (480 redondo) | **Confirmada.** Círculo r = 240 no centro (240, 240). Linha da dose (x 40–440, y 368–396): em y 396 a corda vai só de x 58 a 422, então texto longo é cortado nas pontas. Botão (x 130–350, y 404–448): o canto inferior fica a ~235 px do centro, 5 px da borda. | Subir o bloco inferior e estreitar a dose com reticências (passo 2). |
| 4 | Não há caminho para o cuidado bucal (`page/oral-care`) | Confirmado (só existe `push({ url: 'page/index' })`). | **PERGUNTA EM ABERTO** ao usuário (abaixo). Não implementar sem resposta. |
| 5 | `push` do widget para página do app é suportado? Ciclo de vida? | **Confirmado.** Guia: "can be done directly using the @router/push method". Ciclo ([referência](https://docs.zepp.com/docs/reference/device-app-api/newAPI/global/SecondaryWidget/)): `onInit` → `build` uma vez; `onResume` ao ganhar foco; `onPause` ao perder; `onDestroy` ao destruir. O guia diz ainda que o `onCreate` do App roda ao voltar ao mostrador depois de adicionar o widget. O modelo oficial do zeus (`os2.0/app/calories/secondary-widget`; **não há** modelo de widget em `os3.0`/`os3.5`/`os4.0`) desenha a parte fixa no `build` e a variável no `onResume`, e usa `push({ url })` para página do app. | Manter `push({ url: 'page/index' })`. O widget atual desenha tudo no `build` e redesenha tudo no `onResume`; no primeiro foco isso desenha duas vezes, o que é aceitável (poucos widgets, sem IPC extra). Não mexer. |
| 6 | Só no relógio | Ver seção própria. | — |

Achados adicionais:
- **"Atalho" pode ser o cartão de atalho (AppWidget)**. Na doc da Zepp, "Shortcut card" é o
  `AppWidget` da tela negativa (deslizar para a **direita** do mostrador); o nosso é o
  `SecondaryWidget` (deslizar para a **esquerda**). O app **não** declara `app-widget` no
  `app.json`. Se o usuário procurou o atalho na tela negativa, ele não existe. → pergunta em aberto.
- O widget também não responde a deslize, gestos nem botões, só a toque (guia) — o
  comportamento atual já está de acordo.
- `app.json` declara a plataforma quadrada `s` (dw 390), mas o widget (como as páginas) usa
  coordenadas fixas de 480 sem `px()`. **NÃO verificado** no relógio quadrado; fora do escopo
  (o app inteiro segue a mesma regra).
- `App(BaseApp(...))` (zml) roda no contexto do widget (`onCreate` faz `setSel(null)`). Se o
  `BaseApp` abre mensageria BLE no `onCreate`: **NÃO verificado** (sem `node_modules` no worktree).

## Contrato de dados

**Sem mudança.** O widget continua só lendo `loadDay(todayStr())` do `localStorage['days']`.
Nenhum campo novo no `Day`, na fila ou no `CONTRACT.md`.

## Passos

1. **Teste de regressão da fila** (`test/widget.test.mjs`): registrar água com `addWater`
   (cache + fila) e conferir que o widget mostra o volume **uma vez**. Sem mudança de código.
2. **Layout no círculo** (`secondary-widget/index.js`), mantendo a ordem dos elementos:
   - subir anel, comidos/gastos, água e barra ~16 px (anel em y 80);
   - dose em `x 70, w 340, y ~352–380`, uma linha, corte próprio `clip` (26 caracteres + …; ELLIPSIS não existe nos typings)
     (enum a confirmar na [doc do TEXT](https://docs.zepp.com/docs/reference/device-app-api/newAPI/ui/widget/TEXT/);
     se não existir na API 3.0, usar `w 340` sem `WRAP`);
   - botão em `x 130, w 220, y 392–436` (canto a ~225 px do centro, 15 px de folga).
3. **(Só se o usuário pedir)** segundo botão para `page/oral-care` — ver pergunta 1.
4. `docs/plans/watch-widget.md`: uma linha em "Fora do escopo"/notas apontando para este plano
   (refutação do `applyPending`, para ninguém "corrigir" depois). `docs/plans/README.md`:
   status → `implementado`.

## Testes (`test/widget.test.mjs`, com `test/helpers.mjs`)

- **Sem dupla contagem:** `saveDay(fixture)` + `saveCatalog({ containers: [{ id: 'c1', volume_ml: 250, ... }] })`
  + `addWater(c1, 1, fixture.date)` → texto `750/2000 ml` (não `1000/2000`), com a fila ainda com 1 item.
- **Dose tomada offline:** `markDone` + `push('meds', ...)` → próxima dose mostrada é a seguinte (ou "sem doses").
- **Dentro do círculo:** para o `BUTTON` e o `TEXT` da dose, os quatro cantos de `x,y,w,h`
  ficam a ≤ 232 px de (240, 240) (folga mínima 8 px), nos estados com e sem dia.
- **Dose com reticências:** o `TEXT` da dose tem `w ≤ 340` e o `text_style` escolhido.
- Os seis testes atuais continuam passando (ajustar só coordenadas, se algum as fixar).
- Se o passo 3 entrar: toque no novo botão → `push({ url: 'page/oral-care' })`.
- `npm test` com cobertura por arquivo ≥90% linhas / ≥80% branches;
  `node scripts/build.js --api all --verify`.

## O que só pode ser validado no relógio

- Adicionar o widget em **Settings → Preferences → Widget → ícone "+"** e ele aparecer ao
  deslizar para a esquerda do mostrador.
- Recorte na tela redonda 480: linha da dose e botão inteiros; texto longo com reticências.
- Toque em **Abrir app** abrindo o dashboard (e voltar ao mostrador sem travar).
- Depois de registrar água/escovação no app (offline e após sync), voltar ao widget e ver o
  número novo no `onResume`, sem duplicar.
- Na virada do dia: convite até abrir o app e sincronizar (comportamento esperado).
- Relógio quadrado (390): layout **NÃO verificado**.

## Perguntas em aberto para o usuário

1. O widget deve ter um segundo botão/atalho para o **cuidado bucal** (`page/oral-care`)?
   Se sim: dois botões lado a lado (~150 px cada) no lugar do atual, ou trocar o botão por
   toque no anel (abre o app) + botão de escovação?
2. "Atalho" é o widget ao deslizar para a **esquerda** (SecondaryWidget, este plano), o
   **cartão de atalho** da tela negativa ao deslizar para a **direita** (AppWidget — não
   existe no app; seria plano novo), ou o cartão do dashboard (outra branch)?
3. O que exatamente "não funciona direito": não aparece na lista, aparece cortado, o botão
   não abre o app, ou os números ficam desatualizados/vazios?

## Fora do escopo

- `legacy/` (API 1.0): SecondaryWidget exige API 2.0+ (igual ao `watch-widget.md`).
- `AppWidget` (cartão de atalho da tela negativa): plano próprio se o usuário pedir.
- Sync/rede dentro do widget; registrar água/dose no widget; layout do relógio quadrado.
