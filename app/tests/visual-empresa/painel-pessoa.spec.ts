/**
 * O painel de Pessoa (Tarefa 5 do plano "Hierarquia A2: painéis e abas
 * somem", spec B4) — o conteúdo real que entra na região única do painel
 * (Tarefa 2) quando alguém clica no cartão de uma pessoa: nome, setor,
 * cargo, situação (com desligar/religar) e remover.
 *
 * Dados:
 * - SETOR_A ("Comercial") e SETOR_B ("Financeiro") — dois setores, para o
 *   recorte por quem olha (`membrosVisiveis`) ter algo a recortar.
 * - CARGO_GERENTE (nível 3, `gerir_pessoas`) — o cargo do GERENTE DELEGADO
 *   nos testes de autoridade.
 * - CARGO_ASSISTENTE (nível 5) — o cargo de Bruno, para o `<select>` de
 *   cargo ter uma segunda opção além de "Sem cargo".
 * - Bruno (setor A) — a pessoa administrada nos testes de conteúdo/trocar/
 *   desligar/remover.
 * - Carla (setor B) — nunca aparece para o delegado (recorte por setor);
 *   prova a régua "um gerente delegado não age sobre quem não vê" desde a
 *   grade, antes mesmo do painel entrar em cena.
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { medirAlvosTocaveis } from '../visual/helpers/piso';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-painel-pessoa';
const DONO_ID = 'dono-painel-pessoa';
const DELEGADO_ID = 'delegado-painel-pessoa';
const BRUNO_ID = 'bruno-pp';
const CARLA_ID = 'carla-pp';

const SETOR_A = { id: 'setor-a-pp', nome: 'Comercial', cor: null, icone: null };
const SETOR_B = { id: 'setor-b-pp', nome: 'Financeiro', cor: null, icone: null };

const CARGO_GERENTE = {
  id: 'cargo-gerente-pp',
  nome: 'Gerente',
  escopo: 'setor',
  permissoes: ['lancar', 'gerir_pessoas'],
  nivel: 3,
};
const CARGO_ASSISTENTE = {
  id: 'cargo-assistente-pp',
  nome: 'Assistente',
  escopo: 'proprios',
  permissoes: ['lancar'],
  nivel: 5,
};

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Rede de contenção primeiro (LIFO: rota específica registrada depois
  // vence) — mesmo padrão de `painel-cargo.spec.ts`.
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarRest(page, 'cargos', [CARGO_GERENTE, CARGO_ASSISTENTE]);
  await interceptarRest(page, 'setores', [SETOR_A, SETOR_B]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Painel Pessoa', pessoal: false }]);
});

async function comoDono(page: Page) {
  await injetarSessaoFake(page, DONO_ID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: DONO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: BRUNO_ID, papel: 'membro', cargo_id: CARGO_ASSISTENTE.id, setor_id: SETOR_A.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: DONO_ID, nome: 'Dono Teste', avatar_url: null, papel: 'dono' },
    { usuario_id: BRUNO_ID, nome: 'Bruno', avatar_url: null, papel: 'membro' },
  ]);
}

/** Sessão de um GERENTE DELEGADO: cargo Gerente (nível 3, `gerir_pessoas`),
 *  vinculado ao SETOR_A. `RotaHierarquia` deixa passar porque `gerir_pessoas`
 *  está entre os verbos do cargo. Bruno (SETOR_A) é colega visível; Carla
 *  (SETOR_B) nunca aparece para este delegado. */
async function comoDelegado(page: Page) {
  await injetarSessaoFake(page, DELEGADO_ID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: DELEGADO_ID, papel: 'membro', cargo_id: CARGO_GERENTE.id, setor_id: SETOR_A.id, ativo: true },
    { usuario_id: BRUNO_ID, papel: 'membro', cargo_id: null, setor_id: SETOR_A.id, ativo: true },
    { usuario_id: CARLA_ID, papel: 'membro', cargo_id: null, setor_id: SETOR_B.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: DELEGADO_ID, nome: 'Delegado Teste', avatar_url: null, papel: 'membro' },
    { usuario_id: BRUNO_ID, nome: 'Bruno', avatar_url: null, papel: 'membro' },
    { usuario_id: CARLA_ID, nome: 'Carla', avatar_url: null, papel: 'membro' },
  ]);
}

async function abrirGrade(page: Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
}

async function abrirPainelDaPessoa(page: Page, nome: string) {
  await abrirGrade(page);
  await page.getByRole('button', { name: new RegExp(`^${nome} —`) }).click();
  return page.getByRole('dialog', { name: 'Pessoa' });
}

// ── Conteúdo ─────────────────────────────────────────────────────────────

test('abrir o cartao da pessoa abre o painel da pessoa certa', async ({ page }) => {
  await comoDono(page);
  const painel = await abrirPainelDaPessoa(page, 'Bruno');
  await expect(painel).toBeVisible();
  await expect(painel.getByText('Bruno', { exact: true })).toBeVisible();
  await expect(painel.getByRole('combobox', { name: 'Trocar setor de Bruno' })).toHaveValue(SETOR_A.id);
  await expect(painel.getByRole('combobox', { name: 'Trocar cargo de Bruno' })).toHaveValue(CARGO_ASSISTENTE.id);
  await expect(painel.getByText('Ativa')).toBeVisible();
});

// ── Trocar cargo grava (Step 5 do brief) ────────────────────────────────────

/**
 * ── GUARDA 2, versão desta tela — o campo que NÃO mudou não é corrompido ───
 * `definir_cargo_do_membro` pede `p_cargo` E `p_setor` SEMPRE (não é um
 * UPDATE parcial) — ver o docblock de `PainelDePessoa.tsx` sobre por que a
 * guarda do molde (omitir o campo que não mudou) não se aplica aqui do jeito
 * que se aplicava ao ícone do Setor. O que TEM de valer, e que este teste
 * prova por mutação, é o espelho certo: o campo que NÃO foi tocado (setor)
 * viaja com o valor ATUAL do vínculo, nunca `null`/um sentinela.
 *
 * Prova de mutação rodada e revertida — ver o relatório desta tarefa para os
 * dois comandos e as duas saídas (trocar `vinculo?.setor_id ?? null` por
 * `null` fixo no `onChange` do `<select>` de cargo, em `PainelDePessoa.tsx`).
 */
test('trocar cargo grava por definir_cargo_do_membro e preserva o setor atual', async ({ page }) => {
  await comoDono(page);
  let corpoRecebido: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro*', async (rota) => {
    corpoRecebido = rota.request().postDataJSON();
    await rota.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  const painel = await abrirPainelDaPessoa(page, 'Bruno');
  const resposta = page.waitForResponse((r) => r.url().includes('definir_cargo_do_membro'));
  await painel.getByRole('combobox', { name: 'Trocar cargo de Bruno' }).selectOption(CARGO_GERENTE.id);
  await resposta;

  expect(corpoRecebido, 'a RPC definir_cargo_do_membro foi chamada').not.toBeNull();
  const corpo = corpoRecebido as unknown as Record<string, unknown>;
  expect(corpo.p_usuario).toBe(BRUNO_ID);
  expect(corpo.p_cargo).toBe(CARGO_GERENTE.id);
  expect(corpo.p_setor, 'o setor atual (SETOR_A) nao deveria ter sido omitido/zerado').toBe(SETOR_A.id);
});

test('trocar setor grava por definir_cargo_do_membro e preserva o cargo atual', async ({ page }) => {
  await comoDono(page);
  let corpoRecebido: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro*', async (rota) => {
    corpoRecebido = rota.request().postDataJSON();
    await rota.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  const painel = await abrirPainelDaPessoa(page, 'Bruno');
  const resposta = page.waitForResponse((r) => r.url().includes('definir_cargo_do_membro'));
  await painel.getByRole('combobox', { name: 'Trocar setor de Bruno' }).selectOption(SETOR_B.id);
  await resposta;

  expect(corpoRecebido, 'a RPC definir_cargo_do_membro foi chamada').not.toBeNull();
  const corpo = corpoRecebido as unknown as Record<string, unknown>;
  expect(corpo.p_setor).toBe(SETOR_B.id);
  expect(corpo.p_cargo, 'o cargo atual (Assistente) nao deveria ter sido omitido/zerado').toBe(CARGO_ASSISTENTE.id);
});

// ── Desligar reflete na grade (Step 5 do brief) ─────────────────────────────

test('desligar reflete no painel e na grade', async ({ page }) => {
  await comoDono(page);
  let ativoAtual = true;
  // Rota do vínculo, registrada DEPOIS de `comoDono` (LIFO) -- devolve o
  // estado corrente de `ativoAtual`, atualizado pela RPC abaixo.
  await page.route('**/rest/v1/espaco_membros*', (rota) => {
    if (rota.request().method() !== 'GET') return rota.fallback();
    return rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { usuario_id: DONO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
        { usuario_id: BRUNO_ID, papel: 'membro', cargo_id: CARGO_ASSISTENTE.id, setor_id: SETOR_A.id, ativo: ativoAtual },
      ]),
    });
  });
  await page.route('**/rest/v1/rpc/definir_ativo_do_membro*', async (rota) => {
    ativoAtual = false;
    await rota.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  const painel = await abrirPainelDaPessoa(page, 'Bruno');
  await painel.getByRole('button', { name: 'Desligar Bruno' }).click();

  await expect(painel.getByText('Desligada')).toBeVisible();
  await expect(painel.getByRole('button', { name: 'Religar Bruno' })).toBeVisible();

  await painel.getByRole('button', { name: 'Fechar' }).click();
  await expect(page.getByRole('button', { name: /^Bruno —.*desligada/ })).toBeVisible();
});

// ── Remover ──────────────────────────────────────────────────────────────

test('remover fecha o painel e a pessoa some da grade', async ({ page }) => {
  await comoDono(page);
  let removida = false;
  await page.route('**/rest/v1/rpc/remover_membro_do_espaco*', async (rota) => {
    removida = true;
    await rota.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page.route('**/rest/v1/espaco_membros*', (rota) => {
    if (rota.request().method() !== 'GET') return rota.fallback();
    const dados = removida
      ? [{ usuario_id: DONO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true }]
      : [
          { usuario_id: DONO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
          { usuario_id: BRUNO_ID, papel: 'membro', cargo_id: CARGO_ASSISTENTE.id, setor_id: SETOR_A.id, ativo: true },
        ];
    return rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(dados) });
  });
  await page.route('**/rest/v1/rpc/membros_do_espaco*', (rota) => {
    const dados = removida
      ? [{ usuario_id: DONO_ID, nome: 'Dono Teste', avatar_url: null, papel: 'dono' }]
      : [
          { usuario_id: DONO_ID, nome: 'Dono Teste', avatar_url: null, papel: 'dono' },
          { usuario_id: BRUNO_ID, nome: 'Bruno', avatar_url: null, papel: 'membro' },
        ];
    return rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(dados) });
  });

  const painel = await abrirPainelDaPessoa(page, 'Bruno');
  await painel.getByRole('button', { name: 'Remover da empresa' }).click();
  await page.getByRole('dialog', { name: /Remover/ }).getByRole('button', { name: 'Remover' }).click();

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Bruno —/ })).toHaveCount(0);
});

// ── O RECORTE E A AUTORIDADE — a prova de mutação vive aqui ─────────────────

test('delegado nao ve gente de outro setor na grade', async ({ page }) => {
  await comoDelegado(page);
  await abrirGrade(page);
  await expect(page.getByRole('button', { name: /^Bruno —/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Carla —/ })).toHaveCount(0);
});

test('um gerente delegado abre o PROPRIO cargo -- na verdade a propria linha -- e nao administra nada', async ({
  page,
}) => {
  await comoDelegado(page);
  const painel = await abrirPainelDaPessoa(page, 'Delegado Teste');
  await expect(painel.getByText('Delegado Teste', { exact: true })).toBeVisible();
  // `podeAdministrar` exige `membro.usuario_id !== meuUsuarioId` -- ninguem
  // administra a propria linha, nem um gerente delegado.
  await expect(painel.getByRole('combobox', { name: /Trocar/ })).toHaveCount(0);
  await expect(painel.getByRole('button', { name: /Desligar|Religar/ })).toHaveCount(0);
  await expect(painel.getByRole('button', { name: 'Remover da empresa' })).toHaveCount(0);
});

/**
 * ── A PROVA DE MUTAÇÃO DO RECORTE (Step 5 do brief, "recorte de autoridade")
 * `useMatrizDaHierarquia` já filtra por `membrosVisiveis` antes de desenhar
 * um cartão -- na prática um delegado nunca CLICA num colega fora do próprio
 * setor (teste acima). Este teste força o outro caminho: Bruno está visível
 * quando o painel abre (o delegado administra normalmente), e MUDA de setor
 * DEPOIS -- o mesmo formato de race que um segundo admin reatribuindo a
 * pessoa enquanto este painel está aberto. `Desligar` é só o GATILHO da
 * releitura (`useDefinirAtivoDoMembro` invalida `espaco_membros`/
 * `membros_do_espaco`); a rede já está reroteada para devolver Bruno no
 * SETOR_B antes do clique.
 *
 * Prova de mutação rodada e revertida — ver o relatório desta tarefa para os
 * dois comandos e as duas saídas (trocar `visiveis.find(...)` por
 * `todosMembros.find(...)` em `PainelDePessoa.tsx`, ignorando o recorte).
 */
test('gerente delegado deixa de administrar quem sai do setor dele durante a sessao', async ({ page }) => {
  await comoDelegado(page);
  const painel = await abrirPainelDaPessoa(page, 'Bruno');
  await expect(painel.getByRole('combobox', { name: 'Trocar cargo de Bruno' })).toBeVisible();
  await expect(painel.getByRole('button', { name: 'Desligar Bruno' })).toBeVisible();

  // Bruno é reatribuído ao SETOR_B por outra pessoa -- reroteia a leitura de
  // `espaco_membros` (LIFO: esta rota, registrada depois, vence a de
  // `comoDelegado`).
  await page.route('**/rest/v1/espaco_membros*', (rota) => {
    if (rota.request().method() !== 'GET') return rota.fallback();
    return rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { usuario_id: DELEGADO_ID, papel: 'membro', cargo_id: CARGO_GERENTE.id, setor_id: SETOR_A.id, ativo: true },
        { usuario_id: BRUNO_ID, papel: 'membro', cargo_id: null, setor_id: SETOR_B.id, ativo: true },
      ]),
    });
  });
  await page.route('**/rest/v1/rpc/definir_ativo_do_membro*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  );

  await painel.getByRole('button', { name: 'Desligar Bruno' }).click();

  await expect(painel.getByText('Pessoa não encontrada.')).toBeVisible();
  await expect(painel.getByRole('combobox', { name: 'Trocar cargo de Bruno' })).toHaveCount(0);
  await expect(painel.getByRole('button', { name: /Bruno/ })).toHaveCount(0);
});

// ── Piso de 44px (constraint global) ────────────────────────────────────────

test('os alvos tocaveis novos do painel passam do piso de 44px', async ({ page }) => {
  await comoDono(page);
  await abrirPainelDaPessoa(page, 'Bruno');

  const alvos = await medirAlvosTocaveis(page, '[role="dialog"][aria-modal="true"]');
  const nomeados = ['Desligar Bruno', 'Remover da empresa', 'Trocar setor de Bruno', 'Trocar cargo de Bruno'];
  for (const nome of nomeados) {
    const alvo = alvos.find((a) => a.nome === nome);
    expect(alvo, `alvo "${nome}" não foi medido`).toBeTruthy();
    expect(alvo?.temCaixa, `"${nome}" sem caixa tocável`).toBe(true);
    expect(alvo?.alturaTocavel ?? 0, `"${nome}": altura`).toBeGreaterThanOrEqual(44);
  }
});
