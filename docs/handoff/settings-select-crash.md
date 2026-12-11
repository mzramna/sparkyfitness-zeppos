# Handoff: fix/settings-select-crash (issue #59)

## Escopo
Mudar uma configuração no app Zepp fechava a tela de configurações: o `onInit` do `BaseSideService` do ZML
chama `this._onSettingsChange(...)` (de `this.onSettingsChange?.bind(this)`) quando o Zepp inicia o side service
por "settings changed", e `app-side/index.js` não definia `onSettingsChange` -> `TypeError`.
O `legacy/app-side/index.js` não usa `BaseSideService`; não muda.

## Passos
1. Testes que falham (`test/side-settings.test.mjs`): handler existe e não lança; `onInit` real do arquivo exportado como `@zeppos/zml/base-side` (`dist/zml-side.js`) com launch `settingsChanged`.
2. `onSettingsChange` no-op em `app-side/index.js` (o `config` já é lido do `settingsLib` a cada pedido).

## Pendências
- Só no relógio/celular: mudar uma configuração no app Zepp e ver a tela não fechar.
- Remover este arquivo no último commit do PR.
