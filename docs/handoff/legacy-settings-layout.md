# Handoff — fix/legacy-settings-layout (issue #40)

Escopo: aplicar em `legacy/setting/index.js` o layout do PR #33 (`setting/index.js`).
Feito: rótulo branco próprio acima de cada campo, TextInput sem `label`/`subStyle`, Select sem `label`/`title`/`subStyle`
(só `style: { width: '100%' }`) com linha "Atual: ...", cartão "Dados do relógio" no lugar do `Section`, sem "docs/health-connect.md".
O legacy só tem servidor, API key e modo dos sensores: não existem prioridade de sincronização (4 modos), adiamento,
vibração do cuidado bucal nem Wi-Fi, então nada disso foi criado.
Pendente: conferência visual no app Zepp do celular (dono); apagar este arquivo no último commit do PR.
