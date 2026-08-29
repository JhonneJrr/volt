/**
 * Piso de qualidade das duas telas da Recepção (T9b): login e cadastro da
 * empresa, direção "Recepção" (spec D12).
 *
 * REGRA DURA DO PROJETO: a rede morre aqui. `.env.local` aponta para o
 * Supabase de PRODUÇÃO — um `signUp` de verdade dispararia `handle_new_user()`.
 *
 * Nove categorias (A–I), definidas em `task-9-preparo-piso.md` a partir da
 * crítica aos 4 testes do brief original (todos tinham defeito): alvo
 * tocável medido de verdade, o painel sumindo com âncora positiva, overflow
 * por elemento (não só pelo documento), colisão DENTRO do cartão, foco
 * visível pelo Tab de verdade, movimento reduzido com trava contra passar à
 * toa, os três comportamentos que o brief prometia e não provava, a trava da
 * razão social pelo teclado (não só pelo atributo), e o ⚡ se comportando
 * como decoração.
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';
import { temOverflowHorizontal } from '../visual/helpers/mock-rest';
import { medirAlvosTocaveis, pontosRoubados, conteudoForaDaTela, SELETOR_INTERATIVO } from '../visual/helpers/piso';

const RAIZ = '[data-recepcao]';
const CNPJ_CRU = 'A1B2C3D4E5F668'; // alfanumérico válido (IN RFB 2.229/2024)
const CNPJ_MASCARADO = 'A1.B2C.3D4/E5F6-68';
const RAZAO = 'TORRES CONSULTORIA EM GESTAO LTDA';

test.beforeEach(async ({ page }) => {
  await page.route('**/auth/v1/**', (rota) => rota.fulfill({ status: 200, body: '{}' }));
  // A linha que o brief original da T9 esqueceu. Todos os outros specs de
  // empresa a têm — custa nada e a casa já decidiu que é obrigatória.
  await page.route('**/rest/v1/**', (rota) => rota.fulfill({ status: 200, body: '[]' }));
  // Achado T-I5: o cabeçalho deste arquivo promete "a rede morre aqui", mas
  // `functions/v1` ficava de fora — cada teste que precisava dela registrava
  // `espionarCnpj` à mão. Hoje não há vazamento (os 25 testes foram conferidos
  // um a um), mas `.env.local` aponta para PRODUÇÃO e a `consultar-cnpj` está
  // ACTIVE lá: o próximo teste que digitar um CNPJ e esquecer a mock consulta
  // a Receita a partir do projeto de produção, e nada denuncia.
  //
  // Registrada AQUI, antes de tudo: o Playwright resolve rotas em LIFO, então
  // `espionarCnpj` (registrada depois, dentro de cada teste) continua vencendo.
  await page.route('**/functions/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  );
});

/** Registra a mock do CNPJ e devolve os corpos que a tela mandou pelo fio. */
async function espionarCnpj(
  page: Page,
  resposta: Record<string, unknown> | { erro: number },
): Promise<Array<Record<string, unknown>>> {
  const corpos: Array<Record<string, unknown>> = [];
  await page.route('**/functions/v1/consultar-cnpj', (rota) => {
    try {
      corpos.push(JSON.parse(rota.request().postData() ?? '{}') as Record<string, unknown>);
    } catch {
      corpos.push({});
    }
    if ('erro' in resposta) return rota.fulfill({ status: resposta.erro, body: '{}' });
    return rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(resposta) });
  });
  return corpos;
}

// ── (A) Alvo tocável — 44×44 medido, nas duas telas, nas duas larguras ──────

for (const [rota, minimo] of [
  ['/__preview/empresa-login', 4], // e-mail, senha, Entrar, "Cadastrar minha empresa"
  ['/__preview/empresa-cadastro', 4], // CNPJ, razão social, apelido, Continuar
] as const) {
  for (const largura of [320, 390] as const) {
    test(`(A) ${rota} @${largura}px: todo alvo tocável tem 44×44 de dedo`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: 780 });
      await page.goto(rota, { waitUntil: 'networkidle' });
      await expect(page.locator(RAIZ)).toBeVisible();

      const alvos = await medirAlvosTocaveis(page, RAIZ);
      const comCaixa = alvos.filter((a) => a.temCaixa);

      expect(comCaixa.length, `${rota} @${largura}: controles medidos`).toBeGreaterThanOrEqual(minimo);
      expect(
        alvos.filter((a) => !a.temCaixa).map((a) => `${a.tag} "${a.nome}"`),
        `${rota} @${largura}: controle no DOM sem caixa tocável`,
      ).toEqual([]);

      for (const a of comCaixa) {
        expect(a.alturaTocavel, `${rota} @${largura} · "${a.nome}": altura`).toBeGreaterThanOrEqual(44);
        expect(a.larguraTocavel, `${rota} @${largura} · "${a.nome}": largura`).toBeGreaterThanOrEqual(44);
      }
    });
  }
}

// ── (B) O painel some — a asserção que o teste 3 do brief original prometeu e não fez ──

test('(B) o painel índigo aparece no desktop e SOME abaixo de lg', async ({ page }) => {
  const painel = page.locator('[data-recepcao-painel]');

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-login', { waitUntil: 'networkidle' });
  await expect(painel).toBeVisible();
  await expect(painel).toContainText('Precisa de acesso? Fale com o administrador da sua empresa.');

  await page.setViewportSize({ width: 320, height: 720 });
  await expect(painel).toBeHidden();
  // Âncora positiva: o formulário continua lá — "some" não pode virar "sumiu tudo".
  await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible();
});

// ── (C) Overflow — por elemento, não só pelo documento ──────────────────────

for (const rota of ['/__preview/empresa-login', '/__preview/empresa-cadastro'] as const) {
  for (const largura of [320, 390] as const) {
    test(`(C) ${rota} @${largura}px: nenhum conteúdo sai da tela`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: 780 });
      await page.goto(rota, { waitUntil: 'networkidle' });
      await expect(page.locator(RAIZ)).toBeVisible();

      expect(await conteudoForaDaTela(page, RAIZ), `${rota} @${largura}`).toEqual([]);
      expect(await temOverflowHorizontal(page), `${rota} @${largura}`).toBe(false);
    });
  }
}

// ── (D) Colisão DENTRO do cartão — as três formas ───────────────────────────

test('(D1) nenhum controle tem o ponteiro roubado por outro elemento', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-cadastro', { waitUntil: 'networkidle' });
  await expect(page.locator(RAIZ)).toBeVisible();
  expect(await pontosRoubados(page, RAIZ, 'controles')).toEqual([]);
});

for (const largura of [320, 1280] as const) {
  test(`(D2) @${largura}px nenhum texto do cartão fica coberto`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: largura === 320 ? 720 : 900 });
    await page.goto('/__preview/empresa-cadastro', { waitUntil: 'networkidle' });
    await expect(page.locator(RAIZ)).toBeVisible();
    expect(await pontosRoubados(page, RAIZ, 'texto'), `@${largura}`).toEqual([]);
  });
}

for (const largura of [320, 390] as const) {
  test(`(D3) @${largura}px o cartão não clipa o próprio conteúdo`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 780 });
    await page.goto('/__preview/empresa-cadastro', { waitUntil: 'networkidle' });
    const cartao = page.locator('[data-recepcao-cartao]');
    await expect(cartao).toBeVisible();

    const estouro = await cartao.evaluate((el) => ({
      largura: el.scrollWidth - el.clientWidth,
      altura: el.scrollHeight - el.clientHeight,
      overflow: getComputedStyle(el).overflow,
    }));
    expect(estouro.largura, `@${largura} cartão: sobra horizontal (overflow=${estouro.overflow})`).toBeLessThanOrEqual(1);
    expect(estouro.altura, `@${largura} cartão: sobra vertical (overflow=${estouro.overflow})`).toBeLessThanOrEqual(1);
  });
}

// ── (E) Foco visível — pelo Tab de verdade, e o tour completo ───────────────

test('(E) todo controle é alcançável por Tab e mostra anel de foco de verdade', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto('/__preview/empresa-login', { waitUntil: 'networkidle' });
  await expect(page.locator(RAIZ)).toBeVisible();

  const esperados = (await medirAlvosTocaveis(page, RAIZ)).filter((a) => a.temCaixa).length;
  expect(esperados, 'nada para tabular — a tela não renderizou').toBeGreaterThanOrEqual(4);

  // O REPOUSO de cada controle, medido ANTES de qualquer Tab — é contra ele
  // que o anel de foco é comparado lá embaixo (achado T-I4). Sem esta linha a
  // asserção volta a aceitar a sombra que o botão primário já tem parado.
  const comSombraPropria = await page.evaluate(
    ({ raiz, seletor }) => {
      const root = document.querySelector(raiz);
      if (root === null) throw new Error(`raiz inexistente no DOM: ${raiz}`);
      const alvos = Array.from(root.querySelectorAll(seletor));
      let comSombra = 0;
      for (const el of alvos) {
        const sombra = getComputedStyle(el).boxShadow;
        el.setAttribute('data-sombra-repouso', sombra);
        if (sombra !== 'none') comSombra += 1;
      }
      return comSombra;
    },
    { raiz: RAIZ, seletor: SELETOR_INTERATIVO },
  );
  // Trava contra a medida virar inócua: se NENHUM controle tivesse sombra em
  // repouso, o delta não estaria provando nada além do que o valor absoluto já
  // provava. O botão primário tem (`shadow-accent-glow`) — é exatamente o caso
  // que derrubava a versão antiga.
  expect(comSombraPropria, 'nenhum controle tem sombra em repouso — o delta não está sendo exercitado').toBeGreaterThanOrEqual(1);

  const visitados = new Set<string>();
  await page.locator('body').press('Tab');
  for (let i = 0; i < esperados * 3; i += 1) {
    const parada = await page.evaluate(
      ({ raiz }) => {
        const el = document.activeElement;
        if (el === null || el === document.body) return null;
        if (document.querySelector(raiz)?.contains(el) !== true) return { fora: true } as const;
        const s = getComputedStyle(el);
        const anelOutline = s.outlineStyle !== 'none' ? Number.parseFloat(s.outlineWidth) : 0;

        // Achado T-I4: aqui havia
        //   `s.boxShadow !== 'none' && /\d/.test(s.boxShadow) ? 2 : 0`
        // — qualquer sombra com dígito contava como anel, SEM comparar o
        // elemento focado com ele mesmo em repouso. E `<Button variant=
        // "primary">` carrega `shadow-accent-glow` PARADO (`Button.tsx`).
        // Medido em browser real, botão sem foco: `anelSombra` já valia 2, e
        // apagar `focus-visible:outline-2` da base do `Button` mantinha esta
        // categoria verde. Uma das quatro paradas do tour não era protegida
        // por nada — o piso tinha um quarto de si mesmo inerte.
        //
        // A medida certa é o DELTA: a sombra do foco só conta se for
        // diferente da que o elemento já tem parado. Comparar contra o próprio
        // repouso é o que nenhum valor absoluto consegue fazer.
        const repouso = el.getAttribute('data-sombra-repouso');
        const anelSombra = s.boxShadow !== 'none' && s.boxShadow !== repouso ? 2 : 0;

        return {
          fora: false as const,
          chave: `${el.tagName}#${el.id}.${(el.textContent ?? '').trim().slice(0, 20)}`,
          anel: Math.max(anelOutline, anelSombra),
        };
      },
      { raiz: RAIZ },
    );

    if (parada === null || parada.fora) break;
    if (visitados.has(parada.chave)) break;
    expect(parada.anel, `sem anel de foco visível em "${parada.chave}"`).toBeGreaterThanOrEqual(2);
    visitados.add(parada.chave);
    await page.keyboard.press('Tab');
  }

  expect(visitados.size, 'controle inalcançável por teclado').toBe(esperados);
});

// ── (F) Movimento reduzido — com trava contra passar à toa ──────────────────

test.describe('(F) movimento reduzido', () => {
  // `test.use({ reducedMotion })` direto NÃO chega na página nesta versão do
  // Playwright (1.61.1) -- `reducedMotion` só existe aninhado em
  // `contextOptions`. Medido em 29/08: com a forma direta,
  // `matchMedia('(prefers-reduced-motion: reduce)')` respondia `false`
  // dentro da página. Ver `tests/sem-reducedmotion-fora-de-contextoptions.spec.ts`.
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('nada anima — e a régua olhou para elementos de verdade', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await page.goto('/__preview/empresa-cadastro', { waitUntil: 'networkidle' });
    await expect(page.locator(RAIZ)).toBeVisible();

    const { animados, inspecionados } = await page.evaluate((raiz) => {
      const els = Array.from(document.querySelector(raiz)!.querySelectorAll('*'));
      return {
        inspecionados: els.length,
        animados: els
          .filter((el) => getComputedStyle(el).animationName !== 'none')
          .map((el) => `${el.tagName.toLowerCase()}: ${getComputedStyle(el).animationName}`),
      };
    }, RAIZ);

    expect(inspecionados, 'a régua não achou elementos — mediria o vazio').toBeGreaterThanOrEqual(15);
    expect(animados, 'a Recepção não deve introduzir animação ambiente').toEqual([]);
  });

  test('sob movimento reduzido o passo 2 aparece opaco, não desligado', async ({ page }) => {
    await espionarCnpj(page, {
      razao_social: RAZAO,
      nome_sugerido: 'Torres Consultoria',
      situacao: 'ativa',
      fonte: 'brasilapi',
    });
    await page.setViewportSize({ width: 390, height: 780 });
    await page.goto('/__preview/empresa-cadastro', { waitUntil: 'networkidle' });

    await page.getByLabel('CNPJ').pressSequentially(CNPJ_CRU);
    await expect(page.getByLabel('Razão social')).toHaveValue(RAZAO);
    await page.getByRole('button', { name: /continuar/i }).click();

    const senha = page.getByLabel('Senha', { exact: true });
    await expect(senha).toBeVisible();
    const opacidade = await senha.evaluate((el) => {
      let o = 1;
      let no: Element | null = el;
      while (no !== null && no !== document.body) {
        o *= Number(getComputedStyle(no).opacity);
        no = no.parentElement;
      }
      return o;
    });
    expect(opacidade, 'o passo 2 ficou transparente sob prefers-reduced-motion').toBeGreaterThan(0.99);
  });
});

// ── (G) Os três comportamentos que o brief original prometia e não provava ──

test('(G1) o passo 2 pede o responsável, e voltar preserva o passo 1', async ({ page }) => {
  await espionarCnpj(page, {
    razao_social: RAZAO,
    nome_sugerido: 'Torres Consultoria',
    situacao: 'ativa',
    fonte: 'brasilapi',
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-cadastro', { waitUntil: 'networkidle' });

  await page.getByLabel('CNPJ').pressSequentially(CNPJ_CRU);
  await expect(page.getByLabel('Razão social')).toHaveValue(RAZAO);
  await page.getByRole('button', { name: /continuar/i }).click();

  await expect(page.getByLabel('CPF')).toBeVisible();
  await expect(page.getByLabel(/nascimento/i)).toBeVisible();
  await expect(page.getByLabel('E-mail')).toBeVisible();
  await expect(page.getByLabel('Senha', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: /voltar/i }).click();
  await expect(page.getByLabel('CNPJ')).toHaveValue(CNPJ_MASCARADO);
  await expect(page.getByLabel('Razão social')).toHaveValue(RAZAO);
});

test('(G2) CNPJ que não responde AVISA, libera a razão social e NÃO bloqueia', async ({ page }) => {
  await espionarCnpj(page, { erro: 500 });
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto('/__preview/empresa-cadastro', { waitUntil: 'networkidle' });

  await page.getByLabel('CNPJ').pressSequentially(CNPJ_CRU);

  const aviso = page.getByRole('status');
  await expect(aviso).toBeVisible();
  await expect(aviso).toContainText(/não|nao/i);

  const razao = page.getByLabel('Razão social');
  await expect(razao).not.toHaveAttribute('readonly', '');
  await expect(razao).not.toBeDisabled();
  await razao.fill('PADARIA DO JOAO ME');
  await expect(razao).toHaveValue('PADARIA DO JOAO ME');

  // Sem apelido nenhum digitado: o avanço não pode depender dele — só a razão
  // social precisa existir (por consulta OU por digitação neste ramo).
  await expect(page.getByRole('button', { name: /continuar/i })).toBeEnabled();
  await page.getByRole('button', { name: /continuar/i }).click();
  await expect(page.getByLabel('Senha', { exact: true })).toBeVisible();
});

test('(G3) o que vai pelo fio: CNPJ cru na consulta e tipo_conta=trabalho no signup', async ({ page }) => {
  const consultas = await espionarCnpj(page, {
    razao_social: RAZAO,
    nome_sugerido: 'Torres Consultoria',
    situacao: 'ativa',
    fonte: 'brasilapi',
  });
  let corpoSignup: Record<string, unknown> | null = null;
  await page.route('**/auth/v1/signup*', (rota) => {
    corpoSignup = JSON.parse(rota.request().postData() ?? '{}') as Record<string, unknown>;
    return rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ user: null, session: null }),
    });
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-cadastro', { waitUntil: 'networkidle' });

  await page.getByLabel('CNPJ').pressSequentially(CNPJ_CRU);
  await expect(page.getByLabel('Razão social')).toHaveValue(RAZAO);
  await page.getByLabel(/nome que aparece/i).fill('Torres Consultoria');
  await page.getByRole('button', { name: /continuar/i }).click();

  await page.getByLabel(/seu nome|nome completo/i).fill('Joana Torres');
  await page.getByLabel('CPF').pressSequentially('11144477735');
  await page.getByLabel(/nascimento/i).fill('1988-05-02');
  await page.getByLabel('E-mail').fill('joana@torresconsultoria.com.br');
  // Precisa satisfazer `senhaAtendePolitica` (12+ caracteres, maiúscula,
  // minúscula e dígito) — senão o formulário bloqueia ANTES da rede, e o
  // `signUp` nunca sai (foi exatamente o que aconteceu com uma senha só
  // minúscula na primeira versão deste teste: RED pelo motivo certo).
  await page.getByLabel('Senha', { exact: true }).fill('Senha-Bem-Comprida-123');
  await page.getByRole('button', { name: /criar (a )?empresa|cadastrar/i }).click();

  expect(consultas.length, 'a Edge Function não foi chamada').toBeGreaterThanOrEqual(1);
  expect(consultas.at(-1)?.cnpj).toBe(CNPJ_CRU);

  await expect.poll(() => corpoSignup, { message: 'o signUp não saiu' }).not.toBeNull();
  const corpo = corpoSignup as unknown as { data?: Record<string, unknown> };
  expect(corpo.data?.tipo_conta).toBe('trabalho');
  expect(corpo.data?.nome).toBe('Joana Torres');

  // ── 2026-08-21: os OUTROS QUATRO campos viajam junto ──────────────────────
  //
  // `options.data` do `signUp` vira `raw_user_meta_data` NO SERVIDOR, preso à
  // conta. É por este canal — e não pelo `localStorage`, que é preso à origem e
  // vale 24h — que o cadastro atravessa a confirmação de e-mail. Sem estes
  // quatro campos aqui, o primeiro login não tem o que concluir e o app volta a
  // pedir os MESMOS cinco campos que a pessoa acabou de digitar (o defeito que
  // o dono apontou depois de testar).
  //
  // Os nomes das chaves são metade do contrato: quem lê do outro lado é
  // `lerDadosPendentes` (`lib/cadastroEmpresa.ts`), e ela recebe `unknown` —
  // renomear uma chave num lado só compila e passa no lint. A outra metade do
  // contrato é o teste de ida e volta em `tests/cadastro-empresa-pendente.spec.ts`.
  expect(corpo.data?.cpf, 'o CPF não atravessou a confirmação de e-mail').toBe('11144477735');
  expect(corpo.data?.nascimento).toBe('1988-05-02');
  expect(corpo.data?.cnpj, 'o CNPJ tem de ir CRU — é o que a RPC espera').toBe(CNPJ_CRU);
  expect(corpo.data?.nome_empresa).toBe('Torres Consultoria');

  // ── Achado T-I2: o HANDOFF era executado e não era asserido ───────────────
  //
  // Com `{user:null, session:null}` — que é o desfecho REAL em produção, onde
  // a confirmação de e-mail está ativa — a execução chega em
  // `marcarOnboarding('criar-empresa')` e no aviso. Nada disso era conferido.
  //
  // Por que importa mais do que parece: essa marca é a ÚNICA coisa que mantém
  // o ramo `criar-empresa` do `OnboardingPage` alcançável. Sem ela, quem se
  // cadastra pela Recepção confirma o e-mail, entra, e NUNCA é perguntado o
  // CNPJ/CPF — a empresa jamais é criada, em silêncio, com a suíte verde.
  await expect(page.getByRole('status')).toContainText(/confirmar/i);

  const marca = await page.evaluate(() => localStorage.getItem('volt.onboarding'));
  expect(marca, 'a marca de handoff não foi gravada').not.toBeNull();
  expect(JSON.parse(marca as string) as { caminho: string }).toMatchObject({ caminho: 'criar-empresa' });
});

// ── (H) A trava da razão social — provada pelo teclado, não pelo atributo ───

test('(H) a razão social vinda da Receita não aceita digitação', async ({ page }) => {
  await espionarCnpj(page, {
    razao_social: RAZAO,
    nome_sugerido: 'Torres Consultoria',
    situacao: 'ativa',
    fonte: 'brasilapi',
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-cadastro', { waitUntil: 'networkidle' });

  await page.getByLabel('CNPJ').pressSequentially(CNPJ_CRU);
  const razao = page.getByLabel('Razão social');
  await expect(razao).toHaveValue(RAZAO);
  await expect(razao).toHaveAttribute('readonly', '');
  await expect(razao).not.toBeDisabled();

  await razao.focus();
  await page.keyboard.type('LIXO');
  await expect(razao).toHaveValue(RAZAO);
});

// ── (I) O ⚡ é decoração, e se comporta como decoração ───────────────────────

test('(I) o raio do painel é decoração: invisível ao leitor de tela e ao ponteiro', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-login', { waitUntil: 'networkidle' });

  const marca = page.locator('[data-recepcao-marca]');
  await expect(marca).toHaveAttribute('aria-hidden', 'true');
  expect(await marca.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none');
});

// ── Cadastro bloqueante: a situação cadastral do CNPJ é bloqueio do APP ─────

test('CNPJ com situação BAIXADA bloqueia o avanço, com a mensagem da situação', async ({ page }) => {
  await espionarCnpj(page, {
    razao_social: RAZAO,
    situacao: 'baixada',
    fonte: 'brasilapi',
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-cadastro', { waitUntil: 'networkidle' });

  await page.getByLabel('CNPJ').pressSequentially(CNPJ_CRU);

  const alerta = page.getByRole('alert');
  await expect(alerta).toBeVisible();
  await expect(alerta).toContainText(/BAIXADA/);

  // Antes, aqui bastava `toBeDisabled()`. O achado D-I6 tirou o `disabled` do
  // botão — porque `disabled` o retira do tour de Tab, e quem navega por
  // teclado nem descobria que ele existe. A garantia que importa nunca foi
  // "o botão está cinza", e sim **o avanço não acontece**: agora o teste
  // CLICA e prova que continua no passo 1. É uma asserção mais forte que a
  // anterior — a versão `disabled` passaria mesmo se o handler avançasse.
  await page.getByRole('button', { name: /continuar/i }).click();

  await expect(page.getByRole('heading', { name: 'A empresa' })).toBeVisible();
  await expect(page.getByLabel('CPF')).toHaveCount(0);
  await expect(alerta).toContainText(/BAIXADA/);
});

// ── Dois passos, não um paredão — os campos do passo 2 não existem no DOM ───

test('o cadastro é em dois passos — os campos do passo 2 não existem no DOM durante o passo 1', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-cadastro', { waitUntil: 'networkidle' });

  await expect(page.getByLabel('CNPJ')).toBeVisible();
  await expect(page.getByLabel('Senha')).toHaveCount(0);
  await expect(page.getByLabel('CPF')).toHaveCount(0);
});

// ── Passo 2 também passa pelo piso — as categorias (A)/(D) só tinham medido o passo 1 ──
// "Voltar" (largura natural) ao lado de "Criar empresa" (`flex-1`) é o único
// par de botões lado a lado desta tela inteira — o risco de colisão/alvo
// pequeno é justamente AQUI, não no passo 1, que essas categorias já cobriam.

test('piso do passo 2: alvo tocável e sem colisão, nas duas larguras', async ({ page }) => {
  await espionarCnpj(page, {
    razao_social: RAZAO,
    nome_sugerido: 'Torres Consultoria',
    situacao: 'ativa',
    fonte: 'brasilapi',
  });

  for (const largura of [320, 1280] as const) {
    await page.setViewportSize({ width: largura, height: largura === 320 ? 780 : 900 });
    await page.goto('/__preview/empresa-cadastro', { waitUntil: 'networkidle' });
    await page.getByLabel('CNPJ').pressSequentially(CNPJ_CRU);
    await expect(page.getByLabel('Razão social')).toHaveValue(RAZAO);
    await page.getByRole('button', { name: /continuar/i }).click();
    await expect(page.getByLabel('Senha', { exact: true })).toBeVisible();

    const alvos = (await medirAlvosTocaveis(page, RAIZ)).filter((a) => a.temCaixa);
    // CPF, nascimento, e-mail, senha, Voltar, Criar empresa — pelo menos 6.
    expect(alvos.length, `passo 2 @${largura}: controles medidos`).toBeGreaterThanOrEqual(6);
    for (const a of alvos) {
      expect(a.alturaTocavel, `passo 2 @${largura} · "${a.nome}": altura`).toBeGreaterThanOrEqual(44);
      expect(a.larguraTocavel, `passo 2 @${largura} · "${a.nome}": largura`).toBeGreaterThanOrEqual(44);
    }
    expect(await pontosRoubados(page, RAIZ, 'controles'), `passo 2 @${largura}: colisão`).toEqual([]);
  }
});

// ── Rodada 2 da revisão da T9b — a rede dos consertos de a11y ───────────────
//
// Cada um destes prova um achado que estava NO AR. Sem eles, desfazer o
// conserto não deixa nada vermelho — que foi exatamente como os seis chegaram
// à produção.

/** Leva a tela até o passo 2 pelo caminho feliz, com o CNPJ confirmado. */
async function irAoPasso2(page: Page): Promise<void> {
  await espionarCnpj(page, {
    razao_social: RAZAO,
    nome_sugerido: 'Torres Consultoria',
    situacao: 'ativa',
    fonte: 'brasilapi',
  });
  await page.goto('/__preview/empresa-cadastro', { waitUntil: 'networkidle' });
  await page.getByLabel('CNPJ').pressSequentially(CNPJ_CRU);
  await expect(page.getByLabel('Razão social')).toHaveValue(RAZAO);
  await page.getByRole('button', { name: /continuar/i }).click();
}

test('(D-I1) a troca de passo leva o foco junto — nas duas direções', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await irAoPasso2(page);

  // O foco estava no "Continuar", que acabou de ser DESMONTADO com a árvore do
  // passo 1. Sem o conserto ele cai em `document.body` — silêncio no leitor de
  // tela, e o próximo Tab recomeça do topo do documento.
  await expect(page.getByRole('heading', { name: 'Você, o administrador' })).toBeFocused();

  await page.getByRole('button', { name: /voltar/i }).click();
  await expect(page.getByRole('heading', { name: 'A empresa' })).toBeFocused();
});

test('(D-I1) o passo atual é a descrição do título, para quem não vê a trilha do painel', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await irAoPasso2(page);

  const titulo = page.getByRole('heading', { name: 'Você, o administrador' });
  const idDescricao = await titulo.getAttribute('aria-describedby');
  expect(idDescricao, 'o título não descreve em que passo a pessoa está').not.toBeNull();
  await expect(page.locator(`#${idDescricao as string}`)).toHaveText('Passo 2 de 2');
});

test('(D-I4) o campo travado pela Receita AFUNDA — não fica mais claro que os editáveis', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await espionarCnpj(page, { razao_social: RAZAO, situacao: 'ativa', fonte: 'brasilapi' });
  await page.goto('/__preview/empresa-cadastro', { waitUntil: 'networkidle' });
  await page.getByLabel('CNPJ').pressSequentially(CNPJ_CRU);
  await expect(page.getByLabel('Razão social')).toHaveValue(RAZAO);

  // `getComputedStyle`, não classe: `cn()` não usa tailwind-merge, então quem
  // vence é a ordem no CSS emitido. Comparar `className` aqui não provaria
  // nada — foi assim que o campo travado acabou pintado de `bg-surface-strong`
  // (branco a 74%), MAIS CLARO que os editáveis (55%) e idêntico ao `focus:`
  // deles: o campo travado parecia o campo em foco.
  const fundo = (rotulo: string) =>
    page.getByLabel(rotulo).evaluate((el) => getComputedStyle(el).backgroundColor);

  /** O canal mais claro da cor — `null` enquanto a cor não for legível. */
  const canalMaisClaro = (cor: string): number | null => {
    const canais = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(cor);
    return canais === null ? null : Math.max(...canais.slice(1, 4).map(Number));
  };

  // A direção é o que importa: "preenchido pela fonte" tem de AFUNDAR. Um
  // lavado escuro tem os três canais baixos; o das superfícies normais é
  // branco (255).
  //
  // `expect.poll` e não uma leitura só: o `Input` tem
  // `transition-[…,background-color]`, então medir logo depois de a razão
  // social chegar pega a cor NO MEIO da animação — a primeira versão deste
  // teste leu `rgba(172,173,180,0.12)`, que é exatamente um ponto entre o
  // branco de partida e o lavado de chegada, e reprovou o código correto.
  await expect
    .poll(async () => canalMaisClaro(await fundo('Razão social')), {
      message: 'o campo travado subiu em vez de afundar',
    })
    .toBeLessThan(128);

  const travado = await fundo('Razão social');
  const editavel = await fundo('Nome que aparece no app');
  expect(travado, 'travado e editável pintados igual — o sinal sumiu').not.toBe(editavel);
  expect(canalMaisClaro(editavel), 'o campo editável deveria ser claro').toBeGreaterThanOrEqual(200);
});

test('(D-I5) o sucesso da consulta do CNPJ é anunciado, não só pintado', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await espionarCnpj(page, { razao_social: RAZAO, situacao: 'ativa', fonte: 'brasilapi' });
  await page.goto('/__preview/empresa-cadastro', { waitUntil: 'networkidle' });
  await page.getByLabel('CNPJ').pressSequentially(CNPJ_CRU);

  // A falha já tinha `role="status"` e o bloqueio já tinha `role="alert"`. O
  // ACERTO não tinha nada — e é ele que trava um campo sem avisar.
  const anuncio = page.getByRole('status');
  await expect(anuncio).toContainText(/Encontrado na Receita/);
  await expect(anuncio).toContainText(RAZAO);
  await expect(anuncio).toContainText(/travado/i);
});

test('(D-I6) "Continuar" fica no tour de Tab mesmo sem poder avançar, e diz o que falta', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  // Ramo `nao-verificado`: a razão social chega VAZIA e é digitável. É o
  // caminho provável em produção, e era ele que deixava o botão morto.
  await espionarCnpj(page, { erro: 500 });
  await page.goto('/__preview/empresa-cadastro', { waitUntil: 'networkidle' });
  await page.getByLabel('CNPJ').pressSequentially(CNPJ_CRU);
  await expect(page.getByRole('status')).toBeVisible();

  const continuar = page.getByRole('button', { name: /continuar/i });
  await expect(continuar, 'disabled tira o botão do tour de Tab').toBeEnabled();

  await continuar.click();

  // Não avançou — e, ao contrário do `disabled`, agora DIZ por quê e leva o
  // foco até lá.
  await expect(page.getByRole('heading', { name: 'A empresa' })).toBeVisible();
  await expect(page.getByLabel('Razão social')).toBeFocused();
  await expect(page.getByText(/Informe a razão social/i)).toBeVisible();

  // E o caminho de saída funciona: preencher destrava o avanço.
  await page.getByLabel('Razão social').fill('TORRES CONSULTORIA LTDA');
  await continuar.click();
  await expect(page.getByRole('heading', { name: 'Você, o administrador' })).toBeVisible();
});
