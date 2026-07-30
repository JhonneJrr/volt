import { defineConfig, devices } from 'playwright/test';

export default defineConfig({
  testDir: './tests',
  // SEM fullyParallel: o padrão (só arquivos diferentes em paralelo, testes do
  // MESMO arquivo em série) é o que `migration-0017.spec.ts` (Fase 21) já
  // pressupõe — ele guarda estado mutável entre testes e usa
  // `test.describe.configure({ mode: 'serial' })`. Ligar fullyParallel aqui
  // não quebraria isso (o describe serial tem precedência), mas não traz
  // benefício real pra uma suíte deste tamanho e é risco à toa.
  webServer: {
    command: 'npm run dev -- --port 5183 --strictPort',
    url: 'http://localhost:5183',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
  use: {
    baseURL: 'http://localhost:5183',
  },
  projects: [
    {
      // Os testes puros da Fase 21 (PGlite, funções de lib/) — sem browser.
      name: 'unit',
      testIgnore: /visual[\\/]/,
    },
    {
      // Regressão de layout — precisa de um browser real pra medir scrollWidth/rects.
      name: 'visual',
      testMatch: /visual[\\/].*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
