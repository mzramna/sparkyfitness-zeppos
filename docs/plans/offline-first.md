# Registrar no relógio sem sync e enviar depois (#100)

## Problema
Sem um sync do dia, o app só oferecia "Sincronize" (modern) ou mostrava o dia anterior como hoje (1.0), e quase nada podia ser registrado.

## Contrato
- Dia `local: true` (ver `CONTRACT.md`, "Cache e seleção no relógio"): sem leituras do servidor.
- Celular lembra os ids gravados (`sentIds`, 500) e confirma o reenvio sem `POST`.
- Wi-Fi direto tira da fila cada item confirmado.

## Passos
1. `utils/queue.js` `viewDay`; `legacy/utils/queue.js` `loadToday` com dia local.
2. Painel, listas, jejum e widget usando o dia local, nos dois pacotes.
3. `app-side/sent.js` e `legacy/app-side/sent.js`.

## Testes
`test/offline.test.mjs` e os testes de página.

## Só no relógio
- Posição do aviso e dos botões no painel sem sync (modern e 1.0).
- Registrar com o celular desligado, sincronizar depois e conferir no SparkyFitness, sem duplicata.

## Fora do escopo
- Um item recusado pelo servidor (HTTP 4xx) continua parando a fila.
- Celular gravou, a resposta se perdeu e o reenvio foi pelo Wi-Fi: ainda pode duplicar.
- Handshake do 1.0 sem prazo (#84): não duplica mais, mas continua sem timeout.
