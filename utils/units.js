// Unidades de exibição (peso kg/lb, água ml/oz). O servidor, a fila e o cache ficam em kg e ml; só a tela e o editor de peso convertem.
import { num } from './i18n'

const KG_PER_LB = 0.45359237 // definição internacional da libra
const ML_PER_FLOZ = 29.5735 // a mesma de calcVolumeMl e do SparkyFitness web
const round1 = (n) => Math.round(n * 10) / 10
const round2 = (n) => Math.round(n * 100) / 100

// Preferência do servidor -> unidades do relógio. st_lbs vira lb e liter vira ml (sem editor de stone/litro); falta ou valor desconhecido = métrico.
export const normUnits = (prefs) => {
  const p = prefs || {}
  return { weight: p.default_weight_unit === 'lbs' || p.default_weight_unit === 'st_lbs' ? 'lb' : 'kg', water: p.water_display_unit === 'oz' ? 'oz' : 'ml' }
}

export const toDisplayWeight = (kg, unit) => round1(unit === 'lb' ? kg / KG_PER_LB : kg)
export const fromDisplayWeight = (v, unit) => (unit === 'lb' ? round2(v * KG_PER_LB) : v)
// `v` já está na unidade exibida (o editor de peso trabalha assim).
export const weightShown = (v, unit, t) => {
  const u = unit === 'lb' ? 'lb' : 'kg'
  return `${num(v, t)} ${t(`unit.${u}`)}`
}
export const weightText = (kg, unit, t) => weightShown(toDisplayWeight(kg, unit), unit, t)

const toDisplayWater = (ml, unit) => (unit === 'oz' ? ml / ML_PER_FLOZ : ml)
// `sep` separa total e meta: '/' no painel, ' / ' nas listas.
export const waterText = (ml, goalMl, unit, t, sep = '/') => {
  const u = unit === 'oz' ? 'oz' : 'ml'
  const goal = goalMl == null ? '' : `${sep}${num(toDisplayWater(goalMl, u), t)}` // sem sync não há meta
  return `${num(toDisplayWater(ml, u), t)}${goal} ${t(`unit.${u}`)}`
}
