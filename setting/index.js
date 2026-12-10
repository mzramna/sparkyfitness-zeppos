import { clampOralGoal } from '../utils/oral-goal'
import { clampSyncRoute } from '../utils/sync-route'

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
  select: {
    borderRadius: '10px',
    padding: '10px 12px',
    backgroundColor: THEME.inputBg,
    color: THEME.textPrimary,
    border: `1px solid ${THEME.inputBorder}`,
    fontSize: '14px',
    height: '44px',
    width: '100%',
    boxSizing: 'border-box',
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
}

const MASK = '••••••••'
// Mostra só os 4 últimos caracteres (chaves curtas ficam totalmente mascaradas).
function maskSecret(v) {
  if (!v) return ''
  return v.length > 8 ? MASK + v.slice(-4) : MASK
}

AppSettingsPage({
  build({ settingsStorage: s }) {
    // secret: nunca exibe o valor completo; mostra máscara e só substitui se o usuário digitar algo novo.
    const field = (label, key, placeholder, hint, secret) => {
      const raw = s.getItem(key) || ''
      const shown = secret ? maskSecret(raw) : raw
      return View({ style: styles.fieldGroup }, [
        TextInput({
          label,
          placeholder,
          value: shown,
          subStyle: styles.input,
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

    // Padrão: Health Connect. A ajuda muda com a escolha (build roda de novo a cada mudança no storage).
    const mode = s.getItem('sensorMode') || 'health-connect'
    const isDirect = mode === 'direct'
    const snooze = s.getItem('snoozeMinutes') || '10'
    const syncRoute = clampSyncRoute(s.getItem('syncRoute'))
    const oralGoal = String(clampOralGoal(s.getItem('oralGoalMinutes')))
    const help = isDirect
      ? 'Envia a cada Sincronizar: passos, calorias ativas, distância, FC, FC de repouso, SpO₂, estresse e sono. Não ative também essas métricas no Health Connect do app SparkyFitness, ou os dados aparecem em dobro.'
      : '1) App Zepp: permitir passos, FC, sono, calorias e distância no Health Connect. 2) Health Connect: pôr o Zepp à frente nas prioridades. 3) SparkyFitness Android: ativar essas métricas em Sync. Veja docs/health-connect.md.'

    return View({ style: styles.page }, [
      // 1. Header Hero Card
      View({ style: styles.headerCard }, [
        View({ style: styles.headerRow }, [
          Text({ style: styles.headerTitle, bold: true }, '⚡ SparkyFitness'),
          Text({ style: styles.headerBadge }, 'Zepp OS Companion'),
        ]),
        Text({ style: styles.headerSubtitle }, 'Sincronize água, medicamentos, ciclo menstrual, hábitos e telemetria de saúde com o SparkyFitness.'),
      ]),

      // 2. Server & Authentication Card
      View({ style: styles.card }, [
        Text({ style: styles.cardTitle, bold: true }, 'Servidor & Autenticação'),
        Text({ style: styles.cardSubtitle }, 'Endereço e credenciais de acesso da sua instância.'),
        field('URL do servidor', 'server', 'https://sparky.example.com', 'Ex: https://meu-sparky.local:8000 (com http:// ou https://)'),
        field('API key', 'apiKey', 'Gerada em Settings > API Keys', 'Chave pessoal de autenticação gerada nas configurações do app web', true),
      ]),

      // 3. Sensor Sync Section
      Section({
        title: 'Dados medidos pelo relógio (passos, calorias, distância, FC, SpO₂, estresse, sono)',
        style: styles.card,
      }, [
        View({ style: styles.fieldGroup }, [
          Select({
            label: 'Modo de Sincronização',
            value: mode,
            options: [
              { name: 'Via Health Connect', value: 'health-connect' },
              { name: 'Direto pela API', value: 'direct' },
            ],
            subStyle: styles.select,
            style: styles.select,
            onChange: (v) => s.setItem('sensorMode', v),
          }),
        ]),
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
          }, isDirect ? '⚠️ Atenção: Modo Direto Ativo' : 'ℹ️ Modo Recomendado: Health Connect'),
          Text({ style: styles.noticeHelp, paragraph: true }, help),
        ]),
      ]),

      // 3b. Prioridade da sincronização (configurado no celular; o relógio só lê)
      View({ style: styles.card }, [
        Text({ style: styles.cardTitle, bold: true }, 'Prioridade da sincronização'),
        Text({ style: styles.cardSubtitle }, 'Por onde o relógio envia os registros: pelo celular (Bluetooth) ou pelo Wi-Fi do próprio relógio. Com reserva, a outra rota só é usada se a primeira estiver indisponível; erro do servidor não troca de rota.'),
        View({ style: styles.fieldGroup }, [
          Select({
            label: 'Sincronizar',
            value: syncRoute,
            options: [
              { name: 'Celular primeiro (Wi-Fi do relógio como reserva) (padrão)', value: 'phone-first' },
              { name: 'Wi-Fi do relógio primeiro (celular como reserva)', value: 'wifi-first' },
              { name: 'Apenas pelo celular', value: 'phone-only' },
              { name: 'Apenas pelo Wi-Fi do relógio', value: 'wifi-only' },
            ],
            subStyle: styles.select,
            style: styles.select,
            onChange: (v) => s.setItem('syncRoute', clampSyncRoute(v)),
          }),
        ]),
        Text({ style: styles.fieldHint }, 'O Wi-Fi só funciona em relógios com Wi-Fi que permitam acesso à internet pelo app. Para usar só o Wi-Fi, sincronize uma vez pelo celular antes, para o relógio receber o servidor e a chave. A troca vale depois do próximo sync. Esta opção não existe no app para Zepp OS 1.0.'),
      ]),

      // 4. Medication Reminders Card (configurado no celular; o relógio só lê)
      View({ style: styles.card }, [
        Text({ style: styles.cardTitle, bold: true }, 'Lembretes de remédio'),
        Text({ style: styles.cardSubtitle }, 'Quanto tempo o botão Adiar da notificação espera antes de avisar de novo. A escolha é feita aqui, no app do celular — não há tela de adiamento no relógio.'),
        View({ style: styles.fieldGroup }, [
          Select({
            label: 'Adiar lembrete por',
            value: snooze,
            options: [
              { name: '5 minutos', value: '5' },
              { name: '10 minutos (padrão)', value: '10' },
              { name: '15 minutos', value: '15' },
              { name: '30 minutos', value: '30' },
            ],
            subStyle: styles.select,
            style: styles.select,
            onChange: (v) => s.setItem('snoozeMinutes', String(v)),
          }),
        ]),
        Text({ style: styles.fieldHint }, 'O relógio aplica o novo tempo no próximo lembrete adiado, depois de sincronizar.'),
      ]),

      // 5. Oral care goal (configurado no celular; o relógio só lê)
      View({ style: styles.card }, [
        Text({ style: styles.cardTitle, bold: true }, 'Cuidado bucal'),
        Text({ style: styles.cardSubtitle }, 'Quando o relógio vibra durante a escovação. A vibração não interrompe o registro.'),
        View({ style: styles.fieldGroup }, [
          Select({
            label: 'Vibrar ao atingir',
            value: oralGoal,
            options: [
              { name: 'Desligada', value: '0' },
              { name: '1 minuto', value: '1' },
              { name: '2 minutos (padrão)', value: '2' },
              { name: '3 minutos', value: '3' },
            ],
            subStyle: styles.select,
            style: styles.select,
            onChange: (v) => s.setItem('oralGoalMinutes', String(clampOralGoal(v))),
          }),
        ]),
        Text({ style: styles.fieldHint }, 'O relógio aplica a nova meta na próxima escovação, depois de sincronizar.'),
      ]),

      // 6. Quick Tips & Footer Card
      View({ style: styles.tipsCard }, [
        Text({ style: styles.cardTitle, bold: true }, 'Dicas de Sincronização'),
        Text({ style: styles.fieldHint }, '• Água, remédios e jejum são sincronizados em segundo plano ou manualmente no relógio.'),
        Text({ style: styles.fieldHint }, '• Os registros ficam salvos localmente no relógio mesmo quando desconectado do celular.'),
        View({ style: styles.footer }, [
          Text({ style: styles.footerText }, 'SparkyFitness Zepp OS • Configurações Móveis'),
        ]),
      ]),
    ])
  },
})
