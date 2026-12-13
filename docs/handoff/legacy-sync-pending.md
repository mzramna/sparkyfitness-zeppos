# Handoff legacy-sync-pending

fix: `legacy/page/index.js` `sync()` gravava o `today` do servidor direto e apagava da tela o que foi registrado durante o pedido. Agora reaplica a fila com `applyPending` novo em `legacy/utils/queue.js` (água pelo recipiente do `today`, recipiente desconhecido não muda; dose; peso; início/fim de jejum). refs #67 item 3.
