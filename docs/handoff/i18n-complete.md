# Handoff — feat/i18n-complete

Worktree: `../sparkyfitness-zeppos-worktrees/i18n-complete` (de `origin/main` em `ad7c583`).
Plano: `docs/plans/i18n-complete.md`. Este arquivo é apagado no último commit do PR.

## Escopo
Todo texto visível passa pelo i18n: relógio (já usa `getText`), erros de sync (`app-side`/`direct-sync` viram
códigos `err.*`), configurações no celular (`setting/i18n` + `gettext`), legacy (deixa a tabela própria e lê os
mesmos `.po`), formatos (decimal, data, 12/24 h) e testes que impedem texto novo fora do i18n.

## Estado
- [x] Plano escrito (Opus).
- [x] Decisões do usuário: só pt-BR/en-US (estrutura pronta), idioma do sistema, decimal por idioma + 24 h + conversão kg/lb e ml/oz (passo 10 isolado), cuidado bucal entra primeiro.
- [x] Passos 1–9 do plano (4 cancelado), merge de `origin/main` (#44, #45) feito.
- [ ] Passo 10 (conversão kg/lb e ml/oz): **fora desta branch**, vira plano `feat/unit-conversion` depois do merge (registrado em `docs/plans/README.md` e no plano). Pontos de formatação prontos: `utils/i18n.js` `num`/`fmt.decimal`.
- Legacy: plano B (textos gerados dos `.po` em `legacy/lib/strings.js`, idioma por `hmSetting.getLanguage()` numérico); ver "Como ficou" no plano.
- Não feito: `scripts/i18n-check.mjs` separado e teste de largura do texto traduzido (heurística; marcado como adiado no plano).
- [x] Merge de `origin/main` (#52) resolvido: `legacy/setting` mantém o layout do #52 com `gettext` (`set.sensorSub`, `set.current` novos; `set.sensorTitle`/`sensorMode`/`helpDirect` com o texto do #52).
- [x] Achados do review 2–12 tratados (README com o passo do `app.json` da raiz, glicemia e `num` com 1 casa, cache do idioma no legacy, CONTRACT, varredura recursiva incluindo `app.js`/`legacy/app.js`, planos).
- [ ] Code review (Opus), CI verde, remover este handoff.

## Pendências e riscos
- NÃO VERIFICADO: nomes dos campos de unidade de peso/água em `/api/user-preferences` e se o servidor aceita peso com 2 casas (passo 10).
- NÃO VERIFICADO: fallback do `getText` para chave ausente num `.po` existente; de onde o app de configurações tira o idioma; se o build legacy lê `page/i18n` via `gettext` de `'i18n'`.
- Provável bug atual: `legacy/lib/i18n.js` compara `HmUtils.getLanguage()` (número na API 1.0) com `'pt-BR'` → legacy sempre em pt-BR.
- Conflito com branches de cuidado bucal: prefixos próprios (`err.*`, `fmt.*`, `set.*`), não tocar `oral.*`, `page/oral-care.js` só no passo 7, depois que as branches de cuidado bucal (descarte e histórico) entrarem e esta rebasear em `origin/main`.
- NÃO VERIFICADO: valores de `cycle.phase` do servidor (só aparecem `luteal`/`follicular`/`unknown` em fixtures dos testes). O relógio mostra o texto cru (`page/index.js`, `legacy/page/index.js`); traduzir exige confirmar o enum no servidor.
- `num` arredonda para 1 casa; valor não finito ou >= 1e15 vira `-` (peso exibido com 2 casas passa a ser mostrado com 1; exibição apenas).
- `legacy/lib/i18n.js` guarda o idioma na 1ª chamada de `t()`; trocar o idioma do sistema exige reabrir o app (`resetLanguage()` existe para teste).
- Dúvida para o dono: idioma sem `.po` cai no pt-BR (`defaultLanguage` no modern, `DEFAULT` no legacy). Comportamento mantido; documentado no README. O padrão deveria ser en-US?
- Cobertura: `scripts/legacy-i18n.js` e `legacy/**` seguem fora do gate (issue #51); `scripts/test.mjs` não foi alterado.
- Limite conhecido da varredura de texto fixo: palavra solta sem acento e sem espaço passa.
