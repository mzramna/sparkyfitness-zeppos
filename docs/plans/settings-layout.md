# Plano — layout da tela de configurações (app Zepp no celular)

Branch: `fix/settings-layout` · Status: **implementado** (validação no celular pendente)

> Branch `fix/`: o plano não é obrigatório (o handoff bastaria), mas foi pedido para orientar a
> implementação e a validação no celular.

## Pedido (texto do usuário)
"todos os campos dessa tela de configuração estão mal dimensionados e mostrando os dados de uma
maneira ruim que sobrepõe os valores selecionados pelo nome do campo"

## Evidência (capturas do celular: Galaxy S10e, Android 12, app Zepp 10.11.2)
- Topo (`p6`): os rótulos "URL do servidor" e "API key" e o título "Dados medidos pelo relógio (…)"
  saem **escuros sobre fundo escuro**. O Select "Modo de Sincronização" mostra só o **nome do campo**
  dentro da caixa, sem o valor, e ocupa cerca de 78% da largura (os TextInput ocupam cerca de 85%).
  O aviso do Health Connect termina com "Veja docs/health-connect.md.", um caminho de repositório.
- Meio (`ui2`): no Select "Sincronizar" o rótulo aparece **cortado no topo da caixa** e o valor
  ("Wi-Fi do relógio primeiro (celu…") é desenhado **fora e abaixo da caixa**, em texto escuro, com
  seta e sublinhado azul (aspecto de select do Material UI). "Adiar lembrete por" mostra só o nome.
- Fim (`ui3`): "Vibrar ao atingir" mostra só o nome; o restante (dicas, rodapé) está legível.
- Popup (`ui6`): lista Desligada / 1 / 2 (padrão) / 3 minutos **sem marcar a opção selecionada**.

## Pesquisa oficial (docs.zepp.com)

| Afirmação | Fonte |
|---|---|
| O Settings App roda no app Zepp do celular | https://docs.zepp.com/docs/guides/framework/app-settings/intro/ |
| `AppSettingsPage` tem só `build(props)`; `props.settingsStorage`; o `build` **roda de novo sempre que o SettingsStorage muda** | https://docs.zepp.com/docs/guides/framework/app-settings/register/ |
| Componentes são funções `(props, renderFuncArr?) => RenderFunc`; "alguns" aceitam `style` com CSS em camelCase | https://docs.zepp.com/docs/guides/framework/app-settings/ui-intro/ |
| `Select`: props `label`, `options: Array<{ name, value }>`, `multiple` (padrão `false`), `value` (`string` ou `Array<string>`), `onChange`, `title`. **Não** documenta `style`, `subStyle`, `labelStyle` nem `settingsKey` | https://docs.zepp.com/docs/reference/app-settings-api/ui/select/ |
| `TextInput`: `label`, `disabled`, `multiline`, `placeholder`, `rows`, `bold`, `value`, `onChange(value: string)`, `settingsKey`, `labelStyle` ("estilo do texto"), `subStyle` ("estilo do texto de baixo"). **Não** documenta `style` | https://docs.zepp.com/docs/reference/app-settings-api/ui/textinput/ |
| `Section`: `style`, `title`, `description` (sem estilo próprio para o título) | https://docs.zepp.com/docs/reference/app-settings-api/ui/section/ |
| `Text`: `style`, `align`, `bold`, `italic`, `paragraph` | https://docs.zepp.com/docs/reference/app-settings-api/ui/text/ |
| `View`: `style`, `onClick` | https://docs.zepp.com/docs/reference/app-settings-api/ui/view/ |
| `Toggle`: `label`, `settingsKey`, `value: boolean`, `onChange` (não usado nesta tela) | https://docs.zepp.com/docs/reference/app-settings-api/ui/toggle/ |
| `Button`: `color` (`default`/`primary`/`secondary`), `style`, `label`, `onClick` (não usado nesta tela) | https://docs.zepp.com/docs/reference/app-settings-api/ui/button/ |

**NÃO verificado** (a documentação não diz nada; só o celular responde):
- como o `Select` mostra o valor selecionado (se o `value` inicial é adotado, se depende de
  `settingsKey`, se compara por `value` ou por `name`);
- se o `Select` aceita `style`/`subStyle` e em qual elemento eles caem (caixa, rótulo, popup);
- para que serve o `title` do `Select` (título do popup?);
- o que o `settingsKey` do `Select` grava no storage (string? JSON?);
- comportamento de qualquer prop no tema escuro (a doc não fala de tema);
- se o framework é Material UI (as capturas sugerem rótulo flutuante e sublinhado do MUI; é só
  inferência visual).

## Diagnóstico por componente

| Componente | O que está errado | Causa provável no código | Correção |
|---|---|---|---|
| TextInput "URL do servidor" | rótulo escuro sobre fundo escuro | `label` sem `labelStyle` (a prop documentada); o código passa `style`/`subStyle` = `styles.input`, e `subStyle` é o "texto de baixo", não a caixa | rótulo próprio em `Text` claro acima do campo e `TextInput` sem `label`; manter `style: styles.input` (funciona hoje na caixa, pela captura) e tirar `subStyle: styles.input` |
| TextInput "API key" | idem; máscara ok | idem | idem; **sem mexer** em `maskSecret`, no `value` mascarado nem no `onChange` que ignora vazio/máscara |
| Section "Dados medidos pelo relógio (…)" | título escuro, grande e longo | o `title` do `Section` não tem estilo documentado e herda cor escura | trocar `Section` por `View({ style: styles.card })` + `Text` `cardTitle` ("Dados do relógio") + `cardSubtitle` com a lista de métricas, igual aos outros cartões |
| Select "Modo de Sincronização" | só o nome na caixa; valor invisível; 78% de largura | `style`/`subStyle` não documentados no Select com `height: 44px` + `padding` fixos; o valor (ou o rótulo flutuante) não cabe e some/vaza; o `label` ocupa o lugar do valor | rótulo próprio em `Text` acima; Select **sem `label`** nem `subStyle` e com `style` só de largura (`{ width: '100%' }`, ver passo 4); linha "Atual: <nome>" abaixo (ver desenho) |
| Select "Sincronizar" (prioridade) | rótulo cortado; valor fora da caixa, escuro; mostra "Wi-Fi do relógio primeiro" | mesma causa (altura fixa de 44 px corta o rótulo flutuante e empurra o valor para baixo); o valor exibido pode ser o salvo (o usuário escolheu) ou um erro de mapeamento do componente — o código passa `value: clampSyncRoute(...)` (string) e as opções têm `value` string iguais, então **no nosso código não há troca de índice** | mesma correção; a linha "Atual" vem de `clampSyncRoute(storage)` e mostra o valor salvo de verdade: se ela disser "Celular primeiro" e a caixa "Wi-Fi primeiro", o erro é do componente (ver passo 1) |
| Select "Adiar lembrete por" | só o nome | mesma causa; e `s.getItem('snoozeMinutes') \|\| '10'` não usa `clampSnooze` (o `app-side` usa): salvo `'abc'` mostraria `'abc'` | mesma correção de layout; valor = `String(clampSnooze(...))` (só leitura; o que é gravado continua igual) |
| Select "Vibrar ao atingir" (cuidado bucal) | só o nome; popup sem a opção marcada | mesma causa; popup sem marca indica que o componente não recebeu/adotou o `value` | mesma correção; validar no celular que o popup marca a opção |
| Aviso "Modo Recomendado: Health Connect" | "Veja docs/health-connect.md." não serve ao usuário | texto em `help` | remover só essa frase; manter os 3 passos |
| Cabeçalho, títulos de cartão, dicas, rodapé | legíveis | — | sem mudança |

## Desenho do novo layout
Reaproveita `THEME` e `styles` do arquivo; não adiciona cores novas.

- Página e cartões: sem mudança (`styles.page`, `styles.card`, `styles.tipsCard`).
- Cada campo é um `View({ style: styles.fieldGroup })` (largura 100%, `gap: 6px`) com, nesta ordem:
  1. **Rótulo**: `Text({ style: styles.fieldLabel, bold: true }, nome)`, com
     `fieldLabel = { color: THEME.textPrimary (#f8fafc), fontSize: '13px', fontWeight: '600' }`.
  2. **Controle**: `TextInput` com `style: styles.input` (largura 100%, `#0f172a`, borda `#334155`,
     raio 10 px), sem `label`; ou `Select` só com `options`, `value`, `onChange`, **sem `title`** (repetia o
     rótulo em preto dentro da caixa; o espaço dele vira `gap: 16px` no grupo do Select), sem `label` nem `subStyle`. A largura `style: { width: '100%' }` entrou de antemão (commit 1f25315),
     depois que a rodada A mostrou o Select mais estreito (passo 4); `style` no Select é **NÃO
     verificado** na doc, e a captura B decide se ela fica.
  3. **Atual** (só nos Selects): `Text({ style: styles.fieldHint }, 'Atual: ' + nomeDaOpção)`,
     `#94a3b8`, 11 px. Garante que o valor salvo fica visível mesmo se o componente não o mostrar, e
     serve de diagnóstico do item "Wi-Fi primeiro".
  4. **Ajuda** (`styles.fieldHint`) quando já existe.
  5. **Nomes das opções** com no máximo 30 caracteres (o popup cortava): rota de sync = "Celular, depois Wi-Fi (padrão)", "Wi-Fi, depois celular", "Só celular", "Só Wi-Fi do relógio"; a explicação da reserva fica no texto do cartão.
- Larguras: todos os controles ficam dentro do mesmo `fieldGroup` 100%. Se no celular o Select
  continuar mais estreito que o TextInput, o passo 2 testa `style: { width: '100%' }` **só** com
  largura (sem altura nem padding) e fica com o que a captura aprovar.
- Popup: a marca da opção selecionada é do componente; depende de o `value` ser adotado (passo 1).
- Ajuda do Health Connect: "1) App Zepp: permitir passos, FC, sono, calorias e distância no Health
  Connect. 2) Health Connect: pôr o Zepp à frente nas prioridades. 3) SparkyFitness Android: ativar
  essas métricas em Sync." (sem caminho de repositório).
- Cartão de sensores: título "Dados do relógio", subtítulo "Passos, calorias, distância, FC, SpO₂,
  estresse e sono.", rótulo do campo "Modo de sincronização" (é o texto em uso no código).

## Contrato de dados (não muda)
- Chaves e valores gravados iguais: `server`, `apiKey` (trim; máscara ignorada), `sensorMode`
  (`health-connect`/`direct`), `syncRoute` (via `clampSyncRoute`), `snoozeMinutes` (`String(v)`),
  `oralGoalMinutes` (via `clampOralGoal`). Sem `settingsKey` (ver pergunta 2).
- Valor exibido = regra do `app-side`/relógio: `sensorMode === 'direct' ? 'direct' : 'health-connect'` (qualquer outro valor é exibido como health-connect; equivale ao app-side, que só compara com `'direct'`),
  `clampSyncRoute` (padrão `phone-first`), `clampSnooze` (padrão `10`), `clampOralGoal` (padrão `2`).
- A opção marcada "(padrão)" em cada Select é exatamente o valor padrão da regra.
- Valor salvo válido fora das opções (ex.: `snoozeMinutes = '7'`, aceito por `1..60`): "Atual: 7
  minutos"; nada é regravado.

## Passos

| # | Passo | Modelo | Critério de sucesso | Teste |
|---|---|---|---|---|
| 1 | Testes novos em `test/setting.test.mjs` que falham hoje (ver "Testes"); ajustar os que citam `Section`, `docs/health-connect.md` e `label` | Haiku | testes novos vermelhos pelo motivo certo; os antigos ajustados | `npm test` |
| 2 | `setting/index.js`: `styles.fieldLabel`; helper `select(nome, value, options, onChange)` que monta rótulo + Select + "Atual" (substitui os 4 blocos repetidos); `field()` com rótulo próprio, sem `label`/`subStyle`; `Section` → `View` cartão; tirar "Veja docs/…"; `clampSnooze` na leitura | Sonnet | testes do passo 1 verdes; sem `cond && X` em filhos; diff só neste arquivo e no teste | `npm test` (≥90% linhas / ≥80% branches por arquivo) |
| 3 | Build e validação no celular, rodada A (roteiro abaixo) — **orquestrador** | — | capturas A1–A5 aprovadas | capturas |
| 4 | (Rodada A: Select mais estreito, passo aplicado: largura 100%, aguarda captura B.) Se A falhar: só largura no Select (`style: { width: '100%' }`); se o valor ainda não aparecer na caixa nem no popup, parar e levar a pergunta 2 ao usuário | Haiku | rodada B aprovada | capturas + `npm test` |
| 5 | **Cancelado neste PR (decisão do usuário: legacy em outro PR).** `legacy/setting/index.js`: mesmo layout (só os campos que ele tem: servidor, API key, modo dos sensores) — condicionado à pergunta 1 | Haiku | teste de paridade legacy cobre rótulo/Select/ajuda | `npm test` |
| 6 | `node scripts/build.js --api all --verify`; status na tabela de `docs/plans/README.md`; handoff | Haiku | verify ok; CI `ci/test` e `ci/build` verdes | CI |
| 7 | Code review Opus; tratar todos os achados; último commit apaga o handoff | Opus | review sem pendências | CI |

### Testes (passo 1)
- **Sem sobreposição**: em todo `fieldGroup` com `TextInput`/`Select`, o filho anterior é um `Text`
  com `style.color === '#f8fafc'` cujo texto é o nome do campo, e o controle **não** tem `label`;
  o `Select` não tem `style.height` nem `style.padding` (a causa do corte). Falha se alguém voltar o
  `label` dentro do controle ou a altura fixa.
- **Valor visível**: para cada Select, a linha "Atual: X" existe e X é o `name` da opção cujo `value`
  é o `value` do Select (ou o valor cru com " minuto"/" minutos" quando fora das opções).
- **Padrões**: com storage vazio e com lixo (`'lixo'`, `'abc'`, `'99'`), o `value` de cada Select é
  `String(regra(storage))` usando `clampSyncRoute`, `clampSnooze`, `clampOralGoal` e
  `'health-connect'`, e pertence às opções; a única opção com "(padrão)" no nome tem `value` igual a
  `SYNC_ROUTE_DEFAULT` / `SNOOZE_DEFAULT` / `ORAL_GOAL_DEFAULT` (importados de `utils/`).
- **Sem `cond && X`**: a árvore é percorrida com `sensorMode` `direct` e `health-connect`, storage
  vazio e cheio, e nenhum filho é falsy (estende o `walk` atual); mais um teste de fonte: o texto de
  `setting/index.js` não casa `/&&\s*(View|Text|Select|TextInput|Section)\(/`.
- **Sem caminho de repositório**: nenhum `Text` da árvore contém `docs/` nem `.md`.
- **Gravação inalterada**: os testes atuais de `onChange` (trim, máscara, clamps) continuam passando.
- Mantidos: máscara da API key (`maskSecret`, só os 4 últimos), larguras 100% e `ellipsis` do input.

## Validação real no celular (o orquestrador faz)
Instalar o build pela bridge do `zeus`, abrir SparkyFitness → Configurações no app Zepp, capturar
por ADB. Antes, anotar os valores esperados (se o usuário não mexeu: celular primeiro, 10 min, 2 min,
Health Connect).

| Captura | Onde | Aprova se |
|---|---|---|
| A1 topo | abrir a tela | valor da caixa legível (texto claro sobre o fundo do cartão); se continuar escuro, registrar e manter a linha "Atual" como indicação (decisão 2a); rótulos "URL do servidor"/"API key" claros e legíveis acima das caixas; API key só com os 4 últimos; título "Dados do relógio" branco; rótulo "Modo de sincronização" acima da caixa; caixa do Select com o valor ("Via Health Connect") **dentro**, sem o nome do campo sobreposto; Select e TextInput com a mesma largura (±2%) |
| A2 meio | rolar até "Prioridade da sincronização" | valor da caixa legível (texto claro); se escuro, registrar e manter "Atual" (2a); valor dentro da caixa, nada cortado nem vazando abaixo; "Atual: …" igual ao valor da caixa; aviso do Health Connect sem "docs/…" |
| A3 fim | rolar até "Cuidado bucal" | valor da caixa legível (texto claro); se escuro, registrar e manter "Atual" (2a); "Adiar lembrete por" e "Vibrar ao atingir" com valor dentro da caixa e "Atual" coerente |
| A4 Select aberto | tocar em "Vibrar ao atingir" | popup com a opção atual marcada |
| A5 troca | escolher "3 minutos", fechar | caixa e "Atual" mostram "3 minutos"; reabrir a tela e continua 3; voltar para 2 |

Se A2 mostrar "Atual: Celular primeiro…" com a caixa em "Wi-Fi primeiro", o componente mapeia o
valor errado: registrar e seguir o passo 4. Se "Atual" disser Wi-Fi primeiro, o valor está salvo
(escolha anterior); perguntar ao usuário se quer voltar ao padrão (não mudamos dado salvo).

### Só no relógio
- Nada muda no relógio. Conferir só que, depois de sincronizar, o relógio segue a escolha feita na
  tela (prioridade, adiamento, meta de vibração) — regressão improvável, pois as chaves não mudam.

## Fora de escopo
Relógio (`page/`, `utils/` exceto leitura de `clampSnooze`), `app-side`, sync, lembretes, widget,
textos de i18n do relógio. `legacy/`: **tem** `legacy/setting/index.js` (registrado em
`legacy/app.json`) com o mesmo layout e o mesmo defeito nos campos servidor/API key/modo dos
sensores; fica fora deste PR por decisão do usuário (pergunta 1b): será outro PR.

## Perguntas ao usuário
Respostas do usuário: **1(b)** legacy em outro PR; **2(a)** plano B com a linha "Atual" lida do storage; **3(a)** linha "Atual" sempre visível.

1. Aplicar o mesmo layout no `legacy/setting/index.js` (relógios com API 1.0)? **(a) sim, no mesmo
   PR (recomendado: é a mesma tela no celular e o `CLAUDE.md` pede paridade)**; (b) não, outro PR.
2. Se, sem `style`, o Select ainda não mostrar o valor na caixa/popup: **(a) manter a linha "Atual"
   como indicação do valor e aceitar a caixa como está (recomendado: não mexe no dado salvo)**;
   (b) testar `settingsKey` no Select (grava direto no storage, formato **NÃO verificado**, pode
   pular os clamps).
3. A linha "Atual: …" fica mesmo quando a caixa mostrar o valor? **(a) sim (recomendado: confirma o
   que o relógio vai usar)**; (b) não, remover se A1–A4 passarem.
