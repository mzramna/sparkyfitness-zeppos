# Diretivas de Planejamento e Handoff para Agentes — SparkyFitness Zepp OS

Este documento orienta agentes de inteligência artificial sobre diretivas de desenvolvimento contínuo, padrões de testes e regras de entrega no projeto SparkyFitness Zepp OS.

---

## 1. Diretivas de Git e Entrega

1. **PROIBIDO COMMITAR DIRETAMENTE NA `main` OU `master`**:
   - Todo código vai em branch `feat/<slug>`, `fix/<slug>` ou `docs/<slug>` + PR, cada uma no seu git worktree (ver "Fluxo de trabalho" no `CLAUDE.md`). A branch de integração longa (`feat/zepp-crown-wifi-reminders-and-fixes`) não recebe mais trabalho novo.
   - CI (`ci/test` e `ci/build`) deve permanecer 100% verde antes de qualquer solicitação de merge.

2. **UMA FEATURE POR BRANCH — DIRETIVA OBRIGATÓRIA**:
   - Cada branch contém **uma** feature. Nunca duas. Branches `feat/<slug>` têm **um** plano (`docs/plans/<slug>.md`); `fix/` e `docs/` não precisam de plano (o handoff basta).
   - Em `feat/`, o plano é escrito **antes** do código e inclui: problema, origem no SparkyFitness (versão/PR; só se a feature vier do SparkyFitness), contrato de dados, passos, testes e o que só pode ser validado no relógio.
   - Branches podem andar em paralelo, cada uma no seu worktree e isoladas até o merge; cada uma só fecha com CI verde + merge. Ideia que surgir no meio do caminho vira outro plano em outra branch — não entra no diff atual.
   - Plano cancelado fica no arquivo com `Status: cancelado` e o motivo; não é apagado.
   - Índice, estado e análise de lacunas: `docs/plans/README.md`.

3. **Cobertura de Código Sem Diluição**:
   - `test/helpers.mjs` utiliza um cache de módulo singleton (`loadOnce`) para evitar recargas artificiais (`?r=N`) que diluem a contagem total de cobertura do Node.js.
   - A cobertura por arquivo (linhas e branches) deve cumprir o mínimo de `scripts/test.mjs`: >= 90% de linhas e >= 80% de branches.

---

## 2. Diretivas de UI e Privacidade de Dados

1. **Máscara de Chaves de API**:
   - Chaves de API em `setting/index.js` e `legacy/setting/index.js` devem exibir apenas os últimos 4 caracteres.
   - O campo de texto deve possuir contenção estrita (`overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`) para evitar quebras visuais na interface mobile da Zepp.

2. **Lembretes de Medicamentos**:
   - As notificações acionam o `app-service/med_reminder.js`, que atualiza a dose correspondente no cache diário local e enfileira a marcação para envio no próximo sync.

---

## 3. Roteiro de Testes e Validação em Hardware

- Testar o comportamento das notificações de doses quando o relógio estiver em modo descanso de tela.
- Validar a precisão das taxas de queima calórica e contagem de passos agregadas via Health Connect vs sensores diretos no pulso.
