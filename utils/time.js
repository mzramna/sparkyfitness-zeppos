import { fmt } from './i18n.js'
export const pad = (n) => String(n).padStart(2, '0')
export const hhmm = (iso) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}` }

// Hora + rótulo da dose. O app-side já põe a hora no rótulo ("Dipirona 09:00", app-side/doses.js): não repete.
export const doseText = (iso, label) => {
  const h = hhmm(iso), l = String(label == null ? '' : label).trim()
  return !l ? h : l.includes(h) ? l : `${h} ${l}`
}

const WD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
// Dias desde 1970 de uma data 'YYYY-MM-DD' (UTC, para a diferença não sofrer com horário de verão).
const dayNo = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5

// Rótulo do dia: 'Hoje', 'Ontem', 'Amanhã' ou 'Seg, 30 nov'. `t` é o tradutor (getText), passado para a função ser pura.
export function dayLabel(date, now, t) {
  const diff = dayNo(date) - dayNo(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`)
  const key = diff === 0 ? 'today' : diff === -1 ? 'yesterday' : diff === 1 ? 'tomorrow' : null
  if (key) return { key, text: t(`day.${key}`) }
  const d = new Date(dayNo(date) * 864e5)
  const wd = t(`day.${WD[d.getUTCDay()]}`)
  const mo = t(`month.${MON[d.getUTCMonth()]}`)
  return { key, text: fmt(t('fmt.dayLabel'), { wd, d: +date.slice(8, 10), mo }) }
}
