# Plano — Toque no ícone/margem do cartão abre o cartão

**Status: implementado (pendente de validação no relógio)**
**Branch:** `fix/card-icon-tap`
**Origem:** relato do usuário após teste no relógio: "o atalho não funciona direito".
**Confirmado pelo usuário:** o atalho que falhava era o **ícone do cartão do dashboard**
(não o widget do mostrador).

## Problema

No dashboard, `card()` (`page/index.js` ~l.33–40 e `legacy/page/index.js` ~l.48–52) monta
cada cartão (remédios, peso, ciclo, glicemia, humor, sintoma, cuidado bucal, alimentação,
jejum, sincronizar) assim:

1. `FILL_RECT` x=50..430 (fundo);
2. `IMG` do ícone em x=66, y+12;
3. `BUTTON` só em x=110..430 — porque o texto do BUTTON é sempre centralizado e, com largura
   total, ele invadiria o ícone.

Resultado: os 60 px da esquerda (onde está o ícone, o alvo mais natural do dedo) não reagem.
O próprio código admite: `shortcut: toque no ícone não dispara o cartão ... liberar a área
toda se o hardware mostrar que importa`. O hardware mostrou.

### Onde mais o padrão aparece

| Arquivo | Situação |
|---|---|
| `page/index.js` `card()` | **afetado** (todos os cartões + Sincronizar) |
| `legacy/page/index.js` `card()` | **afetado**, mesmo código |
| `page/list.js` / `legacy/page/list.js` | linhas são `BUTTON` de largura total, ícone só no topo (decorativo) — **não afetado** |
| `page/fasting.js` / `legacy/page/fasting.js` / `page/oral-care.js` | ícone só decorativo no topo, botões largura total — **não afetado** |
| `legacy/page/index.js` linha da água (~l.124–139) | já resolve o mesmo problema: BUTTON transparente atrás + `IMG`/`TEXT` com `click_func` e `addEventListener?.(CLICK_DOWN, ...)` — é o precedente da casa |

## O que a documentação oficial diz

- BUTTON: propriedades `x,y,w,h,text,color,text_size,normal_color,press_color,radius,
  normal_src,press_src,click_func,longpress_func`, e `font`/`text_w` (API 3.6). **Não há**
  `align_h`, padding de texto nem transparência.
  https://docs.zepp.com/docs/reference/device-app-api/newAPI/ui/widget/BUTTON/
- IMG aceita `addEventListener` (o exemplo usa `event.CLICK_DOWN` num IMG); tem `alpha`.
  https://docs.zepp.com/docs/reference/device-app-api/newAPI/ui/widget/IMG/
- `addEventListener` (API 2.0): eventos `MOVE`, `CLICK_DOWN`, `CLICK_UP`, `MOVE_IN`, `MOVE_OUT`.
  https://docs.zepp.com/docs/reference/device-app-api/newAPI/ui/addEventListener/
- VIEW_CONTAINER rola com `scroll_enable: 1`; empilhamento entre contêineres por `z_index`.
  https://docs.zepp.com/docs/reference/device-app-api/newAPI/ui/widget/VIEW_CONTAINER/
- **NÃO verificado** (a doc não diz): se um IMG/FILL_RECT sem listener "come" o toque de um
  BUTTON por baixo; se o toque propaga para o widget de trás; se `CLICK_UP` dispara ao fim
  de um arrasto de rolagem dentro do VIEW_CONTAINER; se FILL_RECT aceita `addEventListener`
  (a doc de eventos não lista widgets); se `addEventListener` existe na API 1.0 (o `legacy`
  já usa `?.` por isso). O precedente do `legacy` (listener no IMG e no TEXT por cima do
  botão) sugere que o widget de cima intercepta o toque.

## Opções avaliadas

| Opção | Consequência | Decisão |
|---|---|---|
| A. BUTTON de largura total (x=50, w=380) e IMG criado depois, por cima | Texto centralizado em 380 px desloca ~30 px para a esquerda e rótulos longos (remédios, cuidado bucal) passam por baixo do ícone; se o IMG interceptar o toque, o ícone continua morto | rejeitada |
| B. BUTTON transparente de largura total por cima de tudo + TEXT próprio alinhado à esquerda | Resolve toque e texto, mas `normal_color` transparente não existe (só "sem cor" = preto/cinza padrão); dobra widgets por cartão; `syncBtn.setProperty(TEXT)` passa a mirar o TEXT | rejeitada (mais código, mais widgets no `build()`) |
| C. Texto à esquerda com `align_h`/padding no BUTTON | BUTTON não tem `align_h` nem padding (doc acima) | impossível |
| D. Fundo do cartão como imagem (`normal_src`/`press_src`) com ícone embutido | Uma imagem por cartão × cor × 2 estados × shapes | rejeitada |
| **E. Mesmo layout; o `FILL_RECT` e o `IMG` do cartão recebem `addEventListener(CLICK_UP, click)`** | 2 chamadas por cartão, sem widget novo, layout e testes visuais intactos. Sem realce de toque na faixa do ícone (só o BUTTON tem `press_color`) | **escolhida** |

Trava de 300 ms por cartão (fundo, ícone e botão compartilham a mesma): evita ação dupla se
o toque propagar ícone → fundo → botão; é um risco **não visto no hardware**, só precaução.

`CLICK_UP` e não `CLICK_DOWN`: o cartão está num VIEW_CONTAINER rolável e o dedo que começa
a rolar em cima do ícone faria `CLICK_DOWN` e navegaria no meio do gesto. Se no relógio
`CLICK_UP` também disparar ao fim de uma rolagem, o ajuste é ignorar o UP quando houve `MOVE`
desde o DOWN (não implementar antes de ver o problema).

## Contrato de dados

Nenhum. Só UI; fundo, ícone e BUTTON chamam o mesmo `once` (trava de 300 ms em volta de `click`). `card()` continua devolvendo o BUTTON
(o `syncBtn` usa `setProperty(TEXT)` nele).

## Passos

1. `page/index.js` `card()`: guardar o FILL_RECT e o IMG e chamar
   `addEventListener(hmUI.event.CLICK_UP, once)` em ambos (`once` = trava de 300 ms em volta de
   `click`); o BUTTON também passa por `once`; trocar o comentário `shortcut:`
   por uma linha explicando por que o toque está no fundo e no ícone.
2. `legacy/page/index.js` `card()`: o mesmo, com `addEventListener?.(CLICK_UP, once)` (padrão do legacy); o BUTTON também passa por `once`.
3. Testes (abaixo).
4. `docs/plans/README.md`: linha na tabela (feita neste plano).

## Testes

`test/pages.test.mjs` (o fake grava `addEventListener` como `props.on_CLICK_UP`; navegação
em `Z.calls` via `pushes(Z)`):
- Cartão de remédios: `on_CLICK_UP` do IMG (y = botão.y + 12) e do FILL_RECT (mesmo y do
  botão, x=50) fazem `push` para `page/list` `{"key":"meds"}`.
- Cartão de cuidado bucal: toque no ícone faz `push` para `page/oral-care`.
- Cartão Sincronizar: toque no ícone chama o mesmo fluxo do botão (sync).
- O teste existente `icon.props.x < meds.props.x` continua passando (layout inalterado).
- Trava: ícone→fundo em 50 ms conta uma vez; botão→fundo e fundo→botão contam uma vez.
- Os testes de sync existentes ganharam `Z.clock.advance(1000)` entre toques, para sair da
  trava de 300 ms.

`test/legacy.test.mjs`: o mesmo (inclusive os casos da trava) para um cartão (remédios) e o
Sincronizar.

Cobertura por arquivo ≥90% linhas / ≥80% branches; `npm test` e
`node scripts/build.js --api all --verify`.

## O que só pode ser validado no relógio

- Tocar no ícone e na margem esquerda abre o cartão (modern e API 1.0).
- Rolar o dashboard começando o arrasto em cima de um ícone **não** abre o cartão.
- O IMG por cima do FILL_RECT não bloqueia o evento (se bloquear, o listener no IMG cobre).
- **API 1.0:** `addEventListener` pode não existir lá (por isso `?.` no `legacy`); nesse caso
  o fix **pode não ter efeito no legacy** e o ícone continua sem reagir.
- Se o usuário sente falta do realce de toque na faixa do ícone.

## Fora do escopo

- Redesenhar o cartão (texto à esquerda, ícone dentro do botão).
- Outros atalhos (widget do mostrador, coroa, gestos) — se o relato era sobre eles, plano novo.
