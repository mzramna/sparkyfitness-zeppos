// Dispara no horário da dose (param = dose) e de novo ao tocar em Tomei/Pular/Adiar
// (param = {dose, status}). Limite de ~600 ms: só notifica, agenda ou enfileira, sem rede.
import { notify } from '@zos/notification'
import { exit } from '@zos/app-service'
import { getText } from '@zos/i18n'
import { push, loadDay, markDone, localDate } from '../utils/queue'
import { snoozeReminder, topUpReminders } from '../utils/reminders'
import { logError, logWarn } from '../utils/log'

const FILE = 'app-service/med_reminder'

AppService({
  onInit(param) {
    try {
      const p = JSON.parse(param)
      // O dia é o da dose, não o selecionado no app: tocar em Tomei não pode cair em outro dia.
      const base = p.dose || p
      const date = base.scheduled_for ? localDate(new Date(base.scheduled_for)) : localDate(new Date())
      if (p.status === 'snooze') {
        // Só adia o que ainda não foi respondido: o alarme pode chegar depois de Tomei/Pular.
        const cur = loadDay(date)?.doses?.find((x) => x.medication_id === p.dose.medication_id &&
          x.schedule_id === p.dose.schedule_id && x.scheduled_for === p.dose.scheduled_for)
        if (!cur || !cur.done) snoozeReminder(p.dose)
      } else if (p.status) {
        const { medication_id, schedule_id, scheduled_for, dose_amount, dose_unit } = p.dose
        push('meds', { medication_id, schedule_id, scheduled_for, status: p.status, dose_amount, dose_unit }, date)
        markDone(p.dose, date)
      } else {
        // O alarme vale por até 7 dias sem sync: dose já marcada no relógio não notifica.
        const cur = loadDay(date)?.doses?.find((x) => x.medication_id === p.medication_id &&
          x.schedule_id === p.schedule_id && x.scheduled_for === p.scheduled_for)
        if (!cur || !cur.done) {
          const doseText = [p.dose_amount, p.dose_unit].filter((x) => x != null).join(' ')
          notify({ title: p.label || getText('dash.meds'), content: doseText || getText('list.dose'), vibrate: 1,
            actions: [{ text: getText('taken'), file: FILE, param: JSON.stringify({ dose: p, status: 'taken' }) },
              { text: getText('skip'), file: FILE, param: JSON.stringify({ dose: p, status: 'skipped' }) },
              { text: getText('snooze'), file: FILE, param: JSON.stringify({ dose: p, status: 'snooze' }) }] })
          // Completa a janela pelo catálogo: o lembrete não depende de sync nem do celular.
          try { topUpReminders(new Date(), 6, { force: true, migrate: false }) } catch (e) { logError('reminders', e) }
        }
      }
    } catch (e) { logWarn('notify', e) } // param inválido: só registra
    exit()
  }
})
