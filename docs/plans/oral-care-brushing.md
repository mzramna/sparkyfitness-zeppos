# Plano — Timer de escovação e registro de cuidado bucal

- **Branch**: `feat/oral-care-brushing` (base: `feat/med-reminder-snooze`)
- **Status**: implementado nesta branch
- **Origem**: SparkyFitness v1.12.1 — `feat(oral-care): oral care tracking, brushing timer, reports, and sync` (#3474)

## Problema

Cuidado bucal é uma categoria nova do SparkyFitness (contagem de escovações, tempo e
relatórios). O relógio é o lugar natural para o timer — a pessoa escova longe do celular — e
hoje o app não registra nada disso.

## Regra

- Nova página `page/oral-care.js`: botão **Iniciar escovação**, cronômetro de 2 min (padrão
  do servidor) e **Concluir**.
- Concluir enfileira um item `oral` com duração e hora; o envio acontece no sync normal
  (fila offline, como água/remédio).
- Sem alarme e sem `app-service`: a página só conta o tempo em memória e enfileira no fim.
  Fechar a página antes de concluir descarta a sessão (nada vai para a fila).
- O dashboard ganha um cartão com a última escovação do dia (`T.oral`), no mesmo padrão dos
  outros cartões.

## Contrato de dados

`CONTRACT.md` ganha a linha:

```
| oral | `{ kind: 'brushing', duration_seconds, completed_at }` |
```

`Today.oral: { count, last_at } | null` (contagem do dia + último horário).

**A confirmar** (spike, antes de codar): rota e corpo do registro de cuidado bucal na
instância — provavelmente `POST /api/oral-care/entries` ou `/api/v2/oral-care/...`, com
`entry_date`, `type` e `duration_seconds`. Registrar no plano o que a instância devolveu.
Enquanto o endpoint não estiver confirmado, a feature **não sai do plano**.

## Passos

1. Spike: confirmar rota/corpo; capturar um exemplo de resposta e colar no plano.
2. `page/oral-care.js` + entrada no `app.template.json` (`page.pages`).
3. `page/index.js`: cartão abrindo a página, com `count`/`last_at`.
4. `utils/queue.js`: nada a mudar (`push` já serve); `app-side/api.js` e
   `utils/direct-sync.js`: `SENDERS.oral`.
5. `app-side/api.js`: ler o resumo do dia (`Today.oral`) e o `app-side/index.js` já repassa.
6. i18n: `dash.oral`, `oral.start`, `oral.done`, `oral.title`.
7. Testes: timer (avança, conclui, fecha), fila, envio BLE/Wi-Fi, cartão no dashboard.

## Testes

- Iniciar → concluir enfileira `oral` com `duration_seconds > 0` e `completed_at` ISO.
- Fechar antes de concluir não enfileira nada.
- Sync BLE e Wi-Fi enviam o mesmo corpo.
- Timer sem `setInterval` disponível no fake: usar `Date.now()` e só atualizar o texto no
  tick do sistema, para o teste conseguir avançar o relógio.

## Só pode ser validado no relógio

- Se a tela permanece acesa durante os 2 minutos (o `@zos/display` pode exigir
  `setWakeUpTime`); sem isso o timer serve só para sessões curtas.
- Se o servidor recomputa a contagem do dia a partir das entradas.

## `legacy/` (API 1.0)

Não planejado nesta rodada: o legacy não tem `VIEW_CONTAINER` e a página nova exigiria o
layout em `hmUI` duplicado. Se o usuário pedir, vira plano próprio (`legacy-oral-care`).
