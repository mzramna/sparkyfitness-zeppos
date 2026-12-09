# Plano — Publicação na loja Zepp (guia, appId definitivo, capturas, release por tag)

**Status: implementado (capturas de tela pendentes do usuário)**
**Branch:** `feat/store-publication` (base: `main` em `38c4be6`, release v1.1.0 / código 110)
**Origem:** pedido do usuário — o guia de publicação foi entregue só no chat; o `appId` 1099001
é provisório; o caminho por tag do `release-assets.yml` nunca rodou.

## Problema

O app está pronto para a loja (release GitHub v1.1.0 com 4 `.zab`: APIs 1.0, 3.0, 3.6 e 4.0),
mas falta tudo o que é **processo**:

1. **Guia ausente no repositório.** O passo a passo de publicação existe só no histórico do chat.
   Quem pegar o projeto não sabe o que enviar ao console, em que tamanho, nem em que ordem.
2. **`appId` provisório em 5 arquivos.** `1099001` está escrito à mão em `app.template.json`,
   `app.json`, `legacy/app.json`, `legacy/app.js` e `legacy/utils/message.js`. A loja exige que o
   `appId` do pacote seja o do app criado no console; o valor real só o usuário obtém lá.
3. **Sem capturas de tela nem ícone no formato da loja.** O ícone atual tem 248×248
   (`assets/common.r/icon.png`); a loja pede 240×240. Não há capturas 360×360.
4. **Caminho por tag do `release-assets` nunca exercitado.** A v1.1.0 recebeu os pacotes por
   `workflow_dispatch`, depois da tag. Não se sabe se o `push` de `v*` dispara e anexa sozinho.
5. **Dependências do usuário não estão listadas** num lugar só (conta, appId, revisão, hardware).

## Fatos da documentação oficial (com fonte)

Fonte principal: <https://docs.zepp.com/docs/distribute/> (lida em 2026-12-09).

| Fato | Fonte |
|---|---|
| Console: <https://console.zepp.com/>; "Create App" na lista de apps, nome + "Submit" | distribute |
| O `appId` é gerado ao criar o app e deve ir em `app.json` → `app.appId` | distribute |
| Upload de pacote **ZAB**; o `appId` do pacote **tem de ser igual** ao do app no console | distribute |
| Dispositivos suportados, versão e idioma são lidos do pacote | distribute |
| Ícone: 240×240 px PNG, círculo sobre fundo transparente, centralizado, sem margem | distribute |
| Capturas: 360×360 px PNG, fundo transparente; ≥3 recomendadas; tela redonda centralizada sem margem; tela quadrada centralizada com margens laterais iguais | distribute |
| Por idioma: nome, perfil (resumo), detalhes e imagem de prévia do perfil | distribute |
| Campos: país/região, categoria, **declaração de privacidade** (como coleta, usa e compartilha dados do usuário e do aparelho), **permissões chamadas** (marcar cada uma ou "None"), se inclui SDK | distribute |
| Revisão: "Submit for Approval", **1–5 dias úteis**; reprovado mostra motivo → "Edit" e reenviar; aprovado → "Version Upgrade" para nova versão | distribute |
| `app.version.code`: "Each version should be larger than the previous one" | <https://docs.zepp.com/docs/reference/app-json/> |
| `appId` é "a identificação única do Mini Program" | app-json |
| `minVersion`: abaixo dele o app "cannot be upgraded or installed" | app-json |
| API maior é compatível com app de API menor; `minVersion` define o piso | <https://docs.zepp.com/docs/guides/framework/device/compatibility/> |
| `zeus preview` gera QR para instalar via Zepp App em modo desenvolvedor (7 toques no ícone em Perfil → Configurações → Sobre) | <https://docs.zepp.com/docs/guides/tools/cli/>, <https://docs.zepp.com/docs/guides/tools/zepp-app/> |
| Simulador tem botão de captura; `zeus dev` conecta ao simulador; Zepp App em modo dev tira print do relógio real | <https://docs.zepp.com/docs/guides/tools/simulator/>, zepp-app |

**NÃO verificado em fonte oficial** (o guia deve marcar assim e o usuário confirma no console):

- Se uma mesma versão aceita **vários `.zab`** (um por API) ou só um; e como a loja escolhe o
  pacote por aparelho. A página de distribuição só diz que os aparelhos vêm do pacote.
- Se `version.code` precisa crescer **a cada upload** ou só a cada versão aprovada.
- O que acontece com quem instalou por QR com outro `appId` (inferência: é outro app — ver abaixo).
- Tamanho de captura para aparelhos 390 px / quadrados além da regra geral de 360×360.
- Se um tag criado pela UI de "Create release" do GitHub dispara `on: push: tags`.

## Decisões

### D1 — Guia em `docs/publicacao-loja.md`
Um arquivo só, PT-BR, com: pré-requisitos, criação do app/appId, troca do appId, qual pacote
enviar, ícone, capturas, textos PT-BR/EN, privacidade e permissões, revisão, atualizações,
e a tabela "fatos × fonte × verificado?". Linka a partir do `README.md` (troca a linha 41,
"appId em app.json é provisório…", por um link ao guia).

### D2 — Quais pacotes enviar
Pela regra de compatibilidade (API maior roda app de API menor), o recomendado é:
- **Primeiro upload:** o pacote **3.0** (cobre todos os aparelhos API ≥ 3.0, incluindo 3.6/4.0).
- **Se o console aceitar vários pacotes por versão** (NÃO verificado): enviar também o **1.0**
  (`legacy/`, aparelhos antigos). 3.6 e 4.0 são o mesmo código com `apiVersion` diferente e só
  valem se o console exigir pacote por faixa de API.
- **Se aceitar só um:** 3.0 na loja; o 1.0 continua no GitHub Release para instalação por QR.
O guia registra isso como hipótese e pede ao usuário anotar o comportamento real do console.

### D3 — appId definitivo: fonte única + troca numa branch própria
Fonte única: **`build.config.js` → `appId`**. Hoje o `legacy/` é copiado inteiro
(`stage()` em `scripts/build.js`) e tem o número em 3 arquivos, então a fonte única precisa de
código. Para não misturar com esta branch de documentação, isso vira **outra branch**:
`feat/app-id-single-source` (ver "Passo de código isolado"). Esta branch só documenta.

Riscos da troca (o guia explica ao usuário):
- O `appId` identifica o app. Com valor novo, o relógio/celular tratam como **outro app**
  (inferência a partir de "identificação única"; NÃO verificado): a versão de QR (1099001) fica
  instalada lado a lado e **o `localStorage` do relógio não migra** — fila offline (`utils/queue.js`)
  não sincronizada e cache do dia ficam no app antigo; as configurações do app Zepp
  (servidor, API key) também precisam ser digitadas de novo.
- Procedimento recomendado ao usuário: **sincronizar** no app antigo, anotar servidor/API key,
  desinstalar o app 1099001, instalar o da loja, reconfigurar.
- Nunca inventar o número: a troca só acontece quando o usuário colar o `appId` do console.
- `version.code` continua 110 → a primeira versão com appId novo pode ficar em 110 ou subir
  para 111; NÃO verificado se a loja exige >110. Sugestão: subir para 111 / 1.1.1 junto com a troca.

### D4 — Capturas e ícone da loja em `docs/store/`
```
docs/store/
  icon-240.png                    # 240×240, círculo transparente fora
  screenshots/pt-BR/01-dashboard.png … 05-widget.png   # 360×360, fora do círculo transparente
  screenshots/en-US/…             # mesmas telas com o app em inglês
  textos.md                       # nome, resumo e detalhes PT-BR e EN-US, categoria, privacidade
```
Telas mínimas (≥3, a loja recomenda): dashboard, lista de água, remédios com dose, jejum,
widget. Como gerar: `zeus dev` no simulador (perfil 480 redondo, idioma PT-BR e depois EN-US)
→ botão de captura do simulador; ou Zepp App em modo dev no relógio real. Os prints saem em
480×480 e são **redimensionados para 360×360 com máscara circular transparente** — passo manual
(qualquer editor) ou o mesmo PIL já usado por `scripts/icons.py`. Não se cria script novo nesta
branch; se o usuário quiser automatizar, vira outro plano. Ícone: recortar o `icon.png` (248, ~1 px de
margem transparente) na caixa do alfa e reduzir para 240, sem margem. `docs/` já está no `SKIP` do build, então nada disso
entra nos `.zab`.

### D5 — Testar o caminho por tag sem poluir releases
Recomendado: **a próxima release real é o teste** (ex.: `v1.1.1` com o appId definitivo),
com um roteiro de verificação no guia. Motivo: tag de teste cria release (a etapa
`gh release create` roda se não existir) e exige limpeza manual.

Se o usuário quiser validar antes, roteiro de tag descartável (documentado, executado **pelo
usuário**):
1. `git tag v0.0.0-ci-tag-test main && git push origin v0.0.0-ci-tag-test` (push por pessoa:
   tags empurradas pelo `GITHUB_TOKEN` de outro workflow **não** disparam workflows).
2. Conferir em Actions o job `release-assets` com evento `push` e os 4 `.zab` anexados.
3. Limpar: `gh release delete v0.0.0-ci-tag-test --cleanup-tag --yes`.
O release de teste nasce público com "generate-notes"; por isso fica como opção, não padrão.

Ordem certa numa release real (para o guia): subir `version.code/name` → merge na `main` →
`git tag vX.Y.Z && git push origin vX.Y.Z` → o workflow cria o release e anexa os pacotes →
editar as notas. Se falhar: `workflow_dispatch` com `tag` e `ref` (caminho já provado na v1.1.0).

Melhoria opcional (código, **fora desta branch**): o workflow conferir que a tag `vX.Y.Z` bate
com `version.name` do `app.template.json` e falhar antes de anexar. Fica listado em
"Fora do escopo".

## Contrato de dados

Nenhuma mudança no contrato relógio↔celular↔servidor (`CONTRACT.md` intacto). Esta branch só
adiciona documentação e imagens em `docs/`. Permissões declaradas que o guia deve listar para o
campo "permissões chamadas" (fonte: `build.config.js` → `MODERN_PERMISSIONS`):
`data:os.device.info`, `device:os.local_storage`, `data:user.hd.step`, `data:user.hd.calorie`,
`data:user.hd.heart_rate`, `data:user.hd.sleep`, `device:os.alarm`, `device:os.notification`,
`device:os.bg_service`. O `legacy/app.json` declara `permissions: []`.

Dados que a política de privacidade precisa citar (para o usuário redigir; o guia dá o roteiro,
não o texto jurídico): passos, calorias, FC, sono, SpO₂, estresse, distância, água, remédios,
ciclo menstrual, humor, sintomas, alimentação, peso, glicemia, cuidado bucal; vão **somente** ao
servidor SparkyFitness configurado pelo próprio usuário (via celular/BLE ou Wi-Fi direto),
com a API key guardada no app Zepp; o app não envia dados a terceiros. A política precisa estar
em uma URL pública (ex.: GitHub Pages ou arquivo no repositório) — decisão do usuário.

## Passos (esta branch: só documentação)

1. `docs/publicacao-loja.md` — guia completo (D1, D2, D3, D5, permissões e privacidade). **Sonnet**.
2. `docs/store/textos.md` — nome, resumo e detalhes PT-BR/EN-US, categoria como
   `<PREENCHER>` com sugestão "Health & Fitness" (NÃO verificado o nome exato no console). **Haiku**.
3. `docs/store/icon-240.png` — recortar na caixa do alfa e redimensionar `assets/common.r/icon.png`. **Haiku**.
4. `docs/store/screenshots/{pt-BR,en-US}/` — capturas 360×360 (D4). Gera quem tiver o
   simulador ou o emulador do usuário; se o agente não conseguir rodar, o passo fica para o
   usuário com o roteiro do guia. **Sonnet**.
5. `README.md` — trocar a linha do appId provisório por link ao guia. **Haiku**.
6. `docs/plans/README.md` — status da linha `store-publication.md` → "implementado" no fim.
   **Haiku**.
7. Code review do PR. **Opus**.

### Passo de código isolado — outra branch `feat/app-id-single-source`
Só depois que o usuário tiver o `appId` do console:
- `build.config.js`: `appId: <número do console>`.
- `scripts/build.js`: `appJson()` grava `json.app.appId = config.appId`; em `stage()` do perfil
  `legacy`, depois da cópia, reescrever o `appId` em `app.json`, `app.js` e `utils/message.js`
  do diretório de build (ou o `legacy` passar a ler de um único `legacy/config/app-id.js`).
- `verifyStage()`: erro se o `appId` do `app.json` gerado ≠ `config.appId`.
- `app.json` (raiz) e os 3 arquivos do `legacy/` também com o valor novo, para `zeus dev` direto.
- Teste (`test/assets.test.mjs` ou novo): os 5 lugares e os 4 builds têm o mesmo `appId` que
  `build.config.js`. Cobertura ≥90% linhas / ≥80% branches em `scripts/build.js`.
- `version.code` 111 / `name` 1.1.1 no `app.template.json` e `legacy/app.json`.
- Modelo: **Sonnet** (mexe no build e no legacy), review **Opus**.
Vale para modern e `legacy/`.

## Testes

Esta branch não tem código de produção → sem teste novo. Verificação:
- `npm test` e `node scripts/build.js --api all --verify` continuam verdes (nada muda nos `.zab`).
- Conferir com `file` que `docs/store/icon-240.png` é 240×240 RGBA e as capturas 360×360 RGBA.
- Os links do guia abrem (docs.zepp.com, console).

## O que só pode ser validado fora do código

- Conta de desenvolvedor Zepp e criação do app no console (só o usuário).
- `appId` definitivo (só o usuário, no console).
- Se o console aceita vários `.zab` por versão e qual escolhe por aparelho.
- Resultado da revisão (1–5 dias úteis) e eventuais exigências do revisor.
- Instalação pela loja em **hardware real**: alarme/notificação de remédio, BLE, widget,
  sync Wi-Fi; e a convivência/remoção do app de QR (1099001).
- Disparo real do `release-assets` por `push` de tag.

## Checklist do usuário (vai para o guia)

- [ ] Criar/entrar na conta de desenvolvedor em <https://console.zepp.com/>.
- [ ] Criar o app "SparkyFitness" e copiar o `appId` gerado.
- [ ] Passar o `appId` para a branch `feat/app-id-single-source` (o agente não inventa).
- [ ] Publicar a política de privacidade em URL pública.
- [ ] Escolher países/regiões e categoria.
- [ ] Revisar textos PT-BR/EN e capturas em `docs/store/`.
- [ ] Gerar a release com o appId novo (tag `v1.1.1`) e conferir os 4 `.zab` anexados.
- [ ] Enviar o `.zab` (D2), marcar as permissões, "Submit for Approval".
- [ ] Acompanhar a revisão; se reprovar, corrigir e reenviar.
- [ ] Testar a versão da loja num relógio real e desinstalar a de QR.

## Riscos

- **`legacy/app.json` está com `"debug": true`** — o pacote 1.0 vai para a loja em modo debug.
  Não é desta branch corrigir (é código/config do legacy); o guia avisa e a correção entra em
  `feat/app-id-single-source` (mesmo arquivo) ou numa branch própria. Confirmar com o usuário.
- Troca de appId perde a fila offline não sincronizada de quem usa a versão de QR.
- Comportamento multi-pacote do console desconhecido → D2 pode mudar.
- Capturas dependem de simulador/emulador funcionando; sem eles o passo 4 fica com o usuário.

## Fora do escopo

- Qualquer código de produção (appId centralizado, guarda de versão no workflow, script de
  capturas) — cada um em branch própria.
- Redigir a política de privacidade com valor jurídico (o guia dá o roteiro).
- Publicar, criar conta, enviar pacote ou responder à revisão: só o usuário.
- Mostradores (watchface): o app é Mini Program.
