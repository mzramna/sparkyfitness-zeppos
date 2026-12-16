# Plano: sistema de logs (relógio, side service e configurações)

**Status: implementado na `feat/logs` (decisões da seção 9: o dono escolheu seguir as recomendações em 2026-12-16). O que mudou em relação à proposta está na seção 10.** · Branch: `feat/logs` · Issue: #61

## 1. Problema

Os dois crashes recentes (#58 `SyntaxError: unexpected token: 'undefined'` no `onInit`; #59
`this._onSettingsChange is not a function` no side service) só foram achados com ADB + DevTools
remoto do WebView do app Zepp. Hoje:

- **Relógio (modern):** nenhum log. Há ~45 `catch` em `page/`, `utils/`, `app-service/` e
  `secondary-widget/` que engolem o erro em silêncio (ex.: `page/index.js` `topUpReminders`,
  `collectHealth`, `scheduleReminders`; `app-service/med_reminder.js` param inválido;
  `page/oral-care.js` `commit()`; `utils/reminders.js` `getAllAlarms`). O erro do sync vira um
  toast (`errText`) e some. `app.js` guarda só o último erro de boot em `globalData.bootError`.
- **Side service (`app-side/`):** devolve `error` ao relógio, mas não registra nada.
- **Configurações (`setting/`):** se o `build()` lançar, a página fecha sem rastro.
- **Legacy (API 1.0):** só o `HmLogger` do ZML em `legacy/shared/message.js` e `legacy/shared/fs.js`
  (console do bridge); nada persiste.

O dono quer ler o que deu errado **sem ADB**.

## 2. Proposta (padrão recomendado; muda conforme a seção 9)

1. **Um formato só** para as três pontas, entrada curta:
   `{ t: segundos_epoch, l: 'e'|'w'|'i', s: 'w'|'p'|'c', tag, code, msg }`
   (`s` = relógio / celular / configurações; `tag` = módulo, ex. `sync`, `reminders`; `code` = `err.*`
   quando houver; `msg` ≤ 120 caracteres, já sanitizada).
2. **Relógio modern — `utils/log.js`:** `log.error/warn/info(tag, err|code, extra?)`.
   - Sempre espelha no `log` de `@zos/utils` (API 2.0+), que aparece no console do bridge.
   - `warn`/`error` entram num **buffer circular** em memória (`globalData`) e são gravados em
     `localStorage['logs']` (máx. 100 entradas) **só** em pontos frios: fim do sync, `onDestroy` das
     páginas e do `app-service`. Nada de storage em `build()` nem a cada chamada (IPC lento).
   - `info` só vai ao console, a não ser que o "modo detalhado" esteja ligado (decisão 9.3).
3. **Sanitização (`redact`) antes de gravar, nas três pontas:** troca qualquer ocorrência de
   `config.apiKey` por `***`; troca o host de `config.server` por `<server>`; remove query string de
   URLs; nunca grava payload de registro (valores de saúde, nome de remédio, humor, sintoma, comida),
   só `type` e `id` do item da fila. Teste dedicado para cada regra.
4. **Transporte relógio → celular:** o pedido `sync` (BLE) ganha `params.logs` opcional com as
   entradas ainda não enviadas; o relógio só as apaga quando a resposta chega (mesma regra do
   `synced`). No Wi‑Fi direto o sync não passa pelo celular: os logs ficam no relógio até o próximo
   sync pelo Bluetooth (o servidor SparkyFitness não tem endpoint de log).
5. **Side service — `app-side/log.js`:** mesmo formato, buffer circular em `settingsStorage['logs']`
   (máx. 200, relógio + celular juntos, mais novo primeiro). Registra: erro de `onRequest`
   (método + código), falha HTTP de `sendEntry`/`fetchDay` (método, caminho sem query, status),
   `onSettingsChange` e os logs recebidos do relógio.
6. **Configurações — card "Diagnóstico":** lê `settingsStorage['logs']` (a página já recebe
   `settingsStorage` no `build`), mostra as últimas 30 linhas formatadas
   (`dd/mm hh:mm · relógio · sync · err.offline`), botão **Limpar logs** (com confirmação) e, se a
   decisão 9.1 pedir, um bloco de texto selecionável para copiar. O `build()` das configurações
   ganha `try/catch` que grava o próprio erro em `settingsStorage['logs']` e mostra uma linha de aviso
   em vez de fechar.
7. **Legacy (API 1.0):** mesmo `log` com `DeviceRuntimeCore.HmLogger` no console e o buffer em
   arquivo pelo helper de storage que o `legacy/utils/queue.js` já usa; envio em `params.logs` no
   sync do `legacy/shared/message.js`; `legacy/app-side` e `legacy/setting` com o mesmo card.
   Se a decisão 9.5 for "só console", o legacy fica só com o espelho no `HmLogger`.
8. **Pontos de log iniciais (só erro real, não API opcional ausente):** sync (rota, código ZML,
   `error`), `fetchDay`, `scheduleReminders`/`topUpReminders`, `collectHealth`, `directSync`,
   `app.js` `bootError`, falha do widget (`secondary-widget`), `med_reminder` com param inválido,
   `commit()` do cuidado bucal. Os `try { offGesture?.() } catch {}` e afins **não** logam.

## 3. Contrato de dados (vai para o `CONTRACT.md`)

- `sync` — `params.logs?: LogEntry[]` (opcional; celular antigo ignora). Resposta sem campo novo:
  o relógio apaga os enviados quando recebe qualquer resposta do `app-side` (inclusive com `error`
  de servidor), e os mantém em erro de transporte (códigos ZML 1–4).
- `settingsStorage['logs']`: `JSON` de `LogEntry[]`, mais novo primeiro, máx. 200.
- `localStorage['logs']` (relógio): `LogEntry[]`, máx. 100, mais antigo descartado primeiro.

## 4. Passos

1. `utils/log.js` + `utils/redact.js` (puros) com testes.
2. Pontos de log no relógio modern (seção 2.8) e gravação nos pontos frios.
3. `params.logs` no sync BLE + `app-side/log.js` + registro no `app-side/index.js`.
4. Card "Diagnóstico" e `try/catch` no `setting/index.js`; textos no `setting/i18n` (pt-BR/en-US).
5. Legacy (conforme 9.5).
6. `CONTRACT.md`, `HANDOFF.md` e tabela de `docs/plans/README.md`.

## 5. Testes

- `redact`: API key no meio da mensagem, URL com o servidor e query, mensagem longa cortada em 120.
- Buffer: circular (101ª entrada descarta a 1ª), não grava storage em `build()`, grava em `onDestroy`.
- Sync: logs vão em `params.logs`, saem do relógio só com resposta; ficam em erro ZML 1–4.
- `app-side`: junta relógio + celular, limita a 200, nunca grava a API key.
- Configurações: card renderiza com storage vazio, com 200 linhas e com JSON inválido; `build()`
  que lança grava o erro e não derruba a página.
- Cobertura ≥90% linhas / ≥80% branches por arquivo, legacy incluído (o gate já mede `legacy/**`).

## 6. Só no relógio / celular

- `@zos/utils` `log` aparece no console do `zeus bridge` no Amazfit Balance.
- O tempo de abertura do dashboard não piora com o buffer (gravação só nos pontos frios).
- Card "Diagnóstico" legível no app Zepp (Android) e no pacote 1.0.
- `settingsStorage` com 200 entradas não deixa a página de configurações lenta.

## 7. Fora deste plano

- Enviar log a servidor externo ou ao SparkyFitness (não há endpoint, e seria dado de saúde fora do
  aparelho).
- Telemetria/estatística de uso.

## 8. Riscos

- Espaço do `localStorage`/`settingsStorage`: limitado por 100/200 entradas curtas (~25 KB).
- Log com dado sensível: mitigado por `redact` + regra de só `type`/`id`, com teste.

## 9. Decisões do dono

Resposta do dono (2026-12-16): seguir as recomendações. Ficou: (1) card "Diagnóstico" nas configurações do app Zepp; (2) nada vai a servidor; (3) só erros e avisos; (4) 100 no relógio, 200 no celular; (5) legacy igual ao modern; (6) nunca entram API key, servidor nem conteúdo dos registros; (7) sem recomendação: a release é decisão dele.

1. **Onde você lê os logs?** (a) card "Diagnóstico" na página de configurações do app Zepp
   [recomendado]; (b) também uma tela "Diagnóstico" no relógio; (c) também texto para copiar e colar.
2. **Enviar a algum servidor?** Recomendo **não** (seção 7). Confirma?
3. **Nível gravado:** só erros e avisos [recomendado], ou uma chave "modo detalhado" nas
   configurações que também grava `info`.
4. **Tamanho:** 100 entradas no relógio e 200 no celular está bom?
5. **Legacy (API 1.0):** buffer + envio + card como no modern [recomendado], ou só console.
6. **O que nunca entra:** API key, endereço do servidor e o conteúdo dos registros (valores, nomes de
   remédio, humor, sintomas, comida). Falta alguma coisa, ou algo disso você quer ver?
7. **Release:** entra na 1.1.4 ou fica para depois dela?

## 10. Como ficou (diferenças em relação à proposta)

- **Núcleo puro** `utils/log-core.js` (cópia idêntica em `legacy/utils/log-core.js`, um teste confere): `redact`, `makeEntry`, `append` (mesma entrada em até 60 s vira contador `n`), `without`, `parse`, `formatLine`. Só `e` e `w`; `info` não existe.
- **Relógio:** grava na hora (erros são raros), com o contador no lugar de agrupar em memória; mais antiga primeiro em todo lugar. Espelha em `console.log` (o mesmo que o bridge mostra), não no `log` de `@zos/utils`, que não existe no 1.0.
  - Modern: `utils/log.js` (`localStorage` `logs`), lê a config direto do storage para `app.js`, widget e app-service poderem logar sem importar `direct-sync`.
  - Legacy: `legacy/utils/log.js` (arquivo `logs.json`).
- **Pontos de log (modern):** sync (erro final, celular caído, sensores, alarmes), `fetchDay`, `topUpReminders`, boot do `app.js`, `fail` do widget, `med_reminder` (alarmes e param inválido), `commit` do cuidado bucal. Legacy: sync, alarmes, lista de remédios, sensores, `connect()` do `app.js` (que agora não derruba o app).
- **Envio:** `params.logs` só quando há pendentes, no `sync` pelo celular e no pedido `config` (que o Wi-Fi puro já faz). O relógio só apaga o que mandou quando a resposta traz `logsOk` (o celular gravou); uma entrada que ganhou contador depois do envio fica só com o que veio depois. O celular pula entradas que já tem (reenvio após timeout) e, se a reenviada cresceu, atualiza o contador em vez de somar. Erro devolvido pelo celular (`sync` e `day`) não é registrado de novo no relógio; falha de transporte sim.
- **Sanitização (`redact`):** API key; o endereço de qualquer URL vira `<server>` (esquema e caminho ficam); o host da config (com ou sem esquema) em qualquer caixa, com ou sem porta; IPv4 e IPv6 (também a forma curta com `::`) viram `<ip>`; o texto do servidor depois de `HTTP nnn` é cortado; erro de `JSON.parse` vira só `SyntaxError`; texto entre aspas vira `"…"`; query string sai.
- **Celular:** `app-side/log.js` (e o do legacy) guarda em `settingsStorage['logs']`, sanitiza de novo com a config do celular e força `s = 'w'` no que veio do relógio. Método desconhecido vira aviso com a tag fixa `request`.
- **Configurações:** card "Diagnóstico" antes das dicas (últimas 30, mais nova primeiro); "Limpar logs" pede um segundo toque em até 10 s. Se o `build()` lançar, a página mostra um aviso e o card, e o erro entra como `s = 'c'` (sem repetir em 60 s, para não entrar em laço).
