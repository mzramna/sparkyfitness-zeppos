# Handoff: settings-select-value

Escopo: valor selecionado dentro da caixa do Select nas configurações (modern e `legacy/`). `settingsKey` em cada Select, linha "Atual" removida (`set.current` saiu dos .po; `set.minN` continua para a opção extra do adiamento), padrão semeado no build quando a chave está vazia/inválida, cor clara via `style.select.color`.

Wrapper real (bundle app-settings do Zepp): lê `settings[settingsKey]` (string; ausente → `null`/`""`), chama o nosso onChange e depois regrava a string crua da opção; o seed do rebuild corrige qualquer valor inválido. Adiamento salvo válido fora de 5/10/15/30 vira opção extra (senão o MUI deixa a caixa vazia).

Só no celular: caixa com o valor legível (texto claro; a seta do MUI continua escura), primeira abertura já mostra o padrão (sem caixa vazia), legacy (API 1.0) idem.
