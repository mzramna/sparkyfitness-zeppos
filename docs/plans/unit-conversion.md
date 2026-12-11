# Plano: conversão de unidades (kg/lb e ml/oz)

- Branch: `feat/unit-conversion` (de `origin/main` 4b3fe8f, com o `i18n-complete` já mesclado)
- Status: **implementado** (decisões do dono no §9; validação no relógio pendente).
- Origem: pedido do dono ("conversão kg/lb e ml/oz"), separado do `i18n-complete` (passo 10).

## 1. Problema e escopo

Hoje o app mostra peso sempre em `kg` e água sempre em `ml`, com a unidade escrita direto no código. Quem usa libras e onças fluidas no SparkyFitness (web/celular) vê no relógio uma unidade diferente da que escolheu.

**O servidor continua guardando kg e ml.** A conversão vale só para a **exibição** e para a **entrada** no relógio. Nada convertido é gravado na fila nem enviado ao servidor.

### Mapa de todos os pontos (pesquisado em 4b3fe8f)

| Dado | Onde aparece / entra | Unidade hoje | Entra no plano? |
|---|---|---|---|
| Peso (exibição) | `page/index.js:115` (cartão), `page/list.js:42` (cabeçalho da aba), `legacy/page/index.js:174`, `legacy/page/list.js:84` | `kg` fixo | **sim** |
| Peso (entrada) | `page/list.js:39-55` (passos −1/−0,1/+0,1/+1, `draft`, `WEIGHT_SEED = 70`), `legacy/page/list.js:35-98` | kg, passo 0,1 | **sim** |
| Peso (gravação) | `utils/queue.js:70-77` `addWeight` (arredonda para 0,1 kg; fila `{ weight_kg, unit: 'kg' }`), `legacy/utils/queue.js:47-54`; envio em `app-side/api.js:215`, `utils/direct-sync.js:268`, `legacy/app-side/api.js:159` | kg | só a regra de arredondamento (§2.3); o envio **não muda** |
| Peso (leitura) | `app-side/api.js:161`, `utils/direct-sync.js:168`, `legacy/app-side/api.js:132` (`w.weight`, kg do servidor) | kg | não muda |
| Água (exibição do total/meta) | `page/index.js:80` e `:87`, `page/list.js:29`, `secondary-widget/index.js:76`, `legacy/page/index.js:142` e `:152`, `legacy/page/list.js:14` | `ml` fixo | **sim** |
| Água (entrada) | só por recipiente: `utils/queue.js:60-63` `addWater` soma `container.volume_ml`; `legacy/utils/queue.js:57-61`; `applyPending` em `utils/queue.js:202` | ml | **não muda**: não há digitação de volume no relógio, só "+/− recipiente" |
| Rótulo do recipiente | `page/list.js:31`, `legacy/page/list.js:54` (`${c.name} ${c.volume}${c.unit}`: volume e unidade **como cadastrados no servidor**) | a do cadastro | depende da pergunta P3 |
| Volume do recipiente em ml | `app-side/api.js:14-21` `calcVolumeMl` (l, oz/fl oz = 29,5735, cup = 240), cópias em `utils/direct-sync.js:68` e `legacy/app-side/api.js:8` | ml | não muda (já é a borda de entrada correta) |
| Glicemia | `page/index.js:118`; conversão em `app-side/api.js:60-69` e `utils/direct-sync.js:26-35` pela `default_glucose_unit` de `GET /api/user-preferences` | mmol/L ou mg/dL, **já do servidor** | **não** (já resolvido no `glucose-tile`); legacy não tem glicemia |
| Calorias | `page/index.js:64-67`, `secondary-widget/index.js:70-73`, legacy | kcal (sem rótulo de unidade) | **não** (kJ é outro candidato em `docs/plans/README.md`; pergunta P5) |
| Macros | `page/index.js:70-76` (`value/goal`, sem rótulo) | g | **não** (gramas não têm alternativa imperial no SparkyFitness) |
| Distância | `utils/sensors.js:35` só **envia** metros a `POST /api/health-data`; não é exibida em nenhuma tela | m | **não** (nada a exibir; pergunta P4) |
| Altura / medidas (cm) | não existem no app | — | **não** |
| Dose de remédio, porção de comida | `page/list.js:12`, `:31-37`; `app-service/med_reminder.js:24-25` | a do cadastro do servidor (`dose_unit`, `serving_unit`) | **não** (texto do usuário, não unidade física fixa do app) |
| Configurações do celular | `setting/index.js` não exibe peso nem água | — | só se P1 = seletor no celular |

O que **não** converte, em resumo: calorias, macros, glicemia (já segue o servidor), distância (não exibida), doses, porções, valores enviados ao servidor, fila e cache.

## 2. Contrato de dados

### 2.1 Unidade canônica interna (não muda)
- Peso: **kg** (`Day.weight.value/last`, fila `weight: { weight_kg, unit: 'kg' }`, `POST /api/measurements/check-in { weight }`).
- Água: **ml** (`Day.water.{ml, goal_ml}`, `catalog.containers[].volume_ml`, fila `water`).
- Fila, `days[date]`, `catalog` e tudo que vai ao servidor continuam em kg/ml. `CONTRACT.md` ganha só o campo novo de preferência (§2.4).

### 2.2 Onde a conversão acontece
Só na **borda**: no texto que vai para a tela e no valor que sai do editor de peso. Um módulo puro novo, `utils/units.js` (sem `@zos/*`, cópia idêntica em `legacy/utils/units.js`, conferida por teste como já se faz com `utils/i18n.js`, `test/i18n.test.mjs:236`):

```js
// constantes (fonte em §2.5)
const KG_PER_LB = 0.45359237
const ML_PER_FLOZ = 29.5735
// unidade -> texto: valor convertido com `num` (1 casa, separador do idioma) + rótulo do .po
weightText(kg, unit, t)        // 70 -> '70 kg' | '154,3 lb'
waterText(ml, goalMl, unit, t) // 1500, 2000 -> '1500/2000 ml' | '50,7/67,6 oz'
// editor de peso: valor na unidade exibida (1 casa) <-> kg
toDisplayWeight(kg, unit)      // round1(kg) | round1(kg / KG_PER_LB)
fromDisplayWeight(v, unit)     // v | round2(v * KG_PER_LB)
normUnits(prefs)               // { weight: 'kg'|'lb', water: 'ml'|'oz' } com padrão métrico
```

Os nomes acima são indicativos; o implementador pode juntar funções se ficar menor, desde que os testes do §6 passem.

### 2.3 Arredondamento e a regra anti-deslize (peso)
Problema: 70,0 kg → 154,3 lb → 154,3 × 0,45359237 = 69,989 kg. Hoje `addWeight` arredonda para **0,1 kg** (`utils/queue.js:71`), e 0,1 kg ≈ 0,22 lb: nem todo valor de 0,1 lb existe em 0,1 kg (154,4 lb → 70,035 → 70,0 kg → volta 154,3 lb). O valor escolhido "anda" sozinho.

Regra proposta (escolha técnica minha; os testes do §6 a provam):
1. **Exibição**: peso com 1 casa na unidade escolhida (`num`, como hoje).
2. **Editor**: o `draft` (`page/list.js:44`) passa a ficar **na unidade exibida**; os passos −1/−0,1/+0,1/+1 valem nessa unidade (0,1 lb e 1 lb no modo lb). `WEIGHT_SEED` continua 70 kg, convertido para exibição (154,3 lb).
3. **Salvar**:
   - se o valor exibido no Salvar é **igual** ao exibido do peso guardado (sem ajuste, ou ajuste desfeito), grava o **kg guardado** sem conversão (não desliza 70,0 → 69,99);
   - senão, grava `fromDisplayWeight(v, unit)`: em kg, `v`; em lb, `round2(v × 0,45359237)`.
4. `addWeight` (`utils/queue.js:71`, `legacy/utils/queue.js:48`) passa a arredondar para **0,01 kg** em vez de 0,1 kg. Com 0,01 kg (≈ 0,022 lb < 0,05 lb) a ida e volta de **qualquer** valor de 0,1 lb é estável: `toDisplayWeight(fromDisplayWeight(x, 'lb'), 'lb') === x`. No modo kg nada muda na prática (o `draft` em kg já tem 1 casa).
5. Nada é reconvertido a cada edição: o `draft` nunca passa por kg enquanto se ajusta.

Precisão com que o servidor guarda `weight` (`check_in_measurements`): **NÃO verificada**. Se ele arredondar para 0,1 kg, 154,4 lb volta como 154,3 lb na próxima leitura do servidor; o plano não depende disso para o cache local, mas o passo 1 confere no código do servidor antes de implementar.

### 2.4 De onde vem a preferência (recomendação; decisão final em P1)
Fontes possíveis:

| Fonte | Peso | Água | Legacy (API 1.0) | Prova |
|---|---|---|---|---|
| **Servidor** `GET /api/user-preferences`: `default_weight_unit` (`kg`\|`lbs`) e `water_display_unit` (`ml`\|`oz`) | sim | sim | sim (1 GET a mais no `app-side`) | verificado: `SparkyFitnessServer/ai/tools/schemas/profile.ts` (enums), `SparkyFitnessServer/routes/preferenceRoutes.ts` (`router.get('/', authenticate, …)`), `shared/src/schemas/database/UserPreferences.zod.ts` (colunas), em https://github.com/CodeWithCJ/SparkyFitness |
| Relógio `@zos/settings` `getWeightUnit()` (kg/jin/libra/stone) | sim | **não existe API de volume** | `hmSetting.getWeightUnit` (0 kg, 1 jin, 2 libra, 3 stone: parcialmente verificado) | https://docs.zepp.com/docs/reference/device-app-api/newAPI/settings/getWeightUnit/ , https://docs.zepp.com/docs/1.0/reference/device-app-api/hmSetting/getWeightUnit/ |
| Seletor novo no app do celular (`setting/index.js` + `config`) | sim | sim | sim | — (seria criado por nós) |

**Recomendação: seguir o servidor.**
- É a mesma escolha que o usuário já fez no SparkyFitness web/celular; o relógio fica igual às outras telas dele.
- É o mesmo caminho que a glicemia já usa (`default_glucose_unit`, `app-side/api.js:59-69`), e o `fetchDay` **já busca** `GET /api/user-preferences` (`app-side/api.js:122`, `utils/direct-sync.js:131`): zero pedido novo no modern.
- O Zepp OS não expõe unidade de volume, então "seguir o sistema" cobriria só o peso e misturaria fontes.
- Não cria configuração nova que possa divergir da do servidor.
- Diferença em relação ao i18n (que segue o idioma do sistema): idioma é do aparelho; unidade de medida é uma preferência de dados que o SparkyFitness já guarda por usuário.

Contrato (se P1 = servidor): `Day` ganha `units: { weight: 'kg'|'lb', water: 'ml'|'oz' }`, normalizado no celular e no Wi‑Fi pela mesma regra (`normUnits`):
- `default_weight_unit === 'lbs'` → `'lb'`; `'st_lbs'` (existe no tipo do app móvel `SparkyFitnessMobile/src/types/preferences.ts`, não no enum do servidor) → ver P2; qualquer outro valor, ausente ou falha do GET → `'kg'`.
- `water_display_unit === 'oz'` → `'oz'`; `'liter'` (só no tipo do app móvel) → ver P2; outro/ausente/falha → `'ml'`.
- Dia antigo no cache sem `units` → kg/ml (o padrão de hoje; nada quebra sem sync).

Por que no `Day` e não no `catalog`: o `GET /api/user-preferences` já está no `fetchDay`; colocar no catálogo exigiria outro pedido no `fetchCatalog`. O custo é ter a unidade repetida por dia em cache (2 strings curtas × ≤15 dias). As telas leem a unidade do dia selecionado (ou do `loadDay` que já carregam).

### 2.5 Constantes
- **libra**: 1 lb = **0,45359237 kg** exatos (definição internacional de 1959; é a mesma constante `LBS_TO_KG` de `SparkyFitnessFrontend/src/utils/unitConversions.ts`). kg→lb é feito por **divisão** por esta constante, não pelo `KG_TO_LBS = 2.20462262` arredondado do web.
- **onça fluida US**: **29,5735 ml** (o valor exato é 29,5735295625 ml). Usamos 29,5735 porque é o que o SparkyFitness usa (`convertMlToSelectedUnit` em `SparkyFitnessFrontend/src/utils/nutritionCalculations.ts`) e o que este app já usa em `calcVolumeMl` (`app-side/api.js:18`): o mesmo total mostra o mesmo número no relógio e no web. A diferença para o exato é < 0,0001%.
- Água em oz com **1 casa** (`num`): um copo de 250 ml = 8,5 oz, inteiro perderia sentido. ml continua inteiro, como hoje.
- Água não tem entrada digitada, logo não há deslize: o total em ml só muda por `volume_ml` do recipiente.

## 3. Encaixe no i18n já mesclado
- Rótulos de unidade viram chaves nos `.po` (`page/i18n/pt-BR.po`, `page/i18n/en-US.po`): `unit.kg`, `unit.lb`, `unit.ml`, `unit.oz`. Nenhum texto fixo `' kg'`/`' ml'` sobra nas telas. (A varredura `test/i18n.test.mjs:174-197` não pega "kg"/"ml", que têm menos de 3 letras; a regra é de projeto, e o teste do passo 3 garante.)
  - pt-BR: `kg`, `lb`, `ml`, `oz` (no Brasil a abreviação usual de onça fluida também é "oz"; "fl oz" fica como alternativa se o dono preferir, P6).
  - en-US: `kg`, `lb`, `ml`, `oz` (o web do SparkyFitness escreve `lbs` e `oz`; ver P6).
- Número: `num(n, t)` (`utils/i18n.js`) dá 1 casa e o separador do idioma (`fmt.decimal`). Texto composto com `fmt`, ex. nova chave `fmt.of` = `{v}/{goal} {unit}` se a montagem com template ficar fora do i18n; o implementador escolhe o menor caminho que passe na varredura.
- `legacy/lib/strings.js` é **gerado** dos `.po` (`scripts/legacy-i18n.js`, `scripts/build.js:154`): as chaves novas chegam ao legacy sem trabalho extra (regerar com `node scripts/legacy-i18n.js --write`).
- `setting/i18n/*.po` só muda se P1 = seletor no celular.

### Legacy (API 1.0)
Faz sentido: o legacy **tem** peso (`legacy/page/list.js:35-98`, `legacy/page/index.js:174`, `legacy/utils/queue.js:47`) e água (`legacy/page/index.js:142-153`, `legacy/page/list.js:14`). Não tem glicemia nem distância exibida. Diferença: o `fetchToday` do legacy (`legacy/app-side/api.js:70-83`) **não** busca `/api/user-preferences`; entra um `opt(call('GET', '/api/user-preferences'), null)` a mais (falha → kg/ml). O legacy só sincroniza pelo celular (sem Wi‑Fi direto), então só esse arquivo muda no lado de rede.

## 4. Passos (pequenos, em ordem; teste antes do código em cada um)

| # | O quê | Arquivos | Teste que cobre (escrito antes) |
|---|---|---|---|
| 0 | Esperar as respostas do §9; conferir no código do servidor a precisão da coluna de peso do check-in (§2.3) e anotar no handoff | `docs/handoff/unit-conversion.md` | — |
| 1 | Módulo puro de unidades + cópia no legacy | `utils/units.js`, `legacy/utils/units.js` | `test/units.test.mjs` (novo): tabelas do §6.1–6.3; cópia idêntica (como `test/i18n.test.mjs:236`) |
| 2 | Preferência no `Day`: `units` normalizado no celular, no Wi‑Fi e no legacy | `app-side/api.js` (`fetchDay`), `utils/direct-sync.js` (`fetchDay`), `legacy/app-side/api.js` (`fetchToday` + GET), `CONTRACT.md` (`Day.units`) | `test/side.test.mjs`/`test/api.test.mjs`, `test/direct-sync.test.mjs`, `test/legacy.test.mjs`: `lbs`/`oz` → `lb`/`oz`; ausente, desconhecido, GET com erro → `kg`/`ml`; celular e Wi‑Fi devolvem o mesmo `units` para a mesma resposta |
| 3 | Rótulos nos `.po` | `page/i18n/pt-BR.po`, `page/i18n/en-US.po`, `legacy/lib/strings.js` (gerado) | `test/i18n.test.mjs`: chaves `unit.*` existem nos dois idiomas; `strings.js` gerado bate com os `.po` (teste existente) |
| 4 | Exibição da água | `page/index.js:80,87`, `page/list.js:29`, `secondary-widget/index.js:76`, `legacy/page/index.js:142,152`, `legacy/page/list.js:14` | `test/pages.test.mjs`, `test/widget.test.mjs`, `test/legacy.test.mjs`: com `units.water = 'oz'` o texto é `50,7/67,6 oz` (pt-BR); sem `units` continua `1500/2000 ml`; nenhum `' ml'` literal sobra nas telas (grep no teste) |
| 5 | Exibição do peso | `page/index.js:115`, `page/list.js:42`, `legacy/page/index.js:174`, `legacy/page/list.js:84` | mesmos arquivos de teste: 70 kg com `lb` → `154,3 lb`; sem `units` → `70 kg` |
| 6 | Editor de peso na unidade exibida + regra anti-deslize + `addWeight` em 0,01 kg | `page/list.js:15-55`, `legacy/page/list.js:35-98`, `utils/queue.js:70-77`, `legacy/utils/queue.js:47-54` | `test/pages.test.mjs`, `test/legacy.test.mjs`, `test/queue.test.mjs`: §6.4 |
| 7 | (cancelado: P3 = manter como cadastrado) Rótulo do recipiente | `page/list.js:31`, `legacy/page/list.js:54` | idem: `+ Copo 8,5 oz` a partir de `volume_ml = 250` |
| 8 | Documentação e verificação | `CONTRACT.md`, `README.md` (uma linha), `docs/plans/README.md` (status) | `npm test`; `node scripts/build.js --api all --verify` |

Seletor no celular (se P1 pedir) entra como passo 2b: `setting/index.js` + `setting/i18n/*.po` + `config.units` em `app-side/index.js:10-20` (`readConfig`), com o mesmo padrão de `snoozeMinutes` (função `clamp*` + teste).

## 5. Custo no relógio
- `utils/units.js`: ~20 linhas puras, sem storage nem IPC. Nada novo em `build()` além de trocar a montagem de 4–6 textos; nenhum loop de storage.
- `Day.units`: ~40 bytes por dia em cache (≤15 dias).
- Rede: modern **0** pedido novo; legacy +1 `GET` por sync, opcional (`opt`), feito no celular.

## 6. Testes

### 6.1 Peso, ida e volta (tabela)
| kg guardado | exibido kg | exibido lb |
|---|---|---|
| 70 | `70` | `154,3` |
| 0,1 | `0,1` | `0,2` |
| 45,36 | `45,4` | `100` |
| 100 | `100` | `220,5` |
| 300 | `300` | `661,4` |

- lb → kg: `fromDisplayWeight(154.3, 'lb') === 69.99`; `fromDisplayWeight(100, 'lb') === 45.36`.
- **Varredura exaustiva**: para todo `x` de 20,0 a 700,0 lb, passo 0,1: `toDisplayWeight(fromDisplayWeight(x, 'lb'), 'lb') === x` (prova que 0,01 kg basta e que nada desliza). Mesma varredura em kg de 10,0 a 320,0.
- Contraprova documentada no teste: com arredondamento de 0,1 kg o mesmo laço falha (ex.: 154,4 lb volta 154,3), o que justifica a mudança no `addWeight`. Conferido no planejamento com `node`: de 20,0 a 700,0 lb, 0 falhas com 0,01 kg e 3716 de 6801 com 0,1 kg.

### 6.2 Água
| ml | exibido ml | exibido oz |
|---|---|---|
| 0 | `0` | `0` |
| 250 | `250` | `8,5` |
| 1500 | `1500` | `50,7` |
| 2000 | `2000` | `67,6` |
| 30 | `30` | `1` |

Separador: `en-US` → `50.7`; `pt-BR` → `50,7` (via `fmt.decimal`).

### 6.3 Normalização da preferência
`normUnits` com `{ default_weight_unit: 'lbs', water_display_unit: 'oz' }`, `'kg'/'ml'`, `null`, `{}`, valores desconhecidos (`'stone'`, `'cup'`), `'st_lbs'` e `'liter'` (resultado conforme P2).

### 6.4 Editor de peso (regra anti-deslize)
- Modo lb, peso guardado 70 kg, Salvar sem ajuste → fila `weight_kg: 70` (não 69,99).
- Modo lb, +0,1 e −0,1 → fila `weight_kg: 70`.
- Modo lb, +0,1 → cabeçalho `154,4 lb`; Salvar → fila `weight_kg: 70.03`; cache do dia exibe `154,4 lb`.
- Modo lb, passo `+ 1` soma 1 lb (não 1 kg); rótulos dos botões continuam `− 1`, `− 0,1`, `+ 0,1`, `+ 1`.
- Sem peso e sem ajuste: Salvar continua bloqueado (regra atual); o primeiro ajuste parte de 154,3 lb.
- Modo kg: comportamento atual inalterado (testes existentes verdes).

### 6.5 Testes que continuam/ampliam
- Varredura contra texto fixo do i18n (`test/i18n.test.mjs:188`) continua verde, incluindo `utils/units.js` e `legacy/utils/units.js` (já dentro de `SCAN_DIRS`).
- `test/device-runtime.test.mjs`: não há página nova; as entradas existentes (`page/index`, `page/list` com `key: 'water'`, `secondary-widget/index`) ganham um caso com `Day.units = { weight: 'lb', water: 'oz' }`, e entra `page/list` com `key: 'weight'`, para provar que o bundle de `utils/units.js` roda no runtime do relógio (sem `export` na entrada, `test/device-runtime.test.mjs:70-73`).
- Cobertura ≥90% linhas / ≥80% branches por arquivo, inclusive `utils/units.js`.

## 7. Só no relógio / celular
- Largura real de `50,7/67,6 oz` e `154,3 lb` nas caixas atuais (`page/index.js:80` w 240; `secondary-widget/index.js:76` w 314; cartão do dashboard; legacy) no Balance (480) e num relógio API 1.0.
- O GET de `/api/user-preferences` com a API key do usuário devolve `default_weight_unit`/`water_display_unit` (o middleware aceita API key: verificado no código; a permissão exata da rota: **NÃO verificado**).
- Mudar a unidade no SparkyFitness web e conferir que o relógio troca depois do próximo sync (celular e Wi‑Fi).
- Salvar peso em lb no relógio e conferir no web o kg gravado (precisão do servidor, §2.3).
- Legacy (API 1.0): a mesma conferência pelo celular.

## 8. Riscos
- **Largura**: `oz` com 1 casa e números de 3 dígitos + `/` podem passar de 240 px no dashboard; mitigação: medir na captura; se não couber, mostrar só o total (`50,7 oz`) ou usar `text_size` menor nessa linha (decisão na validação, sem mudar o contrato).
- **Passo de 0,1 lb**: são 2,2× mais toques que 0,1 kg para a mesma mudança de peso; os passos de 1 lb ajudam. Coroa não é usada no editor de peso (são botões), então não há trava nova de coroa.
- **Dado desalinhado**: preferência mudada no servidor e dia antigo em cache mostram a unidade antiga até o próximo sync daquele dia (aceito; o mesmo acontece com a glicemia).
- **`st_lbs`/`liter`**: o app móvel do SparkyFitness conhece valores que o enum do servidor não tem; sem regra, viram kg/ml (P2).
- **Precisão do servidor** (§2.3, NÃO verificada).
- Memória: desprezível (§5).

## 9. Perguntas para o dono

### Decisões do dono (valem sobre as recomendações abaixo)
- P1: a unidade vem da preferência do usuário no servidor (`default_weight_unit` kg/lbs e `water_display_unit` ml/oz, de `GET /api/user-preferences`, já buscada no `fetchDay`); sem seletor novo e sem usar a unidade do relógio.
- P2: `st_lbs` (stone + libras) mostra em lb; `liter` mostra em ml (sem editor de stone/litro).
- P3: o rótulo do recipiente de água fica como cadastrado (nome + volume + unidade do servidor); só o total e a meta do dia convertem. O passo 7 não existe.
- P4 (distância), P5 (kJ/glicemia), P7 (altura/medidas): fora do escopo.
- P6: rótulos `lb` e `oz` no pt-BR; no en-US `lbs` e `fl oz`. A largura de "fl oz" não foi medida (só no relógio).

### Perguntas originais

**P1. De onde vem a unidade?**
(a) da preferência do usuário no servidor SparkyFitness (`default_weight_unit` e `water_display_unit`, a mesma do web/celular);
(b) da unidade do relógio (`@zos/settings`; só peso, o Zepp OS não tem unidade de volume, então a água ficaria em ml);
(c) de um seletor novo nas configurações do app Zepp no celular.
**Recomendação: (a).** Já é buscada no sync, segue o que o usuário escolheu no SparkyFitness, cobre peso e água e funciona no legacy; é o mesmo caminho da glicemia.

**P2. Valores que só o app móvel do SparkyFitness conhece:** `st_lbs` (stone + libras) e `liter` (litros).
(a) `st_lbs` → mostrar em **lb**; `liter` → mostrar em **ml**;
(b) implementar stone e litro também.
**Recomendação: (a).** O enum do servidor só aceita `kg`/`lbs` e `ml`/`oz`; stone exigiria outro editor (st + lb) no relógio.

**P3. Rótulo do recipiente de água** (ex.: "Copo 250ml" cadastrado em ml, com o usuário em oz):
(a) manter como cadastrado (nome + volume + unidade do servidor);
(b) converter para a unidade escolhida ("Copo 8,5 oz").
**Recomendação: (a).** É o texto que o próprio usuário cadastrou; só o total e a meta convertem. (O web do SparkyFitness parece converter o rótulo em `waterContainerLabels.ts`: NÃO verificado em detalhe.)

**P4. Distância (km/mi) entra?** O app só envia a distância ao servidor, não mostra.
(a) não entra; (b) entra quando houver uma tela que mostre distância.
**Recomendação: (a).** Não há nada exibido para converter.

**P5. Energia (kcal/kJ) e glicemia entram nesta branch?**
(a) não: glicemia já segue o servidor; kJ fica no candidato próprio do `docs/plans/README.md`;
(b) sim, kJ entra aqui também.
**Recomendação: (a).** Uma feature por branch; kJ mexe em calorias, cartão, widget e arco, outro escopo.

**P6. Rótulos:**
(a) `lb` e `oz` nos dois idiomas;
(b) `lbs` e `fl oz` (como o web em inglês) no en-US, `lb`/`oz` no pt-BR.
**Recomendação: (a).** É mais curto (cabe melhor no relógio) e `lb` é o símbolo padrão; fica fácil mudar depois porque está nos `.po`.

**P7. Altura/medidas (cm/in)?** O app não mostra nem registra medidas além do peso.
**Recomendação:** fora do escopo (nada a converter).

## 10. Fontes externas
- Zepp OS `getWeightUnit` (API 2.0, constantes kg/jin/libra/stone): https://docs.zepp.com/docs/reference/device-app-api/newAPI/settings/getWeightUnit/
- Zepp OS `getDistanceUnit` (API 2.0, métrico/imperial): https://docs.zepp.com/docs/reference/device-app-api/newAPI/settings/getDistanceUnit/
- Zepp OS 1.0 `hmSetting.getWeightUnit` (0 kg, 1 jin, 2 libra, 3 stone, **parcialmente verificado**): https://docs.zepp.com/docs/1.0/reference/device-app-api/hmSetting/getWeightUnit/
- Zepp OS `settingsStorage` (só dados do próprio app; nenhuma unidade do sistema no celular): https://docs.huami.com/docs/reference/app-settings-api/settings-storage/
- SparkyFitness (repo `CodeWithCJ/SparkyFitness`): enums em `SparkyFitnessServer/ai/tools/schemas/profile.ts`; rota em `SparkyFitnessServer/routes/preferenceRoutes.ts`; colunas em `shared/src/schemas/database/UserPreferences.zod.ts`; constantes em `SparkyFitnessFrontend/src/utils/unitConversions.ts` e `SparkyFitnessFrontend/src/utils/nutritionCalculations.ts`; tipos do app móvel em `SparkyFitnessMobile/src/types/preferences.ts`.

**NÃO verificado:** valores numéricos das constantes de `@zos/settings` na API 2.0; existência de outra API de volume no Zepp OS; unidade do `@zos/user` `getProfile`; precisão com que o servidor guarda o peso; permissão exata da rota de preferências para API key só de leitura; padrão de `default_weight_unit`/`water_display_unit` num usuário novo.
