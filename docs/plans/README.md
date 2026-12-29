# Planos — uma feature por branch

Cada feature nova (`feat/`) deste repositório segue a regra: **um plano, uma feature, uma branch**.
Nenhuma branch acumula duas features. Branches diferentes podem andar em paralelo, cada uma
no seu git worktree e isoladas até o merge (ver "Fluxo de trabalho" no `CLAUDE.md`); cada uma
só fecha com CI verde e merge feito. O plano é escrito antes do código e mora na própria branch, em
`docs/plans/<slug>.md`, com o mesmo `<slug>` da branch `feat/<slug>`. Branches `fix/` e `docs/` não têm plano: o handoff em `docs/handoff/<slug>.md` basta (planos de `fix/` anteriores a esta regra continuam valendo nas suas branches).

## Como funciona

1. Escolha **um** item da tabela de lacunas abaixo (ou abra um item novo).
2. Crie a branch `feat/<slug>` num worktree próprio, a partir de `origin/main`, e escreva
   `docs/plans/<slug>.md` com: problema, contrato de dados, passos, testes e o que só pode
   ser validado no relógio.
3. Implemente **somente** aquela feature. Se aparecer outra ideia no caminho, ela vira um
   plano novo em outra branch — não entra nesta.
4. Rode `npm test` e `node scripts/build.js --api all --verify`, abra o PR e espere o CI.
5. A branch fecha com CI verde e merge; outro plano pode correr em paralelo noutro worktree.

Um plano pode ser **cancelado**: marque `Status: cancelado` e o motivo, sem implementar.

Cada plano (`docs/plans/<slug>.md`) nasce na branch do seu trabalho e só chega à `main` no merge;
a tabela abaixo cita o arquivo pelo nome, e plano de branch ainda não mergeada não existe na `main`.

## Estado

| Plano | Feature | Origem no SparkyFitness | Branch | Status |
|---|---|---|---|---|
| `offline-reminder-window.md` | Lembretes sem sync: janela de 7 dias recalculada pelo catálogo no relógio (modern e legacy) | pedido do usuário | `feat/offline-reminder-window` | implementado (pendente de validação no relógio) |
| `med-reminder-snooze.md` | Adiar o lembrete de remédio no relógio | v1.11 — `feat(mobile): add configurable "Remind in" medication snooze` (#3005) | `feat/med-reminder-snooze` | implementado |
| `configurable-snooze.md` | Tempo do adiamento configurável (5/10/15/30 min) | v1.11 — follow-up do "Remind in" (#3005) | `feat/configurable-snooze` | implementado |
| `symptom-severity.md` | Severidade do sintoma (1–5) | v1.11 — `feat(symptoms): track impact over time next to severity` (#3031) | `feat/symptom-severity` | implementado |
| `oral-care-brushing.md` | Timer de escovação + registro de cuidado bucal | v1.12.1 — `feat(oral-care): oral care tracking, brushing timer, reports, and sync` (#3474) | `feat/oral-care-brushing` | implementado |
| `weight-checkin.md` | Peso do dia no relógio | v1.10 — `feat(goals): support weekly weight change targets` (#3067) / check-in de medidas | `feat/weight-checkin` | implementado |
| `glucose-tile.md` | Última glicemia (CGM) no dashboard | v1.12.1 — `feat: add glucose timelines and saved display units +glucos CGM` (#3427) | `feat/glucose-tile` | implementado |
| `day-selection.md` | Um dia por vez no relógio: catálogo + `days[date]`, `fetchDay` | PR #5 (dia selecionado), reaplicado sobre a `main` | `feat/day-selection` | implementado |
| `watch-health-metrics.md` | Todos os dados automáticos do relógio no botão Sincronizar (distância, FC, SpO₂, estresse) | `POST /api/health-data` | `feat/watch-health-metrics` | implementado |
| `watch-widget.md` | Atalho no mostrador (widget) com resumo do dia e botão para abrir o app | v1.1 — pedido do usuário | `feat/watch-widget` | implementado |
| `oral-care-recording.md` | Histórico + gravação de sessão (pausa, 3 s, vibração, complementos) | pedido do usuário | `feat/oral-care-recording` | implementado |
| `oral-care-ui.md` | Correções de UI do cuidado bucal (layout redondo, toque de 3 s, gesto, tela acesa, meta de vibração configurável) | revisão do `oral-care-recording` | `fix/oral-care-ui` | implementado (pendente de validação no relógio) |
| `widget-shortcut.md` | Endurecimento do widget: layout no círculo 480 e teste contra dupla contagem da fila | revisão após o relato do atalho (resolvido no PR #24) | `fix/widget-shortcut` | implementado (validação no relógio pendente) |
| `card-icon-tap.md` | Toque no ícone/margem esquerda do cartão do dashboard abre o cartão | relato do usuário ("o atalho não funciona direito") | `fix/card-icon-tap` | implementado (pendente de validação no relógio) |
| `store-publication.md` | Publicação na loja Zepp: guia de publicação, textos e ícone da loja (appId, capturas e release por tag ficam fora ou pendentes) | pedido do usuário (pós-v1.1.0) | `feat/store-publication` | implementado (capturas pendentes do usuário) |
| `wifi-direct-sync.md` | Prioridade de sincronização configurável no app do celular (celular primeiro [padrão], Wi-Fi primeiro, só celular, só Wi-Fi) e fim do reenvio duplicado na troca de rota | pedido do usuário | `fix/wifi-direct-sync` | implementado (pendente de validação no relógio) |
| `sensor-permissions.md` | Permissões de distância/SpO₂/estresse no `app.json` | review do PR #26 (loja) | `fix/sensor-permissions-impl` | implementado (pendente de validação no relógio) |
| `widget-black-screen.md` | Widget do mostrador abre só tela preta: parte fixa antes da variável, `try/catch` com o erro na tela, `onCreate` do `app.js` protegido | relato do usuário ("atalho" = widget, só tela preta) | `fix/widget-black-screen` | implementado (pendente de validação no relógio) |
| `offline-first.md` | Registrar no relógio sem sync (dia local) e reenvio sem duplicar (#100) | pedido do usuário | `feat/offline-first` | implementado (pendente de revisão e de validação no relógio) |
| `widget-black-screen-2.md` | Widget do mostrador e Cuidado bucal pretos: harness que roda cada tela como no relógio (`test/device-runtime.mjs`) achou `export` na entrada (o bundle CommonJS acessa `exports`, que o relógio não tem); exports removidos | captura pela bridge no Amazfit Balance (tela 100% preta) | `fix/widget-black-screen-2` | implementado (validação das interações no relógio pendente) |
| `med-reminder-alarms.md` | Lembrete de remédio robusto: falha na busca preserva alarmes, janela de 7 dias, sem alarmes fantasmas, não notifica dose já feita | relato do usuário ("parou de alertar na hora certa") | `fix/med-reminder-alarms` | implementado (pendente de validação no relógio) |
| `settings-layout.md` | Tela de configurações no celular: rótulo legível acima do campo, valor do Select visível sem sobrepor o nome, larguras iguais, sem caminho de repositório no aviso | relato do usuário ("campos mal dimensionados… sobrepõe os valores") | `fix/settings-layout` | implementado (validação no celular pendente) |
| `oral-history-edit.md` | Histórico do cuidado bucal: tocar no registro abre os detalhes; excluir (com confirmação; complementos ficam soltos), ajustar a duração (coroa 1 s + seletor de min/s `WIDGET_PICKER`) e ligar/desligar (com confirmação) complementos da mesma escovação, sincronizando por `PUT`/`DELETE /api/v2/oral-care/entries/:id` sem duplicar no servidor (efeito líquido na fila + conferência do `day-summary` antes do `POST`, nas duas rotas) | pedido do usuário | `feat/oral-history-edit` | implementado (validação no relógio pendente) |
| `oral-discard-on-save.md` | Escovação gravada só ao Salvar/deslizar/sair; segurar o Salvar dos complementos 3 s pede confirmação e, só com "Descartar", descarta a sessão (escovação + complementos) | pedido do usuário | `feat/oral-discard-on-save` | implementado (validação no relógio pendente) |
| `i18n-complete.md` | i18n em todo o app: erros de sync como código, configurações no celular (`setting/i18n`), legacy lendo os mesmos `.po`, formatos por idioma, testes contra texto fora do i18n; conversão kg/lb e ml/oz **fora desta branch**: plano separado `feat/unit-conversion` (depois do merge) | pedido do usuário ("o app como um todo deve usar o i18n") | `feat/i18n-complete` | implementado (validação no relógio/celular pendente) |
| `unit-conversion.md` | Conversão kg/lb e ml/oz (peso e água) só na exibição e na entrada, modern e legacy; servidor/fila/cache seguem em kg/ml; unidade: preferência do usuário no servidor (decisão do dono) (`GET /api/user-preferences`); peso gravado com 0,01 kg para não deslizar | desmembrado de `feat/i18n-complete` (passo 10) | `feat/unit-conversion` | implementado (validação no relógio pendente) |
| `logs.md` | Sistema de logs: relógio, side service e configurações, lidos sem ADB num card "Diagnóstico" do app Zepp; API key, servidor e conteúdo dos registros nunca entram | issue #61 (pedido do dono) | `feat/logs` | implementado (aguardando o relógio) |

## Análise: planejado × implementado × novidades do SparkyFitness

### O que já foi planejado para este app
Vem de `HANDOFF.md`, `docs/architecture.md`, `README.md` e `CONTRACT.md`, e **está implementado**:
água com recipientes, remédios (lembretes de 7 dias, alarme com Tomado/Pular, PRN), ciclo,
humor, sintomas, alimentação com tipos de refeição, jejum com protocolos, sync offline
(BLE → `app-side` e Wi-Fi → `utils/direct-sync.js`), saúde (passos/calorias/distância/FC/FC de repouso/SpO2/estresse/sono),
coroa digital, deslize entre abas, i18n PT-BR/EN-US e o app `legacy/` para API 1.0.

**Planejado e ainda pendente** (não é feature nova, é fechamento do que já foi pedido):
confirmar no relógio que o travamento de abertura/navegação sumiu; validar o gesto de voltar
(página anterior só pelo botão ◀); `appId` definitivo no Zepp Developer Console; teste em
hardware real (BLE, alarme e notificação não são cobertos pela suíte).

### Novidades do SparkyFitness que ainda não estão no app
Comparado com as releases v1.10 → v1.12.1 (out/nov 2026). Só entram aqui as que fazem sentido
**no pulso** — o relógio tem 480×480, pouca RAM e IPC caro.

| Novidade | Situação no app | Decisão |
|---|---|---|
| Adiar lembrete de remédio | não existe | **plano** `med-reminder-snooze`; tempo configurável em `configurable-snooze` |
| Sintomas com severidade/impacto | registra só o sintoma, sem intensidade | **plano** `symptom-severity` |
| Cuidado bucal (escovação) | não existe | **plano** `oral-care-brushing` |
| Check-in de medidas (peso) | não existe | **plano** `weight-checkin` |
| Glicemia / CGM | não existe | **plano** `glucose-tile` |
| Suplementos (catálogo separado, código de barras) | o relógio só tem remédios | candidato — depende do catálogo e do endpoint de suplementos; abrir plano próprio quando o sync de remédios estabilizar |
| Múltiplos check-ins de humor por dia | um humor por toque, sem histórico do dia | candidato — o servidor aceita vários; falta decidir a UI da lista |
| Unidade kJ e calorie cycling | dashboard lê `daily-summary` como kcal | candidato — precisa confirmar se a preferência chega no `daily-summary` |
| Etiquetas NFC para água/comida | — | **fora de escopo**: o relógio não lê NFC de terceiros |
| Resultados de exames (lab results) | — | **fora de escopo**: tabela e séries, não cabem na tela |
| Treinos, rotas, câmera/foto, chat com IA, MCP, comparar métricas, relatórios | — | **fora de escopo**: telas de celular/web; o relógio não tem tela nem teclado para isso |
| Wear OS / Apple Watch | — | **fora de escopo**: plataformas de outros fornecedores |

## Regras que valem para todo plano

- Feature vale para o **modern** e, quando possível, para o `legacy/` (API 1.0). Se não der,
  o plano diz por que (ex.: o `legacy` não tem `app-service`, logo não tem alarme).
- Segredo (API key) nunca aparece inteiro na UI.
- Nada pesado em `build()`; nada de reagendar alarmes a cada render.
- Toda função nova tem teste; a cobertura por arquivo continua ≥90% linhas / ≥80% branches.
- O que só pode ser validado no relógio fica explícito no plano e no PR.
