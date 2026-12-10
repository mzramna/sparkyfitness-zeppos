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
