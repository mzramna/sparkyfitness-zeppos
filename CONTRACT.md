# Contrato relógio ⇄ side service

Mensagem `sync` (relógio → celular): `{ entries: QueueItem[] }`
Resposta: `{ synced: string[], today?: Today, sensorMode: 'health-connect' | 'direct', config: Config, error?: string }` — `synced` só contém ids confirmados pelo servidor, mais os ids de `health` descartados fora do modo `direct` (o relógio os tira da fila). `sensorMode` e `config` vêm também na resposta de erro.

O mesmo `config` é devolvido pelo método `config` (relógio → celular): `{ config: Config }`, que apenas lê as preferências, sem chamar a API. É o que o sync direto por Wi‑Fi usa para buscar a preferência, já que o envio não passa pelo `app-side`.

## QueueItem.data por `type`
| type | data |
|---|---|
| water | `{ container_id, change: 1 \| -1 }` |
| meds | `{ medication_id, status: 'taken'\|'skipped'\|'prn_taken', schedule_id?, scheduled_for?, dose_amount?, dose_unit? }` |
| cycle | `{ flow_level }` |
| food | `{ food_id, variant_id, quantity, unit, meal_type_id, name }` |
| mood | `{ mood_value: 1..5 }` |
| symptom | `{ symptom_id, name, severity?: 1..5 }` |
| weight | `{ weight_kg, unit: 'kg' }` || oral | `{ kind: 'brushing', duration_seconds, completed_at }` |
| fast_start | `{ fasting_type, target_end_time }` |
| fast_end | `{}` |
| health | `{ type: 'steps'\|'active_calories'\|'distance'\|'heart_rate'\|'resting_heart_rate'\|'oxygen_saturation'\|'Stress'\|'SleepSession', value, ...extra }` — tipos aceitos por `POST /api/health-data` (distância em metros, FC/FC de repouso em bpm, SpO2 em %, estresse 1–100 e sono com `duration_in_seconds`). Só é enfileirado com `today.sensorMode === 'direct'`; fora dele o celular não envia, mas confirma o id |

## Today (cache `today` no relógio)
```
{
  date,
  calories: { eaten, burned, remaining, goal },
  macros: { protein: {value, goal}, carbs: {...}, fat: {...}, fiber: {...} },
  water: { ml, goal_ml },
  containers: [{ id, name, volume, unit, volume_ml, is_primary }],
  doses: [{ medication_id, schedule_id, scheduled_for (ISO), label, dose_amount, dose_unit, done }],  // hoje + amanhã
  medications: [{ id, name, dose_amount, dose_unit }],   // ativos, para registro avulso (PRN)
  cycle: { phase, cycleDay, isLate } | null,
  flowLevels: ['none','spotting','light','medium','heavy'],
  fasting: { start_time, target_end_time, fasting_type, status } | null,
  fastingPrefs: { fasting_type, hours } | null,
  symptoms: [{ id, name }],
  foods: [{ food_id, name, variant_id, quantity, unit }],  // favoritos, recentes, mais usados (sem duplicar)
  mealTypes: [{ id, name }],
  glucose: { value, unit: 'mg/dL' | 'mmol/L', at, trend: 'up'|'down'|'flat'|null } | null,
  weight: { value, date, last } | null,   // valor de hoje (ou null) e último peso conhecido
  oral: { count, last_at } | null,   // escovações do dia e horário local (HH:mm) da última
  sensorMode: 'health-connect' | 'direct'  // configuração do app Zepp; ausente no cache antigo = 'health-connect'
}
```

## Config (preferências do app no celular)
Devolvido em toda resposta de `sync` (sucesso ou erro) e gravado pelo relógio em `localStorage['config']`:

| Campo | Tipo | Significado |
|---|---|---|
| `server` | string | URL da instância SparkyFitness, com `http://` ou `https://` |
| `apiKey` | string | Chave pessoal de autenticação; a UI nunca a mostra inteira |
| `sensorMode` | `'health-connect' \| 'direct'` | De onde vêm passos/FC/sono/calorias: Health Connect do celular ou envio direto do relógio |
| `snoozeMinutes` | inteiro `1..60` | Tempo do botão **Adiar** da notificação de remédio |

`snoozeMinutes` é a única preferência do `config` que muda comportamento no relógio: `utils/reminders.js` a lê ao criar o alarme adiado. É escolhida na página de configurações do app no celular (5, 10, 15 ou 30 min; padrão **10**). Ausente, inválida ou fora de `1..60` → **10**, o mesmo comportamento de antes da configuração existir. A regra fica em `utils/snooze.js`, compartilhada pelo `app-side` e pelo relógio.
