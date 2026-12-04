// Lê os sensores do relógio e enfileira 'health' (um item pendente por data+tipo; o servidor faz upsert por dia).
// Só os tipos que o POST /api/health-data do SparkyFitness aceita (ver docs/plans/watch-health-metrics.md).
import { Step, Calorie, HeartRate, Sleep, Distance, BloodOxygen, Stress } from '@zos/sensor'
import { load, loadToday, push, remove } from './queue'

// Sensor indisponível ou sem leitura vira undefined e é ignorado.
const read = (fn) => { try { return fn() } catch (e) { return undefined } }

const at = (d, min) => { const t = new Date(d); t.setHours(0, min, 0, 0); return t }

function sleepData(now) {
  const s = new Sleep()
  s.updateInfo()
  const { totalTime, deepTime, score, startTime, endTime } = s.getInfo()
  if (!(totalTime > 0)) return
  const wake = at(now, endTime)
  const bed = at(now, startTime)
  if (startTime > endTime) bed.setDate(bed.getDate() - 1) // dormiu antes da meia-noite
  return { value: totalTime, duration_in_seconds: totalTime * 60, time_asleep_in_seconds: totalTime * 60,
    deep_sleep_seconds: deepTime * 60, sleep_score: score, bedtime: bed.toISOString(), wake_time: wake.toISOString() }
}

// SpO2: retCode 2 = medição válida (0 inválida; 3-10 falha, sem uso, timeout...). Sem retCode = leitura aceita.
function bloodOxygen() {
  const r = new BloodOxygen().getCurrent() || {}
  if (r.retCode != null && r.retCode !== 2) return
  return { value: Math.round(Number(r.value)) }
}

// Ordem = ordem de envio. 'Stress' é o nome que o servidor reconhece (handler próprio);
// distância, FC, SpO2 e FC de repouso entram com a unidade padrão do servidor (m, bpm, %, bpm).
const readings = (now) => [
  ['steps', () => ({ value: new Step().getCurrent() })],
  ['active_calories', () => ({ value: new Calorie().getCurrent() })],
  ['distance', () => ({ value: Math.round(new Distance().getCurrent()) })], // metros
  ['heart_rate', () => ({ value: new HeartRate().getLast() })], // última medição (bpm)
  ['resting_heart_rate', () => ({ value: new HeartRate().getResting() })],
  ['oxygen_saturation', bloodOxygen], // %
  ['Stress', () => ({ value: new Stress().getCurrent()?.value })], // nível; 0 = inválido
  ['SleepSession', () => sleepData(now)]
]

export function collectHealth(now = new Date()) {
  // Padrão (Health Connect): não coleta; descarta o que ficou pendente de antes da troca de modo.
  if ((loadToday()?.sensorMode ?? 'health-connect') !== 'direct') {
    remove(load().filter((e) => e.type === 'health').map((e) => e.id))
    return
  }
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  for (const [type, get] of readings(now)) {
    const r = read(get)
    if (!r || !(r.value > 0)) continue
    remove(load().filter((e) => e.type === 'health' && e.date === date && e.data.type === type).map((e) => e.id))
    push('health', { type, ...r }, now)
  }
}
