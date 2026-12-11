# Handoff — docs/release-1-1-3

Escopo: subir a versão para 1.1.3 (código 113) em `app.json`, `app.template.json`, `legacy/app.json`, `package.json`, `package-lock.json` e nos textos que citam a versão. Nada de código de produto.

Passos: bump -> `npm test` + `build --verify` -> PR -> CI verde -> merge DEPOIS de `fix/settings-select-value` (a 1.1.3 precisa incluir a correção das configurações) -> release `v1.1.3` com notas.

Pendências: o checklist "Só no relógio" fica no corpo do PR.
