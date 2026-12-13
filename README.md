# sparkyfitness-zeppos

App para relógios Amazfit (Zepp OS 3+) que registra dados no relógio e sincroniza com um servidor [SparkyFitness](https://github.com/CodeWithCJ/SparkyFitness) self-hosted.

## Funcionalidades
Tudo o que aparece no relógio vem da **sua instância** — nada é pré-cadastrado:
- 💧 Água: seus recipientes (`/api/water-containers`) → `POST /api/v2/measurements/water-intake`
- 💊 Remédios: seus medicamentos ativos (`/api/v2/medications`) → `POST /api/v2/medications/entries`
- 🩸 Ciclo: nível de fluxo do dia → `PUT /api/v2/cycle/logs/:data`
- 🍽️ Alimentação: alimentos recentes/mais usados (`/api/foods`) + seus tipos de refeição (`/api/meal-types`) → `POST /api/food-entries/`
- 🔄 Sincronizar: envia a fila offline e baixa o catálogo atualizado. Só sai da fila o que o servidor confirmou.

## Por que não falar direto com o app Android do SparkyFitness?
Analisei o `SparkyFitnessMobile` (Expo/React Native): ele **não expõe nenhuma interface para outros apps** — sem intents exportados, deep links que gravem dados, content provider ou servidor local; a credencial fica no SecureStore dele; o único módulo de relógio é para Apple Watch. Além disso, o side service do Zepp OS só consegue fazer HTTP, não chamar outros apps Android.

Por isso o app usa **os mesmos endpoints e o mesmo esquema de autenticação (Bearer API key) que o app Android usa**: os dados aparecem nele imediatamente, como se tivessem sido lançados por ele. Se um dia o app Android expor uma API local, basta trocar `app-side/api.js`.

## Arquitetura
```
Relógio (page/)  --BLE-->  App Zepp no celular (app-side/)  --HTTPS-->  Instância SparkyFitness  <--  App Android SparkyFitness
  fila + catálogo em cache        api.js
```

## Build
```bash
npm i -g @zeppos/zeus-cli
npm install
zeus dev      # simulador
zeus preview  # QR code para instalar no relógio (modo desenvolvedor)
```

## Configuração
1. No SparkyFitness (web): Settings → API Keys → gerar chave com escopo **full**.
2. No app Zepp → seu relógio → App Settings → SparkyFitness: URL da instância e a API key.
3. No relógio: toque em **Sincronizar** para baixar seus recipientes, remédios, alimentos e refeições.

## Health Connect
Passos, calorias, distância, FC, SpO₂, estresse e sono do relógio chegam ao SparkyFitness pelo Health Connect por padrão. No modo **Direto pela API**, o botão **Sincronizar** envia todos esses dados ao servidor. Guia de ativação: [docs/health-connect.md](docs/health-connect.md).

### Prioridade da sincronização (celular × Wi-Fi do relógio)
No app Zepp, em **Prioridade da sincronização**: *Celular primeiro* (padrão, Wi-Fi do relógio como reserva), *Wi-Fi do relógio primeiro* (celular como reserva), *Apenas pelo celular* ou *Apenas pelo Wi-Fi do relógio*. A reserva só entra se a rota principal estiver indisponível (celular desconectado ou sem internet); erro do servidor não troca de rota. Se a conexão cair depois de o servidor receber um envio, essa entrada pode ser reenviada pela reserva (possível duplicata de 1 registro). A troca vale depois do próximo sync.
- O Wi-Fi do relógio **não foi verificado em hardware**: a documentação do Zepp OS só descreve `fetch` no celular. Em relógio sem `fetch`, *Wi-Fi primeiro* age como *celular primeiro* e *Apenas Wi-Fi* mostra um aviso.
- Para usar só o Wi-Fi, sincronize uma vez pelo celular antes: o relógio precisa receber servidor e chave.
- Na versão legacy (Zepp OS 1.0) a opção não existe: só celular.

## Idiomas (i18n)
Relógio e celular seguem o idioma do sistema; hoje há `pt-BR` e `en-US`. Nenhum texto de usuário fica no código (o teste `sem texto visível fora do i18n` falha se voltar). Decimal vem de `fmt.decimal` e a hora é sempre 24 h. Peso e água seguem a preferência do usuário no SparkyFitness (`default_weight_unit` kg/lbs e `water_display_unit` ml/oz, de `GET /api/user-preferences`): o relógio mostra e edita em lb/oz, mas servidor, fila e cache continuam em kg/ml (`utils/units.js`). `st_lbs` aparece em lb e `liter` em ml.

### Adicionar um idioma (sem mexer em código)
1. Copie `page/i18n/en-US.po` para `page/i18n/<código>.po` (código da [tabela oficial](https://docs.zepp.com/docs/reference/related-resources/language-list/), ex.: `es-ES`) e traduza cada `msgstr`, mantendo os `{placeholders}`.
2. Idem para `setting/i18n/` e `legacy/setting/i18n/` (textos do app do celular).
3. Crie `preview_<código>.png` do widget em cada `assets/<alvo>/` (o `--verify` exige).
4. Acrescente o código em `i18n` de `app.json` (raiz, nível do app e do widget; é um arquivo commitado, o `build` gera outro em `build/api-*` a partir de `app.template.json` + `.po`) e de `legacy/app.json`, e rode `node scripts/legacy-i18n.js --write` (textos do legacy, API 1.0).
5. `npm test` (chaves, placeholders, textos fixos) e `node scripts/build.js --api all --verify`.
6. Valide no relógio com o sistema naquele idioma.

Idioma sem `.po` (ou do sistema fora da lista): hoje cai no pt-BR (`defaultLanguage` no modern, `DEFAULT` em `legacy/lib/i18n.js`). É o comportamento atual; se o padrão deveria ser en-US fica para o dono decidir.

Legacy (API 1.0): os textos são gerados de `page/i18n/*.po` em `legacy/lib/strings.js` e o idioma vem de `hmSetting.getLanguage()` (número da tabela oficial). Não usa `gettext` porque não foi verificado que o build 1.0 empacota/lê `.po`.

## Pendências
- `appId` em `app.json` é provisório: o appId definitivo (console Zepp) e a troca estão em [docs/publicacao-loja.md](docs/publicacao-loja.md).

- Não testado em dispositivo/simulador nem contra uma instância real.

## Testes
`npm test` roda `node:test` (sem dependências) com cobertura e exige ≥90% de linhas e ≥80% de branches **por arquivo** do app, inclusive `legacy/` (menos `legacy/shared/`, cópia vendorizada do runtime 1.0) e `scripts/legacy-i18n.js` (`scripts/test.mjs`). Os módulos reais são importados com `@zos/*` trocados por fakes (`test/hooks.mjs`, `test/helpers.mjs`). Contrato relógio ⇄ celular em `CONTRACT.md`.
Não coberto: layout em pixels no relógio, BLE real e disparo real de alarme/notificação.

## Ícone e licença
- `assets/default.w480-r/icon.png` (248×248) e `logo.png` usam o símbolo oficial do SparkyFitness (`SparkyFitnessMobile/assets/icons/adaptiveicon.png`, do repositório [CodeWithCJ/SparkyFitness](https://github.com/CodeWithCJ/SparkyFitness)). A cor da marca é `theme.brand` (`#E53136`, amostrada desse PNG).
- Os ícones dos cartões em `assets/default.w480-r/icons/` são [Ionicons](https://ionic.io/ionicons) (MIT), os mesmos nomes usados pelo app Android. `python3 -I scripts/icons.py` regenera tudo (dev only).
- O SparkyFitness é distribuído para **uso não comercial**. Este app é gratuito e não comercial; se isso mudar, o ícone precisa ser trocado.
