# Plano — Peso do dia no relógio

- **Branch**: `feat/weight-checkin` (base: `feat/med-reminder-snooze`)
- **Status**: implementado nesta branch
- **Origem**: SparkyFitness v1.10 — `feat(goals): support weekly weight change targets` (#3067) e `weight trend, weekly rate and projected goal date` (#2865)

## Problema

O relógio mede passos, FC, sono e calorias, mas o peso — que o SparkyFitness usa para meta
semanal, IMC e tendência — só entra pelo celular ou por balança integrada. Quem não tem
balança conectada não registra peso nenhum.

## Regra

- Nova tela `page/list.js` → aba **Peso** (`weight`), com o valor de hoje em kg e ajuste por
  toque: `−0,1`, `+0,1`, `−1`, `+1` e **Salvar**.
- O primeiro toque parte do último peso conhecido (`Today.weight.last`) ou de 70 kg.
- Salvar enfileira `weight` com o valor; o total do dia é atualizado no cache na hora.
- Nada de teclado numérico: o relógio não tem, e digitar três dígitos na coroa é pior que
  ajustar.

## Contrato de dados

```
| weight | `{ weight_kg: number, unit: 'kg' }` |
```

`Today.weight: { value, date, last } | null` — valor de hoje (se já registrado) e o último
conhecido para partir o ajuste.

**A confirmar** (spike): rota de medidas da instância — `POST /api/measurements` com
`{ entry_date, weight, unit }` (o app Android usa `/api/measurements`). Se a instância exigir
`measurement_type`/`source`, registrar o corpo exato aqui.

## Passos

1. Spike: confirmar rota/corpo e como o `daily-summary` devolve o peso (ou se é preciso
   `GET /api/measurements?date=`).
2. `page/list.js`: aba `weight` em `TABS` + `SCREENS.weight` com ajuste e salvar; `pick`
   devolve o tamanho da fila (o toast de "Registrado" já existe).
3. `page/index.js`: cartão com o peso de hoje.
4. `utils/queue.js`: `addWeight(kg)` atualizando `today.weight` (espelho de `addWater`).
5. `app-side/api.js` e `utils/direct-sync.js`: `SENDERS.weight` e leitura do peso no `Today`.
6. i18n: `list.weight`, `dash.weight`, `weight.saved`.
7. Testes: ajuste, salvar, fila, envio, leitura do resumo, cartão.

## Testes

- Ajustes somam/subtraem 0,1 e 1; salvar enfileira uma vez e atualiza `today.weight`.
- Dois salvamentos no mesmo dia não duplicam o total (o cache guarda o último).
- Sync BLE e Wi-Fi enviam `weight_kg` e `entry_date`.
- Sem cache (`today` nulo), a aba mostra o texto de sincronizar.

## Só pode ser validado no relógio

- Precisão do toque em botões de 64 px na tela de 194 px (Band 7): talvez caibam só 4 botões.
- Se o servidor converte kg ↔ lb conforme a preferência do usuário e se o relógio deve
  mostrar a unidade dele.

## `legacy/` (API 1.0)

Aplicável; fazer junto se o layout em `hmUI` couber em 4 botões (mesmo caminho do #6).
