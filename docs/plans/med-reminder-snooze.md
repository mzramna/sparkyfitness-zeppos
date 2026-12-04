# Plano — Adiar o lembrete de remédio no relógio

- **Branch**: `feat/med-reminder-snooze` (base: `feat/direct-sync-catalog-parity`)
- **Status**: implementado nesta branch
- **Origem**: SparkyFitness v1.11 — `feat(mobile): add configurable "Remind in" medication snooze` (#3005)

## Problema

O alarme de remédio do relógio só oferece **Tomei** e **Pular**. Quem está longe do remédio
naquele minuto tem duas saídas ruins: marcar como tomado (mentira no servidor) ou pular
(perde a dose). O app Android resolve isso com um "lembrar em X minutos"; o relógio não tem.

## Regra

- A notificação ganha uma terceira ação, **Adiar** (`snooze`).
- Adiar cria um alarme novo em **+10 min** para a mesma dose, sem tocar na fila nem no cache
  do dia: nada vai para o servidor, a dose continua pendente.
- O id do alarme adiado entra na mesma lista `localStorage['alarms']`, então o próximo
  `scheduleReminders` (sync ou marcação de dose) cancela o adiado junto com os demais — não
  sobra aviso fantasma depois de a dose ser tomada.
- Se a dose já estiver marcada no cache (`done`), Adiar não faz nada: o alarme que disparou
  estava atrasado e o usuário já respondeu em outro caminho.

## Contrato de dados

Nada muda em `CONTRACT.md`: o item da fila continua `meds` com `status: 'taken' | 'skipped'`.
`'snooze'` é **interno do relógio** e nunca é enviado ao servidor.

`utils/reminders.js` passa a exportar:

```js
SNOOZE_MINUTES = 10
snoozeReminder(dose, minutes = SNOOZE_MINUTES, now = new Date()) -> alarmId | 0
```

O alarme usa `url: 'app-service/med_reminder'`, `store: true`, `param` = a mesma dose e
`time` = `floor(now/1000) + minutes * 60`.

## Passos

1. `utils/reminders.js`: `snoozeReminder` (cria o alarme e anexa o id à lista `alarms`;
   tolera storage corrompido e `set()` que devolve 0).
2. `app-service/med_reminder.js`: tratar `status === 'snooze'` **antes** dos status que
   enfileiram; consultar o cache para não adiar dose já respondida; terceira ação na
   notificação.
3. `page/i18n/pt-BR.po` e `en-US.po`: chave `snooze` ("Adiar" / "Snooze").
4. Testes em `test/reminders.test.mjs`: alarme no horário certo, id guardado, cancelamento
   pelo sync seguinte, dose já feita, falha de `set()`, e o serviço não enfileirar nada.

## Testes

- `snoozeReminder` cria alarme `now + 10 min` com a mesma dose e anexa o id sem perder os
  ids antigos.
- `scheduleReminders` depois do adiamento cancela o alarme adiado e reagenda só a dose.
- Dose `done` e `set()` devolvendo 0 → nenhum alarme, lista intacta.
- Serviço: ação `snooze` não enfileira `meds`, não marca `done` e cria o alarme; com a dose
  já `done` no cache, não cria nada.

## Só pode ser validado no relógio

- Se a notificação aceita **três** ações na tela do sistema e como elas aparecem no Balance.
- Se o alarme adiado dispara com o app fechado e depois de reiniciar o relógio
  (`store: true` é o mesmo mecanismo dos lembretes atuais, mas o adiamento é criado pelo
  `app-service`, não pela página).
- `legacy/` (API 1.0): **não se aplica** — o app legacy não tem `app-service` nem alarmes.
