# Handoff snooze-alarm-cap

fix: `snoozeReminder` (`utils/reminders.js`) criava alarme sem olhar o teto. Agora, com `alarms` em `MAX_ALARMS`, cancela o adiado mais antigo antes de criar o novo; sem adiado para ceder, não cancela lembrete de dose. Só modern: `legacy/` não tem Adiar. refs #67 item 5.
