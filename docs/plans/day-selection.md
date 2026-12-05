# Plano — Um dia por vez: catálogo + `days[date]`, `fetchDay`

- **Branch**: `feat/day-selection` (base: `main` @ `ba8102e`)
- **Status**: implementado nesta branch
- **Origem**: PR #5 (`claude/kind-clarke-w0w75j`), reaplicado sobre a `main` com todas as
  features já mescladas (glicemia, peso, escovação, severidade e adiamento)

## Problema

O relógio guarda um único cache `today` com tudo que o servidor devolve — água, doses de hoje
**e** amanhã, ciclo, jejum, glicemia, peso, escovação. Isso cria três problemas:

1. Não dá para ver outro dia: passado e futuro não existem no relógio, e um registro feito em
   outro dia cairia na data de hoje (`entry_date` do servidor é o dia do envio).
2. O cache mistura o que **muda a cada dia** (calorias, água, doses, humor, sintomas) com o que
   **quase nunca muda** (recipientes, remédios ativos, alimentos favoritos, sintomas do
   catálogo). Cada sync rebaixa ~15 recursos, vários deles de catálogo.
3. `doses` cobre hoje+amanhã no mesmo objeto: o painel mostra a próxima dose de amanhã como se
   fosse de hoje, e o dia selecionado não tem doses próprias.

## Regra

- **Catálogo** (`catalog`): recipientes, remédios ativos, tipos de refeição, alimentos,
  sintomas, níveis de fluxo, preferências de jejum e `sensorMode`. Só muda no sync.
- **Dia** (`days[date]`, no máximo 15): tudo que pertence a uma data. Doses são **só** as
  daquele dia. Humor e sintomas são os registrados naquele dia. `isLate` do ciclo só é
  verdadeiro em hoje.
- **Seleção**: `sel` guarda a data visível; ausente = hoje. `app.js` apaga `sel` a cada
  abertura, então o app sempre abre em hoje.
- O celular ganha `fetchDay(date)` e `fetchCatalog()`/`fetchAlarms()`: um dia por vez, o
  catálogo só no sync, e os alarmes sempre de hoje+amanhã, independente do dia na tela.
- Todo registro vai para o **dia selecionado**, não para hoje: `push(type, data, date)` grava
  `date` e `today` (data era hoje no toque). O celular só envia `taken_at`/`entry_time`/
  `logged_at` quando `today` é verdadeiro; nos outros dias manda meio-dia local, para o
  registro não escorregar de dia no fuso do servidor.
- Sem `days[hoje]` o painel pede sincronização; nunca mostra outro dia no lugar de hoje.

## Contrato de dados

Ver `CONTRACT.md` (reescrito nesta branch): `Catalog`, `Day`, `QueueItem` com `date`/`today`,
mensagens `sync` e `day`.

Campos que entram no `Day` vindos das features da `main`:

```
Day.glucose: { value, unit: 'mg/dL'|'mmol/L', at, trend } | null   // última leitura do dia
Day.weight:  { value, date, last } | null                          // valor do dia e último conhecido
Day.oral:    { count, last_at } | null                             // escovações do dia e HH:mm da última
```

`Day.symptoms` continua `[{ id, name }]`; a severidade (1–5) é enviada no item da fila e não é
exibida — o relógio mostra o catálogo de sintomas para registrar, como antes.

`Config` (servidor, API key, `sensorMode`, `snoozeMinutes`) continua no `app-side` e é
devolvido no sync e no método `config`; o adiamento usa `snoozeMinutes` como já fazia.

## Passos

1. `utils/queue.js`: trocar o cache único `today` por `catalog` + `days[date]` + `sel`.
   `loadDay/saveDay` com `MAX_DAYS = 15` (expulsão pelo `fetched_at` mais antigo, preservando
   hoje e o dia selecionado), `shiftDate`, `dayRelation`, `selectedDate/setSel`, `addWater`,
   `addWeight`, `addOral`, `markDone` e `applyPending` (reaplica a fila sobre o dia baixado,
   agora também peso e escovação).
2. `app-side/doses.js`: `dueDoses(meds, entries, day)` para **uma** data (a `main` calculava
   hoje+amanhã), mantendo o fallback `dose_amount ?? strength_value`.
3. `app-side/api.js`: `fetchCatalog()`, `fetchDay(date)`, `fetchAlarms()` (hoje+amanhã) e os
   `SENDERS` do dia (`today` decide `taken_at`/`entry_time`/`logged_at`). Glicemia, peso e
   escovação passam a ser lidos **para a data pedida**; o humor converte `1..5 ↔ 10..90`
   (`v * 20 - 10`), como no app Android.
4. `app-side/index.js`: métodos `sync` (fila + catálogo + dia + alarmes + config), `day`
   (busca um dia) e `config`.
5. `utils/direct-sync.js`: reescrito no mesmo formato — envia a fila e devolve
   `{ synced, catalog, day, alarms, sensorMode, config }`, com as mesmas rotas do `app-side`
   (duplicação por design: o `app-side` usa `settingsLib`/`fetch` do celular e este arquivo usa
   `globalThis.fetch` do relógio).
6. `utils/sensors.js`: `sensorMode` vem do catálogo; leituras completas da `main` (distância,
   FC, SpO2, estresse) continuam, com `push(..., hoje)`.
7. `app-service/med_reminder.js`: Tomei/Pular grava no **dia da dose** (`localDate(scheduled_for)`)
   e marca `done` nesse dia; Adiar consulta o dia da dose antes de reagendar.
8. Páginas: `page/index.js` ganha o cabeçalho `‹ Hoje ›` e passa a ler `Day`/`Catalog`
   (cartões de glicemia, peso e escovação continuam); `page/list.js` opera o dia selecionado e
   mantém peso e severidade; `page/fasting.js` separa hoje (timer) de outro dia (histórico);
   `page/oral-care.js` conta no dia selecionado e só permite escovar hoje.
9. `CONTRACT.md`, `docs/plans/README.md` e i18n (`day.*`, `month.*`, `dash.loading`,
   `dash.noDay`, `fast.none`, `oral.onlyToday`).

## Testes

- `test/queue.test.mjs`: dias por data, teto de 15 com expulsão, `shiftDate`/`dayRelation`,
  `addWater`/`addWeight`/`addOral` otimistas, `markDone`, `applyPending` (água, dose, peso,
  escovação).
- `test/api.test.mjs`: `fetchCatalog`, `fetchDay` (calorias com meta ajustada, doses só do dia,
  humor convertido, sintomas sem duplicar, glicemia/peso/escovação do dia, jejum de hoje ×
  histórico), `fetchAlarms` (hoje+amanhã).
- `test/doses.test.mjs`: `dueDoses` por data.
- `test/side.test.mjs`: métodos `sync`/`day`/`config` e o erro devolvendo `sensorMode`+`config`.
- `test/direct-sync.test.mjs`: Wi-Fi devolve catálogo+dia+alarmes; envio com `today` falso usa
  meio-dia; fallback BLE.
- `test/pages.test.mjs`: cabeçalho de dia, navegação `‹ ›`, dia sem cache, água no dia
  selecionado, cartões (glicemia/peso/escovação), lista por dia, severidade, jejum por dia.
- `test/oral-care.test.mjs`: escovação grava no dia selecionado; outro dia não tem timer.
- `test/reminders.test.mjs` / `test/snooze.test.mjs`: adiamento inalterado; alerta do dia da dose.
- `test/i18n.test.mjs`: todas as chaves novas nos dois idiomas.

## Só pode ser validado no relógio

- Rolagem do `VIEW_CONTAINER` com o cabeçalho de dia (a `main` usava páginas fixas; aqui o
  painel e a lista rolam, e a coroa fica livre para rolar).
- Legibilidade da pílula `‹ Hoje ›` no Balance e no Band 7 (alvos de 64 px).
- Latência de `fetchDay` no BLE ao trocar de dia várias vezes seguidas.
- Se o cache de 15 dias não pesa no storage do relógio com catálogo cheio.

## Diferenças assumidas em relação à `main`

- A lista deixa de paginar em 5 linhas e passa a rolar no `VIEW_CONTAINER`; a coroa e o deslize
  ficam livres para a rolagem do sistema (a `main` usava coroa/deslize para trocar de aba).
- Marcar uma dose como tomada não cancela o alarme na hora: os alarmes são recriados no sync
  (mesmo comportamento do PR #5). O adiamento continua funcionando e é cancelado no próximo
  `scheduleReminders`.
- `legacy/` (API 1.0) **não** entra: o app 1.0 tem um único dia e widgets fixos, sem
  `app-service`; o cache por dia exigiria reescrever o layout inteiro. Vira plano próprio se
  fizer falta.
