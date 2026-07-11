/** Fonte única das rotas do app. Use estas constantes em `<Link>`/`navigate`. */
export const paths = {
  login: '/login',
  gastos: '/gastos',
  carteira: '/carteira',
  metas: '/metas',
  analises: '/analises',
  /** Rota temporária: showcase do design-system (removível na integração final). */
  showcase: '/__showcase',
  /** Rota temporária de DEV: preview da aba Gastos com dados mock, sem auth/realtime. */
  previewGastos: '/__preview/gastos',
  /** Rota temporária de DEV: preview da aba Carteira com dados mock, sem auth/realtime. */
  previewCarteira: '/__preview/carteira',
  /** Rota temporária de DEV: preview da aba Metas com dados mock, sem auth/realtime. */
  previewMetas: '/__preview/metas',
} as const;

export type Path = (typeof paths)[keyof typeof paths];
