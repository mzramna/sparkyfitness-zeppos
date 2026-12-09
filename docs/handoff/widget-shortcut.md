# Handoff — `fix/widget-shortcut`

> **Este arquivo é temporário: apague-o (`git rm docs/handoff/widget-shortcut.md`) no último
> commit do PR, antes do merge.** O plano que fica é `docs/plans/widget-shortcut.md`.

Leia antes: `CLAUDE.md`, `docs/plans/widget-shortcut.md`, `secondary-widget/index.js`,
`test/widget.test.mjs`, `test/helpers.mjs`. Trabalhe só nesta branch; não mude o contrato de dados.

## Antes de começar

- **Não** adicione `applyPending` ao widget: o cache já inclui os pendentes (ver tabela do
  plano, item 1). Fazer isso duplica água e escovações.
- O passo 4 (botão do cuidado bucal) **só** entra se o usuário responder a pergunta 1 do
  plano com "sim". Sem resposta, pule.
  **Status: PENDENTE** — passo 4 pulado, pergunta 1 sem resposta do usuário; nenhum botão
  de cuidado bucal foi adicionado.

## Passos

| # | O que fazer | Arquivos | Modelo |
|---|---|---|---|
| 1 | Teste de regressão "sem dupla contagem": `saveDay(fixture)`, `saveCatalog` com recipiente de 250 ml, `addWater(c, 1, fixture.date)`, abrir o widget e esperar `750/2000 ml` com a fila ainda com 1 item. Teste da dose tomada offline (`markDone` + `push('meds', ...)`) mostrando a próxima dose. Devem passar **sem** mudar o widget. | `test/widget.test.mjs` | Haiku |
| 2 | Layout no círculo: subir anel/textos/água/barra ~16 px; dose em `x 70, w 340, y ~352–380`, uma linha com `text_style.ELLIPSIS` (existe em `@zos/ui`, `IHmUIWrapTextStyle` do `@zeppos/device-types`; corta pela largura real, não por contagem de caracteres); botão em `x 130, w 220, y 392–436`. Mesmas cores e ordem. | `secondary-widget/index.js` | Sonnet |
| 3 | Testes de geometria: `BUTTON` e `TEXT` da dose com os quatro cantos a ≤ 232 px de (240, 240), com e sem dia; dose com `w ≤ 340` e o `text_style` escolhido. Ajustar coordenadas fixas nos testes antigos, se houver. | `test/widget.test.mjs` | Haiku |
| 4 | **Condicional (pergunta 1):** segundo botão → `push({ url: 'page/oral-care' })`, chave i18n nova em `page/i18n/pt-BR.po` e `en-US.po`, teste do toque. Os dois botões também precisam passar no teste do passo 3. | `secondary-widget/index.js`, `page/i18n/*.po`, `test/widget.test.mjs` | Sonnet |
| 5 | Docs: nota em `docs/plans/watch-widget.md` apontando para este plano (por que não há `applyPending`); status `implementado` na linha `widget-shortcut.md` de `docs/plans/README.md`. | `docs/plans/*.md` | Haiku |
| 6 | `npm test` (≥90% linhas / ≥80% branches por arquivo) e `node scripts/build.js --api all --verify`. Abrir PR para `main` com a lista "só no relógio" do plano; esperar `ci/test` e `ci/build`. | — | Haiku |
| 7 | Code review do diff (layout, testes, nada de `applyPending`, nada pesado no `build`). | — | Opus |
| 8 | Último commit: `git rm docs/handoff/widget-shortcut.md`. | — | Haiku |

## Para validar no relógio (pôr no PR)

Adicionar em Settings → Preferences → Widget; recorte da dose e do botão em 480 redondo;
toque em **Abrir app**; número atualizado no `onResume` depois de registrar água (sem
duplicar); convite na virada do dia até sincronizar.

## Fora desta branch

`legacy/` (sem SecondaryWidget), AppWidget da tela negativa, relógio quadrado 390, rede no widget.

## Registro

- Passo 4 (botão do cuidado bucal): PULADO, pendente. Pergunta em aberto, o usuário não decidiu.
- Passos 1-3 e 5 feitos; o `git rm` deste handoff fica para o último commit do PR.
