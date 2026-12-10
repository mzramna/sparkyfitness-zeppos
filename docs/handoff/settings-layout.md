# Handoff — `fix/settings-layout`

Apagar este arquivo no último commit do PR.

## Escopo

Tela de configurações no app Zepp do celular (`setting/index.js`): rótulos legíveis acima dos
campos, valor do Select visível dentro da caixa sem sobrepor o nome, larguras iguais, popup com a
opção marcada, sem caminho de repositório no aviso do Health Connect. Nenhuma chave ou valor salvo
muda. Plano completo: `docs/plans/settings-layout.md`.

## Passos

- [x] Plano + linha na tabela de `docs/plans/README.md` + este handoff
- [ ] 1. Testes que falham hoje (sobreposição, padrões, `cond && X`, sem `docs/`) (Haiku)
- [ ] 2. `setting/index.js`: rótulo próprio, Select sem `label`/`style`, "Atual", `Section` → cartão, `clampSnooze` na leitura (Sonnet)
- [ ] 3. Rodada A de capturas no celular (orquestrador)
- [ ] 4. Se A falhar: largura no Select; senão pergunta 2 ao usuário (Haiku)
- [ ] 5. `legacy/setting/index.js` — depende da pergunta 1 (Haiku)
- [ ] 6. `npm test` + `node scripts/build.js --api all --verify`; status na tabela
- [ ] 7. Code review Opus; tratar achados; commit final apagando este handoff

## Pendências / riscos

- Comportamento do `Select` (valor exibido, `style`, `title`, `settingsKey`) **NÃO verificado** na
  doc oficial: só as capturas do celular decidem.
- "Wi-Fi do relógio primeiro" na captura: valor salvo ou mapeamento errado do componente; a linha
  "Atual" (lida por `clampSyncRoute`) separa os dois casos.
- `legacy/setting/index.js` existe e tem o mesmo defeito: fora do escopo salvo resposta do usuário.
- Só no relógio (checklist do PR): o relógio segue prioridade/adiamento/meta escolhidos após sync.
