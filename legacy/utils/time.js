export const pad = (n) => String(n).padStart(2, '0')
export const hhmm = (iso) => {
  const d = new Date(iso)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// Hora + rótulo da dose. O app-side já põe a hora no rótulo ("Dipirona 09:00", app-side/doses.js): não repete.
export const doseText = (iso, label) => {
  const h = hhmm(iso), l = String(label == null ? '' : label).trim()
  return !l ? h : l.includes(h) ? l : `${h} ${l}`
}

// Dia local 'YYYY-MM-DD' (única cópia no relógio 1.0; queue.js reexporta).
export const localDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

// Dia local da dose ('YYYY-MM-DD'); sem horário válido, o dia de `now`.
export const doseDate = (iso, now = new Date()) => {
  const d = new Date(iso)
  return localDate(iso && !isNaN(d.getTime()) ? d : now)
}

// Marca do dia na linha da dose: vazio para hoje, 'Amanhã' para amanhã, 'dd/mm' para outro dia.
// A lista mostra hoje e amanhã juntos e só a hora não distingue as duas doses (issue #73).
export const doseDay = (iso, now, t) => {
  const date = doseDate(iso, now)
  if (date === localDate(now)) return ''
  const tm = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  return date === localDate(tm) ? t('day.tomorrow') : `${date.slice(8, 10)}/${date.slice(5, 7)}`
}
