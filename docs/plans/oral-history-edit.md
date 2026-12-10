# Plano — Cuidado bucal: abrir, excluir e ajustar um registro do histórico

- **Branch**: `feat/oral-history-edit` (base: `main` @ `ad7c583`)
- **Status**: implementado (validação no relógio pendente)
- **Origem**: pedido do usuário — "quando abrir o histórico de escovação, deve poder clicar no
  registro e abrir as informações do registro, deve ter a opção de excluir o registro diretamente
  pelo relógio e ajustar o tempo gasto, podendo usar a coroa para aumentar o tempo gasto, deve usar
  o mesmo modo de preencher o campo de tempo que é usado para o timer nativo do relógio de
  contagem regressiva". Complemento do usuário: na mesma tela do registro, adicionar ou remover
  complementos (fio dental, enxaguante, língua) ligados à mesma escovação, no mesmo horário.

## Decisões

| # | Decisão | Origem |
|---|---|---|
| 1 | Excluir vale no relógio **e** no servidor (`DELETE`), pela fila | usuário |
| 2 | Antes de excluir, tela "Excluir?" com **Sim**/**Não** | usuário |
| 3 | Coroa: **1 s por clique**, limite `1..3600` s, uma ação por evento com trava, `offDigitalCrown` no `onDestroy` | usuário |
| 4 | Edita a **duração**, **exclui** e **adiciona/remove complementos** da mesma escovação, no mesmo horário | usuário |
| 5 | Dias passados também são editáveis (a ação vai pelo `id`) | **provisória — reconfirmar** |
| 6 | Sessão vinda de outra fonte (`provider` fora de `manual`/`timer`, ex.: Apple Health) só pode ser **excluída** (sem ajustar duração), como no site | **provisória — reconfirmar** |
| 7 | Se o `WIDGET_PICKER` se mostrar diferente do timer nativo, **mantém** o seletor de min/s | **provisória — reconfirmar** |
| 8 | Excluir uma escovação **não** exclui os complementos ligados: eles ficam e aparecem **soltos** no histórico; a confirmação diz só "Excluir escovação?" | usuário |
| 9 | Desligar um complemento na tela do registro **pede confirmação** (a mesma tela Sim/Não, com a mensagem do complemento); ligar continua direto | usuário |
| 10 | **Nunca** mais de uma sessão do mesmo registro no servidor: ligar/desligar/religar complemento, excluir e recriar, editar várias vezes, sync que falhou no meio e troca de rota celular↔Wi-Fi (ver "Sem duplicar no servidor") | **exigência do usuário** |

## Problema

A tela `history` de `page/oral-care.js` só lista as sessões do dia (`TEXT`, sem toque). Não dá
para ver um registro, apagar um registro errado, corrigir a duração nem acertar os complementos.

Obstáculos no código de hoje:

1. **Sessão local sem identificador.** `addOral`/`addOralExtra` (`utils/queue.js`) gravam
   `{ type, at: 'HH:mm', duration }`; `applyPending` reconstrói a mesma forma. `at` em minuto não
   é único.
2. **Sessão do servidor sem `id` no relógio.** `fetchDay` (`app-side/api.js` l.163–172 e
   `utils/direct-sync.js` l.170–179) descarta `id`, `end_time` e `provider` do `day-summary`.
3. **Complemento sem ligação com a escovação.** `stop()` grava a escovação com um `new Date()` e
   `save()` grava os complementos com **outro** `new Date()`: nada os liga.

## API do servidor (VERIFICADO no repositório `CodeWithCJ/SparkyFitness`, branch `main`)

Fontes lidas: `SparkyFitnessServer/routes/v2/oralCareRoutes.ts`,
`shared/src/schemas/api/OralCare.api.zod.ts`, `shared/src/utils/oralCare.ts`,
`SparkyFitnessServer/services/oralCareService.ts`, `SparkyFitnessServer/models/oralCareRepository.ts`,
`SparkyFitnessMobile/src/services/api/oralCareApi.ts` (rotas de `0167ae2`, PR #3474, a mesma versão
que o app já usa).

| Rota | Corpo | Respostas |
|---|---|---|
| `PUT /api/v2/oral-care/entries/:id` | campos opcionais; **os enviados substituem** os guardados. `duration_seconds`: inteiro positivo `≤ 3600` ou `null` | 200 sessão · 400 corpo/id inválido · 404 não encontrada |
| `DELETE /api/v2/oral-care/entries/:id` | — | 200 `{ success: true }` · 400 id inválido · 404 não encontrada |
| `GET /api/v2/oral-care/day-summary?date=` | — | `sessions[]`: **`id`**, `care_type`, `start_time`, `end_time` (ISO, `toIso`), `duration_seconds`, `provider`, `covered_by_sync`, ... |

- **Complemento é uma sessão como outra qualquer** (linha própria em `oral_care_sessions`, com
  `care_type` `flossing`/`mouthwash`/`tongue_cleaning`): o mesmo `DELETE /entries/:id` apaga
  complemento. Não há vínculo escovação↔complemento no servidor; o vínculo deste plano é só o
  **mesmo instante** (`end_time`).
- O servidor **não** impede duas sessões com o mesmo `end_time` (o único `ON CONFLICT` é
  `(user_id, provider, external_id)` e o `POST` grava `external_id: null`). Também não há chave de
  idempotência no `POST`.
- `ORAL_CARE_SPARKY_PROVIDERS = ['manual', 'timer']`; qualquer outro `provider` veio de loja de
  saúde. O servidor aceita `PUT` nelas; quem bloqueia é o site (decisão 6 copia o site).
- NÃO VERIFICADO: `PUT`/`DELETE` em nome de outro usuário (`onBehalfOf`; o app não usa).
- **Sem idempotência no `POST /entries` (VERIFICADO):** nenhuma rota lê cabeçalho de
  idempotência (`oralCareRoutes.ts`); `createOralCareSessionBodySchema` não tem `external_id` nem
  id de cliente (o zod descarta campo desconhecido); o índice único
  `idx_oral_care_sessions_user_external` (migração `20261108120000_create_oral_care_sessions.sql`)
  vale só `WHERE external_id IS NOT NULL`, e o `POST` grava `external_id: null`. Não há dedupe por
  `(care_type, end_time)`. Reenviar o mesmo `POST` cria outra linha.
- O único caminho com dedupe é `POST /api/health-data` (`toothbrushingHandler` em
  `services/healthDataHandlers.ts`, upsert por `source_id`), mas ele só grava `brushing`, usa o
  `source` como `provider` (a sessão vira "de outra fonte": não editável no site e contada como
  `covered_by_sync`) e não aceita complemento. **Descartado.**

## Contrato de dados

### Sessão no cache do dia (`days[date].oral.sessions[]`)

```
{ type, at, duration, ts, id?, ext? }
```

- `ts`: instante ISO da sessão. Local: o `completed_at` do item `oral` da fila. Servidor:
  `end_time || start_time`. É a chave do **grupo** (escovação + complementos) e, para sessão
  ainda na fila, a ligação com o item.
- `id`: id do servidor (string), vindo do `day-summary`.
- `ext: true`: `provider` fora de `manual`/`timer` (só excluir; decisão 6).

Comparação de instantes sempre por `Date.parse(a) === Date.parse(b)` (o servidor pode devolver o
ISO formatado diferente do enviado; o instante é o mesmo — formato exato NÃO VERIFICADO, por isso
não se compara texto).

### Grupo (escovação + complementos)

Nota: o merge do #44 renomeou a tela de descarte para `discard`/`renderDiscard` e `commit()` usa `pending.at` nos complementos.

- Um complemento pertence à escovação do **mesmo dia** com o **mesmo instante** (`ts`).
- Gravação nova: `stop()` guarda o `completed_at` da escovação em `this.pending.at` e `save()`
  usa esse mesmo valor em `addOralExtra` (hoje usa outro `new Date()`). Duas linhas mudam; sem
  isso nenhum complemento gravado no fluxo normal se agruparia.
- Adicionar complemento num registro: `addOralExtra(kind, escovação.ts, date)`.
- Remover complemento: a mesma exclusão de sessão (abaixo), aplicada à sessão do complemento.
- Complementos antigos (instante diferente) e complementos sem escovação aparecem soltos, como hoje.
- **Adoção só pela escovação única do instante.** `oralGroups` liga um complemento a uma escovação
  só quando existe **exatamente uma** escovação do dia com aquele instante (comparado em ms).
  Nenhuma, ou mais de uma (caso raro de sessões de outra fonte coincidindo), deixa o complemento
  solto. O grupo é calculado a cada `render` a partir das sessões; não há campo "pai" guardado.
- **Depois de excluir a escovação (decisão 8)** só a sessão da escovação sai do cache, da fila ou
  do servidor; os complementos ficam intactos (mesmo `ts`, mesmo `id`/item na fila). Como o
  instante da escovação excluída só pertencia a ela (cada `stop()` gera um `new Date()` próprio e só
  complementos reutilizam esse instante), nenhuma outra escovação tem esse `ts` e nenhuma o adota:
  o complemento vira linha própria no histórico, com detalhes só de **Excluir**. Outra escovação no
  mesmo minuto não conta: o instante é comparado em ms, não `at` (`HH:mm`).

### Onde cada ação vai

| Sessão | Excluir | Ajustar duração |
|---|---|---|
| item `oral` ainda na fila (mesmo `kind` e mesmo instante que `ts`) | `remove([item.id])` — nada vai ao servidor | muda `data.duration_seconds` do item |
| com `id` (servidor) | `push('oral_delete', { id, kind, ts, duration })` | `push('oral_edit', { id, duration_seconds })` |
| sem `id` e sem item na fila (cache antigo) | sem ação ("Sincronize para editar") | idem |

O item da fila é achado por `type === 'oral'`, `data.kind === sessão.type` e instante igual: escovação
e complementos do grupo têm o mesmo instante, então o `kind` desfaz o empate. O grupo nunca tem
dois complementos do mesmo tipo (a tela só liga/desliga).

Cache otimista em todas as ações: excluir tira a sessão; se for escovação, `count -= 1` e `last_at`
= `at` da última escovação restante (ou `null`). Ajustar troca `duration`. Adicionar complemento
entra pelo `addOralExtra` existente.

### Itens novos da fila (`CONTRACT.md` → QueueItem)

| type | data | envio |
|---|---|---|
| `oral_edit` | `{ id, duration_seconds }` | `PUT /api/v2/oral-care/entries/:id` `{ duration_seconds }` (preso em `1..3600`) |
| `oral_delete` | `{ id, kind, ts, duration }` | `DELETE /api/v2/oral-care/entries/:id` (`kind`/`ts`/`duration` só servem para desfazer na fila; não vão ao servidor) |

- **404 em `oral_edit`/`oral_delete` conta como confirmado** (`synced`): o registro já não existe
  (apagado no app/web ou num envio anterior); sem isso o item travaria a fila para sempre. Para
  isso o `call` de `app-side/api.js` e o de `utils/direct-sync.js` põem `status` no `Error` HTTP
  (`Object.assign(new Error(...), { status: res.status })`). Os outros erros seguem a regra
  atual (param a fila, não trocam de rota).
- Idempotência: `PUT` é idempotente; `DELETE` repetido vira 404 → confirmado. Um `oral_edit` novo
  para o mesmo `id` **substitui** o pendente; `oral_delete` tira da fila os `oral_edit` do mesmo `id`.
- `applyPending` reaplica sobre o dia baixado: `oral_edit` (acha por `id`, troca `duration`),
  `oral_delete` (tira por `id`, ajusta `count`/`last_at`) e, no `case 'oral'`, grava
  `ts: data.completed_at` na sessão reaplicada.

### Sem duplicar no servidor (decisão 10)

**Identidade de um registro:** `(date, kind, instante de ts em ms)`; quando a sessão já está no
servidor, o `id` também. A fila guarda **no máximo um item por identidade** — o efeito líquido —, e
todas as ações passam por `utils/queue.js` (a página não chama `push` para `oral*` direto).

**1. Reconciliação na fila** (funções do passo 1; `setOralExtra(date, brushing, kind, on)` faz
ligar/desligar):

| Estado na fila / servidor | Ação | Resultado na fila |
|---|---|---|
| nada | ligar complemento | um item `oral` (`kind`, `completed_at = brushing.ts`) |
| item `oral` pendente da mesma identidade | ligar de novo | nada muda (não empilha) |
| item `oral` pendente | desligar | `remove([item.id])` — nada vai ao servidor |
| sessão no servidor (`id`), nada na fila | desligar | um `oral_delete { id, kind, ts, duration }` |
| `oral_delete` pendente da mesma identidade | religar | **tira o `oral_delete`** e devolve a sessão (com `id`) ao cache: estado final = servidor, nada a enviar |
| `oral_delete` pendente do mesmo `id` | desligar de novo | nada muda |
| `oral_edit` pendente do mesmo `id` | ajustar de novo | substitui o `oral_edit` (um só, último valor) |
| `oral_edit` pendente do mesmo `id` | excluir | tira o `oral_edit` e põe um `oral_delete` |
| item `oral` pendente | ajustar | muda `data.duration_seconds` do próprio item |

Religar depois de desligar um complemento que já está no servidor **não** vira `DELETE` + `POST`:
o estado final é igual ao do servidor, então a fila só desfaz o `oral_delete`. Assim não há par
`DELETE`/`POST` cuja ordem importe. A escovação excluída não tem "religar" na UI (decisão 8); uma
escovação nova é outra identidade (outro instante).

**2. Reenvio seguro do `POST`** (o servidor não tem idempotência, ver acima). Um `POST` pode ter
gravado e a resposta se perdido (timeout do celular — ZML código 4 —, prazo de 15 s do Wi-Fi,
Bluetooth caído, `fetch` rejeitado depois de enviar). O item fica na fila e o próximo sync o
repetiria. Defesa mínima, no envio de **todo** item `oral` (o relógio não sabe distinguir com
certeza se a tentativa anterior chegou):

1. Antes do `POST`, `GET /api/v2/oral-care/day-summary?date=<e.date>` (uma vez por data por sync,
   guardado num `Map` local do sync).
2. Se existe sessão com `care_type === kind` e `Date.parse(end_time) === Date.parse(completed_at)`,
   o item conta como enviado (`synced`) **sem** `POST`.
3. Se o `GET` falhar, o item **não** é enviado e o sync para como num erro de envio (a regra de
   rota não muda). Preferir parar a arriscar uma duplicata.
4. A regra de comparação fica numa função pura compartilhada, `utils/oral-dedupe.js`
   (`alreadyOnServer(summary, entry)`), importada pelo `app-side/api.js` e pelo
   `utils/direct-sync.js` — o mesmo padrão de `utils/oral-goal.js`, que o `app-side` já importa.

Custo: um `GET` a mais por data que tenha item `oral` na fila; sem item `oral`, nada muda.
`PUT` e `DELETE` são idempotentes (404 = confirmado), então não precisam da conferência.

NÃO VERIFICADO: que o servidor devolve em `end_time` o mesmo instante em ms recebido (Postgres
`timestamptz` guarda µs e `toIso` formata; o envio é ISO com ms). Se o instante não bater, a
conferência não acha a sessão e o `POST` repete — o teste no relógio (passo 7 do handoff) confere
isso de propósito.

**3. As duas rotas iguais e a troca de rota.** BLE (`app-side`) e Wi-Fi (`direct-sync`) usam a
mesma conferência e a mesma reconciliação (a fila é do relógio). Na troca de rota o relógio já tira
da fila o que a primeira confirmou (`synced`); o que a primeira mandou sem confirmar é achado pela
conferência do passo 2 na segunda rota. Isso fecha, para `oral`, o risco de "possível duplicata de
1 registro" que o `CONTRACT.md` aceita na troca de rota.

### Day (`CONTRACT.md`)

```
oral: { count, last_at, sessions: [{ type, at, duration, ts, id?, ext? }] } | null
```

`fetchDay` (BLE e Wi-Fi) copia `id`, `ts` (`end_time || start_time`) e `ext` de cada sessão.

## Regra (UI)

Telas novas na mesma máquina de estados de `page/oral-care.js` (`this.screen`):

1. **`history`**: uma linha por **grupo** (escovação com seus complementos) e uma por complemento
   solto, nas 5 últimas linhas do dia (como hoje). A linha da escovação mostra
   `Escovação · HH:mm · m:ss` e, se houver complementos, `+N`. A linha é tocável (`CLICK_UP` nos
   dois `TEXT`, como o timer já faz com `TEXT`) e abre `detail` com a referência à sessão na lista
   completa, não no recorte.
2. **`detail`** (escovação): tipo, hora, duração; três botões liga/desliga dos complementos (o
   mesmo visual de `renderExtras`, ✓ quando presente); **Ajustar tempo** (oculto com `ext`) e
   **Excluir**. Ligar um complemento grava na hora (`addOralExtra` com o `ts` da escovação);
   desligar abre `confirm` (decisão 9). Complemento solto: tipo, hora e **Excluir**.
3. **`confirm`**: pergunta com **Sim**/**Não**; o texto depende do alvo — escovação: "Excluir
   escovação?" (`oral.confirmBrushing`; os complementos ficam, decisão 8); complemento desligado no
   registro ou solto: "Excluir {complemento}?" (`oral.confirmExtra`, com o nome do tipo). Sim apaga
   só aquela sessão: escovação volta ao `history`; complemento desligado volta ao `detail` da
   escovação; complemento solto volta ao `history`; sempre com `showToast`. Não volta à tela de
   origem sem mexer em nada.
4. **`adjust`**: duração em fonte grande (o `TEXT` 72 px do timer, centro 148, acima de Escolher/Salvar), **Escolher**
   (abre `picker`) e **Salvar**. A **coroa** soma/subtrai **1 s** por evento, presa em `1..3600`.
5. **`picker`**: `hmUI.widget.WIDGET_PICKER` com 2 colunas — minutos `0..60` e segundos `0..59`,
   `support_loop: true`, `init_val_index` = valor atual, `unit` "min"/"s" (i18n). `picker_cb`
   guarda a coluna mudada; **OK** volta ao `adjust` com `min*60+s` preso em `1..3600`.
6. Deslize à direita (`return true`): `detail` → `history`, `confirm` → `detail`, `adjust` →
   `detail` sem salvar, `picker` → `adjust` sem aplicar. `history` → `menu` como hoje.

Sem registro identificável o `detail` mostra só as informações e "Sincronize para editar".

### "Mesmo modo de preencher o tempo do timer nativo de contagem regressiva"

Consultado: <https://docs.zepp.com/docs/reference/device-app-api/newAPI/ui/widget/PICKER/> e
`node_modules/@zeppos/device-types/dist/index.d.ts` (`IHmUIWidgetType.WIDGET_PICKER`, l.9833;
`PICK_DATE`, l.9813).

- `WIDGET_PICKER` ("universal selector… text and number list selection"): **API_LEVEL 3.0**.
  Todos os perfis modern têm `minVersion` 3.0 (`build.config.js`): existe em 3.0/3.6/4.0 e no
  Amazfit Balance (480 redondo). Colunas roláveis por toque, até 5.
- É a **alternativa mais próxima** do seletor do Timer do sistema, mas a documentação não diz que é o
  mesmo componente: **NÃO VERIFICADO que seja idêntico** (aparência, se ocupa a tela toda, como se
  confirma — `done_icon` sem detalhe —, se a coroa rola a coluna). Decisão 7: mantém-se mesmo se
  diferir.
- `prop.UPDATE_DATA`/`prop.CUR_COLUMN` estão na doc mas **não** nas tipagens instaladas, e o harness
  `test/device-runtime.mjs` recusa nome fora delas: o plano não usa `setProperty` no picker; o valor
  inicial vai em `init_val_index`.
- `PICK_DATE` escolhe data/hora do dia, não duração: descartado.

A coroa só age em `adjust` (não em `picker`), para não disputar a rolagem com o picker caso o
firmware a use nele (NÃO VERIFICADO).

## Passos (cada um com critério verificável)

1. **`utils/queue.js`** (Sonnet) — `ts` nas sessões de `addOral`/`addOralExtra`/`applyPending`;
   novas `deleteOralSession(date, session)` e `setOralDuration(date, session, seconds)` com a
   tabela "Onde cada ação vai" (devolvem `false` sem identificação); `applyPending` com
   `oral_edit`/`oral_delete`; `oralGroups(sessions)` (escovação + complementos do mesmo instante,
   soltos à parte); `setOralExtra(date, brushing, kind, on)` e a tabela de reconciliação de
   "Sem duplicar no servidor" (no máximo um item por identidade).
   → verifica: testes de `queue` abaixo passam; os antigos só ganham o campo `ts`.
2. **`utils/oral-dedupe.js` + `app-side/api.js` + `utils/direct-sync.js`** (Sonnet) —
   `alreadyOnServer(summary, entry)` pura e compartilhada; conferência do `day-summary` antes de
   todo `POST` de `oral` (um `GET` por data por sync; falha no `GET` para o sync); `id`/`ts`/`ext`
   no mapeamento; `status` no erro HTTP; `oral_edit`/`oral_delete` (SENDERS no BLE, ramo
   `else if` no Wi-Fi) com 404 → confirmado.
   → verifica: BLE e Wi-Fi mandam o mesmo método/rota/corpo; 404 entra em `synced`, 500 não;
   sessão já presente no `day-summary` entra em `synced` sem `POST` nas duas rotas.
3. **`page/oral-care.js`** (Sonnet) — `stop()`/`save()` com o mesmo instante; histórico por grupo
   e tocável; telas `detail`/`confirm`/`adjust`/`picker`; `onDigitalCrown` registrado uma vez no
   `build()` (junto do gesto), agindo só em `adjust`, com trava (um passo por evento, liberada por
   `setTimeout` de 150 ms — calibrar no relógio); `offDigitalCrown` e limpeza da trava no
   `onDestroy`. Sem storage além do `loadDay` que o `render` já faz.
   → verifica: testes da página passam; `test/device-runtime.test.mjs` verde (sem `export` na
   entrada; `WIDGET_PICKER` existe nas tipagens).
4. **i18n** (Haiku) — chaves em `page/i18n/pt-BR.po` e `en-US.po` (ex.: `oral.adjust`,
   `oral.delete`, `oral.confirmBrushing`, `oral.confirmExtra`, `oral.yes`, `oral.no`, `oral.pick`, `oral.ok`,
   `oral.deleted`, `oral.syncToEdit`, `oral.min`, `oral.sec`).
   → verifica: `test/i18n.test.mjs` verde.
5. **`CONTRACT.md` + status no `docs/plans/README.md`** (Haiku).
   → verifica: QueueItem com `oral_edit`/`oral_delete`; Day com `ts`/`id?`/`ext?` e a regra do grupo;
   a conferência do `day-summary` antes do `POST` de `oral` descrita junto da regra de troca de rota.
6. `npm test` + `node scripts/build.js --api all --verify`; code review Opus; captura no relógio
   (orquestrador).

## Testes (nomes literais dos casos)

`test/queue.test.mjs`
- `oral: sessão local guarda ts igual ao completed_at do item da fila`
- `oral: oralGroups junta complementos do mesmo instante à escovação e deixa os outros soltos`
- `oral: oralGroups deixa solto o complemento quando nenhuma ou mais de uma escovação tem o instante`
- `oral: excluir escovação mantém os complementos, que ficam soltos e não são adotados por outra escovação do mesmo minuto`
- `oral: excluir sessão ainda na fila tira só o item do mesmo kind e ajusta count/last_at`
- `oral: excluir sessão do servidor enfileira oral_delete e descarta oral_edit pendente do mesmo id`
- `oral: ajustar sessão na fila muda duration_seconds do item; do servidor enfileira um único oral_edit`
- `oral: ajustar prende a duração em 1..3600`
- `oral: sessão sem id nem item na fila não é editável (devolve false e não mexe em nada)`
- `applyPending: oral_edit troca a duração e oral_delete tira a sessão pelo id`
- `oral: ligar→desligar complemento antes do sync não deixa item na fila`
- `oral: ligar duas vezes o mesmo complemento deixa um único item oral na fila`
- `oral: desligar→religar complemento do servidor desfaz o oral_delete e devolve a sessão com id ao cache`
- `oral: várias edições da mesma sessão deixam um único oral_edit com o último valor`
- `oral: excluir depois de editar deixa só o oral_delete`
- `oral: a fila nunca tem dois itens com a mesma identidade (date, kind, ts) ou o mesmo id`

`test/oral-dedupe.test.mjs`
- `alreadyOnServer: acha sessão de mesmo care_type e mesmo instante em ms, mesmo com ISO formatado diferente`
- `alreadyOnServer: outro tipo, outro instante ou day-summary vazio não contam`

`test/api.test.mjs` e `test/direct-sync.test.mjs`
- `oral: day-summary repassa id, ts e ext de cada sessão`
- `oral_edit/oral_delete: PUT e DELETE em /api/v2/oral-care/entries/:id com o mesmo corpo no BLE e no Wi-Fi`
- `oral_edit/oral_delete: 404 conta como confirmado; 500 para a fila`
- `oral: POST já gravado (resposta perdida) não é reenviado; o item entra em synced sem segundo POST`
- `oral: um GET de day-summary por data por sync, mesmo com vários itens oral`
- `oral: falha no GET de conferência para o sync sem POST`

`test/sync-route.test.mjs`
- `oral: celular manda o POST e cai antes de responder; a reserva Wi-Fi confere e não duplica`

`test/oral-care.test.mjs`
- `oral care: complementos da gravação usam o mesmo completed_at da escovação`
- `oral care: histórico mostra uma linha por escovação com +N complementos`
- `oral care: tocar no registro do histórico abre os detalhes da sessão certa`
- `oral care: ligar complemento no registro grava direto com o horário da escovação`
- `oral care: desligar complemento pede confirmação; Não mantém, Sim exclui e volta aos detalhes`
- `oral care: complemento solto abre detalhes só com Excluir`
- `oral care: sessão de outra fonte não mostra Ajustar tempo`
- `oral care: excluir escovação pede "Excluir escovação?"; Não volta, Sim apaga só a escovação e o complemento aparece solto no histórico`
- `oral care: coroa soma e subtrai 1 s, uma vez por evento, presa em 1..3600`
- `oral care: picker abre com min/s atuais e OK aplica min*60+s`
- `oral care: salvar ajuste grava a duração e volta aos detalhes`
- `oral care: deslize à direita volta uma tela em detalhes, confirmação, ajuste e picker sem salvar`
- `oral care: registro sem id nem fila mostra só informações`
- `oral care: telas novas dentro do círculo 480` (reusa `assertRound`)
- `oral care: onDestroy chama offDigitalCrown`

`test/device-runtime.test.mjs`: `page/oral-care` já está na lista; continua verde.

Cobertura por arquivo continua ≥90% linhas / ≥80% branches.

## Só pode ser validado no relógio

- `WIDGET_PICKER` no Balance (480 redondo) e no perfil 390 quadrado: se ocupa a tela, se o OK
  fica visível, se a coroa rola a coluna, quão parecido é com o Timer nativo.
- Deslize à direita com o `WIDGET_PICKER` aberto volta ao ajuste (se o picker for tela cheia e engolir o gesto, o usuário fica preso).
- `event_type` recebido no `picker_cb` (só o 2 grava) e se o OK do app fica visível e clicável sobre o picker (ou se há `done_icon` próprio que conflite).
- Calibração da trava da coroa (eventos por giro; 150 ms basta para 1 s por clique?).
- Toque nas linhas do histórico (40 px de altura bastam?).
- Excluir, ajustar e ligar/desligar complemento, sincronizar (BLE e Wi-Fi) e conferir no app/web.
- Ligar→desligar→religar um complemento (antes e depois de sincronizar), sincronizar duas vezes e
  desligar o Bluetooth no meio de um sync: o site mostra **uma** sessão por registro.
- `end_time` devolvido pelo servidor bate em ms com o `completed_at` enviado (condição da
  conferência; NÃO VERIFICADO no código).

## Critérios de sucesso

- Nenhuma sequência de ligar/desligar/religar, excluir, editar ou sync repetido gera mais de uma
  sessão do mesmo registro no servidor (testes de reconciliação e de conferência acima; captura no
  relógio).
- BLE e Wi-Fi mandam os mesmos pedidos e fazem a mesma conferência.
- `npm test` e `node scripts/build.js --api all --verify` verdes; cobertura ≥90%/≥80% por arquivo.

## Riscos aceitos

- Item `oral` em voo (sync em andamento) apagado/ajustado localmente: o `POST` já saiu e a sessão
  volta no próximo `day` com o valor antigo (não duplica: a conferência impede um segundo `POST`).
  Raro (o sync roda no dashboard).
- Grupo depende do servidor devolver `end_time` no mesmo instante enviado (o `POST` envia
  `end_time: completed_at`; `toIso` na leitura). Se não bater, o complemento aparece solto, sem
  perda de dado.
- O histórico continua com as 5 últimas linhas do dia (paginação fora do escopo).

## `legacy/` (API 1.0)

Não entra: `legacy/` não tem cuidado bucal (`legacy/page/` só tem `index.js`, `list.js` e
`fasting.js`; nenhum `oral` em `legacy/**/*.js`), e `WIDGET_PICKER` é API 3.0.
