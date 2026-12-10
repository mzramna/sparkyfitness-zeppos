# CLAUDE.md — sparkyfitness-zeppos (SparkyFitness para Zepp OS)

Leia também `HANDOFF.md` (estado geral), o handoff da branch em `docs/handoff/<slug>.md` (se estiver numa branch), `CONTRACT.md` (contrato relógio↔celular↔servidor) e `README.md`.

## Regras gerais
- Responder ao usuário em **português (PT-BR)**.
- **Nunca** commitar em `main`: branch `feat/...`, `fix/...` ou `docs/...` + PR; pipeline `ci/test` e `ci/build` precisa passar.
- **Uma feature por branch**: cada branch tem **só** aquela feature (e, se for `feat/`, o plano `docs/plans/<slug>.md`; `fix/` e `docs/` dispensam plano — o handoff basta). Várias branches podem andar em paralelo, cada uma no seu worktree (ver "Fluxo de trabalho"); cada uma só termina com CI verde + merge. Ver `docs/plans/README.md`.
- Features valem para **modern e `legacy/`** (API 1.0); se não der, dizer.
- Segredos (API key) sempre mascarados na UI (`maskSecret`: só últimos 4).

## Planos (obrigatório só em branches `feat/`)
Branches `fix/` e `docs/` **não** precisam de plano: o handoff da branch (`docs/handoff/<slug>.md`) basta.

Em `feat/`:

1. Escolha **um** item de `docs/plans/README.md` (lacunas) ou crie um plano novo.
2. Escreva `docs/plans/<slug>.md` **antes** do código: problema, contrato de dados, passos, testes e o que só pode ser validado no relógio.
3. Implemente apenas essa feature na branch `feat/<slug>`; ideia extra vira outro plano, não entra no diff.
4. Atualize o status na tabela de `docs/plans/README.md` quando o plano for implementado ou cancelado.
5. `legacy/` (API 1.0) entra no mesmo plano sempre que possível; se não der, o plano diz por quê.

## Fluxo de trabalho (obrigatório)

### Worktree e branch
- Toda mudança vai em branch própria (`feat/<slug>`, `fix/<slug>` ou `docs/<slug>`), num **git worktree** próprio, nunca no checkout principal. A partir do checkout principal:
  ```bash
  git fetch origin
  git worktree add ../sparkyfitness-zeppos-worktrees/<slug> -b <tipo>/<slug> origin/main
  cd ../sparkyfitness-zeppos-worktrees/<slug> && npm ci
  ```
- Cada branch tem um **handoff** em `docs/handoff/<slug>.md` (escopo, passos, pendências), criado no primeiro commit. O `HANDOFF.md` da raiz continua sendo o estado geral do projeto; em `feat/` o plano continua em `docs/plans/<slug>.md` (`fix/` e `docs/` não têm plano).
- O handoff da branch **não chega à `main`**: o último commit do PR só apaga `docs/handoff/<slug>.md`. Faça esse commit depois de tratar os achados do code review; se ainda entrar correção depois dele, recrie o handoff se precisar e repita a remoção no fim. O CI precisa estar verde nesse commit final.
- Pendências que só valem no relógio/console ficam num checklist "Só no relógio" no corpo do PR (o handoff é apagado no último commit).
- Depois do merge, a partir do checkout principal:
  ```bash
  git worktree remove ../sparkyfitness-zeppos-worktrees/<slug>
  git pull --ff-only && git branch -d <tipo>/<slug>
  ```

### Um workflow por branch (isolamento)
- Cada branch/worktree tem o **seu próprio workflow** (plano (só em `feat/`) → implementação → testes → code review), com subagentes que trabalham só dentro daquele worktree.
- O trabalho de uma branch **não influencia outra** até o merge: nada de editar, usar como base, copiar arquivos ou depender de código de outro worktree. Se uma feature precisa de outra, espere o merge dela na `main` e faça `git fetch origin && git rebase origin/main`.
- Cada worktree tem o seu `node_modules` (`npm ci`), `build/` e `dist/`; não compartilhe esses diretórios entre worktrees.
- Workflows de branches diferentes podem rodar em paralelo, mas só se encontram na `main`, via PR.

### Subagentes (todas as etapas são feitas por subagentes)
Ative o advisor Opus na sessão (`/advisor opus`, ou `advisorModel: "opus"` nas settings do usuário, ou `claude --advisor opus`); os subagentes o herdam quando o pareamento permitir (advisor no mesmo nível ou acima do modelo do agente; Haiku 4.5 não atua como advisor). O recurso é experimental e cada consulta gasta tokens do modelo advisor (https://code.claude.com/docs/en/advisor.md).

**Premissa padrão de todo subagente (qualquer modelo, qualquer etapa):** seguir a skill `andrej-karpathy-skills:karpathy-guidelines` (pensar antes de codar e explicitar premissas, simplicidade, mudanças cirúrgicas, critérios de sucesso verificáveis). Todo prompt de subagente deve mandar carregá-la (`Skill` → `andrej-karpathy-skills:karpathy-guidelines`; o nome curto é ambíguo nesta instalação).

Modelo por tipo de trabalho:

| Trabalho | Modelo |
|---|---|
| Plano (`docs/plans/<slug>.md`, só `feat/`) | **Opus** |
| Implementação leve | **Haiku** |
| Leitura de dados e pesquisa | **Haiku** |
| Implementação mais complexa | **Sonnet** |
| Code review | **Opus** |

### Code review
- Antes do merge de qualquer PR, faça o code review com **subagentes Opus** (sem exceção, nem para PR pequeno).
- Faça o merge só depois de tratar os achados do review e com `ci/test` e `ci/build` verdes.

## Estrutura
| Caminho | Papel |
|---|---|
| `page/index.js` | Dashboard (calorias, macros, água, cartões, sync) |
| `page/list.js` | Abas água/remédios/ciclo/humor/sintomas/comida com paginação, deslize e coroa |
| `page/fasting.js` | Jejum |
| `utils/queue.js` | Fila offline (`push/load/remove`) e cache do dia (`loadToday/saveToday/addWater`) |
| `utils/direct-sync.js` | Sync direto via Wi-Fi (`fetch` do relógio) com o servidor; mesma resposta do `app-side` |
| `utils/reminders.js` + `app-service/med_reminder.js` | Alarmes por dose e notificação com ações |
| `app-side/**` | Side service no celular (API SparkyFitness), repassa `config` ao relógio |
| `setting/index.js` | Configurações no app Zepp (servidor, API key, modo de sensores) |
| `legacy/` | App para API 1.0, copiado inteiro no build 1.0 |
| `build.config.js`, `scripts/build.js` | Perfis por API e geração do `app.json` |

## Comandos
```bash
npm test                    # = node scripts/test.mjs (node --test + cobertura)
node scripts/build.js --api all
node scripts/build.js --api all --verify   # = npm run verify; rodar antes de abrir o PR
```

## Convenções
- **Performance no relógio**: nada pesado em `build()` (sem reagendar alarmes, sem loops de storage). Storage/alarme são IPC lentos.
- **Coroa**: dispara vários eventos por giro → trave (uma ação por giro) e libere em `onDestroy` (`offDigitalCrown`, `offGesture`).
- **Gestos**: não retornar `true` para o deslize à direita quando não há navegação interna — deixa o sistema voltar.
- **Sync**: ordem por `config.syncRoute` (`utils/sync-route.js` `routeOrder`/`runSync`; padrão `phone-first`); a reserva só entra com a rota indisponível (ZML código 1/2/3, `offline`, `wifiStatus() !== 'ok'`); erro HTTP e timeout não trocam de rota; `directSync` não lança.
- **Settings**: sem `cond && X` em arrays de filhos; `TextInput` de segredo com valor mascarado e `onChange` ignorando vazio/máscara.
- **Testes**: `test/helpers.mjs` — `reset()` cria o fake de `@zos/*`; `load(entry)` importa cada módulo uma vez (re-registra `Page/App...`) para a cobertura não diluir; com `stubs` gera instância isolada. Toda função nova com teste.

## Emulador
`/home/mzramna/Documentos/zeppos-mcp-emulator` (repo `mzramna/ZeppPlayer`) roda a suíte E2E deste app e expõe ferramentas MCP.
