import { expect, test, type Page } from 'playwright/test';

/**
 * Ditado por voz no Composer do Consultor.
 *
 * O microfone de verdade não entra aqui: o Chromium do teste não tem serviço de
 * reconhecimento e pedir permissão de áudio deixaria o teste dependente do
 * ambiente. O que se prova é o CONTRATO do componente com a Web Speech API —
 * que é onde os bugs moram: o botão só existe onde a API existe, a transcrição
 * é colada depois do que já estava escrito, parar não apaga o texto, e o erro
 * vira uma frase que diz o que fazer.
 *
 * O duplo é instalado antes de qualquer script da página (`addInitScript`), como
 * `content` em vez de função, para o duplo não precisar existir no domínio de
 * tipos do app.
 */
const DUBLE_RECONHECEDOR = `
  class ReconhecedorFalso {
    constructor() {
      this.lang = '';
      this.continuous = false;
      this.interimResults = false;
      this.maxAlternatives = 1;
      this.onresult = null;
      this.onerror = null;
      this.onend = null;
      this.parado = false;
      window.__reconhecedor = this;
    }
    start() { this.iniciado = true; }
    stop() { this.parado = true; if (this.onend) this.onend(); }
    abort() { this.parado = true; if (this.onend) this.onend(); }
  }
  window.SpeechRecognition = ReconhecedorFalso;
  window.webkitSpeechRecognition = ReconhecedorFalso;

  // Emite a sessão inteira, como faz a API real (ela reenvia tudo a cada update).
  window.__transcrever = (trechos) => {
    const resultados = trechos.map((t) => {
      const r = [{ transcript: t.texto, confidence: 1 }];
      r.isFinal = t.final;
      return r;
    });
    window.__reconhecedor.onresult({ results: resultados, resultIndex: 0 });
  };
  window.__falhar = (codigo) => {
    window.__reconhecedor.onerror({ error: codigo });
  };
`;

/** Remove a API do navegador — é o estado de quem abre no Firefox. */
const SEM_API = `
  delete window.SpeechRecognition;
  delete window.webkitSpeechRecognition;
  Object.defineProperty(window, 'SpeechRecognition', { value: undefined, configurable: true });
  Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined, configurable: true });
`;

async function abrirConsultor(page: Page, script: string): Promise<void> {
  await page.addInitScript({ content: script });
  await page.goto('/__preview/consultor');
  // `level: 1` porque a tela vazia também tem um h2 "Seu consultor financeiro".
  await expect(page.getByRole('heading', { level: 1, name: 'Consultor' })).toBeVisible();
}

function transcrever(page: Page, trechos: { texto: string; final: boolean }[]): Promise<void> {
  return page.evaluate(
    (t) => (window as unknown as { __transcrever: (v: unknown) => void }).__transcrever(t),
    trechos,
  );
}

function falhar(page: Page, codigo: string): Promise<void> {
  return page.evaluate(
    (c) => (window as unknown as { __falhar: (v: string) => void }).__falhar(c),
    codigo,
  );
}

test('sem a Web Speech API no navegador, o botão de microfone não existe', async ({ page }) => {
  await abrirConsultor(page, SEM_API);

  // O campo e o enviar continuam lá — só o ditado é que não se anuncia.
  await expect(page.getByRole('textbox', { name: /mensagem para o consultor/i })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enviar mensagem' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ditar mensagem' })).toHaveCount(0);
});

test('a fala entra no campo depois do que já estava escrito, e parar não apaga nada', async ({
  page,
}) => {
  await abrirConsultor(page, DUBLE_RECONHECEDOR);

  const campo = page.getByRole('textbox', { name: /mensagem para o consultor/i });
  const microfone = page.getByRole('button', { name: 'Ditar mensagem' });

  await campo.fill('Resumo:');
  await microfone.click();

  // Escutando: o botão vira um alternador apertado e o campo anuncia o estado.
  const parar = page.getByRole('button', { name: 'Parar de ditar' });
  await expect(parar).toHaveAttribute('aria-pressed', 'true');
  await expect(campo).toHaveAttribute('placeholder', 'Ouvindo…');

  // O parcial já aparece — é o que mostra que o app está ouvindo de fato.
  await transcrever(page, [{ texto: 'quanto gastei', final: false }]);
  await expect(campo).toHaveValue('Resumo: quanto gastei');

  // A API reenvia a sessão inteira: o texto NÃO pode duplicar a base nem o trecho.
  await transcrever(page, [{ texto: 'quanto gastei com mercado em julho', final: true }]);
  await expect(campo).toHaveValue('Resumo: quanto gastei com mercado em julho');

  await parar.click();
  await expect(microfone).toHaveAttribute('aria-pressed', 'false');
  await expect(campo).toHaveValue('Resumo: quanto gastei com mercado em julho');
  await expect(campo).toHaveAttribute('placeholder', /Pergunte algo/);
});

test('no Android, hipóteses sobrepostas não viram texto duplicado', async ({ page }) => {
  await abrirConsultor(page, DUBLE_RECONHECEDOR);

  const campo = page.getByRole('textbox', { name: /mensagem para o consultor/i });
  await page.getByRole('button', { name: 'Ditar mensagem' }).click();

  // Reprodução do que o dono viu no Galaxy A57 em 2026-07-31: dizer "adicionar
  // gasto 10 reais" devolveu "adicionaraadcionaraadcionara gasto r$ 10
  // adicionargasto 10". O reconhecedor do Android NÃO devolve pedaços disjuntos
  // que se emendam — cada entrada nova repete a frase inteira reconhecida até
  // ali. Somar as entradas (que é o que a especificação sugere) duplica tudo.
  await transcrever(page, [
    { texto: 'adicionar', final: true },
    { texto: 'adicionar gasto', final: true },
    { texto: 'adicionar gasto 10 reais', final: true },
  ]);

  await expect(campo).toHaveValue('adicionar gasto 10 reais');
});

test('o erro do reconhecedor vira uma frase que diz o que fazer, e o ditado se fecha', async ({
  page,
}) => {
  await abrirConsultor(page, DUBLE_RECONHECEDOR);

  await page.getByRole('button', { name: 'Ditar mensagem' }).click();
  await falhar(page, 'not-allowed');

  const aviso = page.getByRole('status');
  await expect(aviso).toContainText('Microfone bloqueado');
  await expect(aviso).toContainText('permissões do navegador');
  // Falhou = parou: o botão volta a oferecer ditar, não a parar.
  await expect(page.getByRole('button', { name: 'Ditar mensagem' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
});

test('desistir do ditado (aborted) não vira mensagem de erro', async ({ page }) => {
  await abrirConsultor(page, DUBLE_RECONHECEDOR);

  await page.getByRole('button', { name: 'Ditar mensagem' }).click();
  await falhar(page, 'aborted');

  await expect(page.getByRole('button', { name: 'Ditar mensagem' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveCount(0);
});

test('sob movimento reduzido a onda do microfone não anima, mas o halo continua', async ({
  browser,
}) => {
  const contexto = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await contexto.newPage();
  await abrirConsultor(page, DUBLE_RECONHECEDOR);

  await page.getByRole('button', { name: 'Ditar mensagem' }).click();

  const onda = page.locator('.onda-escuta');
  await expect(onda).toHaveCount(1);
  const estilo = await onda.evaluate((el) => {
    const s = getComputedStyle(el);
    return { animationName: s.animationName, opacity: s.opacity };
  });
  expect(estilo.animationName).toBe('none');
  expect(Number(estilo.opacity)).toBeGreaterThan(0);

  await contexto.close();
});
