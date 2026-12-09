# Plano — Atalho no mostrador (widget) com resumo do dia

**Status: implementado**
**Branch:** `feat/watch-widget`
**Origem:** pedido do usuário (v1.1) — "atalho para o SparkyFitness ao deslizar o mostrador,
mostrando o resumo do dia e com um botão para abrir o app".

## Problema

Hoje o usuário precisa abrir o app para ver qualquer número do dia. O widget do Zepp OS
(SecondaryWidget) aparece ao deslizar o mostrador e é o lugar certo para um resumo curto:
um olhar resolve "quanto falta", "quanto bebi" e "qual a próxima dose". Um toque em
**Abrir app** leva ao dashboard para registrar ou consultar.

## Contrato de dados

- O widget **não** fala com o celular nem com o servidor: widget não tem BLE/rede.
  Ele lê o `Day` que o app já gravou em `localStorage['days']` via `utils/queue.js`
  (`loadDay(todayStr())`), o mesmo cache das páginas.
- Se o dia de hoje não está em cache, mostra o convite para sincronizar no app.
- `summarize(day)` (função pura, exportada para teste) devolve:
  `over`, `remaining`, `pct`, `eaten`, `burned`, `water` (`ml`/`goal_ml`), `waterPct`
  e `dose` (próxima dose não tomada, com hora local; ou "sem doses").
- O botão faz `push({ url: 'page/index' })`, abrindo o dashboard existente.
- Sem dados novos no contrato: só leitura do `Day` documentado no `CONTRACT.md`.

## Passos

1. `secondary-widget/index.js`: desenha fundo, título, anel de calorias, água, próxima
   dose e o botão **Abrir app**. `onResume` redesenha (widget perde o foco e volta).
2. `app.template.json` e `app.json`: módulo `secondary-widget` com `path`, `icon`,
   `preview`, `runtime` e nome i18n. Prévia em `assets/common.r/` (480) e
   `assets/common.s/` (390), com uma cópia por idioma (`preview_pt-BR.png`,
   `preview_en-US.png`) — o `zeus` exige a variante do idioma no build API > 3.0.
3. `page/i18n/pt-BR.po` e `en-US.po`: só a chave nova `widget.open`
   ("Abrir app" / "Open app"); o resto reusa `dash.*`.
4. `scripts/test.mjs`: inclui `secondary-widget/**` na cobertura por arquivo.
5. `scripts/build.js`: `--verify` passa a exigir o arquivo do widget e a prévia em cada
   shape, e confere imagens usadas pelo widget.
6. `test/helpers.mjs`: registra o global `SecondaryWidget`; `test/widget.test.mjs`
   cobre com dia, sem dia, acima da meta, metas zeradas, sem doses e o botão.
7. `docs/plans/README.md`: nova linha na tabela.

## Testes

- Dia completo: textos, anel (60%, cor da meta), água e próxima dose.
- Sem dia em cache: logo, convite para sincronizar e botão que abre o app.
- Acima da meta: restante negativo em cor `over`, anel em 100%.
- Metas zeradas e todas as doses feitas: sem divisão por zero, "sem doses".
- Cache antigo sem `water`/`calories`: valores padrão, sem exceção.
- `onResume` relê o cache; `onDestroy` apaga os widgets.

## O que só pode ser validado no relógio

- O widget aparecer na lista de Settings → Preferences → Widget e ser adicionado.
- Layout/recorte na tela redonda (480 e 390) e a prévia de toque longo.
- Toque no botão abrindo o app a partir do widget.
- Atualização no `onResume` depois de um sync no app.

## Fora do escopo

- `legacy/` (API 1.0): SecondaryWidget exige API 2.0+; o app antigo não recebe o atalho.
- Registrar água/dose direto no widget (o pedido é resumo + abrir o app).

## Nota (por que não há `applyPending`, ver `docs/plans/widget-shortcut.md`)

- Não há `applyPending` no widget: o cache de `localStorage['days']` já inclui os pendentes
  (`addWater`, `addOral`, `addWeight`, `markDone` gravam no `Day` e enfileiram). Aplicar
  `applyPending` aqui contaria água e escovações em dobro. Teste de regressão em
  `test/widget.test.mjs` trava esse comportamento.
