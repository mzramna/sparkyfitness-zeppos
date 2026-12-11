# Publicação na loja Zepp

Guia para publicar o SparkyFitness na loja do Zepp App. Plano de origem: [docs/plans/store-publication.md](plans/store-publication.md).
Fonte principal: <https://docs.zepp.com/docs/distribute/>. Tudo que não tem fonte oficial está marcado **NÃO verificado**; confirme no console e anote o comportamento real.

## 1. Pré-requisitos
- Conta de desenvolvedor em <https://console.zepp.com/>.
- Zepp App no celular, para instalar por QR (`zeus preview`) durante testes. Versão mínima **NÃO verificada**; confirme no app.
- Pacotes `.zab` do GitHub Release (v1.1.0 tem APIs 1.0, 3.0, 3.6 e 4.0) ou gerados com `node scripts/build.js --api all`.

## 2. Criar o app no console e obter o `appId`
1. No console, lista de apps, "Create App", informe o nome (SparkyFitness) e "Submit" (<https://docs.zepp.com/docs/distribute/>).
2. O `appId` é gerado nesse momento. Valor: `<PREENCHER: appId do console Zepp>`. Nunca invente o número; ele é só do usuário.

## 3. Trocar o `appId` provisório (1099001)
Hoje `1099001` está escrito em 5 arquivos: `app.template.json`, `app.json`, `legacy/app.json`, `legacy/app.js`, `legacy/utils/message.js`. O pacote enviado precisa ter o mesmo `appId` do app no console (distribute).
A troca é código e fica na branch `feat/app-id-single-source` (fonte única em `build.config.js`), só depois que o usuário informar o `appId`.

Quem instalou por QR com 1099001: o `appId` identifica o app (<https://docs.zepp.com/docs/reference/app-json/>), então um valor novo é, por inferência, **outro app** (**NÃO verificado**): o `localStorage` do relógio não migra (fila offline e cache do dia ficam no app antigo) e as configurações do app Zepp precisam ser refeitas. Procedimento:
1. Sincronizar no app antigo e conferir que não ficou nada pendente (só sai da fila o que o servidor confirmou; o que sobrar se perde na troca).
2. Anotar servidor e API key (a API key nunca vai em issue/PR).
3. Desinstalar o app 1099001.
4. Instalar o da loja.
5. Reconfigurar servidor e API key.

`version.code` deve ser sempre maior que o anterior (app-json). A versão atual é 113 / 1.1.3 (a 1.1.1 foi pulada); se a loja exige >110 é **NÃO verificado**.

## 4. Qual `.zab` enviar (D2)
Pela regra de compatibilidade (paráfrase: API maior roda app de API menor; `minVersion` define o piso) (<https://docs.zepp.com/docs/guides/framework/device/compatibility/>):
- Primeiro upload: o pacote **3.0**.
- Se o console aceitar vários pacotes por versão (**NÃO verificado**): enviar também o **1.0** (`legacy/`). O 3.6 tem `apiVersion` igual ao 3.0 (`build.config.js:36-43`); o 4.0 é o mesmo código com `apiVersion` 4.0 (`compatible`, `target` e `minVersion`; `build.config.js:44-47`). Só valem se o console exigir pacote por faixa de API.
- Atenção: o pacote 1.0 (`legacy/`) não tem widget nem cuidado bucal; se for enviado à loja, ajustar a descrição de `docs/store/textos.md`.
- Se aceitar só um: 3.0 na loja; o 1.0 segue no GitHub Release para QR.
- Dispositivos e versão são lidos do pacote; os idiomas são selecionados no formulário do console (distribute). Como a loja escolhe o pacote por aparelho: **NÃO verificado**. Anote o que o console fizer.

## 5. Ícone e capturas
Regras (distribute): ícone 240x240 PNG, círculo sobre fundo transparente, centralizado, sem margem; capturas 360x360 PNG, fundo transparente, >= 3 recomendadas, tela redonda centralizada sem margem; tela quadrada centralizada, com margens iguais à esquerda e à direita e sem margem em cima e embaixo (distribute, "Rectangular Screen Devices"). Se é preciso um conjunto de capturas por formato de tela (redonda/quadrada/390 px): **NÃO verificado**.

Local: `docs/store/` (`icon-240.png`, `screenshots/{pt-BR,en-US}/`). Estado atual: `icon-240.png` gerado; as capturas em `docs/store/screenshots/` ainda não existem (dependem de simulador/relógio e são passo do usuário; ver roteiro abaixo e checklist da seção 10).

Regenerar o ícone (o `icon.png` de 248 tem um anel de alfa quase nulo em volta do círculo; recorta-se na caixa do alfa com limiar >127, que dá exatamente o círculo opaco de 240 px, sem margem):
```bash
python3 -I -c "from PIL import Image; (lambda i: i.crop(i.getchannel('A').point(lambda v: 255*(v>127)).getbbox()).resize((240,240), Image.LANCZOS).save('docs/store/icon-240.png'))(Image.open('assets/common.r/icon.png').convert('RGBA'))"
file docs/store/icon-240.png   # 240 x 240, RGBA
python3 -I -c "from PIL import Image; print(Image.open('docs/store/icon-240.png').getchannel('A').point(lambda v: 255*(v>127)).getbbox())"   # (0, 0, 240, 240) = sem margem
```
Capturas (telas: `01-dashboard`, `02-agua`, `03-remedios`, `04-jejum`, `05-widget`):
1. `zeus dev` no simulador (perfil 480 redondo), idioma PT-BR e depois EN-US, botão de captura do simulador; ou Zepp App em modo dev (7 toques no ícone em Perfil, Configurações, Sobre) no relógio real (<https://docs.zepp.com/docs/guides/tools/simulator/>, <https://docs.zepp.com/docs/guides/tools/zepp-app/>).
2. Usar dados de exemplo; **nenhum servidor ou API key reais visíveis**.
3. Redimensionar 480 para 360x360 e zerar o alfa fora do círculo (PIL, em uma linha, sem script novo no repositório).

## 6. Textos PT-BR/EN
Por idioma o console pede nome, perfil (resumo), detalhes e imagem de prévia (distribute). Textos em [docs/store/textos.md](store/textos.md). Sem promessas médicas.

## 7. Privacidade e permissões
O console pede declaração de privacidade (como coleta, usa e compartilha dados do usuário e do aparelho), permissões chamadas (marcar cada uma ou "None") e se inclui SDK (distribute).

Permissões do pacote moderno (`build.config.js` `MODERN_PERMISSIONS`, 12 no total): `data:os.device.info`, `device:os.local_storage`, `data:user.hd.step`, `data:user.hd.calorie`, `data:user.hd.distance`, `data:user.hd.heart_rate`, `data:user.hd.spo2`, `data:user.hd.stress`, `data:user.hd.sleep`, `device:os.alarm`, `device:os.notification`, `device:os.bg_service`. O `legacy/app.json` declara `permissions: []`. Os nomes das caixas de "permissões chamadas" no console e como mapeiam para essas strings: **NÃO verificado**; marque conforme o que o console listar.

`utils/sensors.js` lê SpO2, estresse e distância; as três permissões (`data:user.hd.spo2`, `data:user.hd.stress`, `data:user.hd.distance`) estão declaradas (typings 3.0.1 e docs v3+; branch `fix/sensor-permissions-impl`). `data:os.device.info` fica: o app não importa `@zos/device`, mas o ZML (`@zeppos/zml`) faz `require("@zos/device").getDeviceInfo` ao carregar. Falta validar no relógio e no console (checklist "Só no relógio" do PR).

Dados que a política deve citar (roteiro, não texto jurídico): passos, calorias, FC, sono, SpO2, estresse, distância, água, remédios, ciclo menstrual, humor, sintomas, alimentação, peso, glicemia, cuidado bucal. Vão **somente** ao servidor SparkyFitness configurado pelo próprio usuário (via celular/BLE ou Wi-Fi direto); a API key fica no app Zepp; nenhum dado vai a terceiros.
O console pede o **texto** da política (distribute: "Please provide the text content of this application's privacy policy"); URL pública é opcional e **NÃO verificada** como exigência. Texto/URL: `<PREENCHER: política de privacidade>`.
País/região: `<PREENCHER: países/regiões>`. Categoria sugerida "Health & Fitness": `<PREENCHER: categoria no console>` (nome exato **NÃO verificado**).

## 8. Revisão
"Submit for Approval"; 1 a 5 dias úteis; se reprovar, o console mostra o motivo, use "Edit" e reenvie; aprovado, nova versão via "Version Upgrade" (distribute).

## 9. Atualizações e release por tag (D5)
- `version.code` sempre maior que o anterior (app-json). Se precisa crescer a cada upload ou só por versão aprovada: **NÃO verificado**.
- Release real: subir `version.code/name`, merge na `main`, `git tag vX.Y.Z && git push origin vX.Y.Z`. O `release-assets.yml` deveria criar o release e anexar os 4 `.zab`; esse disparo por tag **nunca foi exercitado** (a v1.1.0 usou `workflow_dispatch`). A próxima release real é o teste. Depois, editar as notas.
- Plano B: `workflow_dispatch` com `tag` e `ref` (provado na v1.1.0).
- Teste opcional com tag descartável, executado pelo usuário: `git tag v0.0.0-ci-tag-test main && git push origin v0.0.0-ci-tag-test` (push por pessoa; tags empurradas pelo `GITHUB_TOKEN` de outro workflow não disparam workflows); conferir em Actions o evento `push` e os 4 `.zab`; limpar com `gh release delete v0.0.0-ci-tag-test --cleanup-tag --yes`. Se tag criada pela UI do GitHub dispara `on: push: tags`: **NÃO verificado**.

## 10. Fatos, fontes e checklist
| Fato | URL | Verificado? |
|---|---|---|
| Console, criar app, `appId` em `app.appId` | <https://docs.zepp.com/docs/distribute/> | Sim (2026-12-09) |
| `appId` do pacote igual ao do console; upload ZAB | distribute | Sim |
| Ícone 240x240; capturas 360x360, >= 3 | distribute | Sim |
| Declaração de privacidade, permissões, SDK | distribute | Sim |
| Revisão 1-5 dias úteis, Edit, Version Upgrade | distribute | Sim |
| `version.code` crescente; `appId` único | <https://docs.zepp.com/docs/reference/app-json/> | Sim |
| API maior compatível; `minVersion` | <https://docs.zepp.com/docs/guides/framework/device/compatibility/> | Sim |
| `zeus preview` (QR), modo dev | <https://docs.zepp.com/docs/guides/tools/cli/>, <https://docs.zepp.com/docs/guides/tools/zepp-app/> | Sim |
| Simulador com captura, `zeus dev` | <https://docs.zepp.com/docs/guides/tools/simulator/> | Sim |
| Vários `.zab` por versão; escolha por aparelho | nenhuma | NÃO verificado |
| `version.code` por upload ou por versão aprovada | nenhuma | NÃO verificado |
| Comportamento do app 1099001 após troca de `appId` | nenhuma | NÃO verificado |
| Capturas: conjunto por formato de tela (redonda/quadrada/390 px) | nenhuma | NÃO verificado |
| Versão mínima do Zepp App | nenhuma | NÃO verificado |
| Loja exige `version.code` > 110 | nenhuma | NÃO verificado |
| Nomes das permissões no console e mapeamento para `MODERN_PERMISSIONS` | nenhuma | NÃO verificado |
| Permissões de distância/SpO2/estresse | typings 3.0.1 + docs v3+ | verificado nos typings/docs; falta validar no relógio |
| Nome exato da categoria no console | nenhuma | NÃO verificado |
| Limites de caracteres dos textos | nenhuma | NÃO verificado |
| Tag criada pela UI dispara o workflow | nenhuma | NÃO verificado |
| `minVersion` inclusivo (app-json: "`v <= minVersion`, cannot be upgraded or installed") ou piso que instala (compatibility) | app-json, compatibility (contraditórias) | NÃO verificado |

Checklist do usuário:
- [ ] Conta de desenvolvedor em <https://console.zepp.com/>.
- [ ] Criar o app "SparkyFitness" e copiar o `appId`.
- [ ] Passar o `appId` para a branch `feat/app-id-single-source`.
- [ ] Preparar o texto da política de privacidade (e URL pública, se quiser).
- [ ] Escolher países/regiões e categoria.
- [ ] Revisar textos PT-BR/EN e capturas em `docs/store/`.
- [ ] Gerar a release com o appId novo (tag `v1.1.3`) e conferir os 4 `.zab`.
- [x] Permissões dos sensores declaradas (branch `fix/sensor-permissions-impl`); falta validar no relógio antes de enviar à loja.
- [ ] Enviar o `.zab` (seção 4), marcar as permissões, "Submit for Approval".
- [ ] Acompanhar a revisão; se reprovar, corrigir e reenviar.
- [ ] Testar a versão da loja em relógio real (alarme/notificação de remédio, BLE, widget, sync Wi-Fi) e desinstalar a de QR.

## 11. Aviso: `legacy/app.json` com `"debug": true`
O pacote 1.0 sairia para a loja em modo debug. A correção é config do legacy, fora desta branch: entra em `feat/app-id-single-source` ou branch própria. Confirmar com o usuário antes de enviar o 1.0.
