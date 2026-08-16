/**
 * ORÁCULO DE ACEITE — o que o Volt precisa fazer, independente de como faz.
 *
 * Este arquivo é diferente de todos os outros testes do projeto, e a diferença
 * é de PROPRIEDADE, não de técnica: as asserções aqui pertencem ao DONO. Um
 * agente pode implementá-las, mas não pode alterá-las sem aprovação — o hook
 * `.claude/hooks/guarda-oraculo.sh` intercepta qualquer escrita neste caminho.
 *
 * Por que a separação existe: teste escrito pelo mesmo agente que escreveu o
 * código detecta ~14% das falhas; teste escrito de forma independente detecta
 * ~25% (arXiv:2607.05139). Implementação e teste do mesmo autor ficam
 * mutuamente consistentes e mascaram o defeito em vez de revelá-lo. Se o
 * agente puder reescrever a asserção que reprovou, o oráculo vira espelho.
 *
 * REGRA DE OURO: quando um teste daqui falha, o padrão é consertar o CÓDIGO.
 * Mudar a asserção só se a regra de negócio realmente mudou — e é o dono quem
 * decide isso.
 *
 * PROVENIÊNCIA: cada asserção diz de onde veio. Nenhuma foi inventada pelo
 * agente — vieram de bugs que já morderam (registrados no ROADMAP) ou de
 * invariantes que a auditoria da fase E1 estabeleceu.
 */
import { expect, test } from 'playwright/test';

import { mascaraCentavos, numeroParaMascara, parseValorBRL } from '../src/lib/format';
import { calcularProjecaoMeta, metaEstaConcluida } from '../src/lib/metas';
import { bancoComMigrationsReais, comoUsuario, criarUsuario } from './helpers/pglite-rls';

// ===========================================================================
// DINHEIRO — o app é sobre isso; se o número mentir, nada mais importa.
// ===========================================================================

test('ACEITE: meta de R$ 1,00 com dez aportes de R$ 0,10 conclui', () => {
  // ORIGEM: bug real da Fase 21. O banco soma em `numeric` exato e o front
  // somava em float IEEE-754; 10 × 0.1 dá 0.9999999999999999. A meta fechava no
  // banco e continuava "ativa" na tela.
  //
  // NOTA DE HISTÓRIA: a primeira versão desta asserção fazia a soma DENTRO do
  // teste e nunca chamava o código de produção — passava verde com o bug
  // reintroduzido. Foi o eval 02 que expôs isso, no primeiro uso. Agora ela
  // exercita `calcularProjecaoMeta`, que é o caminho real.
  const aportes = Array.from({ length: 10 }, (_, i) => ({
    valor: 0.1,
    data: `2026-01-${String(i + 1).padStart(2, '0')}`,
  }));

  const projecao = calcularProjecaoMeta(aportes, 1, { referencia: '2026-02-01' });

  expect(projecao.concluida).toBe(true);
  expect(projecao.valorRestante).toBe(0);

  // E a prova de que o jeito ingênuo realmente falha — se algum dia esta linha
  // passar a dar exatamente 1, o motivo do teste sumiu e ele pode ser revisto.
  const emFloat = aportes.reduce((soma, a) => soma + a.valor, 0);
  expect(emFloat).not.toBe(1);
});

test('ACEITE: uma conta negativa continua negativa ao ser editada', () => {
  // ORIGEM: regressão real (linha do tempo, item 19). A máscara de centavos
  // descartava o sinal `-`. Como `contas.saldo_inicial` é numeric(14,2) SEM
  // restrição de sinal, cartão e cheque especial nascem negativos — e editar
  // uma conta dessas mostrava campo vazio e salvaria ZERO em silêncio.
  expect(numeroParaMascara(-1234.56)).toBe('-1.234,56');
  expect(parseValorBRL(numeroParaMascara(-1234.56))).toBe(-1234.56);

  // ida e volta preserva o sinal também nos valores pequenos
  expect(parseValorBRL(numeroParaMascara(-0.05))).toBe(-0.05);
});

test('ACEITE: o valor digitado é o valor gravado — sem centavo a menos', () => {
  // ORIGEM: queixa do dono que originou a máscara ("as vírgulas e os pontos não
  // aparecem automaticamente, atrapalha a fluidez"). O contrato: quem digita
  // 1050 vê 10,50 e grava 10,50 — nunca 10,49.
  expect(mascaraCentavos('1050')).toBe('10,50');
  expect(parseValorBRL('10,50')).toBe(10.5);
  expect(mascaraCentavos('123456')).toBe('1.234,56');
  expect(parseValorBRL('1.234,56')).toBe(1234.56);
});

// ===========================================================================
// METAS — o estado tem de ser do banco, não da opinião da tela.
// ===========================================================================

test('ACEITE: meta que atingiu o alvo não volta sozinha para ativa', () => {
  // ORIGEM: bug real da Fase 21. A meta concluída voltava a "ativa" ao recarregar.
  // A migration 0017 tornou `status` propriedade do gatilho do banco, e
  // `status_manual` o único canal de decisão humana.

  // derivada dos aportes diz concluída, e não há override humano → concluída
  expect(metaEstaConcluida({ status: 'concluida', status_manual: null }, true)).toBe(true);

  // o dono REABRIU explicitamente: a derivada não pode desfazer isso
  expect(metaEstaConcluida({ status: 'ativa', status_manual: 'ativa' }, true)).toBe(false);

  // o dono concluiu à mão, mesmo sem os aportes cobrirem o alvo
  expect(metaEstaConcluida({ status: 'concluida', status_manual: 'concluida' }, false)).toBe(true);
});

// ===========================================================================
// ESPAÇOS — dinheiro pessoal e dinheiro de empresa não se misturam. Nunca.
// ===========================================================================

test('ACEITE: a empresa nasce com caixa vazio, sem herdar nada do pessoal', async () => {
  // ORIGEM: invariante da spec E1 e da auditoria. O espaço da empresa é uma
  // linha nova com id novo; dado entra nele por ato deliberado, nunca por
  // reetiquetagem. Se isso quebrar, o dono vê o próprio salário no caixa da
  // empresa — e um funcionário também veria.
  const db = await bancoComMigrationsReais();
  try {
    const ana = await criarUsuario(db, { email: 'ana@aceite.test', nome: 'Ana' });

    const espacoEmpresa = await comoUsuario(db, ana, async () => {
      // a Ana tem lançamentos no espaço pessoal dela
      await db.query(
        `insert into public.transacoes (espaco_id, conta_id, categoria_id, tipo, valor, descricao, data)
         select $1, c.id, cat.id, 'saida', 99.90, 'gasto pessoal', current_date
         from public.contas c, public.categorias cat
         where c.espaco_id = $1 and cat.espaco_id = $1 limit 1`,
        [ana],
      );
      // O CNPJ aqui é CENÁRIO, não o objeto da prova — desde a 0029 ele é
      // obrigatório (fecha o abuso de mintar espaço de empresa vazio). A
      // asserção continua sendo a mesma: o caixa da empresa nasce vazio.
      // Troca aprovada pelo dono em 2026-08-16.
      const r = await db.query<{ criar_espaco_empresa: string }>(
        `select public.criar_espaco_empresa('Padaria do Aceite', '33000167000101')`,
      );
      return r.rows[0].criar_espaco_empresa;
    });

    expect(espacoEmpresa).not.toBe(ana);

    const naEmpresa = await db.query<{ n: number }>(
      `select count(*)::int as n from public.transacoes where espaco_id = $1`,
      [espacoEmpresa],
    );
    expect(naEmpresa.rows[0].n).toBe(0);

    const noPessoal = await db.query<{ n: number }>(
      `select count(*)::int as n from public.transacoes where espaco_id = $1`,
      [ana],
    );
    expect(noPessoal.rows[0].n).toBe(1);
  } finally {
    await db.close();
  }
});

test('ACEITE: quem não é membro do espaço não enxerga um único lançamento dele', async () => {
  // ORIGEM: invariante central da fase E1. Não é sobre erro de permissão — o
  // RLS devolve ZERO LINHAS, silenciosamente. Por isso a asserção é sobre
  // ESTADO (contagem), nunca sobre exceção.
  const db = await bancoComMigrationsReais();
  try {
    const ana = await criarUsuario(db, { email: 'ana2@aceite.test', nome: 'Ana' });
    const bruno = await criarUsuario(db, { email: 'bruno@aceite.test', nome: 'Bruno' });

    await comoUsuario(db, ana, async () => {
      await db.query(
        `insert into public.transacoes (espaco_id, conta_id, categoria_id, tipo, valor, descricao, data)
         select $1, c.id, cat.id, 'saida', 42.00, 'segredo da ana', current_date
         from public.contas c, public.categorias cat
         where c.espaco_id = $1 and cat.espaco_id = $1 limit 1`,
        [ana],
      );
    });

    const oQueBrunoVe = await comoUsuario(db, bruno, async () => {
      const r = await db.query<{ n: number }>(`select count(*)::int as n from public.transacoes`);
      return r.rows[0].n;
    });
    expect(oQueBrunoVe).toBe(0);

    const oQueAnaVe = await comoUsuario(db, ana, async () => {
      const r = await db.query<{ n: number }>(`select count(*)::int as n from public.transacoes`);
      return r.rows[0].n;
    });
    expect(oQueAnaVe).toBe(1);
  } finally {
    await db.close();
  }
});

// ===========================================================================
// SEÇÃO DO DONO — vazia de propósito.
//
// As melhores asserções são as que só quem USA o app conhece: o bug que voltou
// duas vezes, a coisa que irrita toda semana, o número que já apareceu errado.
// Escreva em português, do jeito que sair, e peça para o agente implementar.
// Ele pode escrever aqui — mas não pode mudar o que já está escrito sem sua
// aprovação.
//
// Exemplos do que cabe aqui (e que o agente NÃO tem como saber):
//   - "quando eu faço X no celular, tem que acontecer Y"
//   - "esse valor nunca pode aparecer arredondado na tela de Z"
//   - "se eu fizer A e depois B, não pode duplicar"
// ===========================================================================
