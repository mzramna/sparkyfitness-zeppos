# Handoff fasting-crown-lock

fix: `page/fasting.js` mudava as horas e gravava o catálogo inteiro em cada evento da coroa. Agora usa a mesma trava de `page/oral-care.js` (`CROWN_LOCK_MS = 150`, uma ação e uma gravação por trava, liberada em `onDestroy`). Só modern: o `legacy/page/fasting.js` não grava storage na coroa. refs #67 item 4.

Só no relógio: calibrar `CROWN_LOCK_MS` (um passo por giro).
