# fix/oral-picker-page

## Escopo
`WIDGET_PICKER` nativo do "Ajustar tempo" do cuidado bucal sai de `page/oral-care.js` e vai para a página própria `page/oral-picker.js`.
Achados no emulador (Zepp OS 2.1.3, Balance): apagar/esconder o picker deixa a tela preta (só sai quando a página é destruída); a barra nativa com ✓ ocupa y>=383 e o OK antigo (y=350, h 56) invadia; `picker_cb` chega só com `(picker, 2)`.
Decisão do usuário: manter o seletor nativo.

## Passos
1. Testes que falham + este handoff.
2. `page/oral-picker.js` (sem `export`), `oral-care` navega por `replace` com contexto em `params` (JSON) e entende o retorno; remove `renderPicker`/`pick`.
3. Registro em `app.template.json`/`app.json`, i18n reaproveitado (`oral.adjust/min/sec/ok`).

## Pendências (só no relógio)
- `picker_cb(picker, event_type, column_index, select_index)` (doc API 3.0+): a leitura do valor escolhido só foi coberta com o fake; o simulador não entrega coluna/índice.
- Posição do OK (y 305..361) acima da barra nativa e o comportamento do ✓ nativo.
