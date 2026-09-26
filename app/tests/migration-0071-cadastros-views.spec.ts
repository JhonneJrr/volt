import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, erroDe } from './helpers/pglite-rls';
import {
  contarComo,
  espacoComTresAtores,
  idsComo,
  membroCom,
  semearContrato,
  semearOportunidade,
  semearPedido,
} from './helpers/hierarquia-fabricas';

/**
 * BLOCO C da 0071 -- os cadastros atras do verbo do MODULO DONO, e as duas
 * views de escolha (D6 da spec de 22/09).
 *
 * Microprocessos: 12.1 (contas), 12.3 (fornecedores), 12.4 (conciliacao),
 * 4.1 (carteira de clientes).
 *
 * 🔴 TODA CONTAGEM E RECORTADA POR `espaco_id`, E ISSO NAO E ENFEITE. O gatilho
 * REAL de signup (`handle_new_user`, 0009/0018/0026) cria, para CADA usuario, um
 * espaco PESSOAL com a conta "Carteira" dentro. Nesse espaco a pessoa e DONA, e
 * `espacos_onde_posso` inclui o dono -- logo ela continua vendo aquela conta
 * depois da 0071, como deve. Uma contagem global de `public.contas` mediria
 * ESSA conta junto e devolveria 1 onde o recorte da empresa e 0: o teste
 * ficaria verde com a policy errada. Medido em 23/09 (sonda: 2/2/2 antes do
 * BLOCO C, com uma unica conta na empresa).
 *
 * 🔴 AS DUAS VIEWS NAO SAO `security_invoker`, e e esse o ponto: view comum, dona
 * `postgres`, le a tabela com o privilegio do DONO, que BYPASSA RLS. O `where`
 * proprio da view e o portao. Ver o comentario do BLOCO C na migration.
 *
 * 🔴 `contas`, `clientes`, `fornecedores` e `conciliacoes` NAO TEM `setor_id`
 * NEM coluna de autor -- por isso NAO existe aqui o par (a)/(b) do NULO
 * ESTRUTURAL que as Tasks 3 e 4 escreveram: nao ha `setor_id is null` para
 * `espacos_sem_setor()` decidir. O que se prova no lugar disso e o verbo, o
 * recorte de COLUNA das views e a barreira entre empresas.
 */

const CONTAS_NO_ESPACO = 'select count(*)::int as n from public.contas where espaco_id = $1';
const FORNECEDORES_NO_ESPACO =
  'select count(*)::int as n from public.fornecedores where espaco_id = $1';
const CLIENTES_NO_ESPACO = 'select count(*)::int as n from public.clientes where espaco_id = $1';
const CONCILIACOES_NO_ESPACO =
  'select count(*)::int as n from public.conciliacoes where espaco_id = $1';
const VIEW_CONTAS_NO_ESPACO =
  'select count(*)::int as n from public.contas_para_escolha where espaco_id = $1';
const VIEW_CLIENTES_NO_ESPACO =
  'select count(*)::int as n from public.clientes_para_escolha where espaco_id = $1';
const CONTRATOS_NO_ESPACO =
  'select count(*)::int as n from public.contratos where espaco_id = $1';
const VIEW_CONTRATOS_NO_ESPACO =
  'select count(*)::int as n from public.contratos_para_escolha where espaco_id = $1';

/**
 * Os verbos que CONSOMEM cada view -- a mesma uniao que o `where` da view
 * enumera. Cada um ganha um caso proprio abaixo: um cargo com AQUELE verbo e
 * mais nenhum. Se um deles cair da uniao, o caso dele fica vermelho sozinho, e
 * nao escondido atras de um vizinho.
 */
const CONSUMIDORES_DE_CONTA = [
  'lancar',
  'ver_contas',
  'baixar_titulo',
  'conciliar_banco',
  'ver_vendas',
  'ver_contratos',
  'ver_faturamento',
  'faturar',
] as const;

const CONSUMIDORES_DE_CLIENTE = [
  'ver_comercial',
  'ver_vendas',
  'ver_contratos',
  'ver_faturamento',
  'ver_suporte',
  'atender_chamados',
  'gerir_clientes',
] as const;

/**
 * A TERCEIRA VIEW (Task 11b, 23/09). Ela nasce pelo mesmo defeito do ANEXO 2,
 * um andar acima: `services/pedidos.ts` embutia `contrato:contratos(id, numero,
 * status)` na lista de pedidos, e desde a 0071 `contratos_select` exige
 * `ver_contratos` -- para o vendedor (com `ver_vendas` e sem `ver_contratos`) o
 * embed voltaria vazio e a tela ofereceria "Gerar contrato" num pedido que JA
 * tem contrato. A RPC recusa a duplicata; a tela e que mentia.
 *
 * SAO QUATRO VERBOS desde a onda de 24/09: `ver_vendas` (quem consome do lado
 * do pedido), `ver_contratos` (o modulo dono, pelo mesmo motivo das duas irmas
 * -- a view e um RECORTE do que ele ja pode ver inteiro) e os DOIS de Suporte,
 * `ver_suporte` e `atender_chamados`. Os de Suporte entraram porque o dialogo
 * "Abrir chamado" precisa achar o contrato EM VIGOR do cliente: sem eles o
 * dialogo so oferecia "Sem contrato (tempo e material)" e a hora saia faturada
 * por `valor_hora_avulsa` em vez de consumir o pacote -- dado errado, efeito em
 * dinheiro, nenhum sinal na tela.
 */
const CONSUMIDORES_DE_CONTRATO = [
  'ver_vendas', 'ver_contratos', 'ver_suporte', 'atender_chamados',
] as const;

/**
 * O `ver` que o GATILHO DE COERENCIA (BLOCO F da 0071) passa a exigir de cada
 * verbo de ACAO. Desde a 0071, um cargo com `baixar_titulo` e SEM `ver_contas`
 * simplesmente NAO EXISTE -- o banco recusa com 22023. Os casos "um verbo so"
 * abaixo viram, entao, "o cargo COERENTE MINIMO daquele verbo".
 *
 * 🔴 MUDANCA DE COMPORTAMENTO, REGISTRADA E NAO ESCONDIDA: para
 * `baixar_titulo`, `conciliar_banco` e `gerir_clientes` o `ver` exigido E ELE
 * PROPRIO um verbo consumidor da MESMA view, entao esses tres casos deixam de
 * isolar a perna do verbo de ACAO na uniao -- a view responderia pelo `ver`
 * mesmo se a perna da acao tivesse caido. Quem continua isolando perna a perna e
 * o caso "as listas de verbos deste spec sao as MESMAS da definicao das views":
 * ele le `pg_get_viewdef` e CONTA as chamadas, uma a uma. `faturar` e
 * `atender_chamados` seguem isolados, porque `ver_faturamento` nao consome a
 * view de contas e `ver_suporte` nao e o verbo que abre a de clientes.
 */
const VER_EXIGIDO: Record<string, string | undefined> = {
  baixar_titulo: 'ver_contas',
  conciliar_banco: 'ver_contas',
  faturar: 'ver_faturamento',
  atender_chamados: 'ver_suporte',
  gerir_clientes: 'ver_comercial',
};

/** O cargo COERENTE MINIMO de um verbo: ele mais o `ver` que o gatilho cobra. */
function cargoMinimoPara(verbo: string): string[] {
  const ver = VER_EXIGIDO[verbo];
  return ver === undefined ? [verbo] : [verbo, ver];
}

/** As colunas da view, na ordem de declaracao, lidas do catalogo SQL padrao. */
async function colunasDaView(
  db: Awaited<ReturnType<typeof bancoComMigrationsReais>>,
  nome: string,
): Promise<string[]> {
  const { rows } = await db.query<{ column_name: string }>(
    `select column_name
       from information_schema.columns
      where table_schema = 'public' and table_name = $1
      order by ordinal_position`,
    [nome],
  );
  return rows.map((r) => r.column_name);
}

// ─── 12.1 / 12.3 / 12.4 / 4.1 -- o cadastro atras do verbo do modulo dono ────

test('12.1: contas -- so quem tem `ver_contas` recebe a linha', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme contas', ver: 'ver_contas' });

  // ANCORA POSITIVA: a conta da fabrica existe e o dono a ve.
  expect(await contarComo(db, a.dono, CONTAS_NO_ESPACO, [a.espaco])).toBe(1);
  expect(await contarComo(db, a.comVer, CONTAS_NO_ESPACO, [a.espaco])).toBe(1);
  // E quem nao tem o verbo nao ve -- mesmo com escopo `tudo`.
  expect(await contarComo(db, a.semVer, CONTAS_NO_ESPACO, [a.espaco])).toBe(0);
  await db.close();
});

test('12.1: a conta do espaco PESSOAL continua visivel a quem e dono dela', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme pessoal', ver: 'ver_contas' });

  // O gatilho de signup cria um espaco pessoal com a conta "Carteira" para cada
  // usuario, e la a pessoa e DONA -- `espacos_onde_posso` inclui o dono.
  const { rows } = await db.query<{ id: string }>(
    `select e.id from public.espacos e
      join public.espaco_membros m on m.espaco_id = e.id
     where e.pessoal and m.usuario_id = $1`,
    [a.semVer],
  );
  const pessoal = rows[0].id;

  // ANCORA POSITIVA: ele continua vendo a Carteira do proprio espaco pessoal...
  expect(await contarComo(db, a.semVer, CONTAS_NO_ESPACO, [pessoal])).toBe(1);
  // ...e mesmo assim nao alcanca a conta da EMPRESA, onde lhe falta o verbo.
  expect(await contarComo(db, a.semVer, CONTAS_NO_ESPACO, [a.espaco])).toBe(0);
  await db.close();
});

test('12.4: conciliacoes continuam delegando a conta, sem perna propria', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme conciliacao', ver: 'ver_contas' });
  await db.query(
    `insert into public.conciliacoes (espaco_id, conta_id, data_referencia, saldo_do_banco, saldo_do_sistema)
     values ($1, $2, date '2026-02-10', 0, 0)`,
    [a.espaco, a.conta],
  );

  // ANCORA POSITIVA: a conciliacao existe e sobe pela conta.
  expect(await contarComo(db, a.dono, CONCILIACOES_NO_ESPACO, [a.espaco])).toBe(1);
  expect(await contarComo(db, a.comVer, CONCILIACOES_NO_ESPACO, [a.espaco])).toBe(1);
  // E some junto com ela.
  expect(await contarComo(db, a.semVer, CONCILIACOES_NO_ESPACO, [a.espaco])).toBe(0);
  await db.close();
});

test('12.3: fornecedores -- `ver_contas` governa o cadastro de contraparte', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme fornecedor', ver: 'ver_contas' });
  await db.query(
    `insert into public.fornecedores (espaco_id, nome) values ($1, 'Grafica Sol')`,
    [a.espaco],
  );

  // ANCORA POSITIVA: o fornecedor existe e o dono o ve.
  expect(await contarComo(db, a.dono, FORNECEDORES_NO_ESPACO, [a.espaco])).toBe(1);
  expect(await contarComo(db, a.comVer, FORNECEDORES_NO_ESPACO, [a.espaco])).toBe(1);
  expect(await contarComo(db, a.semVer, FORNECEDORES_NO_ESPACO, [a.espaco])).toBe(0);
  await db.close();
});

test('12.3: fornecedores NAO ganham view de escolha nesta fase', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ table_name: string }>(
    `select table_name from information_schema.views
      where table_schema = 'public' and table_name like '%_para_escolha'
      order by table_name`,
  );
  // ANCORA POSITIVA: as TRES views de escolha da fase existem...
  expect(rows.map((r) => r.table_name)).toEqual([
    'clientes_para_escolha',
    'contas_para_escolha',
    'contratos_para_escolha',
  ]);
  // ...e nenhuma QUARTA nasceu de carona: nenhuma tela de outro modulo consome
  // fornecedor hoje (grep de 22/09), e a de contratos existe porque a lista de
  // pedidos embutia `contrato:contratos(...)` (Task 11b, 23/09).
  await db.close();
});

test('4.1: clientes -- `ver_comercial` governa a carteira', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme carteira', ver: 'ver_comercial' });

  // ANCORA POSITIVA: o cliente da fabrica existe e o dono o ve.
  expect(await contarComo(db, a.dono, CLIENTES_NO_ESPACO, [a.espaco])).toBe(1);
  expect(await contarComo(db, a.comVer, CLIENTES_NO_ESPACO, [a.espaco])).toBe(1);
  expect(await contarComo(db, a.semVer, CLIENTES_NO_ESPACO, [a.espaco])).toBe(0);
  await db.close();
});

// ─── D6 -- as duas views de escolha ─────────────────────────────────────────

test('D6: quem lanca le contas_para_escolha SEM ver a tabela de contas', async () => {
  const db = await bancoComMigrationsReais();
  // O cargo COM `ver_vendas` (e `lancar`) e o consumidor; o SEM so tem `lancar`,
  // e `lancar` ja e verbo consumidor da view.
  const a = await espacoComTresAtores(db, { nome: 'Acme escolha', ver: 'ver_vendas' });

  // ANCORA POSITIVA: os dois leem a VIEW -- ela existe e responde.
  expect(await contarComo(db, a.comVer, VIEW_CONTAS_NO_ESPACO, [a.espaco])).toBe(1);
  expect(await contarComo(db, a.semVer, VIEW_CONTAS_NO_ESPACO, [a.espaco])).toBe(1);
  // E nenhum dos dois alcanca a TABELA: nenhum tem `ver_contas`.
  expect(await contarComo(db, a.comVer, CONTAS_NO_ESPACO, [a.espaco])).toBe(0);
  expect(await contarComo(db, a.semVer, CONTAS_NO_ESPACO, [a.espaco])).toBe(0);
  await db.close();
});

test('D6: cargo sem NENHUM verbo consumidor le ZERO linhas da view de contas', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme sem escolha', ver: 'ver_suporte' });
  // `ver_suporte` NAO e verbo consumidor de conta -- e o cargo nao tem mais nada.
  const soChamados = await membroCom(db, a, {
    nome: 'So chamados', escopo: 'proprios', verbos: ['ver_suporte'],
  });

  // ANCORA POSITIVA: a conta existe e o dono a ve pela view.
  expect(await contarComo(db, a.dono, VIEW_CONTAS_NO_ESPACO, [a.espaco])).toBe(1);
  // E quem so tem `ver_suporte` nao.
  expect(await contarComo(db, soChamados, VIEW_CONTAS_NO_ESPACO, [a.espaco])).toBe(0);
  await db.close();
});

test('D6: cargo sem NENHUM verbo consumidor le ZERO linhas da view de clientes', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme sem carteira', ver: 'ver_contas' });
  // `conciliar_banco` consome CONTA, nunca CLIENTE -- e a escolha e de proposito:
  // ela prova que a uniao de cada view e a SUA, e nao a soma das duas.
  //  `ver_contas` VEM JUNTO porque o gatilho de coerencia (BLOCO F) exige o `ver`
  // do modulo de toda acao -- e ele tambem so consome CONTA, entao o par nao
  // enfraquece o caso: nenhum dos dois abre a view de clientes.
  const soConciliador = await membroCom(db, a, {
    nome: 'So conciliador', escopo: 'proprios', verbos: ['conciliar_banco', 'ver_contas'],
  });

  // ANCORA POSITIVA: o cliente existe, o dono o ve pela view, e o conciliador
  // alcanca a view de CONTAS -- logo a sessao dele esta montada.
  expect(await contarComo(db, a.dono, VIEW_CLIENTES_NO_ESPACO, [a.espaco])).toBe(1);
  expect(await contarComo(db, soConciliador, VIEW_CONTAS_NO_ESPACO, [a.espaco])).toBe(1);
  // E ainda assim ele le ZERO da view de clientes.
  expect(await contarComo(db, soConciliador, VIEW_CLIENTES_NO_ESPACO, [a.espaco])).toBe(0);
  await db.close();
});

test('D6: a view de contas NAO expoe saldo, limite nem ciclo do cartao', async () => {
  const db = await bancoComMigrationsReais();
  // ANCORA POSITIVA: a view existe e tem exatamente as cinco colunas de
  // identificacao, nesta ordem.
  expect(await colunasDaView(db, 'contas_para_escolha')).toEqual([
    'id', 'espaco_id', 'nome', 'tipo', 'arquivada',
  ]);
  await db.close();
});

test('D6: a view de clientes NAO expoe documento, contato nem observacoes', async () => {
  const db = await bancoComMigrationsReais();
  // ANCORA POSITIVA: a view existe, com as tres colunas de identificacao mais a
  // marca de completude -- e NADA do documento, do contato ou do endereco.
  expect(await colunasDaView(db, 'clientes_para_escolha')).toEqual([
    'id', 'espaco_id', 'nome', 'tem_documento',
  ]);
  await db.close();
});

test('D6: a tabela de contas TEM as colunas de valor que a view deixou de fora', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ column_name: string }>(
    `select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'contas'
        and column_name in ('saldo_inicial','incluir_no_saldo_geral',
                            'dia_fechamento','dia_vencimento')
      order by column_name`,
  );
  // ANCORA POSITIVA: as quatro colunas EXISTEM na tabela -- o teste de colunas
  // da view acima recorta de verdade, e nao passa por elas nunca terem existido.
  expect(rows.map((r) => r.column_name)).toEqual([
    'dia_fechamento', 'dia_vencimento', 'incluir_no_saldo_geral', 'saldo_inicial',
  ]);
  await db.close();
});

test('D6: `tem_documento` da view e a COLUNA de clientes, e nao o documento', async () => {
  const db = await bancoComMigrationsReais();
  // ESCOPO `proprios` de proposito: `cliente_documentos_select` (0055:884-890)
  // libera so quem tem escopo `tudo`, e o cargo padrao da fabrica e `tudo` --
  // com ele o `toBe(0)` do numero ficaria verde por motivo nenhum.
  const a = await espacoComTresAtores(db, {
    nome: 'Acme doc', ver: 'ver_vendas', escopo: 'proprios',
  });
  // O gatilho `trg_cliente_documento_marca` (0055:751-762) acende a marca.
  await db.query(
    `insert into public.cliente_documentos (espaco_id, cliente_id, documento, tipo)
     values ($1, $2, '11222333000181', 'cnpj')`,
    [a.espaco, a.cliente],
  );

  const marca = await comoUsuario(db, a.comVer, async () => {
    const { rows } = await db.query<{ tem_documento: boolean }>(
      `select tem_documento from public.clientes_para_escolha where espaco_id = $1`,
      [a.espaco],
    );
    return rows[0]?.tem_documento ?? null;
  });
  // ANCORA POSITIVA: a marca chega ACESA ate quem so tem `ver_vendas`.
  expect(marca).toBe(true);
  // E o NUMERO continua fora do alcance dele: `cliente_documentos` e lida so
  // por escopo `tudo`, e a view nao a toca.
  expect(
    await contarComo(
      db, a.comVer,
      'select count(*)::int as n from public.cliente_documentos where espaco_id = $1',
      [a.espaco],
    ),
  ).toBe(0);
  // ANCORA da ancora: a linha do documento EXISTE (o superusuario a ve) -- o
  // zero acima e recorte, nao cenario vazio.
  const { rows: cru } = await db.query<{ n: number }>(
    'select count(*)::int as n from public.cliente_documentos where espaco_id = $1',
    [a.espaco],
  );
  expect(Number(cru[0].n)).toBe(1);
  await db.close();
});

test('D6: as tres views NAO sao security_invoker -- e isso e o ponto', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ relname: string; invoker: boolean }>(
    `select c.relname,
            exists (select 1 from unnest(coalesce(c.reloptions, '{}')) as o(opcao)
                     where o.opcao ~* '^security_invoker=(true|on|yes|1)$') as invoker
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname in ('contas_para_escolha', 'clientes_para_escolha',
                          'contratos_para_escolha',
                          'titulos_em_aberto', 'chamados_com_sla')
      order by c.relname`,
  );
  const mapa = Object.fromEntries(rows.map((r) => [r.relname, r.invoker]));
  // ANCORA POSITIVA: as duas views ANTIGAS continuam `security_invoker` -- a
  // doutrina delas nao foi tocada.
  expect(mapa.titulos_em_aberto).toBe(true);
  expect(mapa.chamados_com_sla).toBe(true);
  // E as tres novas NAO sao: o `where` proprio delas e o portao.
  expect(mapa.contas_para_escolha).toBe(false);
  expect(mapa.clientes_para_escolha).toBe(false);
  expect(mapa.contratos_para_escolha).toBe(false);
  await db.close();
});

test('D6: as tres views SAO security_barrier -- a opcao esta no catalogo', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ relname: string; barreira: boolean; dono_bate: boolean }>(
    `select c.relname,
            exists (select 1 from unnest(coalesce(c.reloptions, '{}')) as o(opcao)
                     where o.opcao ~* '^security_barrier=(true|on|yes|1)$') as barreira,
            c.relowner = (select b.relowner from pg_class b
                            join pg_namespace bn on bn.oid = b.relnamespace
                           where bn.nspname = 'public' and b.relkind = 'r'
                             and b.relname = case c.relname
                                               when 'contas_para_escolha'     then 'contas'
                                               when 'contratos_para_escolha'  then 'contratos'
                                               else 'clientes' end) as dono_bate
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'v'
        and c.relname in ('contas_para_escolha', 'clientes_para_escolha',
                          'contratos_para_escolha')
      order by c.relname`,
  );
  // ANCORA POSITIVA: as TRES views existem no catalogo, nesta ordem.
  expect(rows.map((r) => r.relname)).toEqual([
    'clientes_para_escolha', 'contas_para_escolha', 'contratos_para_escolha',
  ]);
  // E as tres tem a barreira ligada, e pertencem ao MESMO dono da tabela de
  // baixo -- e do dono que vem o privilegio que faz a view funcionar.
  expect(rows.map((r) => r.barreira)).toEqual([true, true, true]);
  expect(rows.map((r) => r.dono_bate)).toEqual([true, true, true]);
  await db.close();
});

test('D6: o grant das tres views e so para `authenticated` -- `anon` fica fora', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{
    auth_contas: boolean; auth_cli: boolean; auth_ct: boolean;
    anon_contas: boolean; anon_cli: boolean; anon_ct: boolean;
  }>(
    `select has_table_privilege('authenticated', 'public.contas_para_escolha',    'select') as auth_contas,
            has_table_privilege('authenticated', 'public.clientes_para_escolha',  'select') as auth_cli,
            has_table_privilege('authenticated', 'public.contratos_para_escolha', 'select') as auth_ct,
            has_table_privilege('anon',          'public.contas_para_escolha',    'select') as anon_contas,
            has_table_privilege('anon',          'public.clientes_para_escolha',  'select') as anon_cli,
            has_table_privilege('anon',          'public.contratos_para_escolha', 'select') as anon_ct`,
  );
  // ANCORA POSITIVA: `authenticated` LE as tres -- o grant fino pegou depois do
  // martelo do `revoke`.
  expect(rows[0].auth_contas).toBe(true);
  expect(rows[0].auth_cli).toBe(true);
  expect(rows[0].auth_ct).toBe(true);
  // E `anon` nao le nenhuma das tres.
  expect(rows[0].anon_contas).toBe(false);
  expect(rows[0].anon_cli).toBe(false);
  expect(rows[0].anon_ct).toBe(false);
  await db.close();
});

test('D6: a view nao vaza entre empresas', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme A', ver: 'ver_vendas' });
  const b = await espacoComTresAtores(db, { nome: 'Acme B', ver: 'ver_vendas' });

  // ANCORA POSITIVA: cada um le a conta da PROPRIA empresa pela view.
  expect(await contarComo(db, a.comVer, VIEW_CONTAS_NO_ESPACO, [a.espaco])).toBe(1);
  expect(await contarComo(db, b.comVer, VIEW_CONTAS_NO_ESPACO, [b.espaco])).toBe(1);
  // E nenhum dos dois alcanca a conta do vizinho -- apesar de as DUAS existirem.
  expect(await contarComo(db, a.comVer, VIEW_CONTAS_NO_ESPACO, [b.espaco])).toBe(0);
  expect(await contarComo(db, b.comVer, VIEW_CONTAS_NO_ESPACO, [a.espaco])).toBe(0);
  const { rows } = await db.query<{ n: number }>(
    'select count(*)::int as n from public.contas where espaco_id in ($1, $2)',
    [a.espaco, b.espaco],
  );
  expect(Number(rows[0].n)).toBe(2);
  await db.close();
});

test('D6: `ver_vendas` le a view de clientes sem alcancar a carteira', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme cliente escolha', ver: 'ver_vendas' });

  // ANCORA POSITIVA: ele escolhe o cliente pelo nome.
  expect(await contarComo(db, a.comVer, VIEW_CLIENTES_NO_ESPACO, [a.espaco])).toBe(1);
  const nome = await comoUsuario(db, a.comVer, async () => {
    const { rows } = await db.query<{ nome: string }>(
      `select nome from public.clientes_para_escolha where espaco_id = $1`,
      [a.espaco],
    );
    return rows[0]?.nome ?? null;
  });
  expect(nome).toBe('Padaria Central');
  // E nao alcanca a tabela completa: ele nao tem `ver_comercial`.
  expect(await contarComo(db, a.comVer, CLIENTES_NO_ESPACO, [a.espaco])).toBe(0);
  // Quem so tem `lancar` nao e consumidor de cliente: zero na view tambem.
  expect(await contarComo(db, a.semVer, VIEW_CLIENTES_NO_ESPACO, [a.espaco])).toBe(0);
  await db.close();
});

// ─── D6 -- a TERCEIRA view, `contratos_para_escolha` (Task 11b) ─────────────

test('D6: a view de contratos NAO expoe valor, titulo nem objeto', async () => {
  const db = await bancoComMigrationsReais();
  // ANCORA POSITIVA: a view existe e tem exatamente as OITO colunas de
  // identificacao, nesta ordem -- `pedido_id` inclusive, que e a chave pela
  // qual a lista de pedidos resolve o contrato de cada linha, e as tres da onda
  // de 24/09 (`cliente_id`, `setor_id`, `politica_sla_id`), que sao as chaves
  // com que o dialogo "Abrir chamado" acha o contrato do cliente, herda a fila e
  // le o prazo da politica. Nenhuma delas e valor nem texto de negocio.
  expect(await colunasDaView(db, 'contratos_para_escolha')).toEqual([
    'id', 'espaco_id', 'pedido_id', 'numero', 'status',
    'cliente_id', 'setor_id', 'politica_sla_id',
  ]);
  await db.close();
});

test('D6: a tabela de contratos TEM as colunas de dinheiro que a view deixou de fora', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ column_name: string }>(
    `select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'contratos'
        and column_name in ('valor_periodo','titulo','objeto')
      order by column_name`,
  );
  // ANCORA POSITIVA: as tres colunas EXISTEM na tabela -- o teste de colunas
  // da view acima recorta de verdade, e nao passa por elas nunca terem existido.
  //  `cliente_id` SAIU DESTA LISTA na onda de 24/09: ele PASSOU a entrar na
  // view, como chave de identificacao. Valor, titulo e objeto continuam fora.
  expect(rows.map((r) => r.column_name)).toEqual([
    'objeto', 'titulo', 'valor_periodo',
  ]);
  await db.close();
});

test('D6: `ver_vendas` le o contrato DO PEDIDO pela view, sem alcancar a tabela', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme contrato escolha', ver: 'ver_vendas' });
  const oportunidade = await semearOportunidade(db, a, { autor: a.dono, titulo: 'Reforma' });
  const pedido = await semearPedido(db, a, { autor: a.dono, setor: a.setor, oportunidade });
  const contrato = await semearContrato(db, a, {
    autor: a.dono, setor: a.setor, pedido, numero: 77,
  });

  // ANCORA POSITIVA: o contrato existe e o vendedor o alcanca PELA VIEW, com o
  // `pedido_id` que amarra a linha ao pedido dele.
  const linhas = await comoUsuario(db, a.comVer, async () => {
    const { rows } = await db.query<{
      id: string; pedido_id: string | null; numero: number | null; status: string;
    }>(
      `select id, pedido_id, numero, status from public.contratos_para_escolha
        where espaco_id = $1`,
      [a.espaco],
    );
    return rows;
  });
  expect(linhas).toEqual([
    { id: contrato, pedido_id: pedido, numero: 77, status: 'rascunho' },
  ]);

  // E a TABELA continua fechada: ele nao tem `ver_contratos`.
  expect(await contarComo(db, a.comVer, CONTRATOS_NO_ESPACO, [a.espaco])).toBe(0);
  // Quem so tem `lancar` nao e consumidor de contrato: zero na view tambem.
  expect(await contarComo(db, a.semVer, VIEW_CONTRATOS_NO_ESPACO, [a.espaco])).toBe(0);
  await db.close();
});

test('D6: cargo sem NENHUM verbo consumidor le ZERO linhas da view de contratos', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme sem contrato', ver: 'ver_contratos' });
  await semearContrato(db, a, { autor: a.dono, setor: a.setor });
  // `ver_faturamento` CONSOME cliente e conta, mas NUNCA contrato -- e a escolha
  // e de proposito: ela prova que a uniao desta view e a DELA, e nao a soma das
  // outras duas.
  const soFaturamento = await membroCom(db, a, {
    nome: 'So faturamento', escopo: 'proprios', verbos: ['ver_faturamento'],
  });

  // ANCORA POSITIVA: o contrato existe, o dono o ve pela view, e o cargo do
  // faturista alcanca a view de CLIENTES -- logo a sessao dele esta montada.
  expect(await contarComo(db, a.dono, VIEW_CONTRATOS_NO_ESPACO, [a.espaco])).toBe(1);
  expect(await contarComo(db, soFaturamento, VIEW_CLIENTES_NO_ESPACO, [a.espaco])).toBe(1);
  // E ainda assim ele le ZERO da view de contratos.
  expect(await contarComo(db, soFaturamento, VIEW_CONTRATOS_NO_ESPACO, [a.espaco])).toBe(0);
  await db.close();
});

/**
 * 🔴 O ESCOPO RECORTA LINHA TAMBEM NESTA VIEW (D4), e ela e a UNICA das tres em
 * que isso se escreve: `contas`, `fornecedores` e `clientes` nao tem `setor_id`
 * nem coluna de autor -- nao ha o que recortar. `contratos` tem as duas.
 *
 * 🔴 E O RECORTE DO LADO DE VENDAS SEGUE O **PEDIDO**. O contrato nascido de um
 * pedido tem `criado_por` = QUEM APERTOU "Gerar contrato" e `setor_id` copiado
 * do pedido: copiar o predicado de `contratos_select` faria o vendedor de escopo
 * `proprios` perder o link do contrato do PROPRIO pedido assim que outra pessoa
 * o gerasse -- que e o caso NORMAL, porque gerar contrato exige `gerir_contratos`
 * e o vendedor nao o tem. Estes tres casos sao o que prende essa decisao.
 */
test('D4: escopo `proprios` + `ver_vendas` -- ve o contrato do SEU pedido, e so dele', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme ct proprios', ver: 'ver_vendas', escopo: 'proprios',
  });
  //  O PEDIDO DELE, e o contrato gerado POR OUTRA PESSOA (o dono) -- que e o
  // fluxo real: `criar_contrato_do_pedido` carimba quem chamou.
  const opoDele = await semearOportunidade(db, a, { autor: a.comVer, titulo: 'Dele' });
  const pedidoDele = await semearPedido(db, a, {
    autor: a.comVer, setor: a.setor, oportunidade: opoDele,
  });
  const contratoDele = await semearContrato(db, a, {
    autor: a.dono, setor: a.setor, pedido: pedidoDele, numero: 1,
  });
  //  O PEDIDO DE OUTRO VENDEDOR, com contrato tambem gerado pelo dono.
  const opoAlheia = await semearOportunidade(db, a, { autor: a.semVer, titulo: 'Alheia' });
  const pedidoAlheio = await semearPedido(db, a, {
    autor: a.semVer, setor: a.setor, oportunidade: opoAlheia,
  });
  await semearContrato(db, a, {
    autor: a.dono, setor: a.setor, pedido: pedidoAlheio, numero: 2,
  });

  // ANCORA POSITIVA: os DOIS contratos existem, e o dono ve os dois pela view --
  // o recorte abaixo e recorte, e nao cenario com uma linha so.
  expect(await contarComo(db, a.dono, VIEW_CONTRATOS_NO_ESPACO, [a.espaco])).toBe(2);

  const ids = await idsComo(
    db, a.comVer,
    'select id from public.contratos_para_escolha where espaco_id = $1',
    [a.espaco],
  );
  expect(ids).toEqual([contratoDele]);
  await db.close();
});

test('D4: escopo `setor` + `ver_vendas` -- os contratos dos pedidos do SEU setor', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme ct setor', ver: 'ver_vendas', escopo: 'setor',
  });
  const opoAqui = await semearOportunidade(db, a, { autor: a.dono, titulo: 'Aqui' });
  const pedidoAqui = await semearPedido(db, a, {
    autor: a.dono, setor: a.setor, oportunidade: opoAqui,
  });
  const contratoAqui = await semearContrato(db, a, {
    autor: a.dono, setor: a.setor, pedido: pedidoAqui, numero: 1,
  });
  const opoLa = await semearOportunidade(db, a, { autor: a.dono, titulo: 'La' });
  const pedidoLa = await semearPedido(db, a, {
    autor: a.dono, setor: a.outroSetor, oportunidade: opoLa,
  });
  await semearContrato(db, a, {
    autor: a.dono, setor: a.outroSetor, pedido: pedidoLa, numero: 2,
  });

  // ANCORA POSITIVA: o dono ve os dois.
  expect(await contarComo(db, a.dono, VIEW_CONTRATOS_NO_ESPACO, [a.espaco])).toBe(2);

  const ids = await idsComo(
    db, a.comVer,
    'select id from public.contratos_para_escolha where espaco_id = $1',
    [a.espaco],
  );
  expect(ids).toEqual([contratoAqui]);
  await db.close();
});

test('D4: escopo `setor` + `ver_contratos` -- o recorte segue o PROPRIO contrato', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme ct setor dono do modulo', ver: 'ver_contratos', escopo: 'setor',
  });
  //  AVULSOS de proposito (sem pedido): e a perna do modulo dono que responde
  // por eles, e ela le `c.setor_id`, nao o do pedido.
  const contratoAqui = await semearContrato(db, a, {
    autor: a.dono, setor: a.setor, numero: 1,
  });
  await semearContrato(db, a, { autor: a.dono, setor: a.outroSetor, numero: 2 });

  // ANCORA POSITIVA: o dono ve os dois.
  expect(await contarComo(db, a.dono, VIEW_CONTRATOS_NO_ESPACO, [a.espaco])).toBe(2);

  const ids = await idsComo(
    db, a.comVer,
    'select id from public.contratos_para_escolha where espaco_id = $1',
    [a.espaco],
  );
  expect(ids).toEqual([contratoAqui]);
  await db.close();
});

test('D6: a view de contratos nao vaza entre empresas', async () => {
  const db = await bancoComMigrationsReais();
  //  `ver_contratos`, e nao `ver_vendas`: o contrato aqui e AVULSO (sem pedido),
  // e a perna de Vendas so alcanca contrato que PENDE de um pedido visivel.
  const a = await espacoComTresAtores(db, { nome: 'Acme A ct', ver: 'ver_contratos' });
  const b = await espacoComTresAtores(db, { nome: 'Acme B ct', ver: 'ver_contratos' });
  await semearContrato(db, a, { autor: a.dono, setor: a.setor });
  await semearContrato(db, b, { autor: b.dono, setor: b.setor });

  // ANCORA POSITIVA: cada um le o contrato da PROPRIA empresa pela view.
  expect(await contarComo(db, a.comVer, VIEW_CONTRATOS_NO_ESPACO, [a.espaco])).toBe(1);
  expect(await contarComo(db, b.comVer, VIEW_CONTRATOS_NO_ESPACO, [b.espaco])).toBe(1);
  // E nenhum dos dois alcanca o contrato do vizinho -- apesar de os DOIS existirem.
  expect(await contarComo(db, a.comVer, VIEW_CONTRATOS_NO_ESPACO, [b.espaco])).toBe(0);
  expect(await contarComo(db, b.comVer, VIEW_CONTRATOS_NO_ESPACO, [a.espaco])).toBe(0);
  const { rows } = await db.query<{ n: number }>(
    'select count(*)::int as n from public.contratos where espaco_id in ($1, $2)',
    [a.espaco, b.espaco],
  );
  expect(Number(rows[0].n)).toBe(2);
  await db.close();
});

// ─── D6 -- a BARREIRA, a SELAGEM de escrita e o laco com a definicao ────────

/**
 * 🔴 O PREDICADO HOSTIL, MEDIDO EM 23/09 PELA AUDITORIA EXTERNA. Sem
 * `security_barrier`, o planejador empurra um predicado BARATO do usuario para
 * DENTRO da view, antes do `where` dela -- e `1 / (case when nome = <alvo> then
 * 0 else 1 end)` vira ORACULO: se a consulta estoura com `division by zero`, e
 * porque existe uma linha com aquele nome numa empresa que a view devia
 * esconder. O erro confirma existencia E conteudo.
 *
 * ⚠️ NAO SUBSTITUA POR `where espaco_id = $1`: uma igualdade e MAIS BARATA que a
 * divisao, entao ela seria empurrada primeiro e o vazamento ficaria mascarado --
 * o teste passaria a verde sem a barreira. Por isso este e o unico caso do
 * arquivo que le a view SEM recorte de espaco.
 */
const SENTINELA = 'SENTINELA-DA-EMPRESA-B';
const hostil = (view: string) =>
  `select nome from public.${view}
    where 1 / (case when nome = '${SENTINELA}' then 0 else 1 end) = 1
    order by nome`;
const listaDe = (view: string) => `select nome from public.${view} order by nome`;

test('D6: security_barrier -- o predicado hostil NAO vira oraculo sobre a conta da outra empresa', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme A barreira', ver: 'ver_vendas' });
  const b = await espacoComTresAtores(db, { nome: 'Acme B barreira', ver: 'ver_vendas' });
  await db.query(
    `insert into public.contas (espaco_id, nome, tipo, saldo_inicial)
     values ($1, $2, 'banco', 0)`,
    [b.espaco, SENTINELA],
  );

  const nomes = (uid: string, sql: string) =>
    comoUsuario(db, uid, async () => {
      const { rows } = await db.query<{ nome: string }>(sql);
      return rows.map((r) => r.nome);
    });

  // ANCORA POSITIVA 1: sem predicado nenhum, o membro de A LE a conta de A.
  const planoA = await nomes(a.comVer, listaDe('contas_para_escolha'));
  expect(planoA).toContain('Banco');
  expect(planoA).not.toContain(SENTINELA);
  // ANCORA POSITIVA 2: a sentinela EXISTE e a view a entrega a quem e da casa --
  // o `not.toContain` acima e recorte, e nao linha inexistente.
  expect(await nomes(b.comVer, listaDe('contas_para_escolha'))).toContain(SENTINELA);

  //  A PROVA: com a barreira, o predicado hostil NAO alcanca a linha de B --
  // logo nao ha divisao por zero, e a resposta e a MESMA de cima.
  expect(await nomes(a.comVer, hostil('contas_para_escolha'))).toEqual(planoA);
  await db.close();
});

test('D6: security_barrier -- o mesmo oraculo fechado na view de clientes', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme A barreira cli', ver: 'ver_vendas' });
  const b = await espacoComTresAtores(db, { nome: 'Acme B barreira cli', ver: 'ver_vendas' });
  await db.query(`insert into public.clientes (espaco_id, nome) values ($1, $2)`, [
    b.espaco, SENTINELA,
  ]);

  const nomes = (uid: string, sql: string) =>
    comoUsuario(db, uid, async () => {
      const { rows } = await db.query<{ nome: string }>(sql);
      return rows.map((r) => r.nome);
    });

  // ANCORA POSITIVA 1: o membro de A le a carteira de A pela view.
  const planoA = await nomes(a.comVer, listaDe('clientes_para_escolha'));
  expect(planoA).toEqual(['Padaria Central']);
  // ANCORA POSITIVA 2: a sentinela existe e o membro de B a ve.
  expect(await nomes(b.comVer, listaDe('clientes_para_escolha'))).toContain(SENTINELA);
  //  A PROVA.
  expect(await nomes(a.comVer, hostil('clientes_para_escolha'))).toEqual(planoA);
  await db.close();
});

/**
 * O MESMO ORACULO NA VIEW DE CONTRATOS -- e aqui a sentinela e um NUMERO, nao um
 * nome: a view nao expoe `titulo` nenhum (e esse e o ponto dela). `numero` e
 * nulo em rascunho, e `null = <sentinela>` e NULL, que o `case` trata pelo
 * `else` -- nenhuma perna extra e necessaria (doutrina do nulo).
 */
const NUMERO_SENTINELA = 424242;
const hostilPorNumero = `select numero from public.contratos_para_escolha
    where 1 / (case when numero = ${NUMERO_SENTINELA} then 0 else 1 end) = 1
    order by numero`;
const NUMEROS_DA_VIEW = 'select numero from public.contratos_para_escolha order by numero';

test('D6: security_barrier -- o mesmo oraculo fechado na view de contratos', async () => {
  const db = await bancoComMigrationsReais();
  //  `ver_contratos` nos dois: os contratos daqui sao AVULSOS, e a perna de
  // Vendas so alcanca contrato pendurado num pedido visivel.
  const a = await espacoComTresAtores(db, { nome: 'Acme A barreira ct', ver: 'ver_contratos' });
  const b = await espacoComTresAtores(db, { nome: 'Acme B barreira ct', ver: 'ver_contratos' });
  await semearContrato(db, a, { autor: a.dono, setor: a.setor, numero: 7 });
  await semearContrato(db, b, { autor: b.dono, setor: b.setor, numero: NUMERO_SENTINELA });

  const numeros = (uid: string, sql: string) =>
    comoUsuario(db, uid, async () => {
      const { rows } = await db.query<{ numero: number | null }>(sql);
      return rows.map((r) => r.numero);
    });

  // ANCORA POSITIVA 1: sem predicado nenhum, o membro de A LE o contrato de A.
  const planoA = await numeros(a.comVer, NUMEROS_DA_VIEW);
  expect(planoA).toEqual([7]);
  // ANCORA POSITIVA 2: a sentinela EXISTE e a view a entrega a quem e da casa.
  expect(await numeros(b.comVer, NUMEROS_DA_VIEW)).toEqual([NUMERO_SENTINELA]);
  //  A PROVA: com a barreira, o predicado hostil NAO alcanca a linha de B --
  // logo nao ha divisao por zero, e a resposta e a MESMA de cima.
  expect(await numeros(a.comVer, hostilPorNumero)).toEqual(planoA);
  await db.close();
});

test('D6: as views sao SO LEITURA -- escrita por tabela interposta leva 42501', async () => {
  const db = await bancoComMigrationsReais();
  //  `ver_contratos` consome as TRES views, entao um ator so serve de ancora
  // para as tres metades -- e alcanca tambem o contrato AVULSO semeado abaixo,
  // que a perna de Vendas (que segue o pedido) nao alcancaria.
  const a = await espacoComTresAtores(db, { nome: 'Acme so leitura', ver: 'ver_contratos' });
  const contrato = await semearContrato(db, a, { autor: a.dono, setor: a.setor, numero: 9 });

  // ANCORA POSITIVA: ele LE as tres views -- a sessao esta montada e o `select`
  // continua concedido.
  expect(await contarComo(db, a.comVer, VIEW_CONTAS_NO_ESPACO, [a.espaco])).toBe(1);
  expect(await contarComo(db, a.comVer, VIEW_CLIENTES_NO_ESPACO, [a.espaco])).toBe(1);
  expect(await contarComo(db, a.comVer, VIEW_CONTRATOS_NO_ESPACO, [a.espaco])).toBe(1);

  //  TABELA SELADA POR GRANT -> 42501 E O CODIGO CERTO (o Postgres recusa antes
  // de olhar policy). As duas views sao AUTO-ATUALIZAVEIS: sem o revoke, este
  // `update` escreveria em `contas`/`clientes` por tabela interposta, com o
  // privilegio do DONO da view -- por cima de `contas_update`, de
  // `clientes_update` e do grant de COLUNA que mantem `tem_documento` fora do
  // alcance de `authenticated` (0055:769-782).
  const erros = await comoUsuario(db, a.comVer, async () => ({
    updConta: await erroDe(() =>
      db.query(`update public.contas_para_escolha set nome = 'Invadida' where id = $1`, [a.conta]),
    ),
    updCliente: await erroDe(() =>
      db.query(`update public.clientes_para_escolha set tem_documento = true where id = $1`, [
        a.cliente,
      ]),
    ),
    insConta: await erroDe(() =>
      db.query(
        `insert into public.contas_para_escolha (espaco_id, nome, tipo, arquivada)
         values ($1, 'Fantasma', 'banco', false)`,
        [a.espaco],
      ),
    ),
    delCliente: await erroDe(() =>
      db.query(`delete from public.clientes_para_escolha where id = $1`, [a.cliente]),
    ),
    updContrato: await erroDe(() =>
      db.query(`update public.contratos_para_escolha set numero = 999 where id = $1`, [contrato]),
    ),
    delContrato: await erroDe(() =>
      db.query(`delete from public.contratos_para_escolha where id = $1`, [contrato]),
    ),
  }));
  expect(erros.updConta.code).toBe('42501');
  expect(erros.updCliente.code).toBe('42501');
  expect(erros.insConta.code).toBe('42501');
  expect(erros.delCliente.code).toBe('42501');
  expect(erros.updContrato.code).toBe('42501');
  expect(erros.delContrato.code).toBe('42501');

  //  E NADA MUDOU nas tabelas de baixo -- o 42501 nao foi um erro de outra coisa
  // depois de a escrita ter passado.
  const { rows: cta } = await db.query<{ nome: string }>(
    `select nome from public.contas where id = $1`,
    [a.conta],
  );
  expect(cta[0].nome).toBe('Banco');
  const { rows: cli } = await db.query<{ n: number; tem_documento: boolean }>(
    `select count(*)::int as n, bool_or(tem_documento) as tem_documento
       from public.clientes where id = $1`,
    [a.cliente],
  );
  expect(cli[0].n).toBe(1);
  expect(cli[0].tem_documento).toBe(false);
  const { rows: ct } = await db.query<{ n: number; numero: number | null }>(
    `select count(*)::int as n, max(numero) as numero from public.contratos where id = $1`,
    [contrato],
  );
  expect(ct[0].n).toBe(1);
  expect(Number(ct[0].numero)).toBe(9);
  await db.close();
});

test('D6: as listas de verbos deste spec sao as MESMAS da definicao das views', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ contas: string; clientes: string; contratos: string }>(
    `select pg_get_viewdef('public.contas_para_escolha'::regclass)    as contas,
            pg_get_viewdef('public.clientes_para_escolha'::regclass)  as clientes,
            pg_get_viewdef('public.contratos_para_escolha'::regclass) as contratos`,
  );
  const quantas = (def: string) => (def.match(/espacos_onde_posso\(/g) ?? []).length;

  //  ANCORA POSITIVA: cada verbo da constante aparece NOMEADO na definicao. O
  // cast vem descompilado sem prefixo de schema (medido em 23/09).
  for (const verbo of CONSUMIDORES_DE_CONTA) {
    expect(rows[0].contas).toContain(`'${verbo}'::permissao_cargo`);
  }
  for (const verbo of CONSUMIDORES_DE_CLIENTE) {
    expect(rows[0].clientes).toContain(`'${verbo}'::permissao_cargo`);
  }
  for (const verbo of CONSUMIDORES_DE_CONTRATO) {
    expect(rows[0].contratos).toContain(`'${verbo}'::permissao_cargo`);
  }
  //  E a CONTAGEM fecha: sem isto, tirar um verbo DA VIEW e DA CONSTANTE ao
  // mesmo tempo ficaria verde -- o caso por verbo sumiria junto com a perna.
  expect(quantas(rows[0].contas)).toBe(CONSUMIDORES_DE_CONTA.length);
  expect(quantas(rows[0].clientes)).toBe(CONSUMIDORES_DE_CLIENTE.length);
  expect(quantas(rows[0].contratos)).toBe(CONSUMIDORES_DE_CONTRATO.length);
  await db.close();
});

// ─── D6 -- um caso POR VERBO CONSUMIDOR, em cada uniao ──────────────────────
//
// 🔴 O CARGO COERENTE MINIMO EM CADA CASO. Ate a 0071 era "um verbo so": se o
// cargo trouxesse `lancar` de brinde (como o da fabrica traz), todo caso da view
// de contas ficaria verde pelo `lancar` e a queda de qualquer outro verbo da
// uniao passaria despercebida. Com o gatilho de coerencia do BLOCO F, verbo de
// ACAO sem o `ver` do modulo dele NAO E CARGO SALVAVEL -- entao o minimo passou
// a ser o par. O que isso custa, e quem cobre o que se perdeu, esta no docblock
// de `VER_EXIGIDO`.

for (const verbo of CONSUMIDORES_DE_CONTA) {
  test(`D6: \`${verbo}\` (cargo coerente minimo) le id e nome na view de contas`, async () => {
    const db = await bancoComMigrationsReais();
    const a = await espacoComTresAtores(db, { nome: `Acme ${verbo}`, ver: 'ver_orcamento' });
    const verbos = cargoMinimoPara(verbo);
    const so = await membroCom(db, a, { nome: `So ${verbo}`, verbos });

    // ANCORA POSITIVA: a conta existe e o dono a ve pela view.
    expect(await contarComo(db, a.dono, VIEW_CONTAS_NO_ESPACO, [a.espaco])).toBe(1);

    const linhas = await comoUsuario(db, so, async () => {
      const { rows } = await db.query<{ id: string; nome: string }>(
        `select id, nome from public.contas_para_escolha where espaco_id = $1`,
        [a.espaco],
      );
      return rows;
    });
    expect(linhas).toEqual([{ id: a.conta, nome: 'Banco' }]);

    // E a TABELA continua fechada, a nao ser para o verbo do modulo dono -- que
    // agora chega junto tambem pelo par coerente de `baixar_titulo` e
    // `conciliar_banco`. A view e mais larga que a tabela; e esse o desenho.
    expect(await contarComo(db, so, CONTAS_NO_ESPACO, [a.espaco])).toBe(
      verbos.includes('ver_contas') ? 1 : 0,
    );
    await db.close();
  });
}

for (const verbo of CONSUMIDORES_DE_CLIENTE) {
  test(`D6: \`${verbo}\` (cargo coerente minimo) le id e nome na view de clientes`, async () => {
    const db = await bancoComMigrationsReais();
    const a = await espacoComTresAtores(db, { nome: `Acme cli ${verbo}`, ver: 'ver_orcamento' });
    const verbos = cargoMinimoPara(verbo);
    const so = await membroCom(db, a, { nome: `So ${verbo}`, verbos });

    // ANCORA POSITIVA: o cliente existe e o dono o ve pela view.
    expect(await contarComo(db, a.dono, VIEW_CLIENTES_NO_ESPACO, [a.espaco])).toBe(1);

    const linhas = await comoUsuario(db, so, async () => {
      const { rows } = await db.query<{ id: string; nome: string }>(
        `select id, nome from public.clientes_para_escolha where espaco_id = $1`,
        [a.espaco],
      );
      return rows;
    });
    expect(linhas).toEqual([{ id: a.cliente, nome: 'Padaria Central' }]);

    // E a TABELA continua fechada, a nao ser para o verbo do modulo dono -- que
    // agora chega junto tambem pelo par coerente de `gerir_clientes`.
    expect(await contarComo(db, so, CLIENTES_NO_ESPACO, [a.espaco])).toBe(
      verbos.includes('ver_comercial') ? 1 : 0,
    );
    await db.close();
  });
}

for (const verbo of CONSUMIDORES_DE_CONTRATO) {
  test(`D6: \`${verbo}\` (cargo coerente minimo) le id e numero na view de contratos`, async () => {
    const db = await bancoComMigrationsReais();
    const a = await espacoComTresAtores(db, { nome: `Acme ct ${verbo}`, ver: 'ver_orcamento' });
    //  O CONTRATO NASCE DE UM PEDIDO, e nao avulso: a perna de `ver_vendas`
    // segue o PEDIDO, entao um contrato sem pedido seria invisivel por aquele
    // lado e o caso do verbo ficaria vermelho por cenario, nao por regra.
    const oportunidade = await semearOportunidade(db, a, { autor: a.dono, titulo: 'Obra' });
    const pedido = await semearPedido(db, a, { autor: a.dono, setor: a.setor, oportunidade });
    const contrato = await semearContrato(db, a, {
      autor: a.dono, setor: a.setor, pedido, numero: 55,
    });
    const verbos = cargoMinimoPara(verbo);
    const so = await membroCom(db, a, { nome: `So ${verbo}`, verbos });

    // ANCORA POSITIVA: o contrato existe e o dono o ve pela view.
    expect(await contarComo(db, a.dono, VIEW_CONTRATOS_NO_ESPACO, [a.espaco])).toBe(1);

    const linhas = await comoUsuario(db, so, async () => {
      const { rows } = await db.query<{ id: string; numero: number | null }>(
        `select id, numero from public.contratos_para_escolha where espaco_id = $1`,
        [a.espaco],
      );
      return rows;
    });
    expect(linhas).toEqual([{ id: contrato, numero: 55 }]);

    // E a TABELA continua fechada, a nao ser para o verbo do modulo dono. A view
    // e mais larga que a tabela; e esse o desenho.
    expect(await contarComo(db, so, CONTRATOS_NO_ESPACO, [a.espaco])).toBe(
      verbos.includes('ver_contratos') ? 1 : 0,
    );
    await db.close();
  });
}

// ─── A ONDA DE CONSERTO (24/09) -- as duas tabelas sensiveis de `clientes` ───
//
// 🔴 AS DUAS FICARAM DE FORA DO INVENTARIO DA SPEC E ENTREGAVAM DADO PESSOAL:
// `cliente_documentos` levava o CPF/CNPJ atras de escopo `tudo` e de mais nada,
// e `cliente_contatos` era `espacos_meus()` PURO -- nome, e-mail, telefone e
// cargo para qualquer membro da empresa. A regua D1 e "sem o verbo, sem linha".

test('4.1: cliente_documentos -- o CPF exige `ver_comercial` ALEM do escopo `tudo`', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme documento', ver: 'ver_comercial' });
  //  `documento` e normalizado pelo gatilho da 0055 (so alfanumerico, maiusculo).
  await db.query(
    `insert into public.cliente_documentos (espaco_id, cliente_id, documento, tipo)
     values ($1, $2, '52998224725', 'cpf')`,
    [a.espaco, a.cliente],
  );

  const DOCS_NO_ESPACO =
    'select count(*)::int as n from public.cliente_documentos where espaco_id = $1';
  // ANCORA POSITIVA: o documento existe e o dono o le -- INTEIRO.
  const doDono = await comoUsuario(db, a.dono, async () => {
    const { rows } = await db.query<{ documento: string }>(
      `select documento from public.cliente_documentos where espaco_id = $1`,
      [a.espaco],
    );
    return rows.map((r) => r.documento);
  });
  expect(doDono).toEqual(['52998224725']);
  // Quem tem `ver_comercial` com escopo `tudo` continua lendo: a perna de escopo
  // da 0055 e RESTRICAO deliberada e nao foi afrouxada.
  expect(await contarComo(db, a.comVer, DOCS_NO_ESPACO, [a.espaco])).toBe(1);
  // E quem NAO tem o verbo nao le -- mesmo com escopo `tudo`, que era a unica
  // guarda ate esta onda.
  expect(await contarComo(db, a.semVer, DOCS_NO_ESPACO, [a.espaco])).toBe(0);
  await db.close();
});

test('4.1: cliente_documentos -- `ver_comercial` com escopo `proprios` continua SEM o documento', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme documento escopo', ver: 'ver_comercial', escopo: 'proprios',
  });
  await db.query(
    `insert into public.cliente_documentos (espaco_id, cliente_id, documento, tipo)
     values ($1, $2, '52998224725', 'cpf')`,
    [a.espaco, a.cliente],
  );

  const DOCS_NO_ESPACO =
    'select count(*)::int as n from public.cliente_documentos where espaco_id = $1';
  // ANCORA POSITIVA: o documento existe e o dono o ve.
  expect(await contarComo(db, a.dono, DOCS_NO_ESPACO, [a.espaco])).toBe(1);
  //  E o VERBO NAO SUBSTITUI O ESCOPO: a perna `espacos_escopo_tudo()` da 0055
  // continua ali, e um `ver_comercial` de escopo `proprios` nao alcanca o CPF.
  // Sem este caso, trocar o `and` por um `or` entre as duas pernas ficaria verde.
  expect(await contarComo(db, a.comVer, DOCS_NO_ESPACO, [a.espaco])).toBe(0);
  await db.close();
});

test('8.1: cliente_contatos -- Comercial, Suporte e quem ATENDE leem; os outros, nao', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme contato', ver: 'ver_comercial' });
  await db.query(
    `insert into public.cliente_contatos (espaco_id, cliente_id, nome, email, telefone, cargo)
     values ($1, $2, 'Joana Prado', 'joana@padaria.local', '11999990000', 'Compras')`,
    [a.espaco, a.cliente],
  );

  const CONTATOS_NO_ESPACO =
    'select count(*)::int as n from public.cliente_contatos where espaco_id = $1';
  // ANCORA POSITIVA: o contato existe e o dono le nome, e-mail e telefone.
  const doDono = await comoUsuario(db, a.dono, async () => {
    const { rows } = await db.query<{ nome: string; email: string | null }>(
      `select nome, email from public.cliente_contatos where espaco_id = $1`,
      [a.espaco],
    );
    return rows;
  });
  expect(doDono).toEqual([{ nome: 'Joana Prado', email: 'joana@padaria.local' }]);
  // `ver_comercial` le (a ficha do cliente).
  expect(await contarComo(db, a.comVer, CONTATOS_NO_ESPACO, [a.espaco])).toBe(1);
  // E quem so tem `lancar` NAO le: era este o buraco -- `espacos_meus()` puro.
  expect(await contarComo(db, a.semVer, CONTATOS_NO_ESPACO, [a.espaco])).toBe(0);

  //  OS DOIS OUTROS CONSUMIDORES, um por vez e cada um no proprio cargo: a ficha
  // do chamado EMBUTE o contato (`lib/services/suporte.ts`), entao cobrar so
  // `ver_comercial` aqui esvaziaria o contato para quem precisa ligar de volta.
  const soSuporte = await membroCom(db, a, {
    nome: 'So suporte', verbos: cargoMinimoPara('ver_suporte'),
  });
  const soAtende = await membroCom(db, a, {
    nome: 'So atende', verbos: cargoMinimoPara('atender_chamados'),
  });
  expect(await contarComo(db, soSuporte, CONTATOS_NO_ESPACO, [a.espaco])).toBe(1);
  expect(await contarComo(db, soAtende, CONTATOS_NO_ESPACO, [a.espaco])).toBe(1);

  //  E UM QUARTO VERBO, DE OUTRO MODULO, NAO ABRE: `ver_faturamento` nao esta na
  // uniao. Sem este caso, uma perna escrita larga demais passaria verde.
  const soFaturamento = await membroCom(db, a, {
    nome: 'So faturamento contato', verbos: cargoMinimoPara('ver_faturamento'),
  });
  expect(await contarComo(db, soFaturamento, CONTATOS_NO_ESPACO, [a.espaco])).toBe(0);
  await db.close();
});
