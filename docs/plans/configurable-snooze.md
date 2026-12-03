# Plano — Tempo do adiamento configurável

- **Branch**: `feat/configurable-snooze` (base: `feat/med-reminder-snooze`, PR #8)
- **Status**: implementado
- **Origem**: SparkyFitness v1.11 — follow-up do `feat(mobile): add configurable "Remind in" medication snooze` (#3005)

## Problema

O PR #8 deu ao relógio a ação **Adiar**, mas com **10 minutos fixos**. No app Android o
"Remind in" é uma preferência: quem está a 5 minutos do remédio quer 5, quem está longe quer
30. Hoje o usuário do relógio não tem essa escolha, e a constante `SNOOZE_MINUTES` só muda
com código.

## Regra

- A escolha fica **no app do celular** (página de configurações do Zepp, que só abre no
  telefone): **"Adiar lembrete por"** com as opções **5, 10, 15 e 30 minutos** (padrão **10**,
  igual ao PR #8). O relógio **não** ganha tela de configuração — ele apenas lê o valor.
- No app Android do SparkyFitness o "Remind In" é uma preferência local do telefone
  (`medicationReminderSnoozeMinutes`, AsyncStorage), que não chega ao servidor; por isso a
  preferência do relógio é gravada na página de configurações do app no celular e viaja no
  `config` do sync, em vez de vir da API.
- O valor escolhido viaja para o relógio no `config` que o `app-side` já devolve no sync e
  fica em `localStorage['config'].snoozeMinutes`.
- No **sync direto por Wi‑Fi** (`utils/direct-sync.js`) o envio não passa pelo `app-side`:
  depois de um envio bem-sucedido a página pede só o `config` (método `config`, sem rede) em
  segundo plano e o salva. Não bloqueia o envio; sem o celular acessível, mantém o último
  valor salvo (ou 10).
- O alarme adiado usa esse valor. **Nada mais muda**: a ação continua sem tocar na fila nem
  no cache do dia, `snooze` continua interno do relógio e a dose continua pendente.
- Sem configuração (cache antigo, JSON corrompido ou valor fora da faixa), vale **10
  minutos**. O comportamento do PR #8 permanece idêntico por padrão.
- A mudança é **aditiva**: esta branch não altera a branch nem o PR #8; apenas lê a
  preferência onde o adiamento é criado.

## Contrato de dados

Nada muda em `CONTRACT.md` nem no servidor (`snooze` nunca é enviado). O único campo novo é
interno do relógio:

```
config = { server, apiKey, sensorMode, snoozeMinutes }   // localStorage['config']
```

- `snoozeMinutes`: inteiro em `[1, 60]`; fora disso ou ausente → `10`. O padrão e a faixa
  ficam em **um único lugar**, `utils/snooze.js` (`SNOOZE_DEFAULT`, `SNOOZE_MIN`,
  `SNOOZE_MAX`, `clampSnooze`), importado pelo `app-side` e por `utils/reminders.js`.
- `setting/index.js` (app no celular) grava com
  `settingsStorage.setItem('snoozeMinutes', String(v))` e mostra 10 quando não há valor.
- `app-side/index.js` devolve `snoozeMinutes: Number(settingsLib.getItem('snoozeMinutes')) || 10`.
- `utils/reminders.js` resolve o valor ao criar o alarme:

```js
SNOOZE_MINUTES = 10
configuredSnoozeMinutes() -> 1..60 (lê localStorage['config'], tolerante a JSON inválido)
snoozeReminder(dose, minutes = configuredSnoozeMinutes(), now = new Date()) -> alarmId | 0
```

O parâmetro `minutes` continua existindo para testes e chamadas explícitas; quando omitido,
usa a configuração.

## Passos

1. `setting/index.js`: novo cartão "Lembretes de remédio" com o `Select` "Adiar lembrete por"
   (5/10/15/30 min), lendo `s.getItem('snoozeMinutes') || '10'` e gravando no `onChange`. A
   página é a do app no celular (nada é exibido no relógio) e é PT-BR (rótulos literais),
   então não entra chave nova em `.po`.
2. `app-side/index.js`: incluir `snoozeMinutes` no objeto `config` devolvido ao relógio.
3. `utils/reminders.js`: `configuredSnoozeMinutes()` lendo `localStorage` direto (sem importar
   `utils/direct-sync.js`, para o `app-service` não puxar o cliente HTTP) e `snoozeReminder`
   usando esse valor como padrão.
4. `app-service/med_reminder.js`: **sem mudança de lógica** — continua chamando
   `snoozeReminder(p.dose)`; o valor configurado é resolvido dentro de `utils/reminders.js`.
5. `app-side/index.js`: extrair `readConfig()` e aceitar `method: 'config'` (só devolve o
   `config`, sem chamar a API) para o refresh do sync Wi‑Fi.
6. `page/index.js`: no caminho direto, após o sucesso do `directSync`, chamar
   `this.request({ method: 'config' }, { timeout: 5000 })` sem `await` e salvar o `config`.
   Só depois do sucesso Wi‑Fi, para não duplicar request no fallback BLE.
5. `docs/plans/README.md`: status do plano.
6. Testes (abaixo).

## Testes

- `test/reminders.test.mjs`:
  - `config.snoozeMinutes = 5` → alarme em `now + 5 min`; `30` → `+30 min`.
  - Sem `config`, config corrompida ou `snoozeMinutes` inválido (`0`, `-1`, `999`, `"abc"`)
    → `+10 min`.
  - `snoozeReminder(dose, 7)` explícito continua vencendo a configuração.
  - O id do alarme adiado continua entrando em `localStorage['alarms']` e sendo cancelado
    pelo `scheduleReminders` seguinte (comportamento do PR #8 preservado).
- `test/setting.test.mjs`: o `Select` lista 5/10/15/30, o padrão é `10` e o `onChange`
  persiste `snoozeMinutes`.
- `test/api.test.mjs` (ou teste do `app-side`): `config` inclui `snoozeMinutes` e cai em `10`
  quando a preferência está vazia.
- `test/pages.test.mjs`: o sync salva `config.snoozeMinutes` no `localStorage` junto com
  servidor/API key; no Wi‑Fi direto o config é buscado à parte e salvo, e a falha do celular
  não derruba o envio nem apaga o valor salvo.
- `test/side.test.mjs`: `method: 'config'` devolve as preferências sem chamar `fetch`.

## Só pode ser validado no relógio

- Se o `app-service` enxerga o mesmo `localStorage['config']` gravado pela página (é o
  requisito para o adiamento usar a preferência com o app fechado).
- Se a preferência só passa a valer **depois de um sync** (o `config` chega do celular pelo
  BLE; no Wi‑Fi direto o valor é o que o relógio já tinha). O cartão já avisa "o relógio
  aplica no próximo lembrete adiado, depois de sincronizar".
- Se a notificação continua com as **três** ações e o alarme adiado dispara no novo intervalo
  com o app fechado.

## `legacy/` (API 1.0)

**Não se aplica**: o legacy não tem `app-service` nem alarmes, logo não tem adiamento.
A página de configurações do legacy não ganha o campo.

## Fora de escopo

- Adiar com valor por dose ou por medicamento (o Android permite por lembrete; aqui seria
  outro plano e outro contrato).
- Enviar o adiamento ao servidor ou registrar histórico de adiamentos.
- Mudar o tempo de um alarme já adiado: a próxima criação usa o valor novo, a já agendada
  mantém o intervalo com que foi criada.
