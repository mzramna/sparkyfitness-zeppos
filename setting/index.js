import { gettext } from 'i18n'
import { fmt } from '../utils/i18n'
import { clampOralGoal } from '../utils/oral-goal'
import { clampSnooze } from '../utils/snooze'
import { clampSyncRoute } from '../utils/sync-route'
import { makeEntry, append, parse, formatLine, MAX_PHONE, SHOW_MAX } from '../utils/log-core'

const THEME = {
  bg: '#0f172a',
  cardBg: '#1e293b',
  cardBorder: '#334155',
  inputBg: '#0f172a',
  inputBorder: '#334155',
  textPrimary: '#f8fafc',
  textSecondary: '#94a3b8',
  textMuted: '#64748b',
  accent: '#38bdf8',
  accentAmber: '#f59e0b',
}

const styles = {
  page: {
    backgroundColor: THEME.bg,
    minHeight: '100%',
    padding: '16px 14px 28px 14px',
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    gap: '14px',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  },
  headerCard: {
    backgroundColor: THEME.cardBg,
    borderRadius: '14px',
    border: `1px solid ${THEME.cardBorder}`,
    padding: '16px',
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
  },
  headerRow: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    color: THEME.textPrimary,
    fontSize: '20px',
    fontWeight: '700',
  },
  headerBadge: {
    backgroundColor: 'rgba(56, 189, 248, 0.15)',
    border: `1px solid ${THEME.accent}`,
    borderRadius: '12px',
    padding: '3px 9px',
    color: THEME.accent,
    fontSize: '11px',
    fontWeight: '600',
  },
  headerSubtitle: {
    color: THEME.textSecondary,
    fontSize: '13px',
    lineHeight: '18px',
  },
  card: {
    backgroundColor: THEME.cardBg,
    borderRadius: '14px',
    border: `1px solid ${THEME.cardBorder}`,
    padding: '16px',
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
  cardTitle: {
    color: THEME.textPrimary,
    fontSize: '15px',
    fontWeight: '600',
  },
  cardSubtitle: {
    color: THEME.textSecondary,
    fontSize: '12px',
    lineHeight: '16px',
  },
  fieldGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    width: '100%',
    minWidth: '0',
    overflow: 'hidden',
  },
  fieldLabel: {
    color: THEME.textPrimary,
    fontSize: '13px',
    fontWeight: '600',
  },
  fieldHint: {
    color: THEME.textSecondary,
    fontSize: '11px',
    lineHeight: '15px',
  },
  input: {
    borderRadius: '10px',
    padding: '10px 12px',
    backgroundColor: THEME.inputBg,
    color: THEME.textPrimary,
    border: `1px solid ${THEME.inputBorder}`,
    fontSize: '14px',
    height: '42px',
    width: '100%',
    maxWidth: '100%',
    minWidth: '0',
    boxSizing: 'border-box',
    overflow: 'hidden',
    whiteSpace: 'nowrap',
    textOverflow: 'ellipsis',
  },
  notice: {
    borderRadius: '10px',
    backgroundColor: THEME.inputBg,
    border: `1px solid ${THEME.cardBorder}`,
    padding: '12px',
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  noticeTitle: {
    fontSize: '12px',
    fontWeight: '600',
  },
  noticeHelp: {
    color: THEME.textSecondary,
    fontSize: '12px',
    lineHeight: '17px',
  },
  tipsCard: {
    backgroundColor: THEME.cardBg,
    borderRadius: '14px',
    border: `1px solid ${THEME.cardBorder}`,
    padding: '14px 16px',
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
  },
  footer: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    padding: '6px 0 0 0',
  },
  footerText: {
    color: THEME.textMuted,
    fontSize: '11px',
    textAlign: 'center',
  },
  logLine: {
    color: THEME.textSecondary,
    fontSize: '11px',
    lineHeight: '15px',
    wordBreak: 'break-all',
  },
  clearBtn: {
    borderRadius: '10px',
    backgroundColor: THEME.inputBg,
    color: THEME.accentAmber,
    border: `1px solid ${THEME.cardBorder}`,
    fontSize: '13px',
  },
}

const MASK = '••••••••'
// Mostra só os 4 últimos caracteres (chaves curtas ficam totalmente mascaradas).
function maskSecret(v) {
  if (!v) return ''
  return v.length > 8 ? MASK + v.slice(-4) : MASK
}

// Card "Diagnóstico" (#61): últimos erros do relógio, do celular e desta página, mais novo primeiro.
// Só escreve no storage pelo botão Limpar (1º toque arma por 10 s, 2º apaga).
const CLEAR_MS = 10000
function logsCard(s) {
  const all = parse(s.getItem('logs'))
  const shown = all.slice(-SHOW_MAX).reverse()
  const labels = { w: gettext('set.logsWatch'), p: gettext('set.logsPhone'), c: gettext('set.logsConfig') }
  const armed = () => {
    const at = Number(s.getItem('logsClearAt')) || 0
    const d = Date.now() - at
    return at > 0 && d >= 0 && d < CLEAR_MS
  }
  const clear = () => {
    if (armed()) {
      s.setItem('logs', '[]')
      s.setItem('logsClearAt', '')
    } else s.setItem('logsClearAt', String(Date.now()))
  }
  return View({ style: styles.card }, [
    Text({ style: styles.cardTitle, bold: true }, gettext('set.logsTitle')),
    Text({ style: styles.cardSubtitle }, gettext('set.logsSub')),
    ...(shown.length
      ? shown.map((e) => Text({ style: styles.logLine }, formatLine(e, labels)))
      : [Text({ style: styles.fieldHint }, gettext('set.logsEmpty'))]),
    ...(all.length
      ? [Button({ label: armed() ? gettext('set.logsConfirm') : gettext('set.logsClear'), onClick: clear, style: styles.clearBtn })]
      : []),
  ])
}

// build() que lança grava o próprio erro e mostra um aviso com o Diagnóstico, em vez de fechar a página.
// Gravar no storage refaz o build: o mesmo erro em menos de 60 s não é gravado de novo (senão vira laço).
function crashed(s, err) {
  try {
    const e = makeEntry('e', 'c', 'settings', err, { apiKey: s.getItem('apiKey'), server: s.getItem('server') })
    const list = parse(s.getItem('logs'))
    const last = list[list.length - 1]
    const again = last && last.s === 'c' && last.tag === e.tag && last.code === e.code && last.msg === e.msg && e.t - last.t < 60
    if (!again) s.setItem('logs', JSON.stringify(append(list, [e], MAX_PHONE)))
  } catch (x) {}
  let card = []
  try {
    card = [logsCard(s)]
  } catch (x) {}
  return View({ style: styles.page }, [Text({ style: styles.fieldHint }, gettext('set.logsCrash')), ...card])
}

const page = {
  build({ settingsStorage: s }) {
    // secret: nunca exibe o valor completo; mostra máscara e só substitui se o usuário digitar algo novo.
    const field = (label, key, placeholder, hint, secret) => {
      const raw = s.getItem(key) || ''
      const shown = secret ? maskSecret(raw) : raw
      return View({ style: styles.fieldGroup }, [
        Text({ style: styles.fieldLabel, bold: true }, label),
        // `style` não consta na doc do TextInput (NÃO verificado); funciona na caixa segundo a captura do celular.
        TextInput({
          placeholder,
          value: shown,
          style: styles.input,
          onChange: (v) => {
            const t = String(v == null ? '' : v).trim()
            if (secret && (t === shown || t.indexOf(MASK) !== -1)) return
            s.setItem(key, t)
          },
        }),
        Text({ style: styles.fieldHint }, hint),
      ])
    }

    // Rótulo próprio + Select. O wrapper do Zepp só mostra o valor dentro da caixa via `settingsKey` (lê settingsStorage[key]; `value` é descartado)
    // e, depois do nosso onChange, regrava a string crua da opção escolhida (igual ao nosso valor, pois as opções são válidas; o seed do rebuild corrige o resto).
    // `style` não está na doc do Select (NÃO verificado, aprovado só por captura): `select.color` clareia o texto do valor, que sai preto no cartão escuro.
    // Sem `title` (repetia o rótulo em preto dentro da caixa); o espaço dessa linha vira `gap` maior no grupo.
    const select = (name, key, options, onChange) => View({ style: { ...styles.fieldGroup, gap: '16px' } }, [
      Text({ style: styles.fieldLabel, bold: true }, name),
      Select({ settingsKey: key, options, onChange, style: { width: '100%', select: { color: THEME.textPrimary } } }),
    ])

    // Primeiro uso (ou valor inválido): grava o padrão para a caixa mostrar algo. Idempotente: no rebuild o valor já bate e não escreve.
    const seed = (key, v) => { if (s.getItem(key) !== v) s.setItem(key, v) }

    // Padrão: Health Connect. A ajuda muda com a escolha (build roda de novo a cada mudança no storage).
    const mode = s.getItem('sensorMode') === 'direct' ? 'direct' : 'health-connect'
    const isDirect = mode === 'direct'
    const snooze = String(clampSnooze(s.getItem('snoozeMinutes')))
    const syncRoute = clampSyncRoute(s.getItem('syncRoute'))
    const oralGoal = String(clampOralGoal(s.getItem('oralGoalMinutes')))
    seed('sensorMode', mode)
    seed('syncRoute', syncRoute)
    seed('snoozeMinutes', snooze)
    seed('oralGoalMinutes', oralGoal)
    const help = isDirect
      ? gettext('set.helpDirect')
      : gettext('set.helpHc')

    return View({ style: styles.page }, [
      // 1. Header Hero Card
      View({ style: styles.headerCard }, [
        View({ style: styles.headerRow }, [
          Text({ style: styles.headerTitle, bold: true }, '⚡ SparkyFitness'),
          Text({ style: styles.headerBadge }, gettext('set.badge')),
        ]),
        Text({ style: styles.headerSubtitle }, gettext('set.subtitle')),
      ]),

      // 2. Server & Authentication Card
      View({ style: styles.card }, [
        Text({ style: styles.cardTitle, bold: true }, gettext('set.serverTitle')),
        Text({ style: styles.cardSubtitle }, gettext('set.serverSub')),
        field(gettext('set.serverUrl'), 'server', 'https://sparky.example.com', gettext('set.serverHint')),
        field(gettext('set.apiKey'), 'apiKey', gettext('set.apiKeyPlaceholder'), gettext('set.apiKeyHint'), true),
      ]),

      // 3. Sensor Sync Card
      View({ style: styles.card }, [
        Text({ style: styles.cardTitle, bold: true }, gettext('set.sensorTitle')),
        Text({ style: styles.cardSubtitle }, gettext('set.sensorSub')),
        select(gettext('set.sensorMode'), 'sensorMode', [
          { name: gettext('set.modeHc'), value: 'health-connect' },
          { name: gettext('set.modeDirect'), value: 'direct' },
        ], (v) => s.setItem('sensorMode', v)),
        View({
          style: {
            ...styles.notice,
            borderLeft: isDirect ? `4px solid ${THEME.accentAmber}` : `4px solid ${THEME.accent}`,
          },
        }, [
          Text({
            style: {
              ...styles.noticeTitle,
              color: isDirect ? THEME.accentAmber : THEME.accent,
            },
            bold: true,
          }, isDirect ? gettext('set.noticeDirect') : gettext('set.noticeHc')),
          Text({ style: styles.noticeHelp, paragraph: true }, help),
        ]),
      ]),

      // 3b. Prioridade da sincronização (configurado no celular; o relógio só lê)
      View({ style: styles.card }, [
        Text({ style: styles.cardTitle, bold: true }, gettext('set.routeTitle')),
        Text({ style: styles.cardSubtitle }, gettext('set.routeSub')),
        select(gettext('set.route'), 'syncRoute', [
          { name: gettext('set.routePhoneFirst'), value: 'phone-first' },
          { name: gettext('set.routeWifiFirst'), value: 'wifi-first' },
          { name: gettext('set.routePhoneOnly'), value: 'phone-only' },
          { name: gettext('set.routeWifiOnly'), value: 'wifi-only' },
        ], (v) => s.setItem('syncRoute', clampSyncRoute(v))),
        Text({ style: styles.fieldHint }, gettext('set.routeHint')),
      ]),

      // 4. Medication Reminders Card (configurado no celular; o relógio só lê)
      View({ style: styles.card }, [
        Text({ style: styles.cardTitle, bold: true }, gettext('set.snoozeTitle')),
        Text({ style: styles.cardSubtitle }, gettext('set.snoozeSub')),
        select(gettext('set.snooze'), 'snoozeMinutes', [
          { name: gettext('set.min5'), value: '5' },
          { name: gettext('set.min10d'), value: '10' },
          { name: gettext('set.min15'), value: '15' },
          { name: gettext('set.min30'), value: '30' },
          // Valor salvo válido (1..60) fora da lista: vira opção extra, senão a caixa fica vazia.
          ...(['5', '10', '15', '30'].includes(snooze) ? [] : [{ name: snooze === '1' ? gettext('set.min1') : fmt(gettext('set.minN'), { n: snooze }), value: snooze }]),
        ], (v) => s.setItem('snoozeMinutes', String(v))),
        Text({ style: styles.fieldHint }, gettext('set.snoozeHint')),
      ]),

      // 5. Oral care goal (configurado no celular; o relógio só lê)
      View({ style: styles.card }, [
        Text({ style: styles.cardTitle, bold: true }, gettext('set.oralTitle')),
        Text({ style: styles.cardSubtitle }, gettext('set.oralSub')),
        select(gettext('set.oral'), 'oralGoalMinutes', [
          { name: gettext('set.off'), value: '0' },
          { name: gettext('set.min1'), value: '1' },
          { name: gettext('set.min2d'), value: '2' },
          { name: gettext('set.min3'), value: '3' },
        ], (v) => s.setItem('oralGoalMinutes', String(clampOralGoal(v)))),
        Text({ style: styles.fieldHint }, gettext('set.oralHint')),
      ]),

      // 6. Diagnóstico (logs)
      logsCard(s),

      // 7. Quick Tips & Footer Card
      View({ style: styles.tipsCard }, [
        Text({ style: styles.cardTitle, bold: true }, gettext('set.tipsTitle')),
        Text({ style: styles.fieldHint }, gettext('set.tip1')),
        Text({ style: styles.fieldHint }, gettext('set.tip2')),
        View({ style: styles.footer }, [
          Text({ style: styles.footerText }, gettext('set.footer')),
        ]),
      ]),
    ])
  },
}

AppSettingsPage({
  build(p) {
    try {
      return page.build(p)
    } catch (err) {
      return crashed(p.settingsStorage, err)
    }
  },
})
