# Handoff — fix/sync-lock (#69)

**Escopo:** trava de "sync em andamento" no dashboard, modern (`page/index.js`) e legacy (`legacy/page/index.js`).

**Problema:** só o `once` do cartão (300 ms) segurava o 2º toque em Sincronizar. O pedido leva até 60 s; cada toque montava o pedido com a fila inteira e o servidor gravava tudo de novo (água, remédio, comida, humor, sintoma, peso).

**Correção:** `sync()` virou um invólucro com `this.syncing`: se já está sincronizando, repete o toast "Sincronizando" e sai; senão marca, chama `syncOnce()` (o corpo antigo, sem mudança) e libera no `finally` (sucesso, retorno antecipado, erro ou exceção). No legacy, `syncOnce()` agora devolve a promessa do `messageBuilder.request` para o `finally` esperar o fim.

**Testes:** `test/pages.test.mjs` e `test/legacy.test.mjs` — dois toques com o pedido pendente geram um único pedido; a trava sai depois de sucesso, de erro de conexão e (modern) de exceção ao gravar a resposta. Os dois falham sem a correção.

**Pendências:**
- [ ] Code review por agente que não fez a branch.
- [ ] Último commit: apagar este arquivo.

**Só no relógio:** tocar Sincronizar duas vezes seguidas com o celular lento/longe e conferir que o servidor recebe os registros uma vez só e o 2º toque só mostra "Sincronizando".
