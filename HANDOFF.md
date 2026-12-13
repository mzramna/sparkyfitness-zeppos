# Estado geral — sparkyfitness-zeppos

Estado em 2026-12-11, `main` em `035b6e3` (PR #64 mesclado, release **v1.1.3**). Este arquivo é o estado do projeto como um todo.
Handoff de cada branch: `docs/handoff/<slug>.md` (apagado no último commit do PR). Planos: `docs/plans/` (só `feat/`).
Regras de trabalho: `CLAUDE.md`. Contrato relógio↔celular↔servidor: `CONTRACT.md`.

## Versão
- `app.template.json` e `app.json`: `1.1.3`, código `113` (também `legacy/app.json`, `package.json` e `package-lock.json`). A 1.1.1 foi pulada (sem tag nem release; ver `docs/publicacao-loja.md`) e não é pendência.
- Perfis de build (`build.config.js`): `1.0` (árvore `legacy/`, API 1.0), `3.0`, `3.6` (padrão) e `4.0` (árvore modern); 3.0 e 3.6 têm o mesmo `apiVersion` (target 3.7.0).
- **Release v1.1.3 publicada** no GitHub (tag `v1.1.3` = `035b6e3`) com changelog e 4 pacotes anexados (`sparkyfitness-api1.0|3.0|3.6|4.0.zab`), conferida com `gh release view v1.1.3`. O workflow `release-assets.yml` anexa os pacotes (PR #22); o GitHub gera sozinho o "Source code" de cada tag. Amazfit Balance: as notas da v1.1.2 indicam `api3.x`/`api4.0`; qual dos dois é o melhor não foi verificado.
- **Próxima: 1.1.4 (código 114), ainda NÃO feita e não deve ser feita agora** (decisão do dono): reúne a validação no relógio real da issue #48. Plano em **#65**. Roteiro: branch `docs/release-1-1-4` com o mesmo bump do PR #64 e `gh release create v1.1.4 --target main`.
- **1.2.0:** só depois de o dono aprovar explicitamente que tudo o que ele apontou foi corrigido; não criar tag, release nem bump sem isso.

## Estrutura do app
- Páginas modern (`app.json`, `targets.common`): `page/index` (dashboard), `page/list` (abas), `page/fasting` (jejum), `page/oral-care` (cuidado bucal: timer, histórico, detalhe do registro, descarte, ajuste de tempo), `page/oral-picker` (seletor de tempo do histórico, `WIDGET_PICKER` nativo em página própria).
- Páginas `legacy/` (API 1.0, `legacy/app.json`): `page/index`, `page/list`, `page/fasting`. Não tem `oral-care` nem `oral-picker`.
- `app-side/` (celular, API SparkyFitness; define `onSettingsChange`, ver "Armadilhas"), `app-service/med_reminder.js` (ações Tomei/Pular/Adiar), `utils/` (fila, sync, alarmes, tempo, sensores, tema, snooze, `oral-dedupe.js`, `oral-goal.js`, `params.js`, `units.js`, `i18n.js`), `secondary-widget/index.js` (widget do mostrador, só modern).
- i18n: `page/i18n`, `setting/i18n` e `legacy/setting/i18n` (`.po` pt-BR e en-US); idioma do sistema, decimal por idioma; `legacy/lib/strings.js` é gerado por `scripts/legacy-i18n.js`. Idioma sem `.po` cai em pt-BR (decisão em aberto: issue #55).
- Unidades: peso em kg/lb e água em ml/oz pela preferência do servidor (`Day.units` de `/api/user-preferences`; stone vira lb, litro vira ml; rótulos `lb`/`oz` em pt-BR e `lbs`/`fl oz` em en-US).
- Configurações no celular: `setting/index.js` (modern) e `legacy/setting/index.js`. Cada `Select` usa `settingsKey`, então o valor salvo aparece **dentro do campo** e volta ao reabrir; o padrão é semeado no `build` quando a chave está vazia ou inválida; não há linha "Atual: …". No `legacy/` só há um `Select` (modo dos sensores); no modern são 4.

## Rotas de sync (`utils/sync-route.js`)
- Modos (`SYNC_ROUTES`): `phone-first` (padrão), `wifi-first`, `phone-only`, `wifi-only`; configurável no app do celular (`config.syncRoute`, PR #30).
- `routeOrder`/`clampSyncRoute` escolhem a ordem; `runSync` troca de rota só quando a tentativa devolve `fallback: true`. Quem decide isso é `page/index.js`: no celular, códigos ZML 1/2/3 ou `offline`; no Wi-Fi, `wifiStatus()` (de `utils/direct-sync.js`) diferente de `'ok'` ou `offline` do `directSync`. Erro HTTP e timeout depois do envio (ZML código 4) não trocam de rota.
- Wi-Fi direto: `utils/direct-sync.js` (fetch do relógio ao servidor, mesma resposta do `app-side`). O simulador não tem `fetch`; só o relógio real prova isso.
- Um registro de cuidado bucal não deve entrar duas vezes no servidor: antes do POST de `oral`, `app-side/api.js` e `utils/direct-sync.js` buscam o `day-summary` (um GET por data por sync) e `alreadyOnServer` (`utils/oral-dedupe.js`) pula a sessão que já está lá. `oral_edit` (PUT) e `oral_delete` (DELETE) vão direto pelo `id`, sem essa conferência (no Wi-Fi, 404 conta como enviado).

## PRs mesclados (`git log origin/main` e `gh pr list --state merged`)
Agrupados por tema, em ordem aproximada de número (não estritamente cronológica), resumidos:
- #1, #2: scaffold do app Zepp OS (água, remédios, ciclo, alimentação), Health Connect e build com CI.
- #4: multi-API (1.0/3.0/3.6/4.0), coroa digital, gestos laterais, Wi-Fi direto, lembretes de remédio.
- #6, #7: paridade do `legacy/` contra travamentos de coroa e alarmes; sync Wi-Fi grava o mesmo cache do `app-side`.
- #8, #13: adiar lembrete de remédio (10 min) e tempo de adiamento configurável no celular.
- #9, #21, #23: cuidado bucal (timer, histórico, gravação de sessão, tela conforme especificação).
- #10, #11, #12, #14: glicemia (CGM) no dashboard, peso do dia, severidade do sintoma (1–5), métricas automáticas no botão Sincronizar.
- #15, #16: sync Wi-Fi que falha no meio não reenvia a fila inteira pelo BLE; relógio lê um dia por vez (`days[date]`).
- #17, #18: esbuild 0.28.1; gate de cobertura em Node 22 e 24.
- #19: release v1.0.0.
- #20, #25: atalho no mostrador (widget) com resumo do dia; layout no círculo 480.
- #22: CI anexa os pacotes de todas as APIs ao GitHub Release.
- #24: toque no ícone do cartão abre o cartão.
- #26: guia e textos da loja Zepp. #27: fluxo de trabalho (worktree, handoff, subagentes, code review).
- #28, #29: permissões dos sensores (distância, SpO₂ e estresse no `app.json` modern).
- #30: prioridade de sync celular/Wi-Fi configurável. #32: alarmes de remédio robustos (janela de 7 dias, falha de rede preserva alarmes). #33: layout legível das configurações (modern). #31: widget mostra o erro na tela em vez de ficar preto. #34: widget e Cuidado bucal sem tela preta (o `export` nas entradas quebrava o empacotamento do zeus).
- #43: versão 1.1.2.
- #44: segurar Salvar 3 s descarta a escovação. #45: histórico do cuidado bucal (abrir, excluir, ajustar tempo, complementos). #49: seletor de tempo em página própria (`page/oral-picker.js`). #50: este arquivo (1.1.2).
- #52: layout das configurações do pacote 1.0. #53: limite de 1 a 3600 s da duração do cuidado bucal numa função só.
- #56: i18n completo (pt-BR e en-US). #57: conversão de unidades.
- #60: `onInit` não lança com parâmetros `'undefined'` (`utils/params.js`, `readParams`). #62: configurações não fecham ao mudar uma opção (`onSettingsChange`). #63: valor dentro do campo do `Select`, sem linha "Atual".
- #64: versão 1.1.3 (código 113).

## Armadilhas já pagas (não repetir)
- **Não use `export` em entradas de página** (`page/*`, `secondary-widget`): o zeus empacota em CommonJS e a entrada lança `exports is not defined` antes de chamar `Page()`; tela preta sem erro nos logs. `test/device-runtime.test.mjs` roda cada tela com os globais do relógio para pegar isso.
- **Parâmetros de página:** depois de `replace` sem parâmetros o framework entrega o **texto** `'undefined'`; sempre `readParams` (`utils/params.js`), nunca `JSON.parse(p || '{}')`.
- **`BaseSideService` do ZML** chama `this._onSettingsChange` sem guarda quando o Zepp inicia o side service por mudança de configuração: `app-side/index.js` precisa de `onSettingsChange`. O `test/hooks.mjs` troca o `BaseSideService` por identidade; `test/side-settings.test.mjs` roda o `onInit` real do ZML.
- **`WIDGET_PICKER` nativo** não pode ser apagado nem escondido (só some destruindo a página); por isso `page/oral-picker.js`. O `picker_cb` chega sem coluna/índice no simulador; a leitura do valor só o relógio prova.
- **`Select` da página de configurações do Zepp** descarta `value` sem `settingsKey` e regrava a string crua depois do `onChange`; o texto do valor sai preto sem `style.select.color`.
- Segredos (API key) sempre mascarados (`maskSecret`: só os últimos 4); nunca em issue, PR ou log.

## Validação no relógio e no celular
- Checklist completo na issue **#48** (aberta); a 1.1.3 saiu **sem** essa validação, que fica para a **1.1.4** (#65). Nada abaixo foi confirmado no relógio: não verificado, salvo onde está dito.
- Lembretes de remédio no horário, Tomei/Pular/Adiar, janela de 7 dias sem sync (#32, issue #38).
- Sync: celular conectado, celular desligado com Wi-Fi do relógio, os 4 modos, e se o relógio tem `fetch` com internet (#30, issue #39).
- Widget: "Abrir app", sair e voltar, layout no círculo (#31, #34). Visto por captura no Balance: o widget e o Cuidado bucal abrem e a linha de remédios não repete a hora.
- Cuidado bucal: vibração, tela acesa com o pulso abaixado, aviso "descartado" (#44); histórico: ligar/desligar complemento, largura do texto, sync sem duplicar (#45); seletor de tempo: valor lido no `picker_cb` e ✓ nativo (#49, issue #46).
- Permissões de distância, SpO₂ e estresse (#29). Pacote 1.0 instala e abre (issue #41). Idioma do relógio em inglês e unidades.
- Celular (validado com ADB): os 4 seletores das configurações mudam sem fechar a página e o valor volta ao reabrir (modern). **Não verificado:** a mesma página no pacote 1.0 e a primeira abertura com o storage vazio.
- Como validar: simulador (`/opt/simulator` no `Xvfb :99`; sem `fetch` nem vibração), `zeus bridge` para o relógio físico (`install --device "Amazfit Balance"`, `screenshot`) e ADB sem fio + DevTools remoto do WebView do app Zepp para ler erros do side service e das configurações (a porta do ADB muda a cada religada). Não rodar `pkill`/`killall` por nome: pode haver outro simulador de outro projeto na máquina.

## Pendências abertas (`gh issue list --state open`, em 2026-12-11)
- Nenhum PR aberto.
- **#65** release 1.1.4 (adiada), **#48** validação no relógio, **#61** sistema de logs (futuro `feat/`, plano com subagente Opus antes do código), **#55** idioma sem `.po` (pt-BR ou en-US), **#54** achados do review Opus do i18n (12 itens, de nit a média), **#51** cobertura não inclui `legacy/**`, **#41** `debug:true` no `legacy/app.json` e `appId` definitivo (o dono quer tratar depois).
- Issues de bug que PRs mesclados cobrem e que seguem abertas até a validação no relógio: #35 (PR #34), #36 (PR #33), #37 (PR #34), #38 (PR #32), #39 (PR #30), #46 (PR #49), #58 (PR #60), #59 (PR #62). Não confirmado: ninguém as fechou depois de validar.
- `appId` definitivo no Zepp Developer Console: não verificado (issue #41).

## Comandos
```bash
npm ci                                      # uma vez por worktree
npm test                                    # node scripts/test.mjs (node --test + cobertura por arquivo)
node scripts/build.js --api all             # gera os pacotes 1.0, 3.0, 3.6 e 4.0
node scripts/build.js --api all --verify    # = npm run verify; rodar antes de abrir o PR
```
- Gate de cobertura (`scripts/test.mjs`): mínimo **por arquivo** de 90% de linhas e 80% de branches. Não é 100%.
- Última execução (em `035b6e3`): `npm test` com 445 testes passando e `node scripts/build.js --api all --verify` com `verified API` nas 4 versões; `legacy/**` não entra na cobertura (issue #51).
- O build chama o `zeus` global (`npm i -g @zeppos/zeus-cli`; `ZEUS_BIN` troca o caminho). `zeus dev` é o simulador; ver `README.md`.

## Regras que valem para o projeto
- Um PR, uma feature (`feat/`), ou um conserto/doc (`fix/`, `docs/`). Plano em `docs/plans/<slug>.md` só em `feat/`.
- Handoff por branch em `docs/handoff/<slug>.md`, criado no primeiro commit e apagado no último commit do PR.
- Code review com subagentes Opus antes do merge; CI `ci/test` e `ci/build` verdes; achados de qualquer severidade são corrigidos.
- Nunca commitar na `main`; segredos (API key) mascarados na UI (só últimos 4).
- Toda função nova com teste; cobertura por arquivo ≥ 90% linhas / ≥ 80% branches.
