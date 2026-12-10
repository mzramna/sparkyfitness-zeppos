# Textos para a loja Zepp — SparkyFitness

Textos de rascunho para o formulário por idioma do console Zepp (nome, perfil/resumo, detalhes).
Fonte: `README.md` e a `description` do `app.template.json`. Revisar antes de enviar.

> **Limites de caracteres do console: NÃO verificados.** Conferir no formulário do console
> se o resumo e os detalhes cabem; encurtar se necessário.

## Campos gerais

| Campo | Valor | Situação |
|---|---|---|
| Nome do app | `SparkyFitness` | Sugerido (mesmo nome do app no console, passo do guia) |
| `appId` | `<PREENCHER: appId do console Zepp>` | Pendência do usuário (ver `docs/publicacao-loja.md`) |
| Países/regiões | `<PREENCHER: países/regiões>` | Pendência do usuário |
| Categoria | `<PREENCHER: categoria no console>` | Pendência do usuário; sugestão "Health & Fitness" (**NÃO verificado**: nome exato da categoria no console Zepp não foi conferido) |
| Política de privacidade (texto; o console pede o texto, URL opcional) | `<PREENCHER: política de privacidade>` | Pendência do usuário |

## Português (PT-BR)

**Nome:** SparkyFitness

**Resumo (1 linha):**
Registre água, remédios, ciclo e alimentação no relógio e sincronize com seu SparkyFitness.

**Detalhes:**
SparkyFitness é um registro rápido de saúde e alimentação para o seu relógio Amazfit. Ele envia os dados para a **sua própria instância** do SparkyFitness (self-hosted), que você configura no app Zepp do celular.

O que você registra no relógio:
- Água: escolha seus recipientes e registre cada dose.
- Remédios: registre as doses dos seus medicamentos ativos e receba lembretes de horário.
- Ciclo menstrual: nível de fluxo do dia.
- Humor, sintomas e alimentação: alimentos recentes e mais usados, com seus tipos de refeição.
- Jejum e cuidado bucal: acompanhamento simples no relógio.
- Widget para ver o resumo do dia na tela do relógio.
- Sincronizar: envia o que está pendente e baixa o catálogo atualizado (recipientes, remédios, alimentos e refeições). Só sai da fila o que o servidor confirmou.

Como começar:
1. No SparkyFitness (web), gere uma API key com escopo completo.
2. No app Zepp, abra o seu relógio, App Settings → SparkyFitness, e informe a URL da instância e a API key.
3. No relógio, toque em Sincronizar.

Seus dados ficam no seu servidor. O app não envia dados para terceiros. Não é um dispositivo médico e não substitui orientação de profissionais de saúde.

Não oficial: o SparkyFitness é um projeto independente e não é afiliado à Zepp ou à Amazfit.

## English (EN-US)

**Name:** SparkyFitness

**Summary (1 line):**
Log water, medication, cycle and food on your watch and sync with your own SparkyFitness server.

**Details:**
SparkyFitness is a quick health and food log for your Amazfit watch. It sends your data to **your own** SparkyFitness instance (self-hosted), which you set up in the Zepp app on your phone.

What you can log on the watch:
- Water: pick your containers and log each intake.
- Medication: log doses of your active medicines and get reminders at the scheduled times.
- Menstrual cycle: flow level for the day.
- Mood, symptoms and food: recent and most-used foods, with your meal types.
- Fasting and oral care: simple tracking on the watch.
- Widget: see the day's summary on the watch's widget screen.
- Sync: sends pending entries and downloads the latest catalog (containers, medicines, foods and meal types). Only entries the server confirmed leave the queue.

Getting started:
1. In SparkyFitness (web), create an API key with full scope.
2. In the Zepp app, open your watch, App Settings → SparkyFitness, and enter your instance URL and API key.
3. On the watch, tap Sync.

Your data stays on your server. The app does not send data to third parties. It is not a medical device and does not replace advice from health professionals.

Unofficial: SparkyFitness is an independent project and is not affiliated with Zepp or Amazfit.

## Notas para revisão

- Não há promessas médicas nem de resultado nos textos; manter assim ao editar.
- A frase "não é dispositivo médico" e a de "não afiliado" são sugestões: confirmar com o usuário.
- Recursos citados (jejum, cuidado bucal, widget, lembretes de remédio) existem no código (`page/fasting.js`, `page/oral-care.js`, `secondary-widget/`, `app-service/med_reminder.js`), mas o funcionamento em **hardware real** não foi validado (ver "O que só pode ser validado fora do código" no plano).
- Health Connect não aparece no texto da loja de propósito: depende de configuração do usuário e não é o foco do resumo. Incluir se o usuário quiser.
- O pacote 1.0 (`legacy/`) não tem widget nem cuidado bucal (`legacy/app.json` só tem `page/index`, `page/list`, `page/fasting`). Se o 1.0 for enviado à loja, ajustar a descrição (linhas de "Jejum e cuidado bucal" e "Widget").
