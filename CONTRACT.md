# Contrato relógio ⇄ side service

Datas são strings `YYYY-MM-DD` no fuso do celular. **Tudo que o relógio mostra pertence a um dia**; nada é "de todo o tempo".

## Mensagens (relógio → celular)

### `sync` — `{ entries: QueueItem[], date: string }`
Envia a fila e atualiza o catálogo e o dia `date` (o dia visível; hoje se nada foi selecionado).
Resposta: `{ synced: string[], catalog?: Catalog, day?: Day, alarms?: Dose[], sensorMode, error? }`
- `synced`: ids confirmados pelo servidor + ids de `health` descartados fora do modo `direct` (o relógio os tira da fila).
- `alarms`: doses de **hoje + amanhã** para os lembretes, independente de `date`. Só vem junto com `day`.
- `sensorMode` vem também na resposta de erro.

### `day` — `{ date: string }`
Busca um dia ao navegar. Resposta: `{ day: Day }` ou `{ error }`.

## QueueItem
`{ id, type, data, ts (ISO, instante do toque), date (dia ao qual o registro pertence), time (HH:MM do toque), today (bool: date era hoje no toque) }`

`date` é o **dia selecionado**, não necessariamente hoje. Quando `today` é falso o celular **não envia** `taken_at`/`entry_time`/`logged_at` (o servidor usa o padrão do dia).

| type | data |
|---|---|
| water | `{ container_id, change: 1 \| -1 }` |
| meds | `{ medication_id, status: 'taken'\|'skipped'\|'prn_taken', schedule_id?, scheduled_for?, dose_amount?, dose_unit? }` |
| cycle | `{ flow_level }` |
| food | `{ food_id, variant_id, quantity, unit, meal_type_id, name }` |
| mood | `{ mood_value: 1..5 }` — o celular converte para a escala do servidor: `v * 20 - 10` (10, 30, 50, 70, 90) |
| symptom | `{ symptom_id, name }` |
| fast_start | `{ fasting_type, target_end_time }` (só hoje) |
| fast_end | `{}` (só hoje) |
| health | `{ type: 'steps'\|'active_calories'\|'resting_heart_rate'\|'SleepSession', value, ...extra }`. Só é enfileirado com `catalog.sensorMode === 'direct'`; fora dele o celular não envia, mas confirma o id |

## Catalog (cache `catalog` no relógio; só muda no sync)
```
{
  containers: [{ id, name, volume, unit, volume_ml, is_primary }],
  medications: [{ id, name, dose_amount, dose_unit }],   // ativos, para registro avulso (PRN)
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
  fasting: { start_time, target_end_time, fasting_type, status } | null  // hoje: jejum atual; outros dias: o jejum que termina/ocorre no dia
}
```

## Cache e seleção no relógio
- `catalog`, `days`, `queue`, `alarms` ficam em `localStorage`. `sel` (data selecionada) vive em `localStorage` mas `app.js` o apaga a cada abertura; ausente = hoje.
- Hoje é calculado a cada abertura de tela. Sem `days[hoje]`, o painel pede sincronização; **nunca** mostra o dia anterior no lugar de hoje.
- Registro: atualiza `days[date]` na hora (otimista) e entra na fila com `date`. Depois de um `sync`/`day`, `applyPending(day, fila)` reaplica no `day` baixado o que ainda está na fila.
