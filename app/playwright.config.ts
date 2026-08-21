import { defineConfig, devices } from 'playwright/test';

/**
 * As duas portas dos servidores de dev, PARAMETRIZADAS.
 *
 * Elas eram fixas em 5183/5184 com `--strictPort`, e isso tornava o trabalho
 * paralelo impossível: duas frentes rodando teste ao mesmo tempo — mesmo em
 * git worktrees diferentes — disputavam a MESMA porta. Medido em 2026-08-21:
 * uma corrida concorrente fechou 553 testes em 19,9 min contra 619 em 8,9 min
 * quando sozinha. Worktree isolado não resolve isso; só porta própria resolve.
 *
 * Os padrões são os valores históricos, então quem não define nada continua
 * exatamente como antes — inclusive o CI.
 */
const PORTA = Number(process.env.VOLT_PORTA ?? 5183);
const PORTA_EMPRESA = Number(process.env.VOLT_PORTA_EMPRESA ?? PORTA + 1);

export default defineConfig({
  testDir: './tests',
  // Uma nova tentativa só no CI: sob carga, um teste do MARÉ (`mare.spec.ts`)
  // leva ~25s contra o `timeout: 30_000` e pode flakear. Localmente fica em 0
  // para nunca mascarar uma falha real durante o desenvolvimento.
  retries: process.env.CI ? 1 : 0,
  // SEM fullyParallel: o padrão (só arquivos diferentes em paralelo, testes do
  // MESMO arquivo em série) é o que `migration-0017.spec.ts` (Fase 21) já
  // pressupõe — ele guarda estado mutável entre testes e usa
  // `test.describe.configure({ mode: 'serial' })`. Ligar fullyParallel aqui
  // não quebraria isso (o describe serial tem precedência), mas não traz
  // benefício real pra uma suíte deste tamanho e é risco à toa.
  webServer: [
    {
      command: `npm run dev -- --port ${PORTA} --strictPort`,
      url: `http://localhost:${PORTA}`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    // A PORTA DE EMPRESA (Task 9a, item 5) — segundo servidor de dev, porta
    // PRÓPRIA (`VOLT_PORTA_EMPRESA`, padrão 5184), com `VITE_MODO=empresa`.
    // Sem isto a porta de empresa nunca era alcançável fora de produção (o
    // hostname de todo teste é `localhost`, que `modoPorHostname` sempre
    // resolve 'pessoal') — e foi exatamente por isso que quatro defeitos dela
    // sobreviveram a uma fase inteira sem nenhum teste vermelho (auditoria
    // 2026-08-19, Grupo 4). `env` do Playwright faz merge com `process.env`
    // do processo pai — não substitui — então isto não apaga o resto do
    // ambiente herdado.
    {
      command: `npm run dev -- --port ${PORTA_EMPRESA} --strictPort`,
      url: `http://localhost:${PORTA_EMPRESA}`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
      env: { VITE_MODO: 'empresa' },
    },
  ],
  use: {
    baseURL: `http://localhost:${PORTA}`,
  },
  projects: [
    {
      // Os testes puros da Fase 21 (PGlite, funções de lib/) — sem browser.
      // Precisa ignorar as DUAS pastas visuais: sem o segundo padrão, todo
      // spec de `visual-empresa/` rodaria TAMBÉM aqui (contra o servidor
      // errado, sem `VITE_MODO=empresa`) — `/visual[\\/]/` não casa
      // `visual-empresa/...` (não há separador logo após "visual").
      name: 'unit',
      testIgnore: [/visual[\\/]/, /visual-empresa[\\/]/],
    },
    {
      // Regressão de layout — precisa de um browser real pra medir scrollWidth/rects.
      name: 'visual',
      testMatch: /visual[\\/].*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // A porta de empresa (Task 9a): mesmos testes de regressão visual, mas
      // contra o servidor de dev com `VITE_MODO=empresa` (a segunda porta, acima).
      name: 'visual-empresa',
      testMatch: /visual-empresa[\\/].*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${PORTA_EMPRESA}` },
    },
  ],
});
