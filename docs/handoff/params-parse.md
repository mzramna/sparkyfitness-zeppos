# Handoff: fix/params-parse (issue #58)

## Escopo
`onInit` de `page/index.js` e `page/list.js` lançava `SyntaxError` com `JSON.parse('undefined')` (replace sem parâmetros entrega o texto 'undefined'). Uma função `readParams` em `utils/params.js` (pura) agora lê os parâmetros em todas as páginas que os recebem.

## Passos
1. Testes que falham (`test/params.test.mjs`).
2. `utils/params.js` + uso em index, list, oral-care, oral-picker.
3. Auditoria: `legacy/page/list.js` tinha try/catch, mas `'null'`/`'5'`/`'[1]'` viravam params não-objeto e `this.params.page` lançava (corrigido no review, mesma regra do `readParams`); leituras de storage (`utils/queue.js` `read`, `reminders`, `direct-sync`, `oral-care`) já em try/catch, cobertas no runtime estrito com o texto 'undefined'; `legacy/page/index.js` e `fasting.js` sem onInit; `app-service/med_reminder.js` com try/catch; `secondary-widget` sem parâmetros.

## Pendências
- Só no relógio: abrir o painel após `replace` sem parâmetros e confirmar o painel completo.
- Remover este handoff no último commit.
