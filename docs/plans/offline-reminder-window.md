# Plano — lembrete de remédio sem sync (janela de 7 dias local)

Status: implementado (pendente de validação no relógio)

## Problema

Pedido do usuário: "os lembretes de remédio não devem depender de estar conectado ao servidor
ou ao aparelho; devem continuar lembrando mesmo sem rede e longe do celular, e o remédio
registrado como tomado deve ficar salvo até a próxima sincronização".

O que já estava certo antes desta branch (confirmado no código e nos testes):

- o alarme é local (`@zos/alarm`, `store: true`) e o serviço `app-service/med_reminder.js` só
  notifica, sem rede;
- Tomado/Pular vai para a fila local (`localStorage['queue']`) e só sai dela quando o servidor
  confirma (`remove(synced)`), com `markDone` no cache do dia.

Lacuna real: a lista de doses vinha **só do servidor**, em uma janela de 7 dias recriada no sync.
Sem sync por mais de 7 dias (ou quando o teto de 30 alarmes chega antes), os lembretes acabavam.
Na primeira utilização sem sync não havia lembrete, porque o relógio não tinha os horários.

## Contrato de dados

- `Catalog.medications[]` passa a guardar os horários das doses (o catálogo só muda no sync):
  ```
  { id, name, dose_amount, dose_unit, is_active, created_at,
    schedules: [{ id, schedule_type_id, time_of_day, days_of_week, interval_days, day_of_month,
                  cycle_on_days, cycle_off_days, start_date, end_date, active, dose_amount }] }
  ```
  O modern usa `getCatalog` (cache `catalog`); o legacy usa o mesmo campo dentro de `today`
  (arquivo `today.json`).
- Identidade de uma dose: `medication_id|schedule_id|scheduled_for`.
- Chaves novas no relógio:
  - `serverDoses`: a última lista de doses do servidor (com `done`), usada para não lembrar de
    dose já feita noutro aparelho;
  - `plan`: `[{ id, key }]` dos alarmes vivos criados pelo app; permite completar a janela sem
    duplicar alarmes;
  - `remindersCheckedAt`: instante do último preenchimento local (a página evita IPC a cada abertura).
- Doses locais são calculadas com a mesma função do sync (`app-side/doses.js` `dueDoses`, já no
  pacote do relógio) e excluem o que está feito no `serverDoses`, no cache dos dias e na fila local.

## Passos

1. Modern (`app-side/api.js` e `utils/direct-sync.js`): incluir `schedules` (campos acima) no
   catálogo de remédios das duas rotas.
2. `utils/reminders.js`:
   - `localDoses(now, days)`: janela de 7 dias a partir do catálogo; `null` quando o catálogo não
     tem horários (versão antiga), para manter o comportamento anterior.
   - `mergeDoses(server, local)`: a dose do servidor vence a local (ela tem o `done`).
   - `scheduleReminders` passa a agendar a união; guarda `serverDoses` e `plan`.
   - `topUpReminders(now, limit)`: cria só os alarmes que faltam, no máximo `limit` (6 no serviço,
     30 na página). Storage anterior sem `plan` é reagendado uma vez na página (`migrate`).
3. `app-service/med_reminder.js`: depois de notificar, completa até 6 alarmes. O serviço tem
   ~600 ms, por isso o limite baixo.
4. `page/index.js` `onInit`: completa a janela com 30 alarmes, no máximo uma vez a cada 6 h.
5. Legacy:
   - `legacy/app-side/api.js`: incluir `schedules` nos remédios de `today`;
   - `legacy/utils/reminders.js`: `localDoses`, união no `scheduleReminders` e
     `refreshReminders()`; a janela fica em `alarm_doses.json` (o `markReminderDone` continua igual);
   - `legacy/page/list.js`: ao abrir por alarme (`reminder: true`), chama `refreshReminders()`.
     É o único gatilho automático do API 1.0, que não tem app-service.
6. Testes novos e ajuste dos de catálogo; cobertura por arquivo ≥90% linhas / ≥80% branches.
7. `CONTRACT.md` e a tabela de planos. O README (inglês/português) tem trabalho não commitado de
   outra sessão e fica fora desta branch.

## Testes

- `localDoses`: catálogo sem horários → `null`; com horários → 7 dias; dose feita no cache do dia,
  na fila ou no `serverDoses` não volta.
- `scheduleReminders`: com lista vazia do servidor ainda agenda a janela local; dose `done` do
  servidor vence a local.
- `topUpReminders`: limita os novos alarmes, não duplica na segunda chamada, respeita adiados,
  tolera storage corrompido e migra o storage antigo só quando permitido.
- `med_reminder`: o disparo completa a janela sem sync.
- Legacy: união local, `refreshReminders` pela página de alarme e catálogo com `schedules`.

## Só no relógio

- `@zos/alarm.set` dentro do app-service (já usado pelo "Adiar") e `getAllAlarms` nesse contexto
  não são citados na tabela de APIs do App Service; o `try/catch` mantém o serviço funcionando se
  não existirem.
- O tempo total de completar a janela deve caber nos ~600 ms do serviço (limite de 6 alarmes).
- O alarme dispara com o relógio sem rede, sem celular e após reboot (`store: true`).
- Legado: `hmApp.alarmNew` e tempo de reagendamento ao abrir a página de lembrete.
