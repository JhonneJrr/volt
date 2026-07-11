/** Fonte única das rotas do app. Use estas constantes em `<Link>`/`navigate`. */
export const paths = {
  login: '/login',
  gastos: '/gastos',
  carteira: '/carteira',
  metas: '/metas',
  analises: '/analises',
  /** Rota temporária: showcase do design-system (removível na integração final). */
  showcase: '/__showcase',
} as const;

export type Path = (typeof paths)[keyof typeof paths];
