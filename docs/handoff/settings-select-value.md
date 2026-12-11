# Handoff: settings-select-value

Escopo: valor selecionado dentro da caixa do Select nas configurações (modern). `settingsKey` em cada Select, linha "Atual" removida (chaves `set.current` e `set.minN` saíram dos .po), padrão semeado no build quando a chave está vazia/inválida, cor clara via `style.select.color`.

Fora do escopo: `legacy/setting/index.js` tem o mesmo padrão (Select sem settingsKey, linha "Atual" em :189); issue separada.

Só no celular: confirmar a caixa com o valor legível, e o valor salvo fora das opções (ex.: snooze 7).
