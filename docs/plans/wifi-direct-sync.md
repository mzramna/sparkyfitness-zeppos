# Plano — prioridade de sincronização (celular × Wi-Fi do relógio)

Branch: `fix/wifi-direct-sync` · Status: **implementado (pendente de validação no relógio)**

## Pedido (textos do usuário)
1. "o app no relógio sempre dá preferência para se conectar ao aparelho celular, porém caso não esteja conseguindo se comunicar através do celular tente se comunicar pelo wifi do próprio relógio caso ele tenha wifi" → **padrão = celular primeiro, Wi-Fi do relógio como reserva**.
2. "pelo app do celular deve ter a opção de definir a prioridade da sincronização, se primeiro com o celular, se primeiro pelo wifi do relógio, se apenas pelo celular ou apenas pelo relógio" → 4 modos na página de configurações (`setting/index.js`).

| Valor (`syncRoute`) | Ordem das rotas | Nome na UI |
|---|---|---|
| `phone-first` (**padrão**) | celular → Wi-Fi | Celular primeiro (Wi-Fi do relógio como reserva) |
| `wifi-first` | Wi-Fi → celular | Wi-Fi do relógio primeiro (celular como reserva) |
| `phone-only` | celular | Apenas pelo celular |
| `wifi-only` | Wi-Fi | Apenas pelo Wi-Fi do relógio |

## Problema (evidência no código, `origin/main` 9dfccb3)
- `page/index.js` `sync()` → `doSync()`: `if (canDirectSync()) return directSync(...).catch(() => doBleSync())`. Hoje o **Wi-Fi vem primeiro** sempre que `globalThis.fetch` existe e há `server`+`apiKey` no `config`; o oposto do pedido 1 e sem opção (pedido 2).
- `utils/direct-sync.js` `canDirectSync()` (l. 51) só olha `typeof globalThis.fetch` e o `config`.
- **Bug de duplicação** (já existe): `directSync` faz `throw` no meio do laço e perde a lista `synced`. O `.catch(() => doBleSync())` então reenvia pelo celular **toda** a fila, inclusive as entradas que o servidor já gravou pelo Wi-Fi.
- **Erro do servidor vira troca de rota**: qualquer erro do `directSync` (até HTTP 401/500) cai no BLE, que reenvia e mascara o erro original.
- `refreshConfig` (`this.request({ method: 'config' }, { timeout: 5000 })`) só roda depois de um sync Wi-Fi bem-sucedido.
- `legacy/page/index.js` `sync()` usa só `messageBuilder.request({ method: 'sync' })` (BLE). `legacy/utils/direct-sync.js` tem `canDirectSync`, mas só `saveConfig` é importado: no legacy não existe rota Wi-Fi.

## Pontos de pesquisa (evidência; o que não foi confirmado está marcado)

**(a) Como detectar "celular indisponível".**
- `@zos/ble` `connectStatus(): boolean` existe (typings `@zeppos/device-types` 3.0.1, `index.d.ts` ~l. 2149; docs.zepp.com `reference/device-app-api/newAPI/ble/connectStatus`, "Start from API_LEVEL 2.0").
- O `this.request` da ZML 0.0.27 (`node_modules/@zeppos/zml/dist/3.0/module/messaging/plugin/app.js`, código minificado lido) rejeita com `Error` que tem `code`:
  - `1` "shake timeout": o handshake tem `shakeTimeout: 5e3` (5 s).
  - `2` "ble disconnect": `errorIfBleDisconnect()` usa `connectStatus()`, e a rejeição sai na hora.
  - `3` "side service is not running".
  - `4` "request id=… timeout in …ms": o pedido já saiu e a resposta não chegou no prazo (`timeout`, hoje 60 s).
- **Decisão**: não criamos timeout curto próprio. Os códigos 1/2/3 já detectam "celular indisponível" em ≤5 s, **antes** de enviar a fila, e acionam a reserva. O código 4 **não** aciona a reserva: o `app-side` pode estar no meio do envio e o relógio não sabe o que foi gravado. Assim o sync BLE lento e legítimo continua com os 60 s.
- Reconfirmado no review em `node_modules/@zeppos/zml/dist/zml-app.js` (o bundle que `@zeppos/zml/base-app` usa; mesmas classes do arquivo acima): `request()` checa o Bluetooth (código 2), espera o handshake (código 1 ou 2) e checa de novo Bluetooth e porta do `app-side` (código 3) **antes** de enviar os dados. A queda do Bluetooth com o pedido já enviado só rejeita o handshake; o pedido em voo termina como código 4. Só essas quatro rejeições têm `code`.
- A ordem exata handshake → envio foi lida no código minificado. NÃO VERIFICADO em hardware; confirmar no relógio.

**(b) Erro do celular × erro do servidor.**
- NÃO VERIFICADO: que o `fetch` do Side Service rejeita quando o celular está sem internet e resolve com `status` em erro HTTP (docs.zepp.com `reference/side-service-api/fetch` não diz de forma explícita). Toda a regra de reserva por `offline` depende disso.
- O `app-side` sempre **resolve** com `{ synced, error }`: erro do servidor nunca vira rejeição do `request`. Rejeição = transporte BLE (ver (a)).
- Resposta resolvida com `error` **não** aciona a reserva. Exceção: o celular sem internet. Hoje isso chega como `error` comum e não dá para distinguir.
  - Mudança: em `app-side/api.js` `call()`, quando o `fetch` do celular **rejeita** (rede, não HTTP), o erro sai marcado com `offline = true`. `app-side/index.js` devolve `offline: true` na resposta de erro.
  - O relógio só usa a reserva se `offline` vier junto. Os `synced` já confirmados saem da fila antes da reserva.
  - O mesmo vale para o Wi-Fi: `fetch` rejeitado = `offline`; HTTP 4xx/5xx = erro final, sem reserva.

**(c) Idempotência.**
- A fila só remove o que vem em `synced` (`remove(synced)`).
- Regra: antes de tentar a rota reserva, o relógio aplica `remove(primeira.synced)` e a reserva envia `load()`, ou seja, só o que sobrou.
- `directSync` passa a **devolver** `{ synced, error, offline }` em vez de `throw`, como o `app-side` já faz. Isso corrige o bug de duplicação acima.
- Risco que fica (já existe hoje no reenvio manual): uma entrada cujo `fetch` falhou por rede pode ter chegado ao servidor. Ela fica na fila e é reenviada.
- Timeouts (BLE código 4, Wi-Fi com prazo estourado) **não** acionam a reserva. É justamente o caso em que o pedido pode estar em voo.

**(d) Toast.**
- Sucesso: `N enviados (celular)` / `N enviados (Wi-Fi)`.
- Falha de uma rota com reserva ok: o toast da reserva já diz a rota.
- Falha das duas: `Celular e Wi-Fi indisponíveis`.
- Modo de rota única: `Celular desconectado` (já existe) ou a mensagem do Wi-Fi (ver (e)).
- Erro do servidor: `Erro: <msg>` (já existe).
- Chaves novas em `page/i18n/pt-BR.po` e `en-US.po`, os únicos idiomas existentes.

**(e) Estado do Wi-Fi no relógio.**
- Nenhuma API de estado de Wi-Fi nos typings (`grep -i wifi|wlan|network` em `@zeppos/device-types/dist/index.d.ts`: nada) nem nas páginas de docs.zepp.com consultadas.
- A rota Wi-Fi decide por `wifiStatus()`: `'no-fetch'` (sem `globalThis.fetch`), `'no-config'` (sem `server`/`apiKey`) ou `'ok'`. Depois tenta.
- Cada `fetch` ganha prazo próprio de **15 s** (`setTimeout` global, declarado em `node_modules/@zeppos/device-types/dist/index.d.ts:3891`; NÃO VERIFICADO: o `fetch` do Device App e o prazo de 15 s em hardware; o `fetch` do relógio não tem `timeout` documentado). Prazo estourado = erro sem reserva (ver (c)).
- Mensagens: `Wi-Fi do relógio indisponível neste modelo` (`no-fetch`) e `Sem servidor no relógio: sincronize uma vez pelo celular` (`no-config`).

**(f) `fetch` no relógio existe? — NÃO VERIFICADO; indício contrário.**
- docs.zepp.com documenta `fetch` só no **Side Service** (`reference/side-service-api/fetch`). A página de arquitetura (`guides/architecture/arc`) diz "Side Service can communicate with external servers through Fetch API" e "BLE is used for communication between Device App and Side Service".
- Não achei API de rede do Device App, permissão de rede no `app.json` nem lista de modelos com Wi-Fi para apps.
- `@zeppos/zml` tem `this.fetch`/`httpRequest`, mas eles passam pelo celular (`method: "http.request"` via messaging). **Não** são Wi-Fi do relógio.
- O `HANDOFF.md` só diz que a rota foi implementada; não há registro de teste em hardware.
- Consequência:
  - Em relógio sem `globalThis.fetch`, `wifi-first` age como `phone-first` (Wi-Fi `'no-fetch'` → passa para o celular).
  - `wifi-only` mostra `Wi-Fi do relógio indisponível neste modelo` e não envia nada.
  - A UI do celular avisa: "só funciona em relógios com Wi-Fi que permitam acesso à internet pelo app".
- **Não** acrescentamos permissão no `app.json` sem fonte.

**(g) `refreshConfig`.**
- Sempre que o celular não entrou na rota (Wi-Fi ok, com erro HTTP como 401, Wi-Fi fora ou relógio sem `fetch`), o relógio pede `config` ao celular em segundo plano, como hoje, mas em **todos** os modos. Se o celular não estiver ligado, a ZML rejeita rápido (código 2) e o `catch` ignora.
- Sem isso, quem estivesse em `wifi-only` nunca receberia a troca de modo feita no celular: ficaria preso.
- Ovo-e-galinha no `wifi-only` sem `server`/`apiKey` no relógio: antes de desistir, o relógio **espera** `refreshConfig` (prazo de 5 s, como hoje) e confere de novo.
  - Nesse caso o relógio não pede a config de novo depois do envio (flag `refreshed`).
  - Isso só lê preferências; não envia dados pelo celular.
  - Se nem assim houver config, mostra o toast `no-config`.
  - Logo, o primeiro sync precisa do celular ao alcance uma vez. Trocar para `wifi-only` antes disso deixa o relógio sem servidor até o celular aparecer. O README e a ajuda da UI avisam.
- Antes do primeiro `config` chegar, o relógio usa o padrão `phone-first`.

**(h) Paridade.**
- `utils/direct-sync.js` e `app-side/api.js` continuam com as mesmas rotas e o mesmo formato; o teste de paridade em `test/direct-sync.test.mjs` segue valendo.
- `offline` e o retorno parcial entram nos dois.

**Legacy (API 1.0).**
- Fica **só celular**: `legacy/page/index.js` não tem rota Wi-Fi, e não há evidência de `fetch` no Device App da API 1.0 (ver (f)).
- `legacy/setting/index.js` **não** ganha o seletor (o legacy também não tem os de adiamento/escovação), e o README diz que no legacy a opção não existe.
- O código morto `legacy/utils/direct-sync.js#canDirectSync` fica como está (fora do escopo; só registrado).

## Contrato de dados
- `Config.syncRoute`: `'phone-first' | 'wifi-first' | 'phone-only' | 'wifi-only'`.
  - Ausente ou desconhecido → `'phone-first'`.
  - Gravado em `settingsLib` (`syncRoute`) e devolvido em `readConfig()`; o relógio lê de `localStorage['config']`.
- `utils/sync-route.js`, sem imports do relógio (a página de configurações roda no celular):
  - `SYNC_ROUTES`, `SYNC_ROUTE_DEFAULT`, `clampSyncRoute(v)`;
  - `routeOrder(mode)` → `['phone','wifi']`, `['wifi','phone']`, `['phone']` ou `['wifi']`;
  - `runSync(order, attempts, onFallback)` → para cada rota chama `attempts[rota]()`, que resolve `{ res, fallback }`:
    - `fallback = true` só para indisponível/offline;
    - aplica `remove(res.synced)` entre as rotas (via callback);
    - devolve sempre `{ res, route, unavailable }` (resultado da primeira rota que respondeu ou da última tentada, e as rotas indisponíveis).
- Resposta de `sync` (celular) e de `directSync`: novo campo opcional `offline?: true` junto de `error`.
- `CONTRACT.md` atualizado com os dois campos.

## Passos
1. **Haiku** — `utils/sync-route.js` + `test/sync-route.test.mjs` (clamp, `routeOrder`, `runSync` com rotas falsas).
2. **Haiku** — `app-side/index.js` `readConfig().syncRoute`; `app-side/api.js` marca `offline` quando o `fetch` rejeita; `index.js` devolve `offline`. Testes em `test/side.test.mjs` / `test/api.test.mjs`.
3. **Haiku** — `setting/index.js`: `Select` "Prioridade da sincronização" com os 4 modos e texto curto por modo (sem `cond && X` em filhos; strings em PT como o resto da página, que não tem i18n). Teste em `test/setting.test.mjs`.
4. **Sonnet** — `utils/direct-sync.js`:
   - `wifiStatus()`, `canDirectSync` removido do moderno (sem uso; o de `legacy/` fica);
   - `directSync` devolve `{ synced, error, offline }` em vez de `throw`;
   - prazo de 15 s por `fetch`.
   - Testes de paridade e de falha parcial em `test/direct-sync.test.mjs`.
5. **Sonnet** — `page/index.js` `sync()`:
   - modo via `clampSyncRoute(loadConfig().syncRoute)`;
   - tentativa celular classificando `err.code` 1/2/3 = reserva e 4 = final;
   - tentativa Wi-Fi com `wifiStatus` e ovo-e-galinha do (g);
   - `refreshConfig` em segundo plano quando a rota usada foi o Wi-Fi;
   - toasts com a rota; chaves i18n em `pt-BR.po`/`en-US.po`.
   - Testes em `test/pages.test.mjs`: **4 modos × (principal ok / falha do celular / falha do Wi-Fi)** + erro HTTP sem reserva + falha parcial sem duplicar + timeout BLE (código 4) sem reserva.
6. **Haiku** — `CONTRACT.md`, `README.md` (modos, limitação do (f), legacy só celular) e linha em `docs/plans/README.md`.
7. **Haiku** — `npm test` (cobertura ≥90% linhas / ≥80% branches por arquivo) e `node scripts/build.js --api all --verify`.
8. **Opus** — code review; tratar todos os achados.

## Critérios de sucesso verificáveis
- Sem `syncRoute` no config, o celular é tentado primeiro (teste).
- Erro HTTP (celular ou Wi-Fi) nunca chama a outra rota (teste).
- Falha parcial: a reserva recebe só as entradas não confirmadas (teste conta os POSTs).
- `wifi-only` sem config e sem celular: toast `no-config`, nada enviado (teste).
- `npm test` e `--verify` verdes.

## Só no relógio
- Celular sem internet (modo avião com Bluetooth ligado) → cai no Wi-Fi (premissa do `fetch` rejeitando; NÃO VERIFICADO).
- Celular desconectado × conectado: tempo real até a reserva (esperado ≤5 s pela ZML).
- Wi-Fi ligado × desligado; se `globalThis.fetch` existe no modelo e com qual API_LEVEL.
- HTTPS/certificado, URL de rede local e prazo de 15 s.
- Sync BLE lento (>5 s) não aciona a reserva.
- Tela de configurações no app Zepp (seletor e textos).
