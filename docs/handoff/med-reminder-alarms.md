# Handoff — `fix/med-reminder-alarms`

Apagar este arquivo no último commit do PR.

## Escopo

Lembrete de remédio parou de alertar na hora certa. Tornar o agendamento robusto (modern e
`legacy/`): falha na busca de remédios preserva os alarmes e avisa; janela de 7 dias; cancelamento
por `getAllAlarms()` (sem fantasmas); `med_reminder` não notifica dose já feita.
Plano completo: `docs/plans/med-reminder-alarms.md`.

## Passos

- [x] Plano + linha na tabela de `docs/plans/README.md` + este handoff
- [ ] 1. Testes que reproduzem C1 (falha → `[]`) e C3 (fantasmas); `getAllAlarms` no fake (Haiku)
- [ ] 2. `fetchAlarms` 7 dias e `null` em falha — `app-side/api.js` + `utils/direct-sync.js` (Sonnet)
- [ ] 3. `utils/reminders.js`: `getAllAlarms()` ∪ ids, `MAX_ALARMS = 30` (Haiku)
- [ ] 4. `page/index.js`: agenda só array; toast `dash.remindersStale` (Haiku)
- [ ] 5. `app-service/med_reminder.js`: não notifica dose `done` (Haiku)
- [ ] 6. legacy: app-side, page/index, page/list, utils/reminders, i18n (Sonnet)
- [ ] 7. `CONTRACT.md`, `HANDOFF.md`, status da tabela (Haiku)
- [ ] 8. `npm test` + `node scripts/build.js --api all --verify`
- [ ] Code review Opus; tratar achados; commit final apagando este handoff

## Pendências / riscos

- Limite de alarmes por app **NÃO verificado** (doc não cita); teto 30 é conservador.
- `hmApp` (API 1.0) listar alarmes: **NÃO verificado** (doc 1.0 deu 404) → legacy só cancela ids guardados.
- Teste `test/api.test.mjs:206` muda de expectativa (`[]` → `null`): é a correção, não regressão.
- Só no relógio: disparo real, notificação Tomei/Pular/Adiar, economia de energia, `getAllAlarms`
  após `zeus preview`, legacy `alarmNew`. Vai para o checklist "Só no relógio" do PR.
