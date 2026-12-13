# Handoff — fix/legacy-dose-date (issue #73)

## Escopo
Legacy (API 1.0): dose marcada como Tomei/Pulei ia com `date` = dia do toque. A lista de remédios mostra hoje e amanhã juntos, então marcar a dose de amanhã gravava `entry_date` de hoje e "fechava" a dose de hoje no servidor.

## Feito
- `legacy/utils/queue.js`: `push(type, data, d, date = localDate(d))` — dia do registro separado do momento (`ts`/`time` continuam o toque).
- `legacy/utils/time.js`: `doseDate(iso, now)` (dia local da dose; sem horário válido, hoje) e `doseDay(iso, now, t)` ('' hoje, "Amanhã", ou `dd/mm`).
- `legacy/page/list.js`: tela `dose` grava com `doseDate(d.scheduled_for)`; aba `meds` prefixa o dia nas doses que não são de hoje.
- `legacy/lib/strings.js` regenerado (`day.*` entra no pacote 1.0 por causa de `day.tomorrow`).
- Testes em `test/legacy.test.mjs`.

## Pendências
- Code review (outro agente).
- Último commit do PR apaga este arquivo.
- Só no relógio: ver no PR.
