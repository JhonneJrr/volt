/** Fonte única das rotas do app. Use estas constantes em `<Link>`/`navigate`. */
export const paths = {
  login: '/login',
  gastos: '/gastos',
  carteira: '/carteira',
  metas: '/metas',
  /** Carteira de investimentos (Fase 7b): posições, cotação e resultado. */
  investir: '/investir',
  analises: '/analises',
  consultor: '/consultor',
  /** Ajustes: gerenciar contas e categorias. Rota protegida, fora da bottom nav. */
  ajustes: '/ajustes',
  /** Aterrissagem do Web Share Target (boleto compartilhado). Protegida, sem nav. */
  compartilhar: '/compartilhar',
  /**
   * Onboarding pós-cadastro (nome, CPF, empresa ou convite). Protegida — atrás
   * do gate de MFA — e fora da casca de navegação. Só aparece para quem acabou
   * de criar conta; ver o gate em `lib/onboarding.ts`.
   */
  onboarding: '/onboarding',
  /**
   * Onde o convite VIRA acesso: consome o token guardado e vincula a pessoa ao
   * espaço. Protegida (a RPC exige sessão) e fora da casca de navegação.
   */
  convite: '/convite',
  /**
   * O link que circula por WhatsApp. PÚBLICA de propósito: quem recebe um
   * convite quase nunca tem sessão, e dentro do guard a URL — com o token —
   * evaporaria no desvio para o login. Esta rota só guarda o token e manda para
   * `/convite`, que é quem chama o banco. Ver `features/espacos/pages/CapturaConvite`.
   */
  conviteToken: '/convite/:token',
  /** Rota temporária: showcase do design-system (removível na integração final). */
  showcase: '/__showcase',
  /** Rota temporária de DEV: preview da aba Gastos com dados mock, sem auth/realtime. */
  previewGastos: '/__preview/gastos',
  /** Rota temporária de DEV: preview da aba Carteira com dados mock, sem auth/realtime. */
  previewCarteira: '/__preview/carteira',
  /** Rota temporária de DEV: preview da aba Metas com dados mock, sem auth/realtime. */
  previewMetas: '/__preview/metas',
  /** Rota temporária de DEV: preview da aba Investir com dados mock, sem auth/realtime. */
  previewInvestir: '/__preview/investir',
  /** Rota temporária de DEV: preview da aba Análises com dados mock, sem auth/realtime. */
  previewAnalises: '/__preview/analises',
  /** Rota temporária de DEV: preview da aba Consultor, sem auth/realtime. Existe
   *  para o teste do ditado por voz alcançar o Composer sem sessão. */
  previewConsultor: '/__preview/consultor',
} as const;

export type Path = (typeof paths)[keyof typeof paths];
