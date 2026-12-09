# Handoff — `fix/card-icon-tap`

> **Este arquivo é EXCLUÍDO no último commit do PR, antes do merge.** Ele só orienta quem
> implementa a branch; o registro permanente é `docs/plans/card-icon-tap.md`.

Plano: `docs/plans/card-icon-tap.md` (leia antes). Trabalhe só nesta branch; nunca em `main`.

## Pré-condição

Confirmar com o usuário que o "atalho que não funciona direito" é o toque no ícone/margem
dos cartões do dashboard. Se for outro, **parar** e marcar o plano como cancelado.

## Passos

### 1. Modern — `page/index.js` `card()` (~l.33–40) — modelo: **Haiku**
- Guardar o retorno do `FILL_RECT` e do `IMG` e chamar em cada um
  `.addEventListener(hmUI.event.CLICK_UP, click)`.
- Usar `CLICK_UP` (não `CLICK_DOWN`): o cartão está num VIEW_CONTAINER rolável.
- Manter o BUTTON em `x: 110, w: 320` e o `return btn(...)` (o `syncBtn` depende dele).
- Trocar o comentário `shortcut: toque no ícone não dispara o cartão ...` por uma linha:
  por que o fundo e o ícone também têm o listener (BUTTON centraliza o texto e começa em x=110).

### 2. Legacy — `legacy/page/index.js` `card()` (~l.48–52) — modelo: **Haiku**
- Mesma mudança, com `?.`: `.addEventListener?.(hmUI.event.CLICK_UP, click)` (padrão já
  usado na linha da água, ~l.126–139).

### 3. Testes — modelo: **Sonnet**
- `test/pages.test.mjs`, perto do teste "dashboard: logo só nas telas vazias, um ícone por
  cartão..." (~l.712). Use `open('page/index.js', { days: [fixture()] })`, `imgs(Z)` e
  `pushes(Z)` (l.21). O fake (`test/helpers.mjs` l.66–68) grava o listener em
  `props.on_CLICK_UP`.
  - IMG do cartão de remédios (`y === meds.props.y + 12`) → `on_CLICK_UP()` → último push
    `{ url: 'page/list', params: '{"key":"meds"}' }`.
  - FILL_RECT do mesmo cartão (`type === 'FILL_RECT' && x === 50 && y === meds.props.y`) → idem.
  - Cartão `dash.oral`: toque no ícone → `{ url: 'page/oral-care' }`.
  - Cartão Sincronizar: toque no ícone `icons/sync.png` dispara o mesmo caminho do botão
    (comparar com o efeito de `click('dash.sync (')` já usado nos testes de sync).
  - Respeitar a regra de `test/helpers.mjs`: preferir reaproveitar a carga existente da página
    para não diluir a cobertura.
- `test/legacy.test.mjs`: o mesmo para o cartão de remédios e o Sincronizar.

### 4. Verificação — modelo: **Haiku**
```bash
npm test                                   # cobertura por arquivo ≥90% linhas / ≥80% branches
node scripts/build.js --api all --verify
```

### 5. PR — modelo: **Haiku**; code review — **Opus**
- Commit(s) na `fix/card-icon-tap`, PR para `main`, CI `ci/test` e `ci/build` verde.
- No PR, listar o que só pode ser validado no relógio (seção do plano).
- Marcar o plano como `implementado` em `docs/plans/card-icon-tap.md` e na tabela de
  `docs/plans/README.md`.
- **Último commit antes do merge: apagar este arquivo** (`docs/handoff/card-icon-tap.md`).

## Validação no relógio (pedir ao usuário)

1. Tocar no ícone e na faixa esquerda de cada cartão abre o cartão (modern e API 1.0).
2. Começar a rolar o dashboard com o dedo sobre um ícone **não** abre o cartão.
   Se abrir: ignorar o `CLICK_UP` quando houver `MOVE` desde o `CLICK_DOWN` (nova iteração
   nesta mesma branch, com teste).

## Pendências de relógio (implementação concluída, só validável no aparelho)
- CLICK_UP chega mesmo no fim da rolagem?
- FILL_RECT/IMG aceitam eventos?
- addEventListener existe na API 1.0 (legacy usa `?.`)?
- O botão original continua sendo o caminho principal.
- Este arquivo sai no último commit do PR.
