import { readFileSync } from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario } from './helpers/pglite-rls';
import { baixarDireto, semearTitulo } from './helpers/financeiro-fabricas';
import {
  CAMPOS_POSICAO_DE_CAIXA,
  CAMPOS_PROJECAO_DE_CAIXA,
  CAMPOS_TITULOS_POR_FAIXA,
  CHAVES_FECHAMENTO_DE_CONCILIACAO,
  CHAVES_RESULTADO_DE_BAIXA,
  CHAVES_RESULTADO_DE_ESTORNO,
  CHAVES_TRANSFERENCIA,
  COLUNAS_BAIXA,
  COLUNAS_MOVIMENTO_DIRETO,
  COLUNAS_TITULO_DA_BAIXA,
  COLUNAS_CONCILIACAO,
  COLUNAS_FATURA_DE_CARTAO,
  COLUNAS_FORNECEDOR,
  COLUNAS_TITULO_EM_ABERTO,
  exigirId,
  mapearDataDoCiclo,
  mapearBaixa,
  mapearConciliacao,
  mapearContaNaPosicao,
  mapearFaixaDeTitulos,
  mapearFaturaDeCartao,
  mapearFechamentoDeConciliacao,
  mapearResultadoDeBaixa,
  mapearSemanaDeCaixa,
  mapearTituloEmAberto,
  mapearTransferencia,
} from '../src/lib/services/financeiroLinhas';
import type {
  LinhaPosicaoDeCaixa,
  LinhaProjecaoDeCaixa,
  LinhaTitulosPorFaixa,
} from '../src/lib/services/financeiroLinhas';
import { RETORNO_VAZIO } from '../src/lib/services/titulosErros';
import type { LinhaBaixa, LinhaTituloEmAberto } from '../src/types';

/**
 * PARIDADE DOS SERVICOS DA FASE CONTAS COM O BANCO REAL (T15, R2 e R3).
 *
 * 🔴 Uma chave `p_xxx` errada numa chamada `supabase.rpc(...)` vira 404/PGRST202
 * em PRODUCAO e passa em toda suite de rede mockada (o mock responde a
 * qualquer corpo). Uma coluna errada num `select` vira 400/PGRST204, pelo
 * mesmo caminho. Este arquivo compara o que os servicos MANDAM e LEEM com o
 * que as funcoes e tabelas REAIS tem -- o PGlite com TODAS as migrations do
 * disco, lido em `pg_proc` e `information_schema`, nunca uma lista digitada.
 *
 * O que vem do servico: as chaves passadas a cada `supabase.rpc` sao
 * extraidas da FONTE (os servicos importam `../supabase` e nao rodam no Node);
 * as colunas lidas vem das constantes EXPORTADAS de `financeiroLinhas.ts`, que
 * e o que os servicos de fato usam (o `tsc` amarra os mapeadores a elas).
 *
 * E a CONVERSAO numeric -> number e provada de verdade: primeiro com a string
 * que o PostgREST entrega, depois com a linha que o banco REAL devolve.
 *
 * ⚠️ PONTOS CEGOS DO EXTRATOR DE CHAVES (M4/M5 da revisao -- documentados, nao
 * cobertos). O extrator le a FONTE com regex e contagem de chaves; ele NAO ve:
 * - SPREAD no objeto de argumentos (`{ ...args, p_x }`): as chaves espalhadas
 *   nao aparecem, e uma chave errada dentro de `args` passa;
 * - CHAVE ABREVIADA (`{ p_conta }` em vez de `{ p_conta: p_conta }`): o regex
 *   exige `nome:` e a chave some da lista -- a obrigatoria "faltaria" (falso
 *   vermelho) ou a opcional errada passaria;
 * - OBJETO MONTADO FORA DA CHAMADA (`const args = {...}; supabase.rpc('x',
 *   args)`): o extrator nao acha `{` depois da virgula na propria chamada e
 *   le o primeiro `{` seguinte do arquivo -- resultado sem sentido;
 * - PRIVILEGIO DE COLUNA: o teste de `select` confere que a coluna EXISTE em
 *   `information_schema.columns`, nao que `authenticated` tem `select` nela
 *   (grant por coluna). Uma coluna existente e negada vira 42501 so em runtime.
 * Enquanto os servicos desta fase escreverem o objeto literal, inline, com
 * `chave: valor`, o extrator vale; o teste "o extrator acha EXATAMENTE" e a
 * ancora que denuncia quando a forma mudar (contagem e lista de `baixar_titulo`).
 */
const SERVICOS = [
  'titulos', 'conciliacao', 'financeiro', 'transferencias', 'faturasDeCartao',
  //  T21 rodada 2: o saldo anterior/final do extrato chama `saldo_efetivado_da_conta`.
  'extrato',
  //  T22: o ciclo do cartao (bloco 6) pergunta a `ciclo_do_cartao`, ruling R1.
  'cartao',
] as const;
const FONTES = Object.fromEntries(
  SERVICOS.map((s) => [s, readFileSync(new URL(`../src/lib/services/${s}.ts`, import.meta.url), 'utf8')]),
) as Record<(typeof SERVICOS)[number], string>;

/** As RPCs que a Onda C chama -- a lista que o extrator tem de achar, nem mais nem menos. */
const RPCS_ESPERADAS = [
  'abrir_conciliacao', 'baixar_titulo', 'ciclo_do_cartao', 'estornar_baixa', 'fechar_conciliacao',
  'gerar_fatura_de_cartao', 'pagar_fatura_de_cartao', 'posicao_de_caixa',
  'projecao_de_caixa', 'saldo_efetivado_da_conta', 'titulos_por_faixa', 'transferir_entre_contas',
];

interface ChamadaRpc { servico: string; nome: string; chaves: string[] }

/**
 * Cada `supabase.rpc('<nome>', { ... })` da fonte, com as chaves do objeto de
 * argumentos. O objeto e recortado por contagem de chaves `{}` e os
 * comentarios `//` saem antes -- um comentario que cite `p_xxx:` nao e chave.
 */
function chamadasRpc(servico: string, fonte: string): ChamadaRpc[] {
  const chamadas: ChamadaRpc[] = [];
  const re = /supabase\.rpc\(\s*'(\w+)'\s*(,|\))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(fonte)) !== null) {
    const nome = m[1];
    if (m[2] === ')') {
      chamadas.push({ servico, nome, chaves: [] });
      continue;
    }
    const abre = fonte.indexOf('{', re.lastIndex);
    let prof = 0;
    let fim = abre;
    for (; fim < fonte.length; fim += 1) {
      if (fonte[fim] === '{') prof += 1;
      if (fonte[fim] === '}') prof -= 1;
      if (prof === 0) break;
    }
    const objeto = fonte.slice(abre, fim + 1).replace(/\/\/.*$/gm, '');
    const chaves = [...objeto.matchAll(/[{,]\s*(\w+)\s*:/g)].map((c) => c[1]);
    chamadas.push({ servico, nome, chaves });
  }
  return chamadas;
}

const CHAMADAS = SERVICOS.flatMap((s) => chamadasRpc(s, FONTES[s]));

/**
 * Os argumentos de cada `jsonb_build_object(...)` do corpo de uma funcao,
 * recortados do parentese de abertura ao de fechamento (contagem de
 * parenteses), depois de tirar os comentarios `--` linha a linha.
 */
function trechosJsonb(corpo: string): string[] {
  const semComentario = corpo.split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');
  const trechos: string[] = [];
  const marca = 'jsonb_build_object(';
  let i = semComentario.indexOf(marca);
  while (i !== -1) {
    const abre = i + marca.length - 1;
    let prof = 0;
    let fim = abre;
    for (; fim < semComentario.length; fim += 1) {
      if (semComentario[fim] === '(') prof += 1;
      if (semComentario[fim] === ')') prof -= 1;
      if (prof === 0) break;
    }
    trechos.push(semComentario.slice(abre + 1, fim));
    i = semComentario.indexOf(marca, fim);
  }
  return trechos;
}

interface AssinaturaReal {
  nome: string;
  entradas: string[];
  obrigatorias: string[];
  saidas: string[];
  retorno: string;
  conjunto: boolean;
  corpo: string;
}

async function assinaturas(db: PGlite, nomes: string[]): Promise<Map<string, AssinaturaReal[]>> {
  const { rows } = await db.query<{
    proname: string; nomes: string[] | null; modos: string[] | null;
    pronargs: number; pronargdefaults: number; retorno: string; proretset: boolean; prosrc: string;
  }>(
    `select p.proname, p.proargnames::text[] as nomes, p.proargmodes::text[] as modos,
            p.pronargs::int as pronargs, p.pronargdefaults::int as pronargdefaults,
            p.prorettype::regtype::text as retorno, p.proretset, p.prosrc
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = any($1::text[])`,
    [nomes],
  );
  const mapa = new Map<string, AssinaturaReal[]>();
  for (const r of rows) {
    const todos = r.nomes ?? [];
    const modos = r.modos ?? todos.map(() => 'i');
    const entradas = todos.filter((_, i) => ['i', 'b', 'v'].includes(modos[i]));
    const saidas = todos.filter((_, i) => ['o', 'b', 't'].includes(modos[i]));
    const lista = mapa.get(r.proname) ?? [];
    lista.push({
      nome: r.proname,
      entradas,
      obrigatorias: entradas.slice(0, r.pronargs - r.pronargdefaults),
      saidas,
      retorno: r.retorno,
      conjunto: r.proretset,
      corpo: r.prosrc,
    });
    mapa.set(r.proname, lista);
  }
  return mapa;
}

test.describe.configure({ mode: 'serial', timeout: 240_000 });

let db: PGlite;
let reais: Map<string, AssinaturaReal[]>;

test.beforeAll(async () => {
  db = await bancoComMigrationsReais();
  reais = await assinaturas(db, RPCS_ESPERADAS);
});

test.afterAll(async () => {
  await db?.close();
});

test('o extrator acha EXATAMENTE as RPCs da Onda C na fonte dos servicos', () => {
  // ANCORA POSITIVA: sem isto, um extrator quebrado (zero chamadas) passaria
  // em todos os testes de paridade abaixo por vacuidade.
  const nomes = [...new Set(CHAMADAS.map((c) => c.nome))].sort();
  expect(nomes).toEqual(RPCS_ESPERADAS);
  const total = SERVICOS.reduce((n, s) => n + (FONTES[s].match(/supabase\.rpc\(/g)?.length ?? 0), 0);
  expect(CHAMADAS.length).toBe(total);
  // E a extracao pega chave de verdade (baixar_titulo manda nove).
  const baixar = CHAMADAS.find((c) => c.nome === 'baixar_titulo');
  expect(baixar?.chaves).toEqual([
    'p_transacao', 'p_valor', 'p_data', 'p_conta', 'p_juros', 'p_multa', 'p_desconto', 'p_origem', 'p_fitid',
  ]);
});

test('R3: toda chave passada existe como parametro de ENTRADA, e toda obrigatoria e passada', () => {
  for (const c of CHAMADAS) {
    const candidatas = reais.get(c.nome) ?? [];
    // UMA funcao com este nome no banco: sobrecarga faria o PostgREST escolher
    // pela lista de chaves, e o teste abaixo compararia com a errada.
    expect(candidatas.length, `public.${c.nome} existe e e unica`).toBe(1);
    const real = candidatas[0];
    expect(real.entradas.length, `${c.nome} tem parametros`).toBeGreaterThan(0);
    for (const chave of c.chaves) {
      expect(real.entradas, `${c.servico}: ${c.nome} recebe ${chave}`).toContain(chave);
    }
    for (const obrigatoria of real.obrigatorias) {
      expect(c.chaves, `${c.servico}: ${c.nome} manda a obrigatoria ${obrigatoria}`).toContain(obrigatoria);
    }
  }
});

test('R3: as agregacoes `returns table` devolvem as colunas que o servico le', () => {
  const lidas: Record<string, readonly string[]> = {
    posicao_de_caixa: CAMPOS_POSICAO_DE_CAIXA,
    titulos_por_faixa: CAMPOS_TITULOS_POR_FAIXA,
    projecao_de_caixa: CAMPOS_PROJECAO_DE_CAIXA,
  };
  for (const [nome, campos] of Object.entries(lidas)) {
    const [real] = reais.get(nome) ?? [];
    expect(real, `public.${nome} existe`).toBeDefined();
    expect(real.conjunto, `${nome} e setof`).toBe(true);
    expect(real.saidas.length, `${nome} tem colunas de saida`).toBeGreaterThan(0);
    for (const campo of campos) {
      expect(real.saidas, `${nome} devolve ${campo}`).toContain(campo);
    }
  }
});

test('R3: os retornos jsonb tem as chaves que os mapeadores leem, no CORPO real da funcao', () => {
  const casos: Array<[string, string, readonly string[]]> = [
    ['baixar_titulo', 'baixar_titulo', CHAVES_RESULTADO_DE_BAIXA],
    ['estornar_baixa', 'estornar_baixa', CHAVES_RESULTADO_DE_ESTORNO],
    ['fechar_conciliacao', 'fechar_conciliacao', CHAVES_FECHAMENTO_DE_CONCILIACAO],
    ['transferir_entre_contas', 'transferir_entre_contas', CHAVES_TRANSFERENCIA],
    //  `pagar_fatura_de_cartao` devolve o jsonb da transferencia intacto.
    ['pagar_fatura_de_cartao', 'transferir_entre_contas', CHAVES_TRANSFERENCIA],
  ];
  for (const [funcao, dono, chaves] of casos) {
    const [real] = reais.get(funcao) ?? [];
    expect(real.retorno, `${funcao} devolve jsonb`).toBe('jsonb');
    const [corpo] = reais.get(dono) ?? [];
    //  M3: a chave e procurada DENTRO dos `jsonb_build_object(...)`, em
    // posicao de chave (`'x',`), no corpo sem comentarios -- nao no `prosrc`
    // inteiro, onde `'baixar_titulo'` (o verbo) ou um comentario citando a
    // chave passariam por retorno.
    const trechos = trechosJsonb(corpo.corpo);
    expect(trechos.length, `${dono} monta jsonb`).toBeGreaterThan(0);
    for (const chave of chaves) {
      const posicaoDeChave = new RegExp(`'${chave}'\\s*,`);
      expect(
        trechos.some((t) => posicaoDeChave.test(t)),
        `${dono} monta a chave ${chave} dentro do jsonb_build_object`,
      ).toBe(true);
    }
  }
  const [pagar] = reais.get('pagar_fatura_de_cartao') ?? [];
  expect(pagar.corpo).toContain('public.transferir_entre_contas(');
  expect(pagar.corpo).toContain('return v_r;');
  // As duas escalares devolvem o id.
  //  T22: `ciclo_do_cartao` devolve `date`, que `mapearDataDoCiclo` confere.
  expect((reais.get('ciclo_do_cartao') ?? [])[0]?.retorno, 'ciclo_do_cartao devolve date').toBe('date');
  expect(mapearDataDoCiclo('2026-09-20')).toBe('2026-09-20');
  for (const nome of ['abrir_conciliacao', 'gerar_fatura_de_cartao']) {
    expect((reais.get(nome) ?? [])[0]?.retorno, `${nome} devolve uuid`).toBe('uuid');
  }
});

test('R3: toda coluna dos `select` diretos existe na tabela ou view real', async () => {
  const casos: Array<[string, string]> = [
    ['titulos_em_aberto', COLUNAS_TITULO_EM_ABERTO],
    ['titulo_baixas', COLUNAS_BAIXA],
    ['conciliacoes', COLUNAS_CONCILIACAO],
    ['fornecedores', COLUNAS_FORNECEDOR],
    ['fatura_de_cartao', COLUNAS_FATURA_DE_CARTAO],
    //  T21 rodada 1: as duas pernas do extrato da conta.
    ['transacoes', COLUNAS_TITULO_DA_BAIXA],
    ['transacoes', COLUNAS_MOVIMENTO_DIRETO],
  ];
  for (const [relacao, colunas] of casos) {
    const { rows } = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns
        where table_schema = 'public' and table_name = $1`,
      [relacao],
    );
    const reaisDaRelacao = rows.map((r) => r.column_name);
    expect(reaisDaRelacao.length, `public.${relacao} existe`).toBeGreaterThan(0);
    const pedidas = colunas.split(',').map((c) => c.trim());
    expect(pedidas.length).toBeGreaterThan(3);
    for (const coluna of pedidas) {
      expect(reaisDaRelacao, `${relacao}.${coluna}`).toContain(coluna);
    }
  }
});

test('R3b (0069, item 72): COLUNAS_TITULO_EM_ABERTO e a view INTEIRA -- nenhuma a mais, nenhuma a menos, e `criado_por` entre elas', async () => {
  //  O R3 acima e de INCLUSAO (toda coluna pedida existe): uma coluna que a view
  //  ganha e o `select` esquece passa verde e chega `undefined` na tela, sem
  //  erro. Esta e SIMETRICA, contra a view que o PGlite montou com a 0069.
  const { rows } = await db.query<{ column_name: string }>(
    `select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'titulos_em_aberto'`,
  );
  const reais = rows.map((r) => r.column_name).sort();
  const pedidas = COLUNAS_TITULO_EM_ABERTO.split(',').map((c) => c.trim()).sort();
  // ANCORA POSITIVA: a coluna do item 72 esta na view real E no `select`.
  expect(reais).toContain('criado_por');
  expect(pedidas).toContain('criado_por');
  expect(pedidas).toEqual(reais);
});

test('R2: a conversao -- string do PostgREST vira number, e number continua number', () => {
  const linha: LinhaTituloEmAberto = {
    id: 't1', espaco_id: 'e1', setor_id: null, conta_id: 'c1', tipo: 'entrada',
    data: '2026-09-30', descricao: 'Mensalidade', valor: '1000.00', saldo: '700.00',
    efetivada: false, fornecedor_id: null, transferencia_id: null, criado_por: 'u1',
  };
  const titulo = mapearTituloEmAberto(linha);
  expect(titulo.valor).toBe(1000);
  //  0069, item 72: o autor atravessa o mapeador SEM virar nulo -- e ele que
  //  devolve a edicao da propria linha a quem so tem `editar_proprio`.
  expect(titulo.criado_por).toBe('u1');
  expect(mapearTituloEmAberto({ ...linha, criado_por: null }).criado_por).toBeNull();
  expect(titulo.saldo).toBe(700);
  // O defeito que a conversao existe para impedir: string + number concatena.
  expect(`${linha.saldo}` + 1).toBe('700.001');
  expect(titulo.saldo + 1).toBe(701);
  // Idempotente: o que ja chega number (jsonb) nao muda.
  expect(mapearTituloEmAberto({ ...linha, valor: 1000, saldo: 700 }).saldo).toBe(700);

  const baixa: LinhaBaixa = {
    id: 'b1', espaco_id: 'e1', transacao_id: 't1', data_baixa: '2026-09-20',
    valor_principal: '300.00', juros: '5.50', multa: '0.00', desconto: '10.00',
    conta_id: 'c1', origem: 'manual', fitid: null, criado_por: null, criado_em: '',
  };
  expect(mapearBaixa(baixa)).toMatchObject({ valor_principal: 300, juros: 5.5, multa: 0, desconto: 10 });

  expect(mapearConciliacao({
    id: 'k', espaco_id: 'e', conta_id: 'c', data_referencia: '2026-09-15',
    saldo_do_banco: '9000.00', saldo_do_sistema: '9200.00', fechada_em: null, fechada_por: null, criado_em: '',
  })).toMatchObject({ saldo_do_banco: 9000, saldo_do_sistema: 9200 });

  expect(mapearFaturaDeCartao({
    id: 'f', espaco_id: 'e', conta_id: 'cc', fechamento: '2026-09-20', vencimento: '2026-09-28',
    total: '1234.56', paga_em: null, transferencia_id: null, criado_em: '',
  }).total).toBe(1234.56);

  expect(mapearContaNaPosicao({
    conta_id: 'c', nome: 'Banco', tipo: 'banco', saldo_efetivado: '1000.00',
    saldo_projetado: '1700.00', entra_no_total: true,
  })).toEqual({
    contaId: 'c', nome: 'Banco', tipo: 'banco', saldoEfetivado: 1000, saldoProjetado: 1700, entraNoTotal: true,
  });
  expect(mapearFaixaDeTitulos({ faixa: 'a_vencer', quantidade: 2, total: '1000.00' }))
    .toEqual({ faixa: 'a_vencer', quantidade: 2, total: 1000 });
  expect(mapearSemanaDeCaixa({
    semana_inicio: '2026-09-14', entradas: '1000.00', saidas: '500.00', saldo_acumulado: '9700.00',
  })).toEqual({ semanaInicio: '2026-09-14', entradas: 1000, saidas: 500, saldoAcumulado: 9700 });

  expect(mapearResultadoDeBaixa({ baixa_id: 'b1', saldo_restante: '700.00', efetivada: false }))
    .toEqual({ baixa_id: 'b1', saldo_restante: 700, efetivada: false });
  // O estorno nao traz `baixa_id` -- e a chave nao aparece inventada.
  const estorno = mapearResultadoDeBaixa({ saldo_restante: 1000, efetivada: false }, 'estornar_baixa');
  expect(estorno.saldo_restante).toBe(1000);
  expect(estorno).not.toHaveProperty('baixa_id');
  expect(mapearFechamentoDeConciliacao({ diferenca: '-200.00', fechada_em: '2026-09-15T10:00:00Z' }))
    .toEqual({ diferenca: -200, fechadaEm: '2026-09-15T10:00:00Z' });
  expect(mapearTransferencia({ transferencia_id: 't', saida_id: 's', entrada_id: 'e' }))
    .toEqual({ transferenciaId: 't', saidaId: 's', entradaId: 'e' });
});

test('M2: retorno de RPC nulo ou incompleto LANCA erro claro -- nunca NaN, "null" ou "undefined"', () => {
  /** O erro que a chamada levantou, como dado. Lanca se ela PASSAR. */
  const erroDe = (fn: () => unknown): { code: string; message: string } => {
    try {
      fn();
    } catch (e) {
      return e as { code: string; message: string };
    }
    throw new Error('era para ter lancado');
  };

  // ANCORA POSITIVA: com o retorno certo, cada mapeador devolve o dominio.
  expect(mapearResultadoDeBaixa({ baixa_id: 'b', saldo_restante: 0, efetivada: true }).efetivada).toBe(true);
  expect(exigirId('11111111-1111-1111-1111-111111111111', 'abrir_conciliacao')).toMatch(/^1{8}-/);

  const casos: Array<[string, () => unknown]> = [
    ['baixar_titulo', () => mapearResultadoDeBaixa(null)],
    ['baixar_titulo', () => mapearResultadoDeBaixa({ saldo_restante: 0, efetivada: true })],
    ['estornar_baixa', () => mapearResultadoDeBaixa({ efetivada: false }, 'estornar_baixa')],
    ['fechar_conciliacao', () => mapearFechamentoDeConciliacao(null)],
    ['fechar_conciliacao', () => mapearFechamentoDeConciliacao({ diferenca: null, fechada_em: 'x' })],
    ['transferir_entre_contas', () => mapearTransferencia(null)],
    ['pagar_fatura_de_cartao', () => mapearTransferencia({ transferencia_id: 't' }, 'pagar_fatura_de_cartao')],
    ['abrir_conciliacao', () => exigirId(null, 'abrir_conciliacao')],
    ['gerar_fatura_de_cartao', () => exigirId(undefined, 'gerar_fatura_de_cartao')],
    ['ciclo_do_cartao', () => mapearDataDoCiclo(null)],
    ['ciclo_do_cartao', () => mapearDataDoCiclo('20/09/2026')],
  ];
  for (const [rpc, chamar] of casos) {
    const e = erroDe(chamar);
    expect(e.code, `${rpc}: codigo`).toBe(RETORNO_VAZIO);
    expect(e.message, `${rpc}: a mensagem nomeia a RPC`).toContain(rpc);
    expect(e.message).not.toMatch(/NaN|undefined|null/);
  }
});

test('R2: a linha que o banco REAL devolve pela view e pelas agregacoes vira numero certo', async () => {
  //  Titulo de 1.000 com baixa de 300: o saldo da view tem de ser 700.
  const c = await semearTitulo(db, 1000);
  await baixarDireto(db, c, { principal: 300 });

  const { cruaTitulo, cruaBaixa, posicao, faixas, semanas } = await comoUsuario(db, c.dono, async () => {
    const t = await db.query<LinhaTituloEmAberto>(
      `select ${COLUNAS_TITULO_EM_ABERTO} from public.titulos_em_aberto where id = $1`, [c.titulo],
    );
    const b = await db.query<LinhaBaixa>(
      `select ${COLUNAS_BAIXA} from public.titulo_baixas where transacao_id = $1`, [c.titulo],
    );
    const p = await db.query<LinhaPosicaoDeCaixa>('select * from public.posicao_de_caixa($1)', [c.espaco]);
    const f = await db.query<LinhaTitulosPorFaixa>(
      `select * from public.titulos_por_faixa($1, 'entrada')`, [c.espaco],
    );
    const s = await db.query<LinhaProjecaoDeCaixa>('select * from public.projecao_de_caixa($1, 13)', [c.espaco]);
    return { cruaTitulo: t.rows, cruaBaixa: b.rows, posicao: p.rows, faixas: f.rows, semanas: s.rows };
  });

  // MEDIDO: o banco entrega `numeric` como STRING (a mesma forma do PostgREST).
  expect(cruaTitulo).toHaveLength(1);
  expect(typeof cruaTitulo[0].saldo).toBe('string');
  const titulo = mapearTituloEmAberto(cruaTitulo[0]);
  expect(titulo.valor).toBe(1000);
  expect(titulo.saldo).toBe(700);

  expect(cruaBaixa).toHaveLength(1);
  expect(mapearBaixa(cruaBaixa[0]).valor_principal).toBe(300);

  //  As agregacoes: cada linha real, pelo mapeador, sai numero finito.
  expect(posicao.length).toBeGreaterThan(0);
  for (const l of posicao.map(mapearContaNaPosicao)) {
    expect(Number.isFinite(l.saldoEfetivado)).toBe(true);
    expect(Number.isFinite(l.saldoProjetado)).toBe(true);
  }
  const comTitulo = faixas.map(mapearFaixaDeTitulos).filter((f) => f.quantidade > 0);
  expect(comTitulo).toHaveLength(1);
  //  O balde soma o SALDO (700), nunca o face (1.000).
  expect(comTitulo[0].total).toBe(700);
  const projecao = semanas.map(mapearSemanaDeCaixa);
  expect(projecao).toHaveLength(13);
  for (const s of projecao) expect(Number.isFinite(s.saldoAcumulado)).toBe(true);
});

test('R4: `baixar_titulo` resolve a data nula com hoje_no_espaco -- a baixa nunca fica sem data', async () => {
  const [real] = reais.get('baixar_titulo') ?? [];
  //  🔴 ADAPTADO PELA 0069 (item 67 da lista do dono). O corpo lia
  // `coalesce(p_data, public.hoje_no_espaco(v_espaco))` numa linha so; a 0069
  // guarda esse "hoje" numa VARIAVEL, porque a guarda nova de data futura
  // compara contra ele -- e duas leituras separadas de uma funcao `stable`
  // podiam divergir na virada do dia, aceitando como "hoje" uma data que a
  // outra perna ja consideraria futura.
  //  O QUE SE PROVA NAO AFROUXOU: virou DUAS pernas onde havia uma -- a leitura
  // do `hoje_no_espaco` e o `coalesce` sobre ela --, mais a negativa de
  // `current_date` logo abaixo, que antes nao existia neste teste.
  expect(real.corpo).toMatch(/v_hoje\s*:=\s*public\.hoje_no_espaco\(v_espaco\)/);
  expect(real.corpo).toMatch(/coalesce\(p_data,\s*v_hoje\)/);

  //  E NUNCA `current_date` (o fuso da SESSAO). LINHA A LINHA e fora de
  // comentario: o corpo tem a palavra num comentario, dizendo para nao usa-la.
  const linhasDeCodigo = real.corpo.split('\n').filter((l) => !/^\s*--/.test(l));
  expect(linhasDeCodigo.some((l) => l.includes('public.hoje_no_espaco('))).toBe(true); // ancora
  expect(linhasDeCodigo.some((l) => l.includes('current_date'))).toBe(false);

  // E o `p_data` NAO tem default: o servico tem de manda-lo, mesmo nulo.
  expect(real.obrigatorias).toContain('p_data');

  //  Prova de comportamento: nulo vira uma data concreta, gravada.
  const c = await semearTitulo(db, 500);
  const r = await comoUsuario(db, c.dono, () =>
    db.query<{ r: string }>(`select public.baixar_titulo($1, 100::numeric, null, $2)::text as r`, [c.titulo, c.conta]),
  );
  const resultado = mapearResultadoDeBaixa(JSON.parse(r.rows[0].r));
  expect(resultado.saldo_restante).toBe(400);
  const { rows } = await db.query<{ d: string | null }>(
    'select data_baixa::text as d from public.titulo_baixas where id = $1', [resultado.baixa_id],
  );
  expect(rows[0].d).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});
