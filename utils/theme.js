// Tokens dark do app Android (SparkyFitnessMobile/global.css) como 0xRRGGBB.
export const theme = {
  bg: 0x0c0e12, card: 0x1c1f26, text: 0xe8eaee, muted: 0x737b8c, accent: 0x427cf0,
  calories: 0x8792e3, protein: 0xe3ae63, carbs: 0x89c88d, fat: 0x78c4dd, fiber: 0x568f5c,
  water: 0x4799c2, track: 0x233453, over: 0xe16b71, menstrual: 0xe96370, success: 0x3ecc7b, danger: 0xed5e63,
  brand: 0xe53136, // vermelho do ícone oficial (SparkyFitnessMobile/assets/icons/adaptiveicon.png)
  radius: 16,
  // Datas (DateNavigator do Android). Passado = hsl(20,85%,60%): C=(1-|2*0.6-1|)*0.85=0.68, X=C/3=0.227, m=0.6-C/2=0.26,
  // rgb=(0.94,0.487,0.26)*255 -> F0 7C 42. Futuro = hsl(200,80%,65%): C=0.56, X=0.373, m=0.37, rgb=(0.37,0.743,0.93)*255 -> 5E BE ED.
  datePast: 0xf07c42, dateFuture: 0x5ebeed,
  // Fundo (alfa 12%) e borda (alfa 35%) sobre o card 1C1F26: c' = 28 + a*(c - 28), por canal, arredondado.
  // passado: 35 2A 29 / 66 40 30; futuro: 24 32 3E / 33 57 6C.
  datePastFill: 0x352a29, datePastBorder: 0x664030, dateFutureFill: 0x24323e, dateFutureBorder: 0x33576c
}

// Cores da pílula por posição do dia: texto, fundo e borda (0 = sem borda). Hoje é neutro.
export const datePill = {
  past: { text: theme.datePast, fill: theme.datePastFill, border: theme.datePastBorder },
  future: { text: theme.dateFuture, fill: theme.dateFutureFill, border: theme.dateFutureBorder },
  today: { text: theme.text, fill: theme.card, border: 0 }
}
