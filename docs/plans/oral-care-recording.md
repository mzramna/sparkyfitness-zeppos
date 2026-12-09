# Plano — Cuidado bucal: histórico e gravação de sessão

- **Branch**: `feat/oral-care-recording` (base: `main` @ `30fa312`)
- **Status**: implementado nesta branch
- **Origem**: pedido do usuário sobre a página de cuidado bucal

## Problema

A página `page/oral-care.js` só tem um timer: Iniciar → Concluir. Não dá para ver o que já
foi registrado no dia, nem gravar uma sessão com pausa, nem complementar a escovação com
fio dental, enxaguante ou limpeza de língua.

## Regra

Ao abrir o cuidado bucal aparece um **menu**:

- **Histórico** — lista as sessões do dia selecionado (tipo, hora e duração). Em dia
  passado/futuro, é a única opção (registro pertence ao dia em que aconteceu).
- **Registrar** — só hoje.

Registro:

1. **Iniciar escovação** vibra e começa o contador no centro da tela; o botão **Pausar**
   fica abaixo dele. Segurar **Pausar** por 3 s para e grava a sessão.
2. **Pausar** move o contador para cima (cerca de metade do caminho até o centro), troca
   Pausar por **Continuar** e mostra **Parar** ao lado. Os dois botões ficam no mesmo eixo
   vertical do botão Pausar, equidistantes das laterais: centros em 135 e 345 de 480 px,
   centro entre eles em 240 (centro horizontal da tela).
3. **Parar** (ou 3 s no Pausar) vibra, enfileira a escovação e abre a lista de complementos:
   fio dental, enxaguante, limpeza de língua. Cada complemento marcado vira uma entrada
   `oral` própria, com `care_type` diferente; **não** soma na contagem de escovações.
4. **Salvar** envia os complementos marcados e volta ao dashboard. Sem complemento marcado,
   só a escovação (já enfileirada) fica registrada.

Fechar a página antes de parar descarta a sessão em andamento. Depois de parar, a
escovação já está na fila: fechar a tela de complementos não perde o registro.

## Contrato de dados

`CONTRACT.md`:

```
| oral | `{ kind, duration_seconds?, completed_at }` (kind: brushing | flossing | mouthwash | tongue_cleaning) |
```

```
oral: { count, last_at, sessions: [{ type, at, duration }] } | null
```

- `count`/`last_at` continuam sendo só escovação (`brushing_count` do servidor).
- `sessions` vem de `sessions` do `GET /api/v2/oral-care/day-summary?date=`; `type` é o
  `care_type` (sessão antiga sem tipo conta como `brushing`), `at` é `HH:MM` local e
  `duration` só existe quando o servidor manda `duration_seconds`.
- Envio: `POST /api/v2/oral-care/entries` com `entry_date`, `care_type` do item e
  `end_time`; `duration_seconds` só na escovação. Complemento é entrada separada, então o
  servidor calcula a contagem de escovação sem ele.

## Passos

1. `utils/queue.js`: `addOral` grava também em `sessions`; novo `addOralExtra(kind, ...)`;
   `applyPending` reaplica escovação (contagem + sessão) e complemento (só sessão).
2. `app-side/api.js` e `utils/direct-sync.js`: mapear `sessions` e mandar o `care_type` do
   item (duração só em `brushing`).
3. `page/oral-care.js`: máquina de estados menu → histórico/registro → complementos;
   timer com pausa/continuar/parar; toque de 3 s via `CLICK_DOWN`/`CLICK_UP` +
   `setTimeout`; vibração (`Vibrator` de `@zos/sensor`) no início e no fim.
4. i18n PT-BR/EN-US e `app.json` (página no perfil de desenvolvimento).
5. Testes e `docs/plans/README.md`.

## Testes

- Menu: hoje mostra histórico e registro; outro dia só histórico.
- Histórico: sessões com tipo/hora/duração, cache antigo só com contagem e dia vazio.
- Registro: contador, pausa (posições e botões), continuar e parar; fila e cache.
- 3 s no Pausar para e vibra; soltar antes cancela.
- Complementos: marcados viram itens separados sem duração e não mudam `count`.
- BLE e Wi-Fi mandam o mesmo corpo para escovação e complemento.

## Só pode ser validado no relógio

- Vibração real, tempo de resposta do toque de 3 s e se o `setTimeout` continua correndo
  com a tela apagada.
- Recorte redondo e leitura dos botões nas duas plataformas (480 e 390).

## `legacy/` (API 1.0)

Não entra nesta branch: o `legacy/` é um app separado, sem a página de cuidado bucal, e
repetir o layout em `hmUI` 1.0 duplicaria a feature. Se for pedido, vira plano próprio
(`legacy-oral-care-recording`).
