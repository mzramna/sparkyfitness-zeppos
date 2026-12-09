# CLAUDE.md — sparkyfitness-zeppos (SparkyFitness para Zepp OS)

Leia também `HANDOFF.md` (estado atual), `CONTRACT.md` (contrato relógio↔celular↔servidor) e `README.md`.

## Regras gerais
- Responder ao usuário em **português (PT-BR)**.
- **Nunca** commitar em `main`: branch `feat/...` + PR; pipeline `ci/test` e `ci/build` precisa passar.
- **Uma feature por branch**: cada branch `feat/<slug>` tem o plano `docs/plans/<slug>.md` e **só** aquela feature. Antes de começar a próxima, feche a atual (CI verde + merge). Ver `docs/plans/README.md`.
- Features valem para **modern e `legacy/`** (API 1.0); se não der, dizer.
- Segredos (API key) sempre mascarados na UI (`maskSecret`: só últimos 4).

## Planos (obrigatório)
1. Escolha **um** item de `docs/plans/README.md` (lacunas) ou crie um plano novo.
2. Escreva `docs/plans/<slug>.md` **antes** do código: problema, contrato de dados, passos, testes e o que só pode ser validado no relógio.
3. Implemente apenas essa feature na branch `feat/<slug>`; ideia extra vira outro plano, não entra no diff.
4. Atualize o status na tabela de `docs/plans/README.md` quando o plano for implementado ou cancelado.
5. `legacy/` (API 1.0) entra no mesmo plano sempre que possível; se não der, o plano diz por quê.

## Fluxo de trabalho (obrigatório)
**Worktree e branch**
- Toda feature/correção vai em branch própria (`feat/<slug>`, `fix/<slug>`) e é implementada num **git worktree** próprio (`git worktree add ../sparkyfitness-zeppos-worktrees/<slug> -b feat/<slug> origin/main`), nunca no checkout principal.
- Cada branch tem um **handoff** em `docs/handoff/<slug>.md` com o que deve ser feito nela (escopo, passos, pendências). O `HANDOFF.md` da raiz continua sendo o estado geral do projeto.
- O handoff da branch **é excluído antes do merge** na `main` (último commit do PR remove o arquivo), para não chegar à `main`.

**Um workflow por branch (isolamento)**
- Cada branch/worktree tem o **seu próprio workflow** (plano → implementação → testes → code review), com subagentes que trabalham só dentro daquele worktree.
- O trabalho de uma branch **não influencia outra** até o merge: nada de editar, ler como base, copiar arquivos ou depender de código de outro worktree. Se uma feature precisa de outra, espere o merge dela na `main` e reabase.
- Cada worktree tem o seu `node_modules` (`npm ci`), `build/` e `dist/`; não compartilhe esses diretórios entre worktrees.
- Workflows de branches diferentes podem rodar em paralelo, mas só se encontram na `main`, via PR.

**Subagentes (todas as etapas são feitas por subagentes)**
Todos os subagentes rodam com **Opus como advisor**. Modelo por tipo de trabalho:
| Trabalho | Modelo |
|---|---|
| Plano (`docs/plans/<slug>.md`) | **Opus** |
| Implementação leve | **Haiku** |
| Leitura de dados e pesquisa | **Haiku** |
| Implementação mais complexa | **Sonnet** |
| Code review | **Opus** |

**Code review**
- Antes de aprovar qualquer PR, faça o code review com **subagentes Opus** (sem exceção, nem para PR pequeno).
- Aprove só depois de tratar os achados do review e com `ci/test` e `ci/build` verdes.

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
```

## Convenções
- **Performance no relógio**: nada pesado em `build()` (sem reagendar alarmes, sem loops de storage). Storage/alarme são IPC lentos.
- **Coroa**: dispara vários eventos por giro → trave (uma ação por giro) e libere em `onDestroy` (`offDigitalCrown`, `offGesture`).
- **Gestos**: não retornar `true` para o deslize à direita quando não há navegação interna — deixa o sistema voltar.
- **Sync**: `canDirectSync()` → `directSync()`; em erro cai para `this.request({ method: 'sync' })` (BLE).
- **Settings**: sem `cond && X` em arrays de filhos; `TextInput` de segredo com valor mascarado e `onChange` ignorando vazio/máscara.
- **Testes**: `test/helpers.mjs` — `reset()` cria o fake de `@zos/*`; `load(entry)` importa cada módulo uma vez (re-registra `Page/App...`) para a cobertura não diluir; com `stubs` gera instância isolada. Toda função nova com teste.

## Emulador
`/home/mzramna/Documentos/zeppos-mcp-emulator` (repo `mzramna/ZeppPlayer`) roda a suíte E2E deste app e expõe ferramentas MCP.
