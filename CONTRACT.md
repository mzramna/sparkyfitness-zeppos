# Contrato relógio ⇄ side service

Datas são strings `YYYY-MM-DD` no fuso do celular. **Tudo que o relógio mostra pertence a um dia**; nada é "de todo o tempo".

## Mensagens (relógio → celular)

### `sync` — `{ entries: QueueItem[], date: string, logs?: LogEntry[] }`
Envia a fila e atualiza o catálogo e o dia `date` (o dia visível; hoje se nada foi selecionado).
Resposta: `{ synced: string[], catalog?: Catalog, day?: Day, alarms?: Dose[] | null, sensorMode, config: Config, error?: string, offline?: true }`
- `offline`: só junto de `error`; o `fetch` do celular rejeitou (sem internet), não é erro HTTP. O relógio só usa a rota reserva (Wi‑Fi) com `offline`; erro do servidor não troca de rota. NÃO VERIFICADO: que o `fetch` do Side Service rejeita (e não resolve) quando o celular está sem internet; a docs.zepp.com não diz isso de forma explícita. Risco aceito: a entrada em voo quando o `fetch` rejeita pode ter sido gravada e é reenviada pela reserva (possível duplicata de 1 registro).
- `synced`: ids confirmados pelo servidor + ids de `health` descartados fora do modo `direct` (o relógio os tira da fila).
- `alarms`: doses dos **próximos 7 dias** (hoje + 6) para os lembretes, independente de `date`. Só vem junto com `day`. **`null`** = a busca de remédios ou de entradas falhou: o relógio não mexe nos alarmes existentes e avisa no toast (`dash.remindersStale`); `[]` = não há doses (cancela). O relógio agenda no máximo 30 alarmes (`MAX_ALARMS`), os mais próximos. No `legacy/` a resposta do sync também traz `alarms` (mesmo formato); `today.doses` segue hoje+amanhã para a lista.
- A janela de 7 dias é completada no relógio com `catalog.medications[].schedules` (modern) e `today.medications[].schedules` (legacy): o alarme é local e continua disparando sem rede e sem celular; Tomado/Pular fica na fila até o próximo sync. Detalhes em `docs/plans/offline-reminder-window.md`.
- `sensorMode` e `config` vêm também na resposta de erro.
- `logs` (#61, opcional, só quando há pendentes): erros e avisos do relógio, `{ t: segundos, l: 'e'|'w', s: 'w', tag, code?, msg, n? }`, já sem API key, servidor nem conteúdo dos registros. O celular sanitiza de novo, pula o que já tem e guarda em `settingsStorage['logs']` (máx. 200) para o card "Diagnóstico". Quando gravou, a resposta (de sucesso ou de erro) traz `logsOk: true`, e só então o relógio apaga as entradas enviadas; sem `logsOk` (falha de transporte, storage cheio) elas vão de novo no próximo envio. O pedido `config` aceita o mesmo `params.logs` e responde `logsOk` (no Wi‑Fi puro é a única ida ao celular). Vale igual no `legacy/` (só `sync`). Detalhes em `docs/plans/logs.md`.

### `day` — `{ date: string }`
Busca um dia ao navegar. Resposta: `{ day: Day }` ou `{ error }`.

`error` (em `sync`, `day` e `directSync`) é um **código** `err.*` (`err.noConfig`, `err.offline`, `err.timeout`, `err.badDate`; `err.badMethod` só vem do `app-side`, nunca do `directSync`) **ou** texto cru que não é nosso (`GET /x: HTTP 500 - ...`, mensagem do `fetch`). O relógio mostra `getText(error)` quando começa com `err.` e o texto como veio nos demais casos (`utils/i18n.js` `errText`). O celular não manda frase: quem traduz é o relógio. `err.offline` só aparece quando o `fetch` rejeita SEM mensagem; se rejeita COM mensagem (em geral em inglês, do runtime), essa mensagem crua passa como veio, sem tradução. Relógio e `app-side` vão no mesmo pacote: não há mistura suportada entre versões; um relógio antigo com celular novo mostraria o código cru (`Erro: err.noConfig`), e o inverso (celular antigo) mostra a frase em português como veio.

### `config` — `{}`
Só lê as preferências, sem chamar a API. Resposta: `{ config: Config }`. É o que o sync direto por Wi‑Fi usa para buscar as preferências (adiamento, `syncRoute`...), já que o envio não passa pelo `app-side`. O relógio o pede em todos os modos quando o celular não entrou na rota.

## QueueItem
`{ id, type, data, ts (ISO, instante do toque), date (dia ao qual o registro pertence), time (HH:MM do toque), today (bool: date era hoje no toque) }`

`date` é o **dia selecionado**, não necessariamente hoje. Quando `today` é falso o celular **não envia** `taken_at`/`entry_time`/`logged_at` (manda meio-dia local, para o registro não escorregar de dia no fuso do servidor).

| type | data |
|---|---|
| water | `{ container_id, change: 1 \| -1 }` |
| meds | `{ medication_id, status: 'taken'\|'skipped'\|'prn_taken', schedule_id?, scheduled_for?, dose_amount?, dose_unit? }` |
| cycle | `{ flow_level }` |
| food | `{ food_id, variant_id, quantity, unit, meal_type_id, name }` |
| mood | `{ mood_value: 1..5 }` — o celular converte para a escala do servidor: `v * 20 - 10` (10, 30, 50, 70, 90) |
| symptom | `{ symptom_id, name, severity?: 1..5 }` |
| weight | `{ weight_kg, unit: 'kg' }` (sempre kg, arredondado a 0,01; o editor em lb converte só ao salvar e, se o valor exibido não mudou, envia o kg guardado) |
| oral | `{ kind: 'brushing' | 'flossing' | 'mouthwash' | 'tongue_cleaning', duration_seconds?, completed_at }` |
| oral_edit | `{ id, duration_seconds }` — `id` da sessão no servidor; `duration_seconds` preso em `1..3600`. Envia `PUT /api/v2/oral-care/entries/:id` com `{ duration_seconds }` |
| oral_delete | `{ id, kind, ts, duration }` — `kind`/`ts`/`duration` só servem para desfazer na fila; envia `DELETE /api/v2/oral-care/entries/:id` |
| fast_start | `{ fasting_type, target_end_time }` (só hoje). Com jejum **salvo** já ativo no servidor conta como enviado, sem `POST` (o servidor recusaria e a fila pararia); o jejum calculado (`auto-<ISO>`) não impede o envio |
| fast_end | `{ start_time, target_end_time, fasting_type }` do jejum encerrado (só hoje). Se o jejum ativo no servidor começou depois do `ts` do item, vai como jejum passado em `POST /api/fasting/manual` (servidor ≥ 1.14.0); 409 (sobrepõe outro) e 404 (servidor antigo) contam como enviado |
| health | `{ type: 'steps'\|'active_calories'\|'distance'\|'heart_rate'\|'resting_heart_rate'\|'oxygen_saturation'\|'Stress'\|'SleepSession', value, ...extra }` — tipos aceitos por `POST /api/health-data` (distância em metros, FC/FC de repouso em bpm, SpO2 em %, estresse 1–100 e sono com `duration_in_seconds`). Só é enfileirado com `catalog.sensorMode === 'direct'`; fora dele o celular não envia, mas confirma o id |

Regras de `oral`, `oral_edit` e `oral_delete`:
- Identidade de um registro: `(date, kind, ts em ms)`, mais o `id` quando a sessão já está no servidor. A fila guarda **no máximo um item por identidade** e **um** `oral_edit`/`oral_delete` por `id`; a página não chama `push` para `oral*` direto (`utils/queue.js`).
- Sessão com `id` (já no servidor) é ajustada/excluída por `oral_edit`/`oral_delete`, e o item `oral` da mesma identidade que ainda esteja na fila (resposta do `POST` perdida) sai dela; `applyPending` não repete na tela uma sessão `oral` que o dia do servidor já traz.
- `oral_edit`/`oral_delete` com **404** contam como confirmados (`synced`): a sessão já não existe. Outros erros seguem a regra de rota.
- Antes de **todo** `POST` de `oral` (BLE e Wi-Fi), o envio faz `GET /api/v2/oral-care/day-summary?date=` (uma vez por data por sync). Se existe sessão com `care_type === kind` e `Date.parse(end_time) === Date.parse(completed_at)`, o item conta como `synced` **sem** `POST`. Se o `GET` falhar, o item não é enviado e o sync para com erro de envio. Regra pura em `utils/oral-dedupe.js` (`alreadyOnServer`).

## Catalog (cache `catalog` no relógio; só muda no sync)
```
{
  containers: [{ id, name, volume, unit, volume_ml, is_primary }],
  medications: [{ id, name, dose_amount, dose_unit, is_active, created_at,
                  schedules: [{ id, schedule_type_id, time_of_day, days_of_week, interval_days, day_of_month,
                                cycle_on_days, cycle_off_days, start_date, end_date, active, dose_amount }] }],
                                                          // ativos, para PRN e para a janela de lembretes sem sync
  mealTypes: [{ id, name }],
  foods: [{ food_id, name, variant_id, quantity, unit }], // favoritos, recentes, mais usados (sem duplicar)
  symptoms: [{ id, name }],
  flowLevels: ['none','spotting','light','medium','heavy'],
  fastingPrefs: { fasting_type, hours } | null,
  sensorMode: 'health-connect' | 'direct'                 // configuração do app Zepp
}
```

## Day (cache `days[date]` no relógio, no máximo 15 dias)
```
{
  date,
  fetched_at,                                             // ISO; define qual dia sai primeiro do cache
  calories: { eaten, burned, remaining, goal },           // goal = adjustedGoals ?? goals
  macros: { protein: {value, goal}, carbs: {...}, fat: {...}, fiber: {...} },
  water: { ml, goal_ml },
  doses: [{ medication_id, schedule_id, scheduled_for (ISO), label, dose_amount, dose_unit, done }],  // SÓ deste dia
  cycle: { phase, cycleDay, flow: string|null, isLate } | null,   // isLate só é verdadeiro em hoje
  mood: number | null,                                    // última marcação do dia, 1..5
  symptoms: [{ id, name }],                               // registrados neste dia
  fasting: { start_time, target_end_time, fasting_type, status } | null  // hoje: jejum atual; outros dias: o jejum do dia
  glucose: { value, unit: 'mg/dL' | 'mmol/L', at, trend: 'up'|'down'|'flat'|null } | null,  // última leitura do dia
  weight: { value, date, last } | null,                   // valor do dia (ou null) e último peso conhecido
  units: { weight: 'kg'|'lb', water: 'ml'|'oz' },        // só exibição (peso e água) e editor de peso; de GET /api/user-preferences (default_weight_unit lbs/st_lbs -> lb; water_display_unit oz -> oz; resto/falha -> kg/ml). Dia antigo sem units = kg/ml. weight/water continuam em kg e ml
  oral: { count, last_at, sessions: [{ type, at, duration, ts, id?, ext? }] } | null  // sessões do dia (type=care_type, at=HH:mm local, duration=null fora da escovação; ts=instante ISO: end_time || start_time no servidor, completed_at na fila; id=id do servidor, ausente se só na fila; ext=true se provider fora de manual/timer, só excluir)
}
```

Grupo oral (escovação + complementos): um complemento (`flossing`, `mouthwash`, `tongue_cleaning`) pertence à escovação do **mesmo dia com o mesmo `ts`** (comparado em ms). Só é adotado quando existe **exatamente uma** escovação com esse instante; nenhuma ou mais de uma deixa o complemento solto. Ligar um complemento grava com o `completed_at` da escovação. Excluir a escovação não exclui os complementos, que ficam soltos. O grupo é calculado no relógio a cada render; não há campo "pai" guardado.

## Config (preferências do app no celular)
Devolvido em toda resposta de `sync` (sucesso ou erro) e em `config`; o relógio grava em `localStorage['config']`:

| Campo | Tipo | Significado |
|---|---|---|
| `server` | string | URL da instância SparkyFitness, com `http://` ou `https://` |
| `apiKey` | string | Chave pessoal de autenticação; a UI nunca a mostra inteira |
| `sensorMode` | `'health-connect' \| 'direct'` | De onde vêm passos/FC/sono/calorias: Health Connect do celular ou envio direto do relógio |
| `snoozeMinutes` | inteiro `1..60` | Tempo do botão **Adiar** da notificação de remédio |
| `oralGoalMinutes` | inteiro `0..3` | Meta da escovação em que o relógio vibra (`0` = desligada; padrão **2**) |
| `syncRoute` | `'phone-first' \| 'wifi-first' \| 'phone-only' \| 'wifi-only'` | Prioridade da sincronização; ausente ou desconhecido → **`phone-first`** (regra em `utils/sync-route.js`) |

`syncRoute`: com reserva (`*-first`), a outra rota só entra quando a primeira está **indisponível**: no celular, erro da ZML com `code` 1, 2 ou 3 (sem resposta em ≤5 s, Bluetooth caído, serviço do celular parado) ou resposta com `offline`; no Wi‑Fi, `fetch` rejeitado, relógio sem `fetch` ou sem `server`/`apiKey`. Erro HTTP e timeout depois do envio (código 4 no celular, prazo de 15 s por pedido no Wi‑Fi) **não** trocam de rota. Antes da reserva o relógio tira da fila o que a primeira rota já confirmou (`synced`). Na troca de rota, um `oral` que a primeira rota mandou sem confirmar é achado pela conferência do `day-summary` (ver "Regras de `oral`") e não é reenviado: a troca não duplica sessão de escovação. `directSync` (Wi‑Fi) devolve o mesmo formato do `sync` (`{ synced, error?, offline? }`) e não lança. No legacy (API 1.0) só existe o celular.

`oralGoalMinutes` (ausente, inválido ou fora de `0..3` → **2**; regra em `utils/oral-goal.js`) é lido por `page/oral-care.js` ao iniciar a sessão. `snoozeMinutes` é a outra preferência do `config` que muda comportamento no relógio: `utils/reminders.js` a lê ao criar o alarme adiado. É escolhida na página de configurações do app no celular (5, 10, 15 ou 30 min; padrão **10**). Ausente, inválida ou fora de `1..60` → **10**. A regra fica em `utils/snooze.js`, compartilhada pelo `app-side` e pelo relógio.

## Cache e seleção no relógio
- `catalog`, `days`, `queue`, `alarms` ficam em `localStorage`. `sel` (data selecionada) vive em `localStorage` mas `app.js` o apaga a cada abertura; ausente = hoje.
- Hoje é calculado a cada abertura de tela. O dia anterior **nunca** é mostrado no lugar de hoje.
- **Registro não depende de sync** (#100). Sem cache do dia, `viewDay(date)` (modern) / `loadToday()` (legacy) montam um dia `local: true` só com o que o relógio sabe: catálogo, doses dos horários, jejum em curso, unidades e a fila. Leituras do servidor (calorias, macros, total e meta de água, ciclo, glicemia, peso do dia) ficam de fora até o sync; `water.goal_ml` é `null`. Ele vira cache quando algo é registrado nele e o dia do servidor o substitui. O que depende do catálogo (água, remédio, comida, sintoma) precisa de um primeiro sync; humor, peso, ciclo, jejum e escovação não.
- O celular guarda os últimos 500 ids gravados (`settingsStorage['sentIds']`) e confirma em `synced`, sem novo `POST`, o item reenviado (#81, #82, #84). No Wi‑Fi o item sai da fila assim que o servidor confirma.
- Registro: atualiza `days[date]` na hora (otimista) e entra na fila com `date`. Depois de um `sync`/`day`, `applyPending(day, fila)` reaplica no `day` baixado o que ainda está na fila.
