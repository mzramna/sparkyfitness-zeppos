# Handoff — feat/store-publication

> **Este arquivo é EXCLUÍDO no último commit do PR, antes do merge.** Ele só orienta quem
> implementa a branch; o registro permanente é `docs/plans/store-publication.md`.

Plano: `docs/plans/store-publication.md` (ler antes; decisões D1–D5 e fontes estão lá).
Worktree: `sparkyfitness-zeppos-worktrees/store-publication`, branch `feat/store-publication`.
Regras: PT-BR, nada de commit em `main`, PR com `ci/test` e `ci/build` verdes.
**Sem código de produção nesta branch.** Não publicar nada, não acessar contas.

## Passo a passo

### 1. Guia `docs/publicacao-loja.md` — Sonnet
Seções, nesta ordem:
1. Pré-requisitos (conta em <https://console.zepp.com/>, Zepp App para QR, pacotes do
   GitHub Release).
2. Criar o app no console e obter o `appId` (o valor é do usuário; nunca inventar).
3. Trocar o `appId` (resumo de D3 + procedimento para quem instalou por QR: sincronizar,
   anotar servidor/API key, desinstalar 1099001, instalar da loja, reconfigurar). Apontar a
   branch `feat/app-id-single-source`.
4. Qual `.zab` enviar (D2), deixando explícito o que é NÃO verificado.
5. Ícone 240×240 e capturas 360×360 (D4): onde estão (`docs/store/`) e como regenerar.
6. Textos PT-BR/EN → `docs/store/textos.md`.
7. Privacidade e permissões: lista de `MODERN_PERMISSIONS` (`build.config.js`), legacy sem
   permissões, dados de saúde tratados e para onde vão (seção "Contrato de dados" do plano).
8. Revisão (1–5 dias úteis, reprovar → Edit → reenviar).
9. Atualizações: `version.code` sempre maior, "Version Upgrade", roteiro de release por tag
   (D5) e plano B por `workflow_dispatch`.
10. Tabela "fato × URL × verificado?" e checklist do usuário (copiar do plano).
11. Aviso: `legacy/app.json` com `"debug": true`.
Cada fato da Zepp com a URL; o que não tem fonte, marcado **NÃO verificado**.

### 2. `docs/store/textos.md` — Haiku
Nome (SparkyFitness), resumo (≤1 linha) e detalhes em PT-BR e EN-US, baseados no
`README.md` e na `description` do `app.template.json`. Categoria sugerida com aviso de
"NÃO verificado". Sem promessas médicas.

### 3. `docs/store/icon-240.png` — Haiku
```bash
python3 -I -c "from PIL import Image; (lambda i: i.crop(i.getchannel('A').point(lambda v: 255*(v>127)).getbbox()).resize((240,240), Image.LANCZOS).save('docs/store/icon-240.png'))(Image.open('assets/common.r/icon.png').convert('RGBA'))"
file docs/store/icon-240.png   # 240 x 240, RGBA
```

### 4. Capturas `docs/store/screenshots/{pt-BR,en-US}/` — Sonnet
Telas: `01-dashboard`, `02-agua`, `03-remedios`, `04-jejum`, `05-widget` (≥3 obrigatórias
na prática). Gerar em 480 redondo (simulador `zeus dev` → botão de captura, ou o emulador
indicado no `CLAUDE.md`, ou Zepp App em modo dev no relógio). Redimensionar para 360×360
e zerar o alfa fora do círculo (PIL, comando de uma linha, sem script novo no repo).
Usar dados de exemplo, **sem** servidor/API key reais visíveis. Se não houver como rodar o
simulador, pular e deixar o roteiro no guia para o usuário — dizer isso no PR.

### 5. `README.md` — Haiku
Linha 41 ("`appId` em `app.json` é provisório…") → apontar para `docs/publicacao-loja.md`.

### 6. `docs/plans/README.md` — Haiku
Linha `store-publication.md`: status "planejado" → "implementado".

### 7. Verificação e PR
```bash
npm test
node scripts/build.js --api all --verify
```
Nada nos `.zab` deve mudar (`docs/` está no `SKIP` do build). Abrir PR; no corpo, listar o
que só o usuário valida (seção "O que só pode ser validado fora do código" do plano).

### 8. Code review — Opus
Conferir: fontes citadas, nada inventado (appId, categoria, multi-pacote), nenhum segredo nas
capturas, links válidos.

### 9. Último commit do PR
`git rm docs/handoff/store-publication.md` antes do merge.

## Fora desta branch (abrir depois, com plano próprio)
- `feat/app-id-single-source` (Sonnet + review Opus): `appId` em `build.config.js`, build
  injeta em modern e legacy, `verifyStage` e teste de consistência; versão 1.1.1/111;
  avaliar `"debug": false` no `legacy/app.json`. Só quando o usuário tiver o appId.
- Guarda no `release-assets.yml`: tag `vX.Y.Z` = `version.name` (Haiku).
- Script de capturas automatizado, se o usuário quiser.

### Correções da revisão
- Guia: removidas menções ao handoff ; seção 5 com estado explícito; ícone recortado na bbox do alfa (240x240 RGBA, sem margem).
