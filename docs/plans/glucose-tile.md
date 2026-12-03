# Plano — Última glicemia (CGM) no dashboard

- **Branch**: `feat/glucose-tile` (base: `feat/med-reminder-snooze`)
- **Status**: implementado nesta branch
- **Origem**: SparkyFitness v1.12.1 — `feat: add glucose timelines and saved display units +glucos CGM` (#3427)

## Problema

Quem usa CGM precisa ver o número no pulso, não no celular. O SparkyFitness já guarda a
série de glicemia e a unidade preferida; o relógio não mostra nada.

## Regra

- Cartão no dashboard: **Glicemia 112 mg/dL**, com a hora da última leitura e uma seta de
  tendência (`↑ ↓ →`) quando o servidor mandar.
- Somente leitura. O relógio não digita glicemia — isso é medição, não registro manual.
- Sem CGM configurado (`Today.glucose === null`), o cartão não aparece (nem linha vazia).

## Contrato de dados

```
Today.glucose: { value, unit: 'mg/dL' | 'mmol/L', at, trend: 'up'|'down'|'flat'|null } | null
```

**A confirmar** (spike): a rota de leitura. Candidatas: `GET /api/glucose/entries?limit=1` ou
um campo novo no `daily-summary`. O spike decide entre (a) incluir no `daily-summary`
(preferível: um request a menos no sync) ou (b) request extra com `opt(...)`, como ciclo e
jejum. Registrar aqui a escolha e o formato da resposta.

Conversão de unidade: mostrar exatamente o que o servidor devolve (`unit`); não converter no
relógio, para não divergir da preferência salva.

## Passos

1. Spike: confirmar rota, formato e se a unidade vem junto.
2. `app-side/api.js` e `utils/direct-sync.js`: ler a glicemia (com `opt`, tolerante a
   instância sem CGM) e montar `Today.glucose`.
3. `page/index.js`: cartão condicional, sem ocupar espaço quando não há leitura.
4. `CONTRACT.md`: bloco `Today` ganha `glucose`.
5. i18n: `dash.glucose`, `glucose.trendUp/Down/Flat` se houver texto.
6. Testes: `test/api.test.mjs` e `test/direct-sync.test.mjs` (com e sem glicemia),
   `test/pages.test.mjs` (cartão presente/ausente).

## Testes

- `Today.glucose` montado a partir da fixture (valor, unidade, hora, tendência).
- Instância sem CGM (404/erro) → `glucose: null` e o sync continua funcionando.
- Dashboard com `glucose: null` não cria o cartão; com dado, mostra valor + unidade.

## Só pode ser validado no relógio

- Legibilidade do número grande no Balance e no Band 7.
- Se a leitura fica velha entre syncs: decidir se o cartão mostra "há X min" ou só a hora.

## `legacy/` (API 1.0)

Não planejado: o legacy desenha o dashboard com widgets fixos e o cartão condicional exigiria
recalcular o layout. Vira plano próprio se necessário.
