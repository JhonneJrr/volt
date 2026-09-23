/**
 * O cargo ADMIN protegido (0050): toda empresa nasce com ele, o dono nasce
 * vinculado, e ele é renomeável mas NÃO apagável.
 *
 * Esta suíte tem quatro trabalhos, e o terceiro é o que um conselho
 * adversarial exigiu antes de a migration poder ser aplicada:
 *
 *  1. A MECÂNICA — coluna, gatilho, `criar_espaco_empresa` v6, retroativo.
 *  2. OS EXPLÍCITOS — `nivel = 1`, `escopo = 'tudo'`, os nove verbos e
 *     `protegido = true` têm de estar ESCRITOS, nunca vindos de default. Cada
 *     um tem teste próprio porque cada um distingue um erro concreto: com o
 *     default de `nivel` (5, `0044:43`) um gerente de nível 2 com
 *     `gerir_cargos` apagaria o Admin pela RLS da 0047 (`5 > 2`); com o
 *     default de `escopo` (`proprios`, `0030:80-87`) o cargo mentiria sobre o
 *     que é.
 *  3. A MEDIÇÃO DE NÃO-REGRESSÃO DE AUTORIDADE. Até a 0050 o dono NUNCA tinha
 *     cargo — `meu_nivel_de_cargo`/`verbos_do_meu_cargo`/`meu_escopo_de_cargo`
 *     (0044/0047) devolviam NULL para ele, e três migrations já em produção
 *     (0045, 0047 e a 0039/0041 da outorga) foram escritas sobre esse mundo. A
 *     0050 muda a invariante. Os dois testes "REGRESSÃO ..." abaixo replicam os
 *     cenários inteiros de `migration-0045.spec.ts` e `migration-0047.spec.ts`
 *     na ÉPOCA COMPLETA (com a 0050 aplicada) — os arquivos originais fixam a
 *     época em 45 e 47 e por construção NÃO enxergam esta migration.
 *     Consolidados em um teste por cenário de propósito: a força
 *     discriminatória caso a caso continua morando nos arquivos originais;
 *     aqui a pergunta é uma só — "dar cargo ao dono mudou alguma resposta?".
 *  4. O ROLLBACK desfaz as quatro frentes (gatilho, linhas, coluna, função).
 *
 * ⚠️ Delete barrado pela RLS volta ZERO LINHAS EM SILÊNCIO, nunca erro — as
 * provas negativas de DELETE são por CONTAGEM. Delete barrado pelo GATILHO
 * levanta `55000` — essas são por `erroDe`. A diferença entre as duas é
 * exatamente a diferença entre "não tem autoridade" e "a ação não existe".
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import type { PGlite } from '@electric-sql/pglite';
import {
  bancoComMigrationsReais,
  comoUsuario,
  criarUsuario,
  erroDe,
  pastaDasMigrations,
} from './helpers/pglite-rls';

const CNPJ_VALIDO = '33000167000101'; // Petrobras — mesmo fixture da 0022/0024/0028/0029/0033.
/** Segundo CNPJ válido — `espacos.cnpj` é único, e um teste cria DUAS empresas. */
const CNPJ_VALIDO_2 = '11222333000181'; // mesmo fixture da 0022/0030.

/** Os NOVE verbos do enum, na ordem em que a migration os escreve. */
const VERBOS_DO_ADMIN = [
  'lancar',
  'anexar_nota',
  'editar_proprio',
  'editar_alheio',
  'apagar_lancamento',
  'gerir_pessoas',
  'usar_consultor',
  'gerir_categorias',
  'gerir_cargos',
];

/**
 * Os verbos do Admin **hoje**, com o banco na última migration.
 *
 * A lista acima é a que a **0050 escreve**, e ela continua valendo para o teste
 * de época 49 (que aplica a 0050 à mão sobre um banco onde o enum ainda tem
 * nove valores). Esta é a lista de **agora**: a 0053 acrescentou
 * `aprovar_desconto` ao enum e a 0054 o concedeu ao Admin protegido, nos dois
 * lugares que criam o cargo — o backfill dos que já existem e a v7 de
 * `criar_espaco_empresa`, para os que ainda vão nascer. E a **0056**
 * acrescentou `gerir_contratos`, o **décimo primeiro**, com o backfill na
 * **0057** — a v7 de `criar_espaco_empresa` **não** precisou ser republicada
 * desta vez, porque ela concede `enum_range(null::public.permissao_cargo)`
 * desde a 0054 (`0054:1140-1168`), e esta foi a primeira fase a colher esse
 * investimento. E a **0059** acrescentou `faturar` e `creditar_fatura`, o
 * **décimo segundo** e o **décimo terceiro**, com a concessão retroativa no
 * Bloco J2 da **0060** — pelo mesmo motivo a v7 continuou intocada. E a
 * **0061** acrescentou `parametrizar_fiscal` e `gerir_clientes`, o **décimo
 * quarto** e o **décimo quinto**, com a concessão retroativa na **0062** —
 * de novo sem tocar a v7, pelo mesmo `enum_range`. E a **0063** acrescentou
 * `atender_chamados` e `gerir_suporte`, o **décimo sexto** e o **décimo
 * sétimo**, com a concessão retroativa na **0064**.
 *
 * **Por que o Admin recebe todo verbo novo:** o cargo é `nivel 1`, `escopo
 * tudo` e `protegido` — ele é o que a empresa entende por "pode tudo", e um
 * Admin a quem falta um verbo é um cargo mentindo sobre o que é (o mesmo
 * argumento que a 0050:197-199 usa contra o default). Quem acrescentar o
 * **décimo oitavo** verbo ao enum tem de vir aqui e à migration que o
 * concede — é para isso que o teste logo abaixo existe, e foi exatamente assim
 * que ele cobrou o décimo primeiro, o décimo segundo, o décimo terceiro e os
 * dois desta fase. E os OITO `ver_<modulo>` da fase Hierarquia entraram pela
 * mesma porta: enum na 0070, concessao a TODO cargo no BLOCO E da 0071.
 */
const VERBOS_DO_ADMIN_HOJE = [
  ...VERBOS_DO_ADMIN,
  'aprovar_desconto',
  'gerir_contratos',
  'faturar',
  'creditar_fatura',
  'parametrizar_fiscal',
  'gerir_clientes',
  'atender_chamados',
  'gerir_suporte',
  'baixar_titulo',
  'conciliar_banco',
  // Fase Hierarquia (23/09): a 0070 acrescentou os OITO `ver_<modulo>` ao
  // enum (um `alter type` por verbo, sozinho, por causa do 55P04) e o BLOCO E
  // da 0071 os concedeu a TODO cargo -- Admin protegido inclusive (D5:
  // ninguem perde acesso no deploy). Os cargos que ainda vao NASCER pegam os
  // oito pelo mesmo `enum_range` da v7 de `criar_espaco_empresa` (0054:1168),
  // que continua intocada.
  'ver_contas',
  'ver_orcamento',
  'ver_dre_analises',
  'ver_comercial',
  'ver_vendas',
  'ver_contratos',
  'ver_faturamento',
  'ver_suporte',
];

function arquivoRollback(nome: string): string {
  return readFileSync(join(pastaDasMigrations(), 'rollback', nome), 'utf8');
}

function arquivoMigration(nome: string): string {
  return readFileSync(join(pastaDasMigrations(), nome), 'utf8');
}

/** A 0050 aplicada à mão sobre um banco de época 49 — é como o retroativo é testado. */
const SQL_0050 = () => arquivoMigration('0050_cargo_admin_protegido.sql');

interface CargoAdmin {
  id: string;
  nome: string;
  nivel: number;
  escopo: string;
  /** Já em array ordenado — ver `PERMISSOES_TXT` sobre por que não vem pronto. */
  permissoes: string[];
  protegido: boolean;
}

/**
 * O PGlite devolve `permissao_cargo[]` como o LITERAL cru do Postgres
 * (`'{lancar,anexar_nota}'`), não como array de JS — não há decodificador de
 * array de ENUM no driver. Comparar isso com `string[]` falha com um diff
 * caractere a caractere que não diz nada. `array_to_string` no SQL resolve na
 * origem, e é por isso que toda leitura de `permissoes` desta suíte passa por
 * aqui.
 */
const PERMISSOES_TXT = `array_to_string(permissoes, ',') as permissoes`;

function verbosDe(bruto: string): string[] {
  return bruto === '' ? [] : bruto.split(',').sort();
}

async function adminDo(db: PGlite, espaco: string): Promise<CargoAdmin | undefined> {
  const { rows } = await db.query<Omit<CargoAdmin, 'permissoes'> & { permissoes: string }>(
    `select id, nome, nivel, escopo, ${PERMISSOES_TXT}, protegido
       from public.cargos where espaco_id = $1 and protegido`,
    [espaco],
  );
  const r = rows[0];
  return r === undefined ? undefined : { ...r, permissoes: verbosDe(r.permissoes) };
}

/** Uma empresa criada à mão (sem a RPC), com o dono SEM cargo — o mundo pré-0050. */
async function empresaSemAdmin(db: PGlite, marca: string) {
  const dono = await criarUsuario(db, { email: `dona-${marca}@a3a.local` });
  const { rows } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ($1, false) returning id`,
    [`Empresa ${marca}`],
  );
  const espaco = rows[0].id;
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`,
    [espaco, dono],
  );
  return { dono, espaco };
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. A coluna e o gatilho
// ─────────────────────────────────────────────────────────────────────────────

test('cargos.protegido nasce NOT NULL com default false -- cargo antigo continua apagável', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ is_nullable: string; column_default: string }>(
    `select is_nullable, column_default from information_schema.columns
      where table_schema = 'public' and table_name = 'cargos' and column_name = 'protegido'`,
  );
  expect(rows.length, 'a coluna existe').toBe(1);
  expect(rows[0].is_nullable).toBe('NO');
  expect(rows[0].column_default).toContain('false');
});

test('cargo NÃO protegido apaga limpo -- o gatilho não bloqueia o caso normal', async () => {
  const db = await bancoComMigrationsReais();
  const c = await empresaSemAdmin(db, 'normal');
  const { rows } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
     values ($1,'Analista','setor','{lancar}',5) returning id`,
    [c.espaco],
  );
  await comoUsuario(db, c.dono, async () => {
    await db.query(`delete from public.cargos where id = $1`, [rows[0].id]);
  });
  const { rows: sobrou } = await db.query(`select id from public.cargos where id = $1`, [rows[0].id]);
  expect(sobrou.length).toBe(0);
});

test('o DONO não apaga o cargo protegido -- 55000 do gatilho, e o cargo sobrevive', async () => {
  const db = await bancoComMigrationsReais();
  const dono = await criarUsuario(db, { email: 'dona-prot@a3a.local' });
  const { rows: esp } = await comoUsuario(db, dono, () =>
    db.query<{ criar_espaco_empresa: string }>(`select public.criar_espaco_empresa($1,$2)`, [
      'Empresa Protegida',
      CNPJ_VALIDO,
    ]),
  );
  const espaco = esp[0].criar_espaco_empresa;
  const admin = await adminDo(db, espaco);
  expect(admin, 'a RPC criou o Admin').toBeDefined();

  await comoUsuario(db, dono, async () => {
    // RLS aprova (ele é dono); quem recusa é o GATILHO. É por isso que a prova
    // aqui é por `erroDe` e não por contagem: 55000, não silêncio.
    const erro = await erroDe(() => db.query(`delete from public.cargos where id = $1`, [admin!.id]));
    expect(erro.code).toBe('55000');
    expect(erro.message).toContain('protegido');
  });
  expect(await adminDo(db, espaco), 'o Admin sobreviveu').toBeDefined();
});

test('o dono RENOMEIA o Admin -- protegido barra apagar, nunca editar', async () => {
  const db = await bancoComMigrationsReais();
  const dono = await criarUsuario(db, { email: 'dona-renome@a3a.local' });
  const { rows: esp } = await comoUsuario(db, dono, () =>
    db.query<{ criar_espaco_empresa: string }>(`select public.criar_espaco_empresa($1,$2)`, [
      'Empresa Renome',
      CNPJ_VALIDO,
    ]),
  );
  const espaco = esp[0].criar_espaco_empresa;
  const admin = (await adminDo(db, espaco))!;
  await comoUsuario(db, dono, async () => {
    await db.query(`update public.cargos set nome = 'Diretoria' where id = $1`, [admin.id]);
  });
  const depois = (await adminDo(db, espaco))!;
  expect(depois.nome).toBe('Diretoria');
  expect(depois.protegido, 'renomear não desmarca a proteção').toBe(true);
});

test('desmarcar protegido LIBERA o apagar -- a marca mede a linha, não carimba o cargo', async () => {
  const db = await bancoComMigrationsReais();
  const dono = await criarUsuario(db, { email: 'dona-desmarca@a3a.local' });
  const { rows: esp } = await comoUsuario(db, dono, () =>
    db.query<{ criar_espaco_empresa: string }>(`select public.criar_espaco_empresa($1,$2)`, [
      'Empresa Desmarca',
      CNPJ_VALIDO,
    ]),
  );
  const espaco = esp[0].criar_espaco_empresa;
  const admin = (await adminDo(db, espaco))!;
  await comoUsuario(db, dono, async () => {
    await db.query(`update public.cargos set protegido = false where id = $1`, [admin.id]);
    await db.query(`delete from public.cargos where id = $1`, [admin.id]);
  });
  const { rows } = await db.query(`select id from public.cargos where id = $1`, [admin.id]);
  expect(rows.length, 'o dono conseguiu mesmo apagar depois de desmarcar').toBe(0);
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. criar_espaco_empresa v6 — e os QUATRO explícitos
// ─────────────────────────────────────────────────────────────────────────────

test('a RPC cria o Admin com os QUATRO campos EXPLÍCITOS e vincula o dono na mesma transação', async () => {
  const db = await bancoComMigrationsReais();
  const dono = await criarUsuario(db, { email: 'dona-rpc@a3a.local' });
  const { rows: esp } = await comoUsuario(db, dono, () =>
    db.query<{ criar_espaco_empresa: string }>(`select public.criar_espaco_empresa($1,$2)`, [
      'Empresa RPC',
      CNPJ_VALIDO,
    ]),
  );
  const espaco = esp[0].criar_espaco_empresa;
  const admin = (await adminDo(db, espaco))!;

  expect(admin.nome).toBe('Admin');
  // `nivel = 1` é requisito de CORREÇÃO: com o default (5) um gerente de nível
  // 2 com `gerir_cargos` apagaria este cargo pela RLS da 0047 (`5 > 2`).
  expect(admin.nivel, 'nivel EXPLÍCITO 1, nunca o default 5 da 0044:43').toBe(1);
  // O default de `escopo` é `proprios` (0030:80-87) — um Admin assim mentiria.
  expect(admin.escopo, "escopo EXPLÍCITO 'tudo', nunca o default 'proprios'").toBe('tudo');
  expect(admin.protegido).toBe(true);
  expect(admin.permissoes, 'os verbos de hoje, nunca os três do default').toEqual(
    [...VERBOS_DO_ADMIN_HOJE].sort(),
  );

  const { rows: vinculo } = await db.query<{ cargo_id: string; papel: string }>(
    `select cargo_id, papel from public.espaco_membros where espaco_id = $1 and usuario_id = $2`,
    [espaco, dono],
  );
  expect(vinculo[0].papel).toBe('dono');
  expect(vinculo[0].cargo_id, 'o dono nasce JÁ vinculado ao Admin').toBe(admin.id);
});

test('os verbos do Admin cobrem o enum INTEIRO -- o guarda da lista fixa', async () => {
  // A migration escreve os verbos à mão (o brief exige explícito). O custo
  // disso é que um `alter type ... add value` futuro NÃO entra sozinho no
  // Admin. Este teste é o guarda: ele fica vermelho no dia em que o enum
  // crescer, o que é o sinal certo — uma checagem DENTRO da migration
  // quebraria a reaplicação dela depois desse dia.
  //
  // Foi exatamente o que aconteceu com `aprovar_desconto` (0053): este teste
  // ficou vermelho, e o conserto NÃO foi só acrescentar o nome à lista — foi a
  // 0054 conceder o verbo ao Admin protegido, nos dois lugares que o criam. O
  // teste acima (`admin.permissoes`) é quem prova essa metade; sem ela, esta
  // lista passaria a mentir sobre o cargo que existe no banco.
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ verbo: string }>(
    `select unnest(enum_range(null::public.permissao_cargo))::text as verbo`,
  );
  expect(rows.map((r) => r.verbo).sort()).toEqual([...VERBOS_DO_ADMIN_HOJE].sort());
});

test('a v6 não regride a v5 nem a v4: tipo_conta promovido e seed PJ intactos', async () => {
  const db = await bancoComMigrationsReais();
  const dono = await criarUsuario(db, { email: 'dona-v5@a3a.local' });
  const { rows: esp } = await comoUsuario(db, dono, () =>
    db.query<{ criar_espaco_empresa: string }>(`select public.criar_espaco_empresa($1,$2)`, [
      'Empresa Herança',
      CNPJ_VALIDO,
    ]),
  );
  const espaco = esp[0].criar_espaco_empresa;

  const { rows: perfil } = await db.query<{ tipo_conta: string }>(
    `select tipo_conta from public.perfis where id = $1`,
    [dono],
  );
  expect(perfil[0].tipo_conta, 'a promoção da 0033 continua').toBe('trabalho');

  const { rows: cat } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.categorias where espaco_id = $1`,
    [espaco],
  );
  expect(cat[0].n, 'as 7 categorias do seed PJ (0024) continuam').toBe(7);
  const { rows: contas } = await db.query<{ nome: string }>(
    `select nome from public.contas where espaco_id = $1`,
    [espaco],
  );
  expect(contas.map((c) => c.nome)).toEqual(['Caixa']);
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. O retroativo — provado aplicando a 0050 sobre um banco de época 49
// ─────────────────────────────────────────────────────────────────────────────

test('o retroativo alcança o dono de empresa SEM cargo, e só ele', async () => {
  const db = await bancoComMigrationsReais(49);

  const semCargo = await empresaSemAdmin(db, 'retro');

  // Uma segunda empresa cujo dono JÁ TEM cargo: escolha do cliente, não se
  // toca. (Sobrescrever escolha do cliente por migration é o que produziu o I3.)
  const comCargo = await empresaSemAdmin(db, 'jatem');
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
     values ($1,'Sócio-diretor','tudo','{lancar}',2) returning id`,
    [comCargo.espaco],
  );
  await db.query(`update public.espaco_membros set cargo_id = $1 where espaco_id = $2`, [
    cg[0].id,
    comCargo.espaco,
  ]);

  // O espaço PESSOAL que todo signup ganha (0007/0009) NÃO é empresa.
  const { rows: pess } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.espacos where pessoal`,
  );
  expect(pess[0].n, 'há espaço pessoal no banco para o retroativo poder errar').toBeGreaterThan(0);

  await db.exec(SQL_0050());

  const admin = await adminDo(db, semCargo.espaco);
  expect(admin, 'o dono sem cargo ganhou o Admin').toBeDefined();
  expect(admin!.nivel).toBe(1);
  expect(admin!.escopo).toBe('tudo');
  expect(admin!.permissoes).toEqual([...VERBOS_DO_ADMIN].sort());

  const { rows: vinculo } = await db.query<{ cargo_id: string }>(
    `select cargo_id from public.espaco_membros where espaco_id = $1 and usuario_id = $2`,
    [semCargo.espaco, semCargo.dono],
  );
  expect(vinculo[0].cargo_id).toBe(admin!.id);

  const { rows: intacto } = await db.query<{ cargo_id: string }>(
    `select cargo_id from public.espaco_membros where espaco_id = $1 and usuario_id = $2`,
    [comCargo.espaco, comCargo.dono],
  );
  expect(intacto[0].cargo_id, 'quem já tinha cargo não foi tocado').toBe(cg[0].id);
  expect(await adminDo(db, comCargo.espaco), 'e não ganhou um Admin por cima').toBeUndefined();

  // Nenhum cargo nasceu em espaço pessoal.
  const { rows: emPessoal } = await db.query<{ n: number }>(
    `select count(*)::int as n
       from public.cargos c join public.espacos e on e.id = c.espaco_id
      where e.pessoal`,
  );
  expect(emPessoal[0].n).toBe(0);
});

test('o retroativo é FAIL-CLOSED contra um cargo "Admin" do cliente -- nunca promove o que já existe', async () => {
  const db = await bancoComMigrationsReais(49);
  const c = await empresaSemAdmin(db, 'colisao');
  // Um cargo fraco do CLIENTE que por acaso se chama "admin". Reaproveitá-lo
  // (nível 1 + nove verbos + protegido) escalaria em silêncio quem o ocupa.
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
     values ($1,'admin','proprios','{lancar}',7) returning id`,
    [c.espaco],
  );

  const erro = await erroDe(() => db.exec(SQL_0050()));
  expect(erro.message).toContain('Admin');

  // O `exec` do PGlite roda o arquivo numa transação implícita: a migration
  // inteira reverteu. O cargo do cliente continua exatamente como estava, e a
  // coluna nem chegou a existir.
  const { rows: cargo } = await db.query<{ nivel: number; escopo: string; permissoes: string }>(
    `select nivel, escopo, ${PERMISSOES_TXT} from public.cargos where id = $1`,
    [cg[0].id],
  );
  expect({ ...cargo[0], permissoes: verbosDe(cargo[0].permissoes) }).toEqual({
    nivel: 7,
    escopo: 'proprios',
    permissoes: ['lancar'],
  });
  const { rows: col } = await db.query(
    `select 1 from information_schema.columns
      where table_schema='public' and table_name='cargos' and column_name='protegido'`,
  );
  expect(col.length, 'a transação implícita reverteu a migration inteira').toBe(0);
});

test('reaplicar a 0050 é idempotente -- não duplica Admin nem re-vincula errado', async () => {
  const db = await bancoComMigrationsReais(49);
  const c = await empresaSemAdmin(db, 'idem');
  await db.exec(SQL_0050());
  const primeiro = (await adminDo(db, c.espaco))!;
  await db.exec(SQL_0050());
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.cargos where espaco_id = $1 and protegido`,
    [c.espaco],
  );
  expect(rows[0].n, 'um Admin só').toBe(1);
  expect((await adminDo(db, c.espaco))!.id).toBe(primeiro.id);
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. A MEDIÇÃO: dar cargo ao dono não regride nenhuma invariante de autoridade
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Réplica do `cenarioHierarquia` de `migration-0045.spec.ts`, com UMA
 * diferença que é o ponto: aqui o dono é criado pela RPC v6, então ele TEM
 * cargo (o Admin, nível 1, escopo `tudo`, nove verbos) — o mundo que a 0050
 * cria e que a 0045 nunca viu.
 */
async function cenarioHierarquiaComAdmin(db: PGlite) {
  const dono = await criarUsuario(db, { email: 'dona-45@a3a.local' });
  const { rows: esp } = await comoUsuario(db, dono, () =>
    db.query<{ criar_espaco_empresa: string }>(`select public.criar_espaco_empresa($1,$2)`, [
      'Acme 45',
      CNPJ_VALIDO,
    ]),
  );
  const espaco = esp[0].criar_espaco_empresa;
  const admin = (await adminDo(db, espaco))!;

  const { rows: cgDir } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
     values ($1,'Diretor','tudo','{lancar,gerir_cargos,gerir_pessoas}',3) returning id`, [espaco],
  );
  const { rows: cgRH } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
     values ($1,'Diretor RH','setor','{lancar}',3) returning id`, [espaco],
  );
  const { rows: cgGer } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
     values ($1,'Gerente','setor','{lancar}',4) returning id`, [espaco],
  );
  const diretor = await criarUsuario(db, { email: 'dir-45@a3a.local' });
  const diretorRH = await criarUsuario(db, { email: 'rh-45@a3a.local' });
  const semCargo = await criarUsuario(db, { email: 'nada-45@a3a.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id)
     values ($1,$2,'lancador',$3), ($1,$4,'lancador',$5), ($1,$6,'lancador',null)`,
    [espaco, diretor, cgDir[0].id, diretorRH, cgRH[0].id, semCargo],
  );
  return {
    dono, espaco, diretor, diretorRH, semCargo, admin,
    cargoDiretor: cgDir[0].id, cargoRH: cgRH[0].id, cargoGerente: cgGer[0].id,
  };
}

test('REGRESSÃO 0045: as nove respostas da hierarquia de nível são IDÊNTICAS com o dono já tendo cargo', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenarioHierarquiaComAdmin(db);

  await comoUsuario(db, c.diretor, async () => {
    // (1) cria N4 — a DIREÇÃO da comparação (`>` e não `<`).
    await db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Supervisor','setor','{lancar}',4)`, [c.espaco]);
    // (2) NÃO cria N3 — a ESTRITEZA (`>` e não `>=`): o empate é o caso que separa.
    expect((await erroDe(() => db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Par','setor','{lancar}',3)`, [c.espaco]))).code).toBe('42501');
    // (3) NÃO promove N4 para N3 — o `with check` olha a linha NOVA.
    expect((await erroDe(() => db.query(
      `update public.cargos set nivel = 3 where id = $1`, [c.cargoGerente]))).code).toBe('42501');
    // (4) NÃO edita o próprio cargo — barrado pelo `using`, zero linhas, sem erro.
    await db.query(`update public.cargos set nome = 'Diretor Supremo' where id = $1`, [c.cargoDiretor]);
    // (6) NÃO apaga outro N3 — por contagem.
    await db.query(`delete from public.cargos where id = $1`, [c.cargoRH]);
    // (7) NÃO cria cargo com verbo que ele não tem.
    //  O verbo da armadilha passou a ser `apagar_lancamento`, e não
    //  `gerir_pessoas`: desde a 0071 o gatilho de coerência exige
    //  `gerir_cargos => gerir_pessoas`, então o Diretor TEM `gerir_pessoas` e
    //  ele deixou de ser um verbo que lhe falta. `apagar_lancamento` é do módulo
    //  base (sem `ver`), continua fora do cargo dele, e a perna medida é a
    //  mesma: subconjunto de verbos.
    expect((await erroDe(() => db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Cavalo de Troia','setor','{lancar,apagar_lancamento}',6)`, [c.espaco]))).code).toBe('42501');
    // (5) APAGA N4 — por último, para não estragar (3).
    await db.query(`delete from public.cargos where id = $1`, [c.cargoGerente]);
  });

  const { rows: sup } = await db.query(`select id from public.cargos where nome = 'Supervisor'`);
  expect(sup.length, '(1) o N4 foi criado').toBe(1);
  const { rows: par } = await db.query(`select id from public.cargos where nome = 'Par'`);
  expect(par.length, '(2) o N3 empatado NÃO foi criado').toBe(0);
  const { rows: ger } = await db.query<{ nivel: number }>(
    `select nivel from public.cargos where id = $1`, [c.cargoGerente]);
  expect(ger.length, '(5) o N4 foi apagado').toBe(0);
  const { rows: dir } = await db.query<{ nome: string }>(
    `select nome from public.cargos where id = $1`, [c.cargoDiretor]);
  expect(dir[0].nome, '(4) o próprio cargo não mudou').toBe('Diretor');
  const { rows: rh } = await db.query(`select id from public.cargos where id = $1`, [c.cargoRH]);
  expect(rh.length, '(6) o outro N3 sobreviveu').toBe(1);

  // (8) membro SEM cargo continua mudo — o null dos predicados barra.
  await comoUsuario(db, c.semCargo, async () => {
    expect((await erroDe(() => db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Qualquer','proprios','{lancar}',9)`, [c.espaco]))).code).toBe('42501');
  });
  // (9) quem tem nível mas não tem `gerir_cargos` não cria nada.
  await comoUsuario(db, c.diretorRH, async () => {
    expect((await erroDe(() => db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Assistente','proprios','{lancar}',6)`, [c.espaco]))).code).toBe('42501');
  });
});

test('REGRESSÃO 0045: o DONO continua criando N1 e apagando qualquer cargo -- agora tendo cargo próprio', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenarioHierarquiaComAdmin(db);
  await comoUsuario(db, c.dono, async () => {
    await db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Admin master','tudo','{lancar,gerir_cargos,gerir_pessoas}',1)`, [c.espaco]);
    await db.query(`delete from public.cargos where id = $1`, [c.cargoDiretor]);
  });
  const { rows: novo } = await db.query(`select id from public.cargos where nome = 'Admin master'`);
  expect(novo.length, 'o dono ainda cria nível 1 -- ter cargo próprio não o rebaixou').toBe(1);
  const { rows: sumiu } = await db.query(`select id from public.cargos where id = $1`, [c.cargoDiretor]);
  expect(sumiu.length).toBe(0);
});

/** Réplica do `cenarioEscopo` de `migration-0047.spec.ts`, com o dono JÁ com o Admin. */
async function cenarioEscopoComAdmin(db: PGlite) {
  const dono = await criarUsuario(db, { email: 'dona-47@a3a.local' });
  const { rows: esp } = await comoUsuario(db, dono, () =>
    db.query<{ criar_espaco_empresa: string }>(`select public.criar_espaco_empresa($1,$2)`, [
      'Acme 47',
      CNPJ_VALIDO,
    ]),
  );
  const espaco = esp[0].criar_espaco_empresa;
  const { rows: cgGer } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
     values ($1,'Gerente','setor','{lancar,gerir_cargos,gerir_pessoas}',3) returning id`, [espaco],
  );
  const { rows: cgAna } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
     values ($1,'Analista','setor','{lancar}',5) returning id`, [espaco],
  );
  const { rows: cgAud } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
     values ($1,'Auditor','tudo','{lancar}',5) returning id`, [espaco],
  );
  const gerente = await criarUsuario(db, { email: 'ger-47@a3a.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id)
     values ($1,$2,'lancador',$3)`, [espaco, gerente, cgGer[0].id],
  );
  return {
    dono, espaco, gerente,
    cargoGerente: cgGer[0].id, cargoAnalista: cgAna[0].id, cargoAuditor: cgAud[0].id,
  };
}

test('REGRESSÃO 0047: a contenção de ESCOPO responde igual com o dono já tendo cargo', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenarioEscopoComAdmin(db);

  await comoUsuario(db, c.gerente, async () => {
    // (1) não ALARGA um subordinado para `tudo` — o caminho do achado Critical.
    expect((await erroDe(() => db.query(
      `update public.cargos set escopo = 'tudo' where id = $1`, [c.cargoAnalista]))).code).toBe('42501');
    // (2) não CRIA cargo de escopo `tudo`.
    expect((await erroDe(() => db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Olheiro','tudo','{lancar}',6)`, [c.espaco]))).code).toBe('42501');
    // (3) não APAGA um cargo mais fraco de escopo MAIS LARGO — por contagem.
    await db.query(`delete from public.cargos where id = $1`, [c.cargoAuditor]);
    // (4) ESTREITA para `proprios` — o fluxo normal não quebrou.
    await db.query(`update public.cargos set escopo = 'proprios' where id = $1`, [c.cargoAnalista]);
    // (5) CRIA com escopo IGUAL — a perna é `<=`, nunca `<`.
    await db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Supervisor','setor','{lancar}',6)`, [c.espaco]);
  });

  const { rows: ana } = await db.query<{ escopo: string }>(
    `select escopo from public.cargos where id = $1`, [c.cargoAnalista]);
  expect(ana[0].escopo, '(1)+(4) alargar barrado, estreitar permitido').toBe('proprios');
  const { rows: olh } = await db.query(`select id from public.cargos where nome = 'Olheiro'`);
  expect(olh.length, '(2) nada criado com escopo mais largo').toBe(0);
  const { rows: aud } = await db.query(`select id from public.cargos where id = $1`, [c.cargoAuditor]);
  expect(aud.length, '(3) o cargo mais largo sobreviveu ao delete silencioso').toBe(1);
  const { rows: sup } = await db.query(`select id from public.cargos where nome = 'Supervisor'`);
  expect(sup.length, '(5) escopo igual passa').toBe(1);

  // E o dono continua alargando o que quiser — a perna nova nunca o alcança.
  await comoUsuario(db, c.dono, async () => {
    await db.query(`update public.cargos set escopo = 'tudo' where id = $1`, [c.cargoAnalista]);
  });
  const { rows: depois } = await db.query<{ escopo: string }>(
    `select escopo from public.cargos where id = $1`, [c.cargoAnalista]);
  expect(depois[0].escopo).toBe('tudo');
});

test('O ADMIN É INALCANÇÁVEL: um delegado forte NÃO apaga nem edita o cargo nível 1 -- e é a RLS que barra, antes do gatilho', async () => {
  // Este é o teste que `nivel = 1` existe para tornar verdadeiro. Com o default
  // (5), este mesmo delegado apagaria o Admin: a 0047 permite quando
  // `nivel_alvo > meu_nivel`, e `5 > 2`. Com 1, a RLS já nega — e a prova é
  // por CONTAGEM (delete barrado pelo `using` volta zero linhas em silêncio),
  // não por 55000: a segunda barreira (o gatilho) nem chega a ser consultada.
  const db = await bancoComMigrationsReais();
  const dono = await criarUsuario(db, { email: 'dona-alcance@a3a.local' });
  const { rows: esp } = await comoUsuario(db, dono, () =>
    db.query<{ criar_espaco_empresa: string }>(`select public.criar_espaco_empresa($1,$2)`, [
      'Empresa Alcance',
      CNPJ_VALIDO,
    ]),
  );
  const espaco = esp[0].criar_espaco_empresa;
  const admin = (await adminDo(db, espaco))!;

  // O delegado MAIS FORTE que pode existir abaixo do dono: nível 2, escopo
  // `tudo`, TODOS os verbos do enum de hoje.
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
     values ($1,'Braço Direito','tudo',$2,2) returning id`,
    [espaco, `{${VERBOS_DO_ADMIN_HOJE.join(',')}}`],
  );
  const braco = await criarUsuario(db, { email: 'braco@a3a.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id)
     values ($1,$2,'lancador',$3)`, [espaco, braco, cg[0].id],
  );

  await comoUsuario(db, braco, async () => {
    await db.query(`delete from public.cargos where id = $1`, [admin.id]);
    await db.query(`update public.cargos set nivel = 9 where id = $1`, [admin.id]);
    await db.query(`update public.cargos set protegido = false where id = $1`, [admin.id]);
  });

  const depois = (await adminDo(db, espaco))!;
  expect(depois, 'o Admin sobreviveu ao delete silencioso').toBeDefined();
  expect(depois.nivel, 'e não foi rebaixado para virar alvo').toBe(1);
  expect(depois.protegido, 'e a marca não foi removida').toBe(true);
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. O gatilho no caminho do cascade de `espacos` (o mesmo aviso da 0049)
// ─────────────────────────────────────────────────────────────────────────────

test('apagar o ESPAÇO esbarra no gatilho -- e o contorno documentado funciona', async () => {
  const db = await bancoComMigrationsReais();
  const dono = await criarUsuario(db, { email: 'dona-cascade@a3a.local' });
  const { rows: esp } = await comoUsuario(db, dono, () =>
    db.query<{ criar_espaco_empresa: string }>(`select public.criar_espaco_empresa($1,$2)`, [
      'Empresa Cascade',
      CNPJ_VALIDO,
    ]),
  );
  const espaco = esp[0].criar_espaco_empresa;

  // Como superusuário: nenhuma policy de DELETE existe em `espacos` (0022), e o
  // ponto aqui é o CASCADE, não a RLS.
  const erro = await erroDe(() => db.query(`delete from public.espacos where id = $1`, [espaco]));
  expect(erro.code, 'o gatilho estoura no meio do cascade -- exatamente como o da 0049').toBe('55000');
  const { rows: vivo } = await db.query(`select id from public.espacos where id = $1`, [espaco]);
  expect(vivo.length).toBe(1);

  // O contorno do cabeçalho da 0050: os DOIS gatilhos desabilitados dentro da
  // MESMA transação do delete (o da 0049 entra junto porque `setores` também
  // cascateia). `disable trigger` não sobrevive a um rollback.
  await db.exec(`
    begin;
    alter table public.cargos  disable trigger trg_impedir_apagar_cargo_protegido;
    alter table public.setores disable trigger trg_impedir_apagar_setor_em_uso;
    delete from public.espacos where id = '${espaco}';
    commit;
  `);
  const { rows: morto } = await db.query(`select id from public.espacos where id = $1`, [espaco]);
  expect(morto.length, 'com o contorno, o espaço vai embora inteiro').toBe(0);
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. O rollback desfaz as QUATRO frentes
// ─────────────────────────────────────────────────────────────────────────────

test('o rollback da 0050 desfaz gatilho, linhas, coluna e função -- as quatro frentes', async () => {
  const db = await bancoComMigrationsReais();
  const dono = await criarUsuario(db, { email: 'dona-rollback@a3a.local' });
  const { rows: esp } = await comoUsuario(db, dono, () =>
    db.query<{ criar_espaco_empresa: string }>(`select public.criar_espaco_empresa($1,$2)`, [
      'Empresa Rollback',
      CNPJ_VALIDO,
    ]),
  );
  const espaco = esp[0].criar_espaco_empresa;
  expect(await adminDo(db, espaco)).toBeDefined();

  await db.exec(arquivoRollback('0050_down.sql'));

  // (a) a coluna
  const { rows: col } = await db.query(
    `select 1 from information_schema.columns
      where table_schema='public' and table_name='cargos' and column_name='protegido'`,
  );
  expect(col.length, 'a coluna protegido sumiu').toBe(0);
  // (b) o gatilho e a função
  const { rows: trg } = await db.query(
    `select 1 from pg_trigger where tgname = 'trg_impedir_apagar_cargo_protegido'`,
  );
  expect(trg.length).toBe(0);
  const { rows: fn } = await db.query(
    `select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname='public' and p.proname='impedir_apagar_cargo_protegido'`,
  );
  expect(fn.length).toBe(0);
  // (c) as LINHAS do retroativo, e o vínculo do dono junto
  const { rows: cargos } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.cargos where espaco_id = $1`, [espaco]);
  expect(cargos[0].n, 'o Admin foi apagado').toBe(0);
  const { rows: vinculo } = await db.query<{ cargo_id: string | null }>(
    `select cargo_id from public.espaco_membros where espaco_id = $1 and usuario_id = $2`,
    [espaco, dono],
  );
  expect(vinculo[0].cargo_id, 'o dono voltou a ficar sem cargo, via on delete set null').toBeNull();

  // (d) a função volta à v5: cria empresa SEM Admin, mas ainda promove tipo_conta
  const outro = await criarUsuario(db, { email: 'dona-pos-rollback@a3a.local' });
  const { rows: esp2 } = await comoUsuario(db, outro, () =>
    db.query<{ criar_espaco_empresa: string }>(`select public.criar_espaco_empresa($1,$2)`, [
      'Empresa Pós Rollback',
      CNPJ_VALIDO_2,
    ]),
  );
  const { rows: semCargo } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.cargos where espaco_id = $1`,
    [esp2[0].criar_espaco_empresa],
  );
  expect(semCargo[0].n, 'a v5 não cria cargo nenhum').toBe(0);
  const { rows: perfil } = await db.query<{ tipo_conta: string }>(
    `select tipo_conta from public.perfis where id = $1`, [outro]);
  expect(perfil[0].tipo_conta, 'a promoção da 0033 NÃO é desfeita por este rollback').toBe('trabalho');
});
