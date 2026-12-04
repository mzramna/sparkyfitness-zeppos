# Plano — sync Wi-Fi que falha no meio não reenvia a fila inteira pelo BLE

Status: implementado
Branch: `feat/direct-sync-partial-retry`
Base: `feat/watch-health-metrics` (pilha do PR #14)

## Problema

O sync direto por Wi-Fi (`utils/direct-sync.js`) envia as entradas da fila uma a uma e
só descartava os ids confirmados no **fim**, junto com o `today`. Qualquer falha antes
disso — um POST recusado no meio da fila, ou até um GET do `today` depois de a fila
inteira já ter sido gravada — fazia `directSync` lançar. O `page/index.js` tratava
qualquer rejeição como "Wi-Fi indisponível" e chamava o BLE com `load()`, ou seja, com
a **fila inteira**, incluindo o que o servidor já tinha aceitado. Como
`POST /api/v2/measurements/water-intake`, `POST /api/food-entries/` e `POST /api/mood`
não são idempotentes, o resultado era água, refeições e humor duplicados.

Duas falhas distintas, mesmo sintoma:

1. **Falha no meio do envio**: as entradas anteriores já foram gravadas, mas os ids
   confirmados eram perdidos junto com a exceção.
2. **Falha ao baixar o `today`**: todas as entradas foram gravadas e o erro vinha
   depois; o BLE reenviava a fila completa mesmo assim.

## Contrato (o que muda)

`directSync(entries)` deixa de lançar depois de começar a gravar. Passa a devolver:

```
{ synced: string[], today: Today | null, sensorMode, config, error?: string }
```

- `synced`: ids que o servidor confirmou (2xx) — como no `app-side`, inclui os `health`
  descartados fora do modo `direct`.
- `error`: mensagem da falha; `today` vem `null` ou ausente quando a falha aconteceu
  depois das gravações.
- O envio para no primeiro erro, então o que falta enviar são **exatamente** as entradas
  cujo id não está em `synced`; não é preciso devolver outro campo para isso.
- `directSync` continua lançando apenas quando não há `server`/`apiKey` (nada foi
  gravado; `canDirectSync()` já barra esse caminho).

A página, no fallback:

1. remove da fila **só** os ids de `synced`;
2. manda ao BLE **apenas** as entradas fora de `synced` (nunca `load()` inteiro);
3. se o BLE também falhar (celular fora de alcance), mantém as confirmações do Wi-Fi e
   mostra o erro — senão o próximo sync reenviaria o que já está no servidor;
4. se o BLE confirmar todo o resto, o erro do Wi-Fi é omitido: nada ficou para trás.

Continua havendo um risco residual e conhecido: se o servidor gravar a entrada que
falhou e a resposta se perder, essa **única** entrada é reenviada pelo BLE. Sem chave de
idempotência no servidor não há como evitá-lo; a garantia desta correção é que nada
**confirmado** é reenviado.

## Passos

1. `utils/direct-sync.js`: acumular `synced` a cada 2xx e, no erro de uma entrada,
   devolver `{ synced, error }` em vez de lançar; extrair o cache do dia para
   `fetchToday(call, sensorMode)` (mesmo nome do `app-side`) e chamá-lo num `try` que
   devolve `{ synced, today: null, error }` — depois das gravações nada mais pode
   derrubar o sync.
2. `page/index.js`: `doBleSync(entries = load())` recebe a lista a enviar; `doSync`
   manda ao BLE as entradas fora de `synced` e junta as confirmações; falha do BLE não
   descarta as confirmações do Wi-Fi e o erro do Wi-Fi só aparece se algo ficou para trás.
3. `legacy/` (API 1.0): não tem `directSync` (só `canDirectSync`, sem uso), então o
   caminho de Wi-Fi não existe lá — nada a mudar.
4. Documentar a resposta em `CONTRACT.md`, `CLAUDE.md` (regra de sync) e `HANDOFF.md`.

## Testes

- `test/direct-sync.test.mjs`:
  - falha no meio da fila: primeiro POST 200, segundo 500 → `synced` só com o
    confirmado, `error` da falha, `today` ausente e nenhum GET do `today` feito;
  - falha só no `today` (todos os POSTs 200) → `synced` completo e `today: null`: nada
    sobra para reenviar.
- `test/pages.test.mjs`: sync direto com duas águas na fila, a segunda falhando no
  servidor → o BLE recebe **uma** entrada (a não confirmada) e a fila zera sem erro;
  com o BLE fora de alcance, sobra na fila só a não confirmada e o erro aparece; o caso
  de Wi-Fi indisponível continua mandando a fila toda e mostra `N dash.sent`.

## Só pode ser validado no relógio

- Comportamento real do `fetch` do relógio em queda no meio do envio (timeout vs.
  resposta HTTP) e o tempo até o BLE assumir.
- Se o SparkyFitness já grava a entrada quando a conexão cai antes da resposta (o
  risco residual descrito acima).
