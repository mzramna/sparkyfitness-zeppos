# Plano — lembrete de remédio robusto (`fix/med-reminder-alarms`)

Status: implementado (pendente de validação no relógio)

## Problema

Relato do usuário: "o lembrete de remédios parece que parou de alertar na hora certa".

Evidência no código (`main` em 9dfccb3):

1. **Falha silenciosa apaga todos os alarmes.**
   - `app-side/api.js:176-184` (`fetchAlarms`) e `utils/direct-sync.js:174-184` (cópia do relógio)
     fazem `opt(call('GET', MEDS_PATH), [])` e `opt(call('GET', '/api/v2/medications/entries?...'), [])`.
     Se o GET de remédios falhar (timeout, 5xx, servidor reiniciando), `fetchAlarms` devolve `[]`.
   - `page/index.js:185-188`: quando o `day` chegou, chama `scheduleReminders(alarms)`.
   - `utils/reminders.js:24-33`: `scheduleReminders` cancela **todos** os ids guardados e cria
     alarmes só para a lista recebida. Com `[]`, o relógio fica sem nenhum lembrete.
   - O toast mostra "N enviados" (`page/index.js:189`), sem sinal de erro.
   - Se só o GET de `entries` falhar, todas as doses viram `done:false`: alarme para dose já tomada.
   - O teste `test/api.test.mjs:206` ("falha na rede vira lista vazia") **trava** esse comportamento.
2. **Janela curta.** `fetchAlarms` cobre só hoje + amanhã (comentário `shortcut:` em
   `utils/reminders.js:2`). Os alarmes só são recriados num sync completo (`page/index.js` →
   botão Sincronizar). Sem sincronizar por 2+ dias, nada alerta.
3. **Alarmes fantasmas/duplicados.** `scheduleReminders` só cancela os ids de
   `localStorage['alarms']`. Os alarmes são `store: true` (persistem após reboot). Se o storage for
   limpo (reinstalação via `zeus preview`, storage corrompido → `readAlarms` devolve `[]`), os
   alarmes antigos continuam no sistema e o próximo sync cria outros por cima.
4. **`legacy/` (API 1.0)** tem o mesmo padrão:
   - `legacy/app-side/api.js:60-61`: `opt(..., [])` para remédios e entradas; `fetchToday` monta
     `doses` de hoje+amanhã (`legacy/app-side/doses.js:39-43`).
   - `legacy/page/index.js:211-215`: `scheduleReminders(today.doses)` → com `[]` cancela tudo.
   - `legacy/page/list.js:16-30` (`markDone`): reagenda a partir de `T.doses` (hoje+amanhã).
   - `legacy/utils/reminders.js`: cancela só os ids guardados (não há `getAllAlarms` no 1.0).
5. **`app-service/med_reminder.js`**: ao disparar, notifica sem olhar se a dose já foi marcada
   (só o "Adiar" consulta `loadDay`). Com janela maior, uma dose tomada no celular depois do
   último sync continuaria tocando; o relógio só sabe o que está no cache do dia.

## Causas candidatas e como confirmar/descartar

| # | Causa | Como confirmar (teste) | Como descartar |
|---|---|---|---|
| C1 | GET de remédios falha e `scheduleReminders([])` apaga tudo | teste: rota `/medications` com 500 → `fetchAlarms` hoje devolve `[]` e o sync cancela os alarmes salvos (reproduz o bug antes de corrigir) | n/a — reprodutível em teste |
| C2 | Usuário ficou 2+ dias sem sincronizar | teste: doses só cobrem `[DAY, next(DAY)]` (já em `api.test.mjs:196`) | perguntar ao usuário a frequência de sync (só ele sabe) |
| C3 | Fantasmas/duplicados após limpar storage | teste: `alarms` no storage vazio + `_map` do fake com ids antigos → hoje sobram após `scheduleReminders` | no relógio, `getAllAlarms()` logo após um sync deve ter o mesmo tamanho que a lista agendada |
| C4 | Sistema não dispara em economia de energia / limite de alarmes | **só no relógio** | idem |
| C5 | Fuso: `scheduled_for` calculado no fuso do celular (`app-side/doses.js`) e lido em UTC segundos | revisão: `new Date(y,m-1,d,hh,mm).toISOString()` → `getTime()/1000` é consistente se celular e relógio estão no mesmo fuso | considerado improvável; não muda neste plano |

## Decisões (com evidência)

- **legacy: ids e janela em arquivo, não em SysPro.** A doc 1.0 de `hmFS.SysProSetChars`
  (docs.zepp.com/docs/1.0/reference/device-app-api/hmFS/SysProSetChars/) diz "Store temporary string,
  system reboot will clear" (confirmado) e não cita limite de tamanho (NÃO verificado). Por isso
  `alarms.json` e `alarm_doses.json` vão para arquivo, que persiste; `alarm_doses` guarda só doses
  agendáveis (não feitas e futuras), sem o teto de 30. Se `hmApp.alarmNew` persiste no reboot é
  NÃO verificado (a doc 1.0 de alarmNew deu 404): ver "Só no relógio". Migração: os ids que a
  versão anterior guardou em SysPro `'alarms'` são cancelados no primeiro agendamento e o SysPro é
  zerado (senão os alarmes de hoje+amanhã da versão antiga duplicariam).
- **Entrada sem `entry_date`** só conta como feita no 1º dia da janela (hoje); nos outros 6 dias
  exige `entry_date` igual ao dia. Se o servidor omite o campo é NÃO verificado.
- **legacy: sync busca `fetchToday` e `fetchAlarms` em paralelo** (`Promise.all`) para não somar
  round-trip ao timeout de 60 s do BLE.

- **API `@zos/alarm`** (typings `node_modules/@zeppos/device-types/dist/index.d.ts:6-251`,
  confirmado): `set(option)` devolve `0` em falha; `store: true` persiste após reboot e o id não
  muda; `cancel(id)` também remove a persistência; `getAllAlarms(): number[]` devolve **todos**
  os alarmes do mini programa, inclusive persistentes (`@version 3.0`, `@permissionCode device:os.alarm`).
  A permissão `device:os.alarm` já está em `build.config.js:11`.
- **Limite de alarmes por app: NÃO verificado.** A página
  https://docs.zepp.com/docs/reference/device-app-api/newAPI/alarm/set/ não cita limite. Por isso:
  teto conservador `MAX_ALARMS = 30` (os mais próximos primeiro) e `set()` que devolve `0` continua
  tolerado. Comentário `shortcut:` no código.
- **Janela: 7 dias** (hoje + 6). Cobre uma semana sem sync; com até ~4 doses/dia fica abaixo do
  teto. Cada dose é ~200 bytes → ≤ ~6 KB na resposta BLE. Uma chamada de `entries` com
  `fromDate=hoje&toDate=hoje+6` (o servidor já aceita intervalo, como hoje faz com 2 dias).
- **Falha na busca preserva os alarmes.** `fetchAlarms` passa a devolver `null` quando o GET de
  remédios **ou** de entradas falha (sem `opt`), sem derrubar o sync. Contrato: `alarms: null` =
  "não sei, não mexa"; `alarms: []` = "não há doses" (cancela). O relógio só chama
  `scheduleReminders` com array e mostra no toast que os lembretes não foram atualizados.
- **Cancelamento por `getAllAlarms()`.** Todo alarme deste app é lembrete de remédio (único uso de
  `set` em `utils/reminders.js`), então `scheduleReminders` cancela o que `getAllAlarms()` devolve
  (só alarmes vivos deste mini programa, segundo a doc). Os ids guardados ficam só como fallback
  quando `getAllAlarms` lança: id já disparado pode ter sido reaproveitado (NÃO verificado), e
  cancelá-lo às cegas poderia atingir outro alarme. Elimina fantasmas e duplicados.
- **Dose já feita não notifica.** `med_reminder` (ramo sem `status`) consulta `loadDay(date)` e,
  se a dose estiver `done`, sai sem notificar (mesma checagem que o "Adiar" já faz).
- **Adiado sobrevive ao sync.** Antes, o sync cancelava o alarme do "Adiar"; como a dose já passou,
  ela não ganhava alarme novo e o lembrete sumia. `snoozeReminder` guarda `{id, time, dose}` em
  `localStorage['snoozes']`; `scheduleReminders` mantém os adiados futuros cuja dose não veio `done`.
- **legacy (API 1.0):** `hmApp.alarmNew/alarmCancel`; listar todos os alarmes no API 1.0 **NÃO
  verificado** (a doc 1.0 deu 404 em docs.zepp.com) → no legacy fica só o cancelamento pelos ids
  guardados. Janela de 7 dias, `null` em falha e "preservar alarmes" entram no legacy.

## Contrato de dados

Resposta do sync (`app-side/index.js` e `utils/direct-sync.js`, idênticas):

```js
{ synced, catalog, day, alarms, sensorMode, config, error? }
// alarms: Dose[] (até 7 dias, ≤ MAX_ALARMS depois do filtro no relógio) | null (falha na busca)
// Dose = { medication_id, schedule_id, scheduled_for (ISO), label, dose_amount, dose_unit, done }
```

legacy (`legacy/app-side`): a resposta do sync ganha `alarms` (mesmo formato, `null` em falha);
`today.doses` continua hoje+amanhã para a lista na tela (sem mudança de UI).

Storage no relógio: `localStorage['alarms']` (modern) e `hmFS 'alarms'`/`alarms.json` (legacy)
continuam guardando ids; modern ganha `localStorage['snoozes']` (adiados pendentes). legacy ganha `alarm_doses` (as doses agendadas) para o `markDone` reagendar
sem encolher a janela para 2 dias.

i18n: chave nova `dash.remindersStale` ("lembretes não atualizados" / "reminders not updated") em
`page/i18n/*.po` e `legacy/lib/i18n.js`.

## Passos

1. **(Haiku)** Testes que reproduzem C1 e C3 antes da correção: `api.test.mjs` e
   `direct-sync.test.mjs` com `/medications` falhando; `reminders.test.mjs` com storage vazio e
   alarmes antigos no fake. Adicionar `getAllAlarms` ao fake (`test/helpers.mjs`, `test/hooks.mjs`).
   → verificar: os novos testes falham na `main`.
2. **(Sonnet)** `app-side/api.js` e `utils/direct-sync.js`: `fetchAlarms` com janela de 7 dias
   (`ALARM_DAYS = 7`), sem `opt` nos dois GETs, `catch` → `null`. Atualizar o teste
   `alarmes: falha na rede vira lista vazia` para esperar `null`. → paridade: mesmo resultado nos
   dois arquivos (teste em `direct-sync.test.mjs`).
3. **(Haiku)** `utils/reminders.js`: cancelar `getAllAlarms()` ∪ ids guardados; teto
   `MAX_ALARMS = 30` nos mais próximos; remover o `shortcut:` de hoje+amanhã. → testes do passo 1 passam.
4. **(Haiku)** `page/index.js`: `scheduleReminders` só com `Array.isArray(alarms)`; toast com
   `dash.remindersStale` quando `alarms === null` e não há `error`. Chave nova nos `.po`.
5. **(Haiku)** `app-service/med_reminder.js`: sem `status`, não notifica se `loadDay(date)` tem a
   dose `done`. Teste em `reminders.test.mjs` ou `pages.test.mjs` (onde o AppService já é testado).
6. **(Sonnet)** legacy: `legacy/app-side` (`fetchAlarms` 7 dias, `null` em falha, `alarms` na
   resposta do sync), `legacy/page/index.js` (agenda `res.alarms` só se array, toast),
   `legacy/utils/reminders.js` (guarda `alarm_doses`; função `markReminderDone(d)` reagenda a
   partir delas), `legacy/page/list.js` (`markDone` usa `markReminderDone`), `legacy/lib/i18n.js`.
   Testes em `legacy.test.mjs`.
7. **(Haiku)** Docs: `CONTRACT.md` (campo `alarms` e semântica de `null`), `HANDOFF.md` se citar a
   janela hoje+amanhã, status na tabela de `docs/plans/README.md`.
8. **(Haiku)** `npm test` e `node scripts/build.js --api all --verify`.

## Testes (critério de sucesso)

- `fetchAlarms` (app-side e direct-sync): 7 dias numa chamada só de `entries`; `null` se remédios
  **ou** entradas falham; `[]` se não há remédio.
- Sync com `alarms: null` não cancela nenhum alarme existente e o toast cita `dash.remindersStale`.
- `scheduleReminders` com storage vazio cancela os alarmes que `getAllAlarms()` devolve; sem
  `getAllAlarms` (lança) cai nos ids guardados; nunca passa de `MAX_ALARMS`.
- `med_reminder` não chama `notify` para dose `done` no cache do dia; continua notificando quando
  não há cache.
- legacy: mesmo trio (null preserva, 7 dias, `markDone` não encolhe a janela).
- Cobertura ≥90% linhas / ≥80% branches por arquivo nos diretórios medidos (`legacy/` não entra na
  medição de `scripts/test.mjs`; é coberto por testes dirigidos em `test/legacy.test.mjs`).

## Só no relógio

- legacy: após reiniciar o relógio, conferir que `hmApp.alarmNew` persiste (ou não) e que não ficam
  alarmes fantasmas/duplicados (NÃO verificado).

- Disparo real do alarme na hora da dose (inclusive dias 3–7 sem sync).
- Notificação com Tomei / Pular / Adiar.
- Comportamento em economia de energia / modo não perturbe.
- `getAllAlarms()` após um sync tem o tamanho esperado (sem fantasmas após `zeus preview`).
- Limite real de alarmes por app (`set` devolvendo `0` acima de algum número).
- legacy (API 1.0): disparo do `hmApp.alarmNew` e abertura de `page/list` com `reminder`.

## Fora de escopo

`debug:false`, `appId`, sync automático em segundo plano (reagendar sem o usuário abrir o app) —
vira outro plano se a janela de 7 dias não bastar.
