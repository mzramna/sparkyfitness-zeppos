# Plano — todos os dados automáticos do relógio no botão Sincronizar

Status: implementado
Branch: `feat/watch-health-metrics`
Base: `feat/med-reminder-snooze` (pilha do PR #8)

## Problema

O botão **Sincronizar** coleta do relógio apenas passos, calorias ativas, FC de repouso
e sono (`utils/sensors.js`). Distância, FC da última medição, SpO₂ e estresse já são
medidos automaticamente pelo relógio e o SparkyFitness aceita todos em
`POST /api/health-data`, mas ficavam de fora: ao apertar o botão, esses dados nunca
chegavam ao servidor.

## Contrato (o que o servidor aceita)

`POST /api/health-data` recebe um objeto ou um array. Para cada item o servidor resolve
o tipo com `TYPE_ALIASES` e grava no destino próprio:

| Tipo enviado | Destino no SparkyFitness | Unidade/observação |
|---|---|---|
| `steps` | check-in do dia (passos) | inteiro |
| `active_calories` | entrada de exercício "Active Calories" | kcal |
| `distance` | medida personalizada `distance` | metros (padrão do servidor: `m`) |
| `heart_rate` | medida personalizada `heart_rate` | bpm (padrão: `bpm`) |
| `resting_heart_rate` | medida personalizada + `daily_health_metrics.resting_heart_rate` | bpm, 20–250 |
| `oxygen_saturation` | medida personalizada | % (padrão: `%`) |
| `Stress` | categoria `Stress` (handler dedicado) | nível 1–100; `0` = inválido |
| `SleepSession` | sessão de sono (duração, estágios, score) | segundos |

Cada item continua sendo `{ id, type: 'health', data: { type, value, ... }, ts, date }`
na fila; o envio (Wi-Fi direto e BLE via `app-side`) não muda.

## Passos

1. `utils/sensors.js`: ler `Distance`, `HeartRate.getLast`, `BloodOxygen.getCurrent`
   (só com `retCode === 2`, medição válida) e `Stress.getCurrent`; manter
   `steps`, `active_calories`, `resting_heart_rate` e `SleepSession`.
2. Filtrar leitura zerada/NaN como já era feito para os tipos antigos; um sensor que
   não existe no modelo (ex.: sem SpO₂) não pode derrubar os outros.
3. `legacy/` (API 1.0): adicionar `Distance` (`hmSensor.id.DISTANCE`). SpO₂ e estresse
   não existem na API 1.0, e o `legacy` também não envia sono — fica documentado.
4. Documentar o contrato em `CONTRACT.md`, `README.md`, `docs/health-connect.md` e no
   texto de configuração do app Zepp.

## Fora de escopo (e por quê)

- **Horas em pé (`Stand`)**: o SparkyFitness não tem métrica equivalente; viraria uma
  categoria personalizada sem significado nos gráficos.
- **PAI, temperatura corporal**: não são coletados continuamente pelo relógio e/ou não
  têm tipo compatível.
- **FC minuto a minuto (`HeartRate.getToday`)**: 1440 amostras não cabem numa mensagem
  BLE por sync; vai a última medição, que é o que o app Android também envia como
  medida personalizada.
- **Modo Health Connect**: continua sem coletar/enviar saúde do relógio, para não
  duplicar o que o app Zepp no celular já manda ao HC (ver `docs/health-connect.md`).

## Testes

- `test/sensors.test.mjs`: os 8 tipos na ordem, distância arredondada em metros, FC da
  última medição, SpO₂ só com `retCode === 2` e arredondada, estresse zero ignorado,
  sensor ausente ignorado sem derrubar os demais.
- `test/pages.test.mjs`: o sync continua enfileirando a saúde antes de enviar e segue
  sem coletar no modo Health Connect.

## Só pode ser validado no relógio

- Se `Distance.getCurrent()` devolve metros no modelo (a doc não explicita a unidade) e
  se `BloodOxygen.getCurrent()` traz leitura passiva sem o usuário medir.
- Quais sensores existem em cada modelo; os ausentes são ignorados sem erro.
- Se o servidor aceita cada tipo com a unidade padrão (checado na UI do SparkyFitness:
  gráficos de distância, FC, SpO₂ e estresse).
