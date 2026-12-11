# Plano — i18n completo (relógio, widget, notificação, celular e legacy)

**Status: implementado (passos 1-9); passo 10 (conversão de unidades) movido para `feat/unit-conversion`, plano próprio depois do merge desta branch. Validação no relógio/celular pendente.**
**Branch:** `feat/i18n-complete` (a partir da `main` em `ad7c583`)
**Origem:** pedido do usuário: "o app como um todo deve usar o i18n para poder suportar multiplos idiomas".

**Decisões do usuário (respondidas):**
1. Idiomas: só **pt-BR e en-US** agora; a estrutura fica pronta e testada para adicionar idioma criando `.po`, sem mexer em código (passo a passo no `README.md`, passo 9).
2. Idioma: **segue o sistema** (relógio e celular); sem seletor.
3. Formatos: decimal pelo idioma, hora **sempre 24 h**, e **conversão kg↔lb e ml↔oz** (passo 10, isolado: ver "Conversão de unidades").
4. Merge: as branches de cuidado bucal (descarte e histórico) entram **primeiro**; esta rebaseia sobre a `main` e só mexe em `page/oral-care.js` no passo 7.

## Problema

Hoje só as telas do relógio (modern) passam por `getText`. O resto tem texto fixo em português,
uma tabela duplicada no legacy e nenhuma garantia contra texto novo fora do i18n.

### Inventário (contado no código desta branch)

| Onde | Situação hoje | Números |
|---|---|---|
| `page/**`, `secondary-widget/`, `app-service/` (modern) | `getText` de `@zos/i18n` + `page/i18n/{pt-BR,en-US}.po` | **117 chaves** em cada `.po`; **0 faltando, 0 órfãs** (`test/i18n.test.mjs` já garante, varrendo todo `.js` exceto `legacy/`) |
| Textos fixos no relógio (modern) | literais fora do i18n | `utils/direct-sync.js`: `'tempo esgotado'` (l. 62), `'data inválida'` (l. 116), `'config ausente'` (l. 210), `'sem rede'` (l. 223); `app-side/api.js`: `'configure servidor e API key no app Zepp'` (l. 24), `'sem rede'` (l. 28), `'data inválida'` (l. 107); `app-side/index.js`: `'método inválido'` (l. 35). Todos chegam ao usuário no toast `${t('dash.error')}: ${error}` (`page/index.js` l. 152 e 227). → **6 mensagens distintas** |
| Formato fixo no relógio | número/data sem regra de idioma | `page/list.js` l. 46–47: botões `'− 0,1'`/`'+ 0,1'` (vírgula fixa) enquanto o peso aparece como `72.5 kg` (ponto do JS, l. 41); `utils/time.js` `dayLabel`: ordem `"{dia-da-semana}, {d} {mês}"` fixa no código (l. 23); `page/oral-care.js` l. 107: data crua `YYYY-MM-DD` no histórico; `hhmm` sempre 24 h |
| Frases montadas por concatenação | ordem das palavras fixa no código | `page/index.js` l. 227: `` `${n} ${t('dash.sent')} (${via})${stale}` ``; `page/list.js` l. 109: `` `${t('list.registered')} (${n})` ``; `page/oral-care.js` l. 83: `` `${t('oral.count')}: ${n} · ${last}` ``; `page/fasting.js` l. 37/45 e `page/index.js` l. 66–67 (rótulo + valor, aceitável) |
| Não traduzível de propósito | marca, unidade, símbolo | `'SparkyFitness'` (widget l. 42), `'app: '` (prefixo de depuração do widget, l. 101), `ml`, `kg`, `✓`, `◀`/`▶`, `−`/`+` |
| `setting/index.js` (app de configurações no celular) | **tudo fixo em PT** | **~45 textos** (títulos, subtítulos, rótulos, placeholders, dicas, 14 nomes de opção dos `Select`); nenhum `.po` |
| `legacy/lib/i18n.js` (API 1.0) | tabela própria `STRINGS` com PT/EN | **64 chaves**, todas existem em `page/i18n/*.po` com o **mesmo** texto pt-BR (conferido); cópia manual que diverge a cada chave nova. **Não coberta** por `test/i18n.test.mjs` (`SKIP` tem `legacy`) |
| `legacy/lib/i18n.js` idioma | `DeviceRuntimeCore.HmUtils.getLanguage()` comparado com `'pt-BR'`/`'en-US'` | **provável bug, NÃO VERIFICADO no relógio**: na API 1.0 `hmSetting.getLanguage()` devolve **número** (doc 1.0 abaixo) e o exemplo oficial embrulha `HmUtils.getLanguage()` em `new HmUtils.Lang(...)`; se o valor for número, `item[lang]` nunca casa e o legacy mostra sempre pt-BR |
| `legacy/page/list.js` | vírgula fixa | `'− 0,1'`/`'+ 0,1'` (l. 92–93) |
| `legacy/app-side/api.js` | literal PT | `'configure servidor e API key no app Zepp'` (l. 30) e `'sem rede'` |
| `legacy/setting/index.js` | **tudo fixo em PT** | **~20 textos**; inclui `"Veja docs/health-connect.md"` (caminho de repositório na UI, já removido no modern pelo `settings-layout`) |
| `app.template.json` / `legacy/app.json` | `i18n.{pt-BR,en-US}.appName` + `defaultLanguage: "pt-BR"`; widget com `i18n` por idioma | o `--verify` exige `preview_<lang>.png` do widget por idioma (`scripts/build.js` l. 204) e os 2 `.po` fixos (l. 237–238) |

## Como o Zepp OS faz i18n (fontes)

| Fato | Fonte | Situação |
|---|---|---|
| Relógio (API ≥ 2.0): `import { getText } from '@zos/i18n'`; `getText(key)` devolve o texto do `.po` no "idioma atual do sistema" | https://docs.zepp.com/docs/reference/device-app-api/newAPI/i18n/getText/ , https://docs.zepp.com/docs/guides/best-practice/i18n/ | verificado |
| `.po` do relógio em `page/i18n/<código>.po`; do app de configurações em `setting/i18n/<código>.po`; `app-side` **não** tem pasta i18n | https://docs.zepp.com/docs/guides/architecture/folder-structure/ | verificado |
| Configurações (celular): `import { gettext } from 'i18n'` + `setting/i18n/*.po` (exemplo oficial `todo-list` em 1.0, 2.0, 3.0 e 4.0) | https://github.com/zepp-health/zeppos-samples/tree/main/application/3.0/todo-list/setting | verificado no exemplo; **de onde vem o idioma (app Zepp ou sistema do celular): NÃO VERIFICADO** |
| API 1.0 (legacy): `import { gettext } from 'i18n'` com `page/i18n/*.po` (exemplo oficial `calories`) | https://github.com/zepp-health/zeppos-samples/tree/main/application/1.0/calories | verificado no exemplo; **que o nosso build legacy empacota e lê os `.po`: NÃO VERIFICADO** |
| Códigos de idioma: 34 (zh-CN, zh-TW, en-US, es-ES, ru-RU, ko-KR, fr-FR, de-DE, id-ID, pl-PL, it-IT, ja-JP, th-TH, ar-EG, vi-VN, pt-PT, nl-NL, tr-TR, uk-UA, iw-IL, pt-BR, …, hi-IN); `@zos/settings` `getLanguage()` devolve o **número** da tabela | https://docs.zepp.com/docs/reference/related-resources/language-list/ , https://docs.zepp.com/docs/reference/device-app-api/newAPI/settings/getLanguage/ | verificado |
| API 1.0 `hmSetting.getLanguage()` devolve `number` | `zepp-health/zeppos-docs` `versioned_docs/version-1.0/reference/device-app-api/hmSetting/getLanguage.mdx` | verificado |
| `defaultLanguage` (app.json): "usado quando o sistema não acha um idioma adequado" | https://docs.zepp.com/docs/reference/app-json/ | verificado; **fallback por chave faltando num `.po` existente: NÃO VERIFICADO** (a doc do `getText` não diz; o fake do teste devolve a chave) |
| 12/24 h: `@zos/settings` `getTimeFormat()` → `TIME_FORMAT_12`/`TIME_FORMAT_24`, API ≥ 2.1 | https://docs.zepp.com/docs/reference/device-app-api/newAPI/settings/getTimeFormat/ | verificado; não existe na API 1.0 (NÃO VERIFICADO alternativa) |
| Plural, placeholders, formatação de número/data no `getText` | — | **não existe** na doc: só chave → texto. Placeholders e plurais ficam por nossa conta |
| RTL (`ar-EG`, `iw-IL`): `relayoutRtl` do módulo `ui` | https://docs.zepp.com/docs/guides/best-practice/i18n/ | fora deste plano (nenhum idioma RTL proposto) |

Consequência para o `app-side`: o celular não tem i18n documentado. **Decisão:** o `app-side` e o
`direct-sync` deixam de mandar frase e passam a mandar **código** (`err.*`); quem traduz é o relógio.

## Contrato de dados

1. **Chaves**: `<área>.<nome>` em camelCase, como hoje (`dash.*`, `list.*`, `fast.*`, `oral.*`, `day.*`,
   `month.*`, `flow.*`, `mood.*`, `severity.*`, `weight.*`, `widget.*`). Novos prefixos **exclusivos deste plano**:
   - `err.*` — erros de sync que hoje são frase: `err.noConfig`, `err.offline`, `err.timeout`, `err.badDate`, `err.badMethod`.
   - `fmt.*` — moldes com placeholder: `fmt.dayLabel` = `"{wd}, {d} {mo}"`, `fmt.sent` = pt `"Enviados: {n} ({via})"`,
     `fmt.registered` = `"Registrado ({n})"`, `fmt.oralCount`, `fmt.decimal` = `","` (pt-BR) / `"."` (en-US).
   - `set.*` — **só** em `setting/i18n/*.po` (app do celular), nunca em `page/i18n`.
2. **Placeholders**: `{nome}` (letras), substituídos por `fmt(str, vars)` em `utils/i18n.js` (novo, ~5 linhas; o legacy
   ganha a mesma função). Nada de montar frase por concatenação de duas chaves. **Plural**: evitado por redação
   ("Enviados: 3", "Lembrete: 5 min"), sem regra de plural por idioma (o `getText` não tem; decisão do usuário).
3. **`CONTRACT.md` muda** no campo `error` do `sync`/`day`: passa a ser um código `err.*` **ou** texto cru vindo do
   servidor (`HTTP 500 - …`, que não é nosso). O relógio mostra `t(error)` se começar com `err.`, senão o texto cru.
   Compatível nos dois sentidos: relógio novo com `app-side` velho mostra a frase PT antiga; relógio velho com
   `app-side` novo mostra `Erro: err.offline` (feio, não quebra). Relógio e celular vão no mesmo pacote.
4. **Idiomas = arquivos**: a lista de idiomas sai de `readdir('page/i18n')`. Para adicionar um idioma **sem mexer
   em código**: `page/i18n/<código>.po` + `setting/i18n/<código>.po` + `preview_<código>.png` do widget (exigido
   pelo `--verify`). O `scripts/build.js` passa a gerar `i18n` do `app.json` (nome do app e do widget) a partir dos
   arquivos, em vez da lista fixa em `app.template.json`.
5. **Formatos**: separador decimal sai de `fmt.decimal`; hora continua `HH:MM` 24 h (`hhmm`, sem `getTimeFormat`).
   Unidades kg/lb e ml/oz: ver "Conversão de unidades" (o que é guardado e enviado continua em kg/ml).
6. **Legacy**: passa a ler os **mesmos** `page/i18n/*.po` (sem tabela própria) — ver passo 6.
7. **Estratégia de conflito com as branches de cuidado bucal** (em paralelo, também mexem em `page/i18n/*.po` e
   `page/oral-care.js`): esta branch **não renomeia nem apaga** chave `oral.*` e não reordena os `.po` (chave
   nova entra no fim do bloco do seu prefixo, que é exclusivo: `err.*`, `fmt.*`, `set.*`). Mexe em
   `page/oral-care.js` só em 2 linhas (l. 83 e 107) **no último passo**. Ordem: as branches de cuidado bucal fazem
   merge primeiro; esta faz `git fetch origin && git rebase origin/main` antes do passo 7 e de novo antes do PR;
   os testes novos (literal fora do i18n, chave faltando) apontam qualquer texto que elas tenham trazido, e esses
   achados são corrigidos aqui (é escopo desta feature: "o app como um todo").

## Passos (modelo por passo)

Cada passo é um commit; `npm test` verde em cada um.

| # | Passo | Modelo | Verificação |
|---|---|---|---|
| 1 | **Garantias primeiro**: generalizar `test/i18n.test.mjs` (idiomas por `readdir`, placeholders, literais) e criar `scripts/i18n-check.mjs` (mesma lógica, exit ≠ 0, chamado pelo `--verify`). Os testes de literal entram com a lista de **pendências conhecidas** do inventário como `TODO` explícito, que cada passo seguinte esvazia | Sonnet | testes passam com a lista de pendências; apagar uma pendência sem corrigir o código faz o teste falhar |
| 2 | Erros de sync viram código `err.*` em `app-side/api.js`, `app-side/index.js`, `utils/direct-sync.js`; `page/index.js` traduz `err.*`; atualizar `CONTRACT.md` e os testes que comparam a frase (`test/side.test.mjs`, `test/direct-sync.test.mjs`, `test/api.test.mjs`) | Sonnet | `grep -n "sem rede\|tempo esgotado\|data inválida\|config ausente\|método inválido\|configure servidor" app-side utils page` vazio |
| 3 | `utils/i18n.js` com `fmt(str, vars)`; trocar as concatenações (`page/index.js` l. 227, `page/list.js` l. 109, `utils/time.js` `dayLabel`) por `fmt.*`; decimal do peso por `fmt.decimal` (`page/list.js` l. 41 e 46–47) | Haiku | testes de `fmt` e de `dayLabel` em pt-BR e en-US |
| 4 | (cancelado: hora fica 24 h por decisão do usuário) | — | `hhmm` sem mudança |
| 5 | Configurações no celular: `setting/i18n/{pt-BR,en-US}.po` com chaves `set.*`; `setting/index.js` usa `gettext` de `'i18n'`; fake `'i18n'` em `test/hooks.mjs`. Mantém regras do CLAUDE.md (sem `cond && X`, segredo mascarado) | Sonnet | `test/setting.test.mjs` passa; teste de literal cobre `setting/` |
| 6 | Legacy: trocar `legacy/lib/i18n.js` por `gettext` de `'i18n'` lendo `page/i18n/*.po` copiados no build 1.0 (`scripts/build.js`). Se o relógio 1.0 **não** ler (validação), plano B: `legacy/lib/i18n.js` **gerado** pelo build a partir dos `.po`, com idioma por `hmSetting.getLanguage()` (número) → código pela tabela oficial. `legacy/setting` e `legacy/app-side` como nos passos 2 e 5; decimal do peso como no 3. Tirar `legacy` do `SKIP` do teste | Sonnet | `test/legacy.test.mjs` e `test/i18n.test.mjs` cobrem legacy; `--verify` 1.0 acha os `.po` |
| 7 | Rebase em `origin/main` (cuidado bucal); `page/oral-care.js` l. 83 (`fmt.oralCount`) e l. 107 (data por `dayLabel`); zerar a lista de pendências do passo 1 | Haiku | lista de pendências vazia; `npm test` e `node scripts/build.js --api all --verify` verdes |
| 8 | Ensaio de idioma novo **sem commitar**: copiar `en-US.po` para `es-ES.po` (relógio e `setting/`) + preview, rodar `npm test` e `--verify`, apagar. Prova que adicionar idioma não exige código | Haiku | testes e `--verify` passam com o 3º idioma e voltam ao normal sem ele |
| 9 | `docs/plans/README.md` (status), `HANDOFF.md`, `README.md` com a seção "Adicionar um idioma": (1) copiar `page/i18n/en-US.po` para `page/i18n/<código>.po` (código da tabela oficial, ex.: `es-ES`) e traduzir cada `msgstr` mantendo os `{placeholders}`; (2) idem `setting/i18n/en-US.po`; (3) criar `preview_<código>.png` do widget em cada `assets/<alvo>/`; (4) `npm test` (chaves, placeholders; o teste de largura NÃO foi feito, ver abaixo) e `node scripts/build.js --api all --verify`; (5) validar no relógio com o sistema naquele idioma | Haiku | seguir o README reproduz o ensaio do passo 8 |
| 10 | **Conversão de unidades** (isolado, depois do 1–9; pode virar PR próprio se o review pedir): ver seção abaixo | Sonnet | testes de ida e volta abaixo |

## Testes (nomes literais e critérios)

Em `test/i18n.test.mjs` (estendido) e `scripts/i18n-check.mjs`:

- `idiomas vêm de page/i18n e setting/i18n tem os mesmos` — `readdir` dos dois diretórios dá o mesmo conjunto; ≥ 2 idiomas.
- `<lang>: toda chave usada no código existe, sem duplicata e com tradução` — já existe; passa a rodar para **todo** idioma achado, e o scanner cobre `legacy/` (removido do `SKIP`, exceto `legacy/shared/`).
- `<lang>: sem chave sobrando no .po` — já existe; idem.
- `setting <lang>: toda chave gettext(...) existe e nenhuma sobra` — mesmo scanner para `gettext(` em `setting/` e `legacy/setting/` contra `setting/i18n/*.po`.
- `<lang>: placeholders iguais aos do idioma padrão` — para cada chave, o conjunto `{x}` do msgstr é igual ao de `pt-BR` (falha se en-US tiver `{n}` e pt-BR não).
- `sem texto visível fora do i18n` — varre `page/`, `secondary-widget/`, `app-service/`, `setting/`, `utils/`, `app-side/`, `legacy/{page,setting,utils,app-side}`: toda string literal (aspas e partes fixas de template, sem comentários) com **palavra de ≥ 3 letras** (`/[A-Za-zÀ-ÿ]{3,}/`) e com espaço **ou** letra acentuada falha, salvo: chave i18n (`/^[a-z]+\.[a-zA-Z0-9.]+$/`), caminhos `.png`/`page/...`, nomes `@zos/*`, valores CSS/cores, URLs, e uma `ALLOW` com cada exceção + motivo (`'SparkyFitness'`, `'⚡ SparkyFitness'`, `'app: '`). Critério: hoje encontra exatamente as pendências do inventário; no fim, lista vazia.
- `erros de sync são códigos err.* e cada um tem tradução` — `app-side` e `direct-sync` só devolvem `error` igual a `err.*` ou `HTTP …`; toda `err.*` existe nos `.po`.
- `fmt troca placeholders e deixa os desconhecidos visíveis` — `fmt('{n} x', { n: 3 })` → `'3 x'`; `fmt('{y}', {})` → `'{y}'`.
- `dayLabel monta a data pelo molde do idioma` — com `fmt.dayLabel` de en-US e pt-BR.
- `cada texto traduzido cabe na largura do widget` — **NÃO FEITO (adiado: heurística, depende do review e do relógio).** Desenho previsto: no harness `test/device-runtime.mjs`, `getText` passa a ler o `.po` do idioma do teste (hoje devolve a chave); para cada entrada (`page/*`, widget) e cada idioma, cada `TEXT`/`BUTTON` sem `text_style` `WRAP`/`ELLIPSIS` deve ter `len(text) × text_size × 0,6 ≤ w` (0,6 = largura média estimada do glifo; heurística, não pixel real). Falha mostra chave, idioma e largura estimada.
- `<entry> desenha conteúdo visível no runtime estrito` e `nenhuma entrada do relógio exporta nada` — já existem (`test/device-runtime.test.mjs`) e continuam verdes; `utils/i18n.js` não pode ter `export` numa **entrada** (é util, pode).
- `--verify` (`scripts/build.js`): troca os 2 `need(...po)` fixos por "todo idioma de `page/i18n` tem `setting/i18n` e preview do widget"; roda `scripts/i18n-check.mjs`.

Tamanho do pacote: cada `.po` do relógio tem ~4,6 KB; o de configurações ~3 KB. Cada idioma extra custa ~8 KB
mais os previews do widget por alvo (o maior custo).

## Idioma: segue o sistema (decidido)

Relógio: idioma do relógio (`getText`/`gettext`); idioma sem `.po` cai no `defaultLanguage` (`pt-BR`). Celular:
idioma que o app Zepp entregar às configurações (NÃO VERIFICADO se é o do app Zepp ou o do sistema do celular;
anotar no `CONTRACT.md` após a validação). Sem seletor e sem `config.language`.

## Conversão de unidades (passo 10) — NÃO implementada aqui

> Decisão do dono: vira `feat/unit-conversion` (este trecho será o ponto de partida de `docs/plans/unit-conversion.md`). Esta branch só deixa prontos os pontos de formatação (`num`/`fmt.decimal`).

**Por que um passo isolado no fim:** não depende do i18n além de `fmt.decimal`, mexe no contrato (`Day`), no
`app-side`, no `direct-sync` e na entrada do peso; isolado, não bloqueia o i18n e pode sair em PR próprio
(`feat/unit-conversion`, com este trecho virando `docs/plans/unit-conversion.md`) se o review achar grande.

**Fonte da preferência:** `GET /api/user-preferences`, que **já é lida** ao buscar o dia
(`app-side/api.js` l. 120 e `utils/direct-sync.js` l. 129, hoje só para `default_glucose_unit`). Sem pedido novo.
Nomes dos campos de peso e de água no SparkyFitness: **NÃO VERIFICADO** (provável `default_weight_unit` =
`kg`/`lbs`; o de água é desconhecido) — o passo 10 começa conferindo o código do servidor (Haiku, leitura). O
idioma do sistema **não** decide unidade (en-US não implica libras). Preferência ausente → `kg`/`ml` (hoje).

**Contrato (`CONTRACT.md`):** `Day` ganha `units: { weight: 'kg' | 'lb', water: 'ml' | 'oz' }`, normalizado no
`app-side` e no `direct-sync` (mesmo padrão do `glucose.unit`). Fila, `Day.weight.value`, `Day.water.ml`/`goal_ml`
e o que vai ao servidor (`weight_kg`, `unit: 'kg'`; `change` de recipiente) **não mudam**: só exibição e entrada
convertem.

**Onde aparece (exibição):**

| Valor | Lugares |
|---|---|
| Peso | `page/list.js` l. 41 (cabeçalho) e 45–48 (botões de passo); `page/index.js` l. 114 (cartão); `legacy/page/index.js` l. 173; `legacy/page/list.js` l. 83 e 91–94 |
| Água (total/meta) | `page/index.js` l. 79 e 86; `page/list.js` l. 28; `secondary-widget/index.js` l. 76; `legacy/page/index.js` l. 141 e 151; `legacy/page/list.js` l. 13 |
| Recipientes (`${c.volume}${c.unit}`) | **sem conversão**: já vêm na unidade cadastrada pelo usuário no servidor |
| Barra de progresso da água | sem mudança (razão `ml/goal_ml` independe da unidade) |

**Conversão (`utils/units.js`, ~15 linhas; cópia em `legacy/utils/units.js`):** `LB_KG = 0.45359237`,
`OZ_ML = 29.5735` (o mesmo de `calcVolumeMl`). Exibição: `lb = round1(kg / LB_KG)`, `oz = round(ml / OZ_ML)`,
`kg`/`ml` como hoje; texto com `fmt.decimal`. **Entrada do peso em lb:** passos de ±0,1 e ±1 **lb**; ao salvar,
`kg = round2(lb × LB_KG)`; `addWeight` passa a arredondar a **0,01 kg** (hoje 0,1 kg, `utils/queue.js` l. 70),
senão 150,0 lb → 68,0 kg → 149,9 lb. Com 0,01 kg (≈ 0,022 lb < 0,05 lb) a volta é exata a 0,1 lb. NÃO VERIFICADO:
o servidor aceita 2 casas em `weight` (o check-in hoje recebe 1).

**Testes (nomes literais):**
- `units: lb → kg → lb é exato a 0,1 lb de 50,0 a 500,0` — para todo `x` em passos de 0,1: `toLb(fromLb(x)) === x`.
- `units: kg → lb → kg não desloca o valor guardado` — `fromLb(toLb(k))` difere de `k` em ≤ 0,05 kg e `k` não é reescrito ao só exibir.
- `units: ml → oz arredonda para inteiro e kg/ml passam sem mudança` — `toOz(250) === 8`, `show(250, 'ml') === '250 ml'`.
- `units: preferência ausente ou desconhecida → kg e ml` — `normalizeUnits(undefined)` e `normalizeUnits({ weight: 'stone' })`.
- `addWeight em lb grava weight_kg em kg com 2 casas e unit 'kg'` — fila recebe `{ weight_kg: 68.04, unit: 'kg' }` para 150,0 lb.
- `fetchDay devolve units do user-preferences (app-side e direct-sync iguais)` — mesmo `units` para a mesma resposta fake.
- `dashboard e widget mostram água em oz quando units.water = 'oz'` e `cabeçalho do peso mostra lb quando units.weight = 'lb'`.
- (Adiado junto com o teste de largura) O teste de largura do i18n rodaria também com `units` em lb/oz (texto mais longo).

## Só no relógio / celular (vira checklist "Só no relógio" no PR)

- [ ] Trocar o idioma do relógio para inglês e conferir dashboard, listas, jejum, cuidado bucal, widget e a notificação do remédio (botões Tomei/Pular/Adiar) em inglês; voltar para português.
- [ ] Idioma do relógio sem `.po` (ex.: espanhol, se não for incluído) → mostra o `defaultLanguage` (pt-BR), não chaves cruas.
- [ ] App de configurações no celular em inglês e em português (descobrir se segue o app Zepp ou o sistema do celular e anotar no `CONTRACT.md`).
- [ ] Legacy (API 1.0) em inglês: confirma que `gettext` lê os `.po` (senão plano B do passo 6) e que o bug "sempre pt-BR" sumiu.
- [ ] Erro de sync sem internet e sem configuração: toast traduzido (`err.offline`, `err.noConfig`).
- [ ] Unidades: com a preferência do servidor em lb/oz, peso e água no relógio (dashboard, lista, widget, legacy) em lb/oz; salvar um peso em lb e conferir no servidor o mesmo valor em kg; voltar para kg/ml.
- [ ] Textos mais longos (en-US e extras) não saem do círculo nas telas de 480 e nos alvos menores.

## Como ficou (implementação)

- Legacy: **plano B** do passo 6 (o plano B era condicionado a validação no relógio, que não existe aqui; `gettext` em 1.0 não foi verificado para o nosso build). `scripts/legacy-i18n.js` gera `legacy/lib/strings.js` dos `page/i18n/*.po` (só prefixos usados pelo legacy); `legacy/lib/i18n.js` escolhe o idioma por `hmSetting.getLanguage()` (número, tabela oficial verificada na doc: 2 = en-US, 20 = pt-BR) e cai em pt-BR. Isto também corrige o provável bug do idioma sempre pt-BR (comparava número com 'pt-BR'). O build 1.0 regera o arquivo; teste garante que o commitado é igual ao gerado. Textos do celular do legacy: `legacy/setting/i18n/*.po` com `gettext` de `'i18n'` (como no exemplo oficial 1.0; NÃO VERIFICADO no nosso build).
- `legacy/setting` perdeu a frase "Veja docs/health-connect.md" (caminho de repositório na UI, como já no modern).
- `oral.count` virou `fmt.oralCount`/`fmt.oralLast`; `dash.sent` virou `fmt.sent`. O histórico do cuidado bucal na main já não mostra data crua.
- Não feito: `scripts/i18n-check.mjs` separado (o `--verify` confere idiomas/previews/`.po` do celular e os testes cobrem chaves, placeholders e texto fixo) e o teste de largura do texto traduzido (heurística; fica para o review/relógio).

## Fora deste plano

Idiomas além de pt-BR e en-US (só a estrutura); seletor de idioma; hora 12 h; RTL (árabe, hebraico); plural por regra de idioma; tradução de
nomes vindos do servidor (alimentos, remédios, sintomas, refeições — vêm prontos da instância).
