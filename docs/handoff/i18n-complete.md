# Handoff — feat/i18n-complete

Worktree: `../sparkyfitness-zeppos-worktrees/i18n-complete` (de `origin/main` em `ad7c583`).
Plano: `docs/plans/i18n-complete.md`. Este arquivo é apagado no último commit do PR.

## Escopo
Todo texto visível passa pelo i18n: relógio (já usa `getText`), erros de sync (`app-side`/`direct-sync` viram
códigos `err.*`), configurações no celular (`setting/i18n` + `gettext`), legacy (deixa a tabela própria e lê os
mesmos `.po`), formatos (decimal, data, 12/24 h) e testes que impedem texto novo fora do i18n.

## Estado
- [x] Plano escrito (Opus).
- [ ] Respostas do usuário às Dúvidas (idiomas extras, seletor × sistema, 12/24 h e unidades, ordem de merge com cuidado bucal).
- [ ] Passos 1–9 do plano.
- [ ] Code review (Opus), CI verde, remover este handoff.

## Pendências e riscos
- NÃO VERIFICADO: fallback do `getText` para chave ausente num `.po` existente; de onde o app de configurações tira o idioma; se o build legacy lê `page/i18n` via `gettext` de `'i18n'`.
- Provável bug atual: `legacy/lib/i18n.js` compara `HmUtils.getLanguage()` (número na API 1.0) com `'pt-BR'` → legacy sempre em pt-BR.
- Conflito com branches de cuidado bucal: prefixos próprios (`err.*`, `fmt.*`, `set.*`), não tocar `oral.*`, `page/oral-care.js` só no passo 7 após rebase.
