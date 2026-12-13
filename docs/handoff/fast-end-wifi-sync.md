# Handoff: fix/fast-end-wifi-sync (#71)

## Escopo
Só a #71: no sync Wi-Fi (`utils/direct-sync.js`), o `fast_end` engolia qualquer falha do
`GET /api/fasting/current` (`.catch(() => null)`) e tirava o fim do jejum da fila sem o `POST /api/fasting/end`.

## Feito
- `utils/direct-sync.js`: sem o `.catch`. Erro do GET (rede, prazo de 15 s, 4xx/5xx) sobe, o sync para ali
  e o item fica na fila, como no app-side (`app-side/api.js`, `SENDERS.fast_end`).
- "Sem jejum ativo" continua contando como enviado: o servidor responde `200 null`
  (`SparkyFitnessServer/routes/fastingRoutes.ts`, `GET /current`), igual ao teste do app-side.
- `test/direct-sync.test.mjs`: teste novo cobrindo GET com 500, 401, fetch rejeitado (offline) e prazo
  estourado (o item e os seguintes ficam fora de `synced`), mais o caminho feliz. O teste antigo de
  "sem jejum ativo" passou a usar `200 null` no lugar de `404`, que é o que o servidor manda.
- `legacy/` não tem sync Wi-Fi (`legacy/utils/direct-sync.js` só guarda config); `legacy/app-side` já não engolia o erro.

## Pendências
- Code review por agente Opus que não desenvolveu a branch.
- Último commit do PR apaga este handoff.

## Só no relógio
- Encerrar o jejum no relógio, sincronizar pelo Wi-Fi com a rede caindo no meio: o fim do jejum continua
  na fila e vai no próximo sync.
