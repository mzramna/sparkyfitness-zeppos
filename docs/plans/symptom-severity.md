# Plano — Severidade do sintoma (1–5)

- **Branch**: `feat/symptom-severity` (base: `feat/med-reminder-snooze`)
- **Status**: implementado nesta branch
- **Origem**: SparkyFitness v1.11 — `feat(symptoms): track impact over time next to severity` (#3031) e `symptom severity chart, calendar and episode detail` (#2943)

## Problema

Hoje tocar num sintoma enfileira `{ symptom_id, name }` e o servidor grava o registro sem
intensidade. No SparkyFitness a severidade é o dado que alimenta o gráfico de sintomas; sem
ela, o registro do relógio fica incompleto e não aparece nas análises.

## Regra

- Depois de escolher o sintoma, a lista mostra **1–5** (Leve → Severo) e o toque envia
  `severity` junto do registro.
- A tela de sintomas (`page/list.js`, `SCREENS.symptom`) passa a navegar para
  `SCREENS.symptom_severity` (mesmo padrão de `meal`/`dose`: `leaf: 'symptom'`), com 5 linhas.
- `utils/direct-sync.js` precisa do mesmo campo (paridade do sync Wi-Fi, como no #7).

## Contrato de dados

`CONTRACT.md`, item `symptom`:

```diff
-| symptom | `{ symptom_id, name }` |
+| symptom | `{ symptom_id, name, severity: 1..5 }` |
```

`app-side/api.js` e `utils/direct-sync.js`: `POST /api/v2/symptoms/entries` com
`severity` no corpo. **A confirmar**: nome exato do campo aceito pelo servidor
(`severity` vs. `severity_level`) — checar `SparkyFitnessServer` antes de codar e registrar
a resposta no plano.

## Passos

1. Spike curto: ler a rota/entrada de `symptoms/entries` no servidor e fixar o nome do campo.
2. `page/list.js`: nova tela `symptom_severity` (leaf `symptom`) e `pick` com `severity`.
3. `page/index.js`: o cartão de sintomas continua abrindo a lista (sem mudança de layout).
4. `app-side/api.js` + `utils/direct-sync.js`: enviar o campo novo.
5. i18n: `severity.1`…`severity.5` nos dois `.po`; o teste de i18n exige a lista em
   `DYNAMIC` (`test/i18n.test.mjs`).
6. Testes: `test/pages.test.mjs` (navegação e item da fila), `test/api.test.mjs` e
   `test/direct-sync.test.mjs` (corpo enviado).

## Testes

- Tocar no sintoma abre a tela de severidade; tocar em 3 enfileira `{ symptom_id, name, severity: 3 }`.
- Backend BLE e Wi-Fi enviam `severity` no corpo.
- Sintoma arquivado continua fora da lista (comportamento atual preservado).

## Só pode ser validado no relógio

- Caber 5 linhas + cabeçalho na tela de 194 px do Band 7 (usar paginação se não couber).
- Se o servidor aceita `severity` sem `logged_at`/`source` alterados.

## `legacy/` (API 1.0)

Aplicável: o legacy tem a mesma lista de sintomas e o mesmo `app-side`. Fazer junto, como no #6.
