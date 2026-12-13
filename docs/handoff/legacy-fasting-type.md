# Handoff legacy-fasting-type

fix: no `legacy/page/fasting.js` a coroa mudava só `prefs.hours`; agora deriva `prefs.fasting_type = horas:24-horas` como o modern (`page/fasting.js`). Teste da coroa em `test/legacy.test.mjs`. refs #67 item 2.
