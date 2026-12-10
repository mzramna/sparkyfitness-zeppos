# Handoff — `feat/oral-history-edit`

Apagar este arquivo no último commit do PR.

## Escopo

Histórico do cuidado bucal (`page/oral-care.js`): tocar num registro abre os detalhes; excluir
(com "Excluir escovação?" Sim/Não; os complementos ficam e aparecem soltos), ajustar a duração da
escovação (coroa 1 s por clique + `WIDGET_PICKER` min/s) e ligar (direto) / desligar (com
confirmação) complementos da mesma escovação (mesmo instante `ts`). Vai ao servidor por
`PUT`/`DELETE /api/v2/oral-care/entries/:id` (rotas verificadas no repositório do SparkyFitness)
ou mexe direto na fila se o registro ainda não sincronizou. Exigência do usuário (decisão 10):
nunca mais de uma sessão do mesmo registro no servidor — a fila guarda só o efeito líquido (um
item por identidade `date+kind+ts`/`id`) e todo `POST` de `oral` é precedido da conferência do
`day-summary` (o servidor não tem idempotência; verificado), igual no BLE e no Wi-Fi. Plano completo:
`docs/plans/oral-history-edit.md`. `legacy/` fora (não tem a página).

Decisões 5–7 do plano são **provisórias** (dias passados editáveis; outra fonte só exclui; manter
o picker): reconfirmar com o usuário antes do merge.

## Passos

- [x] Plano + linha na tabela de `docs/plans/README.md` + este handoff
- [x] 0. Decisões 1–4 e 8–10 do usuário incorporadas (exclusão no servidor, confirmação, coroa 1 s, complementos, complemento solto após excluir a escovação, confirmação ao desligar complemento, sem duplicar no servidor)
- [x] 1. `utils/queue.js`: `ts`, `oralGroups`, `deleteOralSession`, `setOralDuration`, `setOralExtra`, reconciliação (um item por identidade), `applyPending` (Sonnet)
- [x] 2. `utils/oral-dedupe.js` + `app-side/api.js` + `utils/direct-sync.js`: conferência do `day-summary` antes do `POST`, `id`/`ts`/`ext`, `status` no erro, `oral_edit`/`oral_delete`, 404 = confirmado (Sonnet)
- [x] 3. `page/oral-care.js`: complementos com o instante da escovação, histórico por grupo, `detail`/`confirm`/`adjust`/`picker`, coroa com trava (Sonnet)
- [x] 4. i18n PT-BR/EN-US (Haiku)
- [x] 5. `CONTRACT.md` + status na tabela (Haiku)
- [x] 6. `npm test` + `node scripts/build.js --api all --verify`
- [ ] 7. (vai para o checklist "Só no relógio" do PR) Captura no relógio (orquestrador, bridge) do picker, da coroa e do histórico agrupado
- [x] 8. Code review Opus; tratar todos os achados; commit final apagando este handoff

## Pendências / riscos

- `WIDGET_PICKER` (API 3.0) é o mais próximo do timer nativo, mas **NÃO verificado** que seja
  idêntico; layout, confirmação e coroa só no relógio.
- `prop.UPDATE_DATA` não existe nas tipagens: o picker é recriado, não atualizado.
- Grupo depende de o servidor devolver o mesmo instante em `end_time` (comparar por `Date.parse`).
- Item `oral` em voo editado localmente pode voltar com o valor antigo (risco aceito; não duplica).
- A conferência depende de `end_time` voltar no mesmo instante em ms (**NÃO verificado**); se não
  bater, o `POST` repete — conferir no relógio.
- Só no relógio (checklist do PR): picker no 480 e no 390, trava da coroa, toque nas linhas,
  exclusão/ajuste/complementos chegando ao servidor por BLE e Wi-Fi; ligar→desligar→religar e
  Bluetooth caindo no meio do sync deixam **uma** sessão por registro no site.
