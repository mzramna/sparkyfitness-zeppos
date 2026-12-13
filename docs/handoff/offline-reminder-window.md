# Handoff — `feat/offline-reminder-window`

## Escopo

Lembretes de remédio continuam funcionando sem sync e sem celular: o catálogo em cache passa a
guardar os horários (`schedules`) e a janela de 7 dias é completada no relógio. Tomado/Pular
continua na fila local até o sync (comportamento anterior, coberto por teste).

## Feito

- Catálogo modern (`app-side/api.js`, `utils/direct-sync.js`) e legacy (`legacy/app-side/api.js`)
  com `schedules`.
- `utils/reminders.js`: `localDoses`, `mergeDoses`, união no `scheduleReminders`, `topUpReminders`.
- `app-service/med_reminder.js`: completa até 6 alarmes depois de notificar.
- `page/index.js`: completa a janela na abertura do painel (guarda de 6 h).
- Legacy: `localDoses`/`refreshReminders` e chamada ao abrir a página por alarme.
- Testes, plano e docs.

## Pendências (só no relógio)

- Confirmar que `set` e `getAllAlarms` funcionam no app-service e cabem em 600 ms.
- Confirmar o alarme sem rede/sem celular e depois de reiniciar.
- Legacy: tempo de reagendar ao abrir a página de lembrete.
