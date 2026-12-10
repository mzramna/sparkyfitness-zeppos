# Handoff — `fix/settings-layout`

Apagar este arquivo no último commit do PR.

## Escopo

Tela de configurações no app Zepp do celular (`setting/index.js`): rótulos legíveis acima dos
campos, valor do Select visível dentro da caixa sem sobrepor o nome, larguras iguais, popup com a
opção marcada, sem caminho de repositório no aviso do Health Connect. Nenhuma chave ou valor salvo
muda. Plano completo: `docs/plans/settings-layout.md`.

## Passos

- [x] Plano + linha na tabela de `docs/plans/README.md` + este handoff
- [x] 1. Testes que falham hoje (sobreposição, padrões, `cond && X`, sem `docs/`) (Haiku)
- [x] 2. `setting/index.js`: rótulo próprio, Select sem `label`/`style`, "Atual", `Section` → cartão, `clampSnooze` na leitura (Sonnet)
- [ ] 3. Rodada A de capturas no celular (orquestrador): A mostrou o Select mais estreito; falta validar a rodada B
- [x] 4. Largura 100% no Select aplicada (1f25315); aguarda captura B
- [x] 5. Cancelado: legacy fica fora deste PR (decisão do usuário, outro PR)
- [x] 6. `npm test` + `node scripts/build.js --api all --verify`; status na tabela
- [ ] 7. Code review Opus; tratar achados; commit final apagando este handoff

## Pendências / riscos

- Comportamento do `Select` (valor exibido, `style`, `title`, `settingsKey`) **NÃO verificado** na
  doc oficial: só as capturas do celular decidem.
- "Wi-Fi do relógio primeiro" na captura: valor salvo ou mapeamento errado do componente; a linha
  "Atual" (lida por `clampSyncRoute`) separa os dois casos.
- `legacy/setting/index.js` existe e tem o mesmo defeito: fora deste PR por decisão do usuário (outro PR).
- Só no relógio (checklist do PR): o relógio segue prioridade/adiamento/meta escolhidos após sync.
