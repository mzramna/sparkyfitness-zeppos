# Handoff — `fix/wifi-direct-sync`

Este arquivo sai no último commit do PR.

## Escopo
- Prioridade de sincronização escolhida no app do celular: `phone-first` (padrão), `wifi-first`, `phone-only` ou `wifi-only`. O valor vai para `config.syncRoute`.
- Correção de duas falhas de hoje:
  - o Wi-Fi vem antes do celular;
  - uma falha no meio do sync Wi-Fi reenviava pelo celular entradas que já tinham sido gravadas.
- O plano completo, com evidências e decisões, está em `docs/plans/wifi-direct-sync.md`.
- Fora do escopo: lembretes (`med-reminder-alarms`), permissões (`sensor-permissions-impl`) e widget (`widget-black-screen`).

## Passos
- [x] Plano + linha na tabela + este handoff.
- [x] 1. `utils/sync-route.js` + testes (Haiku).
- [x] 2. `app-side`: `syncRoute` no `readConfig` e a marca `offline` (Haiku).
- [x] 3. `setting/index.js`: seletor com os 4 modos (Haiku).
- [x] 4. `utils/direct-sync.js`: `wifiStatus`, retorno parcial, prazo de 15 s (Sonnet).
- [x] 5. `page/index.js`: as rotas na ordem do modo, toasts e i18n, testes 4×3 (Sonnet).
- [x] 6. `CONTRACT.md`, `README.md`, status na tabela (Haiku).
- [x] 7. `npm test` + `node scripts/build.js --api all --verify` (Haiku).
- [ ] 8. Code review com Opus e tratamento de todos os achados.

## Pendências e riscos
- **NÃO VERIFICADO**: não há confirmação de que `globalThis.fetch` exista no Device App. A docs.zepp.com só documenta `fetch` no Side Service.
  - Sem `fetch`, `wifi-first` age como `phone-first`.
  - Sem `fetch`, `wifi-only` mostra o erro "indisponível neste modelo".
- A classificação dos erros da ZML (códigos 1/2/3 = celular indisponível, 4 = timeout) foi lida no código minificado da ZML 0.0.27 e reconfirmada no review em `dist/zml-app.js` (1/2/3 saem antes do envio). Falta confirmar no relógio.
- Legacy (API 1.0) continua só com o celular. O seletor não entra em `legacy/setting`.

## Só no relógio (vai para o checklist do PR)
- Celular sem internet (modo avião com Bluetooth ligado) → cai no Wi-Fi (NÃO VERIFICADO: que o `fetch` do Side Service rejeita nesse caso).
- Celular desconectado × conectado e o tempo até a rota reserva.
- Wi-Fi ligado × desligado; se existe `fetch` no relógio.
- HTTPS, certificado e URL local.
- Sync BLE lento sem acionar a reserva.
- Tela de configurações no app Zepp.
