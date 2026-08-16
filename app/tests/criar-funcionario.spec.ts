/**
 * `criar-funcionario` roda com `service_role` — ignora RLS por construção. As
 * duas peças mais perigosas da function (quem pode chamar, o que o corpo
 * precisa ter) foram por isso extraídas para módulos puros
 * (`autorizacao.ts`, `validacao.ts`) ao lado do `index.ts`, seguindo a mesma
 * separação de `consultor-ia/espaco.ts` e `verificar-cpf/comparar.ts`: o
 * handler é `Deno.serve` + rede (não testável em Node), a decisão em si é.
 *
 * ── O QUE ESTE ARQUIVO NÃO PROVA ────────────────────────────────────────────
 * A orquestração real com o Supabase (a consulta a `espaco_membros` rodar de
 * fato sob RLS do usuário, a criação do usuário, a compensação que apaga a
 * conta se o vínculo falhar, o retorno de `deleteUser` sendo conferido) não
 * roda aqui — isso exige o runtime Deno e uma instância Supabase de verdade.
 * Ver `task-6-report.md` (seção "Rodada de correção 1") para a lista
 * explícita do que ficou sem cobertura.
 *
 * ── ACHADO DA REVISÃO ADVERSARIAL (rodada de correção 1) ───────────────────
 * A primeira versão de `ehDonoDoEspaco` perguntava só "é dono DESTE espaço?".
 * Isso é a pergunta ERRADA: todo usuário do Volt pessoal é `dono` do PRÓPRIO
 * espaço pessoal (`handle_new_user()` v5 + backfill da 0022). Um usuário
 * comum passando `espaco_id: <o próprio uid>` seria aprovado de verdade. A
 * pergunta certa — testada abaixo — é "é dono de um espaço de EMPRESA?".
 */
import { test, expect } from 'playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ehDonoDoEspaco } from '../../supabase/functions/criar-funcionario/autorizacao';
import { validarCorpo } from '../../supabase/functions/criar-funcionario/validacao';

// CPF real de teste (mesmo usado em documento.spec.ts / documento-servidor.spec.ts).
const CPF_VALIDO = '529.982.247-25';

const CORPO_VALIDO = {
  espaco_id: '8f4a1c2e-1b3d-4e5f-a6b7-c8d9e0f1a2b3',
  nome: 'Fulano de Tal',
  email: 'fulano@empresa.com',
  cpf: CPF_VALIDO,
  data_nascimento: '1990-05-17',
};

// ── ehDonoDoEspaco ───────────────────────────────────────────────────────────

test('ehDonoDoEspaco: aceita dono de um espaço de EMPRESA', () => {
  expect(ehDonoDoEspaco({ papel: 'dono', espaco: { pessoal: false } })).toBe(true);
});

test('ehDonoDoEspaco: RECUSA dono de um espaço PESSOAL (o achado da revisão)', () => {
  // Todo usuário do Volt pessoal é 'dono' do próprio espaço pessoal
  // (handle_new_user v5 + backfill da 0022). Sem esta checagem, qualquer
  // usuário comum passaria o próprio uid como espaco_id e seria aprovado.
  expect(ehDonoDoEspaco({ papel: 'dono', espaco: { pessoal: true } })).toBe(false);
});

test('ehDonoDoEspaco: recusa um não-dono (papel "membro") de um espaço de empresa', () => {
  expect(ehDonoDoEspaco({ papel: 'membro', espaco: { pessoal: false } })).toBe(false);
});

test('ehDonoDoEspaco: recusa vínculo ausente (null ou undefined)', () => {
  // É o caso do `.maybeSingle()` sem linha: o usuário não é membro do espaço,
  // ou RLS não deixou ele enxergar a linha — os dois casos têm de recusar.
  expect(ehDonoDoEspaco(null)).toBe(false);
  expect(ehDonoDoEspaco(undefined)).toBe(false);
});

test('ehDonoDoEspaco: recusa quando o dado do espaço vem ausente/incompleto', () => {
  expect(ehDonoDoEspaco({ papel: 'dono', espaco: null })).toBe(false);
  // Simula falha de embed (chave nem presente na linha, não só `null`).
  const semEspaco = { papel: 'dono' } as unknown as Parameters<typeof ehDonoDoEspaco>[0];
  expect(ehDonoDoEspaco(semEspaco)).toBe(false);
});

test('ehDonoDoEspaco: recusa qualquer papel que não seja "dono", mesmo em espaço de empresa', () => {
  for (const papel of ['membro', 'convidado', 'admin', '', 'DONO', 'dono ']) {
    expect(
      ehDonoDoEspaco({ papel, espaco: { pessoal: false } }),
      `deveria recusar papel="${papel}"`,
    ).toBe(false);
  }
});

// ── validarCorpo ─────────────────────────────────────────────────────────────

test('validarCorpo: aceita um corpo completo e válido', () => {
  const resultado = validarCorpo(CORPO_VALIDO);
  expect(resultado.ok).toBe(true);
  if (resultado.ok) {
    expect(resultado.valor.espacoId).toBe(CORPO_VALIDO.espaco_id);
    expect(resultado.valor.email).toBe('fulano@empresa.com');
    expect(resultado.valor.cpfLimpo).toBe('52998224725');
  }
});

test('validarCorpo: recusa corpo sem campo obrigatório', () => {
  const campos = ['espaco_id', 'nome', 'email', 'cpf', 'data_nascimento'] as const;
  for (const campo of campos) {
    const corpo = { ...CORPO_VALIDO, [campo]: undefined };
    const resultado = validarCorpo(corpo);
    expect(resultado.ok, `deveria recusar sem "${campo}"`).toBe(false);
  }
});

test('validarCorpo: recusa campo em branco (só espaços)', () => {
  const resultado = validarCorpo({ ...CORPO_VALIDO, nome: '   ' });
  expect(resultado.ok).toBe(false);
});

test('validarCorpo: nome sai com trim (espaços nas pontas cortados)', () => {
  const resultado = validarCorpo({ ...CORPO_VALIDO, nome: '  Fulano de Tal  ' });
  expect(resultado.ok).toBe(true);
  if (resultado.ok) expect(resultado.valor.nome).toBe('Fulano de Tal');
});

test('validarCorpo: recusa CPF com dígito verificador errado', () => {
  // Último dígito trocado — mesmo formato, DV inválido.
  const resultado = validarCorpo({ ...CORPO_VALIDO, cpf: '529.982.247-26' });
  expect(resultado.ok).toBe(false);
  if (!resultado.ok) expect(resultado.erro).toContain('CPF');
});

test('validarCorpo: recusa corpo que não é objeto', () => {
  for (const corpo of [null, undefined, 'string', 42, []]) {
    expect(validarCorpo(corpo).ok, `deveria recusar: ${JSON.stringify(corpo)}`).toBe(false);
  }
});

test('validarCorpo: email é normalizado para minúsculas', () => {
  const resultado = validarCorpo({ ...CORPO_VALIDO, email: 'Fulano@Empresa.COM' });
  expect(resultado.ok).toBe(true);
  if (resultado.ok) expect(resultado.valor.email).toBe('fulano@empresa.com');
});

test('validarCorpo: recusa e-mail malformado', () => {
  for (const email of ['fulano@', 'fulano', '@empresa.com', 'fulano@empresa', 'fulano @empresa.com']) {
    const resultado = validarCorpo({ ...CORPO_VALIDO, email });
    expect(resultado.ok, `deveria recusar e-mail="${email}"`).toBe(false);
  }
});

test('validarCorpo: recusa campo com tipo errado (não-string), não só ausente', () => {
  // O endurecimento que vai além do brief: `123` e `{}` não são "ausentes" no
  // sentido de `undefined`, mas também não servem — `textoNaoVazio` trata
  // qualquer não-string como ausente, e é isso que este teste trava.
  expect(validarCorpo({ ...CORPO_VALIDO, espaco_id: 123 }).ok).toBe(false);
  expect(validarCorpo({ ...CORPO_VALIDO, nome: {} }).ok).toBe(false);
  expect(validarCorpo({ ...CORPO_VALIDO, email: ['fulano@empresa.com'] }).ok).toBe(false);
  expect(validarCorpo({ ...CORPO_VALIDO, cpf: 52998224725 }).ok).toBe(false);
  expect(validarCorpo({ ...CORPO_VALIDO, data_nascimento: null }).ok).toBe(false);
});

// ── Tripwire de texto: a consulta de autorização NUNCA usa sbAdmin ─────────
//
// LIMITE HONESTO: isto é um tripwire de TEXTO — mesmo padrão de
// `app/tests/sem-convite.spec.ts` e `app/tests/sem-medidor-inventado.spec.ts`
// — não uma prova de comportamento. Não roda a function, não fala com o
// Supabase. Um refactor deliberadamente hostil (renomear a variável, ou
// indireção via alias) passaria batido. Ainda assim pega o erro mais caro
// possível e mais realista: alguém trocando `sbUsuario` por `sbAdmin` na
// consulta a `espaco_membros`, o que tornaria a checagem de dono inútil —
// `service_role` enxerga TODAS as linhas de TODOS os espaços.

function raizDoRepo(): string {
  let dir = process.cwd();
  for (let i = 0; i < 5; i += 1) {
    if (existsSync(join(dir, 'supabase', 'functions', 'criar-funcionario', 'index.ts'))) return dir;
    dir = join(dir, '..');
  }
  throw new Error('não achei a raiz do repo subindo a partir de ' + process.cwd());
}

test('tripwire: a consulta a espaco_membros está pendurada em sbUsuario, não em sbAdmin', () => {
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'criar-funcionario', 'index.ts');
  const codigo = readFileSync(caminho, 'utf8');

  const ondeConsulta = codigo.indexOf(".from('espaco_membros')");
  expect(ondeConsulta, "a consulta a 'espaco_membros' sumiu do index.ts").toBeGreaterThan(0);

  // A ocorrência de `sbUsuario` mais próxima ANTES da consulta tem de estar
  // mais perto do que a ocorrência de `sbAdmin` mais próxima antes dela — ou
  // seja, é `sbUsuario` quem inicia a cadeia `.from(...)`.
  const posSbUsuario = codigo.lastIndexOf('sbUsuario', ondeConsulta);
  const posSbAdmin = codigo.lastIndexOf('sbAdmin', ondeConsulta);
  expect(posSbUsuario, 'nenhuma menção a sbUsuario antes da consulta a espaco_membros').toBeGreaterThan(-1);
  expect(
    posSbUsuario,
    'a consulta a espaco_membros parece pendurada em sbAdmin, não em sbUsuario — ' +
      'isso tornaria a checagem de dono inútil (service_role ignora RLS)',
  ).toBeGreaterThan(posSbAdmin);
});

test('tripwire: SUPABASE_SERVICE_ROLE_KEY só é lida DEPOIS do retorno 403', () => {
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'criar-funcionario', 'index.ts');
  const codigo = readFileSync(caminho, 'utf8');

  const ondeRetorna403 = codigo.indexOf("'Só o administrador da empresa pode criar contas.' }, 403)");
  const ondeServiceRole = codigo.indexOf("Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')");
  expect(ondeRetorna403, 'o retorno 403 sumiu ou mudou de texto no index.ts').toBeGreaterThan(-1);
  expect(ondeServiceRole, 'SUPABASE_SERVICE_ROLE_KEY sumiu do index.ts').toBeGreaterThan(-1);
  expect(
    ondeServiceRole,
    'service_role está sendo lido ANTES da checagem de dono — na prática isso não ' +
      'muda o comportamento (a chave só é usada depois), mas é o tipo de proximidade ' +
      'que facilita um próximo refactor usar service_role cedo demais por engano',
  ).toBeGreaterThan(ondeRetorna403);
});

// ── Tripwires da re-revisão da T6 (Parte 3) e do teto de contas (0029) ─────
//
// Mesmo limite honesto dos dois tripwires acima: leem o `index.ts` como
// texto, não executam a function. Pegam o refactor mais provável de
// reintroduzir cada achado, não qualquer forma possível de regressão.

test('tripwire: o embed espacos!inner(pessoal) está presente no select de espaco_membros', () => {
  // Achado da re-revisão da T6 (Parte 3.4): remover o embed deixa TODOS os
  // testes de `ehDonoDoEspaco` verdes (ela só decide a partir do que a
  // consulta devolve) e a function vira 403 para todo mundo — `vinculo.espaco`
  // some e `espaco?.pessoal === false` nunca bate. Só um tripwire de texto
  // pega isto, porque a função pura não tem como saber que o embed sumiu da
  // consulta que a alimenta.
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'criar-funcionario', 'index.ts');
  const codigo = readFileSync(caminho, 'utf8');
  expect(
    codigo,
    'o embed espacos!inner(pessoal) sumiu do select -- sem ele, ehDonoDoEspaco recebe ' +
      'espaco sempre ausente/incompleto e a function vira 403 para todo mundo',
  ).toContain('espaco:espacos!inner(pessoal)');
});

test('tripwire: o teto de contas (registrar_provisionamento_funcionario) é checado ANTES de criar o usuário', () => {
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'criar-funcionario', 'index.ts');
  const codigo = readFileSync(caminho, 'utf8');

  const ondeTeto = codigo.indexOf('registrar_provisionamento_funcionario');
  const ondeCreateUser = codigo.indexOf('auth.admin.createUser');
  expect(ondeTeto, 'a chamada ao RPC de teto de contas (0029) sumiu do index.ts').toBeGreaterThan(-1);
  expect(ondeCreateUser, 'a criação do usuário (auth.admin.createUser) sumiu do index.ts').toBeGreaterThan(-1);
  expect(
    ondeTeto,
    'o teto de contas precisa ser checado ANTES de criar o usuário -- senão o teto de ' +
      '20/hora não impede nada',
  ).toBeLessThan(ondeCreateUser);
});

test('tripwire: status 422 sozinho não basta para "já existe" -- precisa do regex também', () => {
  // Achado da re-revisão da T6 (Parte 3.1): o GoTrue usa 422 também para
  // senha fraca e e-mail malformado. `status === 422` SOZINHO (com `||` logo
  // depois) aprovava "já existe" para qualquer um desses -- ativamente
  // errado. Agora só conta quando 422 aparece em CONJUNTO (`&&`) com o regex.
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'criar-funcionario', 'index.ts');
  const codigo = readFileSync(caminho, 'utf8');

  expect(codigo, 'a checagem de status 422 sumiu do index.ts').toContain('status === 422');
  expect(
    codigo,
    '422 não pode aparecer sozinho seguido de `||` -- isso reintroduziria o achado da ' +
      'Parte 3.1 (422 de senha fraca / e-mail malformado virando "já existe")',
  ).not.toMatch(/status === 422\s*\|\|/);
  expect(
    codigo,
    '422 precisa estar em conjunto (&&) com o regex de mensagem',
  ).toMatch(/status === 422\s*&&/);
});

test('tripwire: novoId é zerado depois de uma compensação bem-sucedida (sem risco de dupla compensação)', () => {
  // Achado da re-revisão da T6 (Parte 3.2): sem zerar `novoId`, um throw
  // DEPOIS de uma compensação bem-sucedida faria o catch externo tentar
  // apagar de novo um usuário que já não existe, e registrar "ficou ÓRFÃO"
  // para ninguém. O padrão certo aparece nos DOIS pontos que chamam
  // `compensar()`: o branch de erro do passo 5 e o catch externo.
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'criar-funcionario', 'index.ts');
  const codigo = readFileSync(caminho, 'utf8');

  const ocorrencias = codigo.match(/if \(compensou\) novoId = null;/g) ?? [];
  expect(
    ocorrencias.length,
    'esperava "if (compensou) novoId = null;" nos dois pontos que chamam compensar()',
  ).toBeGreaterThanOrEqual(2);
});

test('tripwire: o 429 do teto de contas só sai quando o código da RPC é 54000', () => {
  // Achado da re-revisão da T6b (Importante 1): a primeira versão tratava
  // QUALQUER erro de `registrar_provisionamento_funcionario` como "teto
  // estourado" e sempre devolvia 429 -- mesma classe do achado do 422 (Parte
  // 3.1). Função inexistente depois de um rollback sem a Edge Function
  // revertida junto (ver `rollback/0029_down.sql`), erro de rede, RLS
  // quebrado: nenhum desses é "muitas contas criadas", e o 429 mentiria.
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'criar-funcionario', 'index.ts');
  const codigo = readFileSync(caminho, 'utf8');

  const ondeChamaRpc = codigo.indexOf("sbAdmin.rpc('registrar_provisionamento_funcionario'");
  // O STATUS de verdade (não uma menção em comentário, que também contém
  // "429" ao explicar o achado): o literal do `json(..., tetoEstourado ?
  // 429 : 500)`.
  const onde429 = codigo.indexOf('tetoEstourado ? 429 : 500', ondeChamaRpc);
  const onde54000 = codigo.indexOf("'54000'", ondeChamaRpc);

  expect(ondeChamaRpc, 'a chamada ao RPC de teto sumiu do index.ts').toBeGreaterThan(-1);
  expect(onde429, 'o retorno condicional 429/500 sumiu ou mudou de forma no index.ts').toBeGreaterThan(-1);
  expect(
    onde54000,
    'nenhuma checagem de errcode 54000 entre a chamada da RPC e o 429 -- qualquer erro viraria 429',
  ).toBeGreaterThan(-1);
  expect(onde54000, 'a checagem do código 54000 deveria vir ANTES do retorno 429').toBeLessThan(onde429);
});

test('tripwire: o catch externo captura o erro e registra discriminantes sem PII', () => {
  // Achado da re-revisão da T6 (Parte 3.3): antes, `catch { ... }` descartava
  // o erro por completo -- um 500 aqui era mudo no log. Agora `catch (err)`
  // captura e `discriminantesDeErro(err)` extrai só name/code (nunca a
  // `message`, que pode carregar CPF/e-mail).
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'criar-funcionario', 'index.ts');
  const codigo = readFileSync(caminho, 'utf8');

  expect(codigo, 'o catch externo deveria capturar o erro (catch (err)) para poder logar discriminantes').toContain(
    'catch (err)',
  );
  expect(codigo, 'discriminantesDeErro(err) sumiu do index.ts').toContain('discriminantesDeErro(err)');
  expect(codigo, 'o log de exceção não tratada deveria incluir name= e code=').toMatch(
    /name=\$\{erroNome\}\s*code=\$\{erroCodigo\}/,
  );
});
