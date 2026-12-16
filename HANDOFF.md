# Estado geral — sparkyfitness-zeppos

Estado em 2026-12-10, `main` em `23d6297` (PR #49 mesclado). Este arquivo é o estado do projeto como um todo.
Handoff de cada branch: `docs/handoff/<slug>.md` (apagado no último commit do PR). Planos: `docs/plans/` (só `feat/`).
Regras de trabalho: `CLAUDE.md`. Contrato relógio↔celular↔servidor: `CONTRACT.md`.

## Versão
- `app.template.json` e `app.json`: `1.1.3`, código `113` (também `legacy/app.json`).
- Perfis de build (`build.config.js`): `1.0` (árvore `legacy/`, API 1.0), `3.0`, `3.6` (padrão) e `4.0` (árvore modern); 3.0 e 3.6 têm o mesmo `apiVersion` (target 3.7.0).
- Release v1.1.2 publicada no GitHub com 4 pacotes anexados (conferido com `gh release view v1.1.2`); o workflow de release anexa os pacotes (PR #22).

## Estrutura do app
- Páginas modern (`app.json`, `targets.common`): `page/index` (dashboard), `page/list` (abas), `page/fasting` (jejum), `page/oral-care` (cuidado bucal), `page/oral-picker` (seletor de tempo do histórico, WIDGET_PICKER nativo).
- Páginas `legacy/` (API 1.0, `legacy/app.json`): `page/index`, `page/list`, `page/fasting`. Não tem `oral-care` nem `oral-picker`.
- `app-side/` (celular, API SparkyFitness), `app-service/med_reminder.js` (ações Tomado/Pular/Adiar), `utils/` (fila, sync, alarmes, tempo, sensores, tema, snooze, `oral-dedupe.js`, `oral-goal.js`), `secondary-widget/index.js` (widget do mostrador, só modern); `app-side/` tem também `api.js` e `doses.js`.
- Configurações no celular: `setting/index.js` (modern) e `legacy/setting/index.js`.

## Rotas de sync (`utils/sync-route.js`)
- Modos (`SYNC_ROUTES`): `phone-first` (padrão), `wifi-first`, `phone-only`, `wifi-only`.
- Ordem (`ORDERS`): `phone-first` = celular, Wi-Fi; `wifi-first` = Wi-Fi, celular; `phone-only` = só celular; `wifi-only` = só Wi-Fi.
- `routeOrder`/`clampSyncRoute` escolhem a ordem; `runSync` troca de rota só quando a tentativa devolve `fallback: true`. Quem decide isso é o chamador: `page/index.js` (códigos ZML 1/2/3) e `utils/direct-sync.js` (Wi-Fi, `wifiStatus()`). Testes: `test/sync-route.test.mjs`, `test/direct-sync.test.mjs`.
- Wi-Fi direto: `utils/direct-sync.js` (fetch do relógio ao servidor, mesma resposta do `app-side`).
- Prioridade configurável no app do celular: `config.syncRoute` (PR #30, `SYNC_ROUTE_DEFAULT` = `phone-first`).

## PRs mesclados (`git log origin/main` e `gh pr list --state merged`)
Ordem cronológica, resumida:
- #1, #2: scaffold do app Zepp OS (água, remédios, ciclo, alimentação), Health Connect e build com CI.
- #4: multi-API (1.0/3.0/3.6/4.0), coroa digital, gestos laterais, Wi-Fi direto, lembretes de remédio.
- #6, #7: paridade do `legacy/` contra travamentos de coroa e alarmes; sync Wi-Fi grava o mesmo cache do `app-side`.
- #8, #13: adiar lembrete de remédio (10 min) e tempo de adiamento configurável no celular.
- #9, #21, #23: cuidado bucal (timer, histórico, gravação de sessão, tela conforme especificação).
- #10, #11, #12, #14: glicemia (CGM) no dashboard, peso do dia, severidade do sintoma (1–5), métricas automáticas no botão Sincronizar.
- #15, #16: retomada parcial do sync Wi-Fi; relógio lê um dia por vez (`days[date]`).
- #17, #18: esbuild 0.28.1; gate de cobertura em Node 22 e 24.
- #19: release v1.0.0.
- #20, #25: atalho no mostrador (widget) com resumo do dia; layout no círculo 480.
- #22: CI anexa os pacotes de todas as APIs ao GitHub Release.
- #24: toque no ícone do cartão abre o cartão.
- #26: guia e textos da loja Zepp.
- #27: fluxo de trabalho (worktree, handoff, subagentes, code review).
- #28, #29: plano das permissões dos sensores; declara distância, SpO₂ e estresse no `app.json` modern.
- #30: prioridade de sync celular/Wi-Fi configurável no app do celular (`config.syncRoute`).
- #31, #34: widget e Cuidado bucal sem tela preta no relógio (export na entrada removido).
- #32: alarmes de remédio robustos (janela de 7 dias, falha de rede preserva alarmes, sem alarmes fantasmas).
- #33: layout legível da tela de configurações no celular (modern).
- #43: versão 1.1.2 (código 112).
- #44: segurar Salvar 3 s descarta a escovação.
- #45: histórico do cuidado bucal: abrir, excluir e ajustar o tempo dos registros, complementos ligáveis.
- #49: seletor de tempo do histórico em página própria (`page/oral-picker.js`), refs issue #46.

## Validação no relógio
Lista completa em `gh issue view 48` (issue aberta "Validação no relógio real pendente"). Resumo do que o simulador e a suíte não provam:
- Lembretes de remédio no horário, Tomei/Pular/Adiar, janela de 7 dias sem sync (PR #32).
- Sync: celular conectado, celular desligado com Wi-Fi do relógio, e os 4 modos (PR #30).
- Widget: "Abrir app", sair e voltar, layout no círculo (PR #31, #34).
- Cuidado bucal: vibração, tela acesa, aviso "descartado" (PR #44); histórico: ligar/desligar complemento, sync sem duplicar (PR #45).
- Seletor de tempo nativo (`WIDGET_PICKER`) no histórico: PR #49 mesclado (página própria `page/oral-picker.js`; issue #46 aberta até validar no relógio); leitura do valor escolhido só no relógio.
- Permissões de distância, SpO₂ e estresse (PR #29).
- Pacote 1.0 (`legacy/`): instala e abre, sem `debug:true` (issue #41).
- Logs (#61, `docs/plans/logs.md`): erro no relógio aparece no card "Diagnóstico" das configurações do app Zepp depois de um sync pelo celular; o `crashed()` das configurações e o `console.log` no bridge.
- Nenhum desses itens foi confirmado no relógio neste arquivo: não verificado.

## Pendências abertas (`gh issue list --state open`, em 2026-12-10)
- Nenhum PR aberto na hora desta escrita (o #49, seletor de tempo em página própria, foi mesclado; a issue #46 segue aberta até a validação no relógio).
- Issues abertas: #35–#39 (widget/Cuidado bucal pretos, configurações, lembretes, linha de remédios, sync), #40 (`legacy/setting` com o mesmo defeito de layout), #41 (`debug:true` no `legacy/app.json` e `appId` definitivo), #42 (este arquivo desatualizado; fechada por este PR), #46 (seletor de tempo deixa a tela preta; corrigido pelo PR #49, aberta até validar no relógio), #47 (limite 1..3600 s duplicado), #48 (validação no relógio real). #42 (este arquivo), #46 (tela preta do seletor), #47 (duplicação da conta de limite 1..3600 s do cuidado bucal), #48 (validação no relógio).
- Algumas issues #35–#39 parecem cobertas por PRs mesclados (ex.: issue #35 ↔ PR #34, #36 ↔ #33, #38 ↔ #32, #39 ↔ #30). Não confirmado: elas seguem abertas até alguém validar e fechar.
- `appId` definitivo no Zepp Developer Console: não verificado (ver issue #41).

## Comandos
```bash
npm ci                                      # uma vez por worktree
npm test                                    # node scripts/test.mjs (node --test + cobertura por arquivo)
node scripts/build.js --api all             # gera os pacotes 1.0, 3.0, 3.6 e 4.0
node scripts/build.js --api all --verify    # = npm run verify; rodar antes de abrir o PR
```
- Gate de cobertura (`scripts/test.mjs`): mínimo **por arquivo** de 90% de linhas e 80% de branches. Não é 100%.
- Última execução de `npm test` (em `23d6297`): passou, 378 testes; "all files" 99.36% linhas, 94.21% branches, 98.82% funções.
- O build chama o `zeus` global (`npm i -g @zeppos/zeus-cli`; `ZEUS_BIN` troca o caminho). `zeus dev` é o simulador; ver `README.md`.

## Regras que valem para o projeto
- Um PR, uma feature (`feat/`), ou um conserto/doc (`fix/`, `docs/`). Plano em `docs/plans/<slug>.md` só em `feat/`.
- Handoff por branch em `docs/handoff/<slug>.md`, criado no primeiro commit e apagado no último commit do PR.
- Code review com subagentes Opus antes do merge; CI `ci/test` e `ci/build` verdes.
- Nunca commitar na `main`; segredos (API key) mascarados na UI (só últimos 4).
- Toda função nova com teste; cobertura por arquivo ≥ 90% linhas / ≥ 80% branches.
