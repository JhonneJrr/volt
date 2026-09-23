/**
 * Os sete verbos de permissão: ordem, rótulo e — o que importa de verdade —
 * PONTO DE APLICAÇÃO.
 *
 * ── Por que este arquivo não testa "palavra proibida no rótulo" ─────────────
 * A primeira versão deste spec (no plano) conferia que nenhum rótulo continha
 * /aprovar|DRE|concilia/. Isso prova só que o texto NÃO DIZ certas palavras —
 * não prova nada sobre mecanismo. Passaria com um verbo chamado `fechar_o_mes`
 * que não governa coisa nenhuma, que é exatamente a falha que a auditoria de
 * 2026-08-20 queria barrar ("checkbox que não governa nada é promessa falsa;
 * num controle de acesso, a pior espécie").
 *
 * O teste real é o inverso: para CADA verbo do enum, achar onde ele é
 * efetivamente consultado. Verbo sem ponto de aplicação só passa se estiver
 * DECLARADO abaixo, com motivo. Acrescentar um verbo novo sem mecanismo e sem
 * declaração deixa a suíte vermelha.
 *
 * ── O que conta como "ponto de aplicação" ──────────────────────────────────
 * Só as pastas onde um verbo pode ser IMPOSTO: o SQL do banco
 * (`supabase/migrations/`), as Edge Functions (`supabase/functions/`) e a
 * camada de backend do app (`app/src/lib/` — regra do projeto: `lib/` é a
 * única porta para o backend). `app/src/features/` fica DE FORA de propósito:
 * citar o verbo numa tela é texto, e texto foi justamente a confusão que este
 * teste veio substituir.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { expect, test } from 'playwright/test';
import {
  ESCOPOS,
  PERMISSOES,
  podeBaixarTitulo,
  podeConciliarBanco,
  podeMoverEntreContas,
  podeEditarTransacao,
  podeOutorgar,
  ROTULO_ESCOPO,
  ROTULO_PERMISSAO,
} from '../src/lib/permissoes';

/** Sobe a partir do cwd até achar a raiz do repositório (npm test roda de `app/`). */
function raizDoRepoParaEnum(): string {
  let dir = process.cwd();
  for (let i = 0; i < 5; i += 1) {
    if (existsSync(join(dir, 'supabase', 'migrations', '0030_setores_e_cargos.sql'))) return dir;
    dir = join(dir, '..');
  }
  throw new Error('0030_setores_e_cargos.sql não encontrada subindo a partir de ' + process.cwd());
}

/**
 * Lê `permissao_cargo` DIRETO das migrations — não uma cópia literal do
 * enum escrita aqui no teste. Achado da revisão (item 7b, onda de correção
 * 4+5): a versão anterior comparava `PERMISSOES` com uma lista hardcoded que,
 * na prática, era uma SEGUNDA CÓPIA de `PERMISSOES` — provava só que a lista
 * bate consigo mesma, nunca que bate com o BANCO. Um verbo acrescentado (ou
 * reordenado) na 0030 sem tocar `permissoes.ts`, ou vice-versa, deixava a
 * suíte verde.
 *
 * Lê primeiro a criação em 0030, depois aplica os `alter type ... add value`
 * de 0042 e posteriores para reconstruir o estado final do enum.
 */
function verbosDoEnumNoBanco(): string[] {
  const raiz = raizDoRepoParaEnum();
  const caminho0030 = join(raiz, 'supabase', 'migrations', '0030_setores_e_cargos.sql');
  const sql0030 = readFileSync(caminho0030, 'utf8');
  const bloco = sql0030.match(/create type public\.permissao_cargo as enum \(([\s\S]*?)\)/);
  if (!bloco) {
    throw new Error('enum public.permissao_cargo não encontrado em 0030_setores_e_cargos.sql');
  }
  let verbos = [...bloco[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);

  // Aplica alter type commands de migrations posteriores
  const migrationsDir = join(raiz, 'supabase', 'migrations');
  const migrations = readdirSync(migrationsDir)
    .filter((f) => f.match(/^[0-9]{4}_.*\.sql$/) && !f.includes('_down.sql'))
    .sort();

  for (const migrationFile of migrations) {
    const num = parseInt(migrationFile.substring(0, 4), 10);
    if (num <= 30) continue; // Pula 0030 e anteriores

    const caminho = join(migrationsDir, migrationFile);
    const sql = readFileSync(caminho, 'utf8');

    // Encontra `alter type public.permissao_cargo add value if not exists 'xxx'`
    const matches = [...sql.matchAll(/alter type public\.permissao_cargo add value if not exists '([a-z_]+)'/g)];
    for (const match of matches) {
      if (!verbos.includes(match[1])) {
        verbos.push(match[1]);
      }
    }
  }

  return verbos;
}

test('os verbos batem com o enum do banco, na mesma ordem', () => {
  expect([...PERMISSOES]).toEqual(verbosDoEnumNoBanco());
});

test('todo verbo tem rotulo em pt-BR, e nenhum rotulo sobra', () => {
  for (const p of PERMISSOES) {
    expect(ROTULO_PERMISSAO[p], `sem rotulo: ${p}`).toBeTruthy();
  }
  expect(Object.keys(ROTULO_PERMISSAO).sort()).toEqual([...PERMISSOES].sort());
});

test('os tres escopos tem rotulo', () => {
  expect([...ESCOPOS]).toEqual(['tudo', 'setor', 'proprios']);
  expect(Object.keys(ROTULO_ESCOPO).sort()).toEqual(['proprios', 'setor', 'tudo']);
});

// ─── O varredor ──────────────────────────────────────────────────────────────

/** Sobe a partir do cwd até achar a raiz do repositório (npm test roda de `app/`). */
function raizDoRepo(): string {
  let dir = process.cwd();
  for (let i = 0; i < 5; i += 1) {
    if (existsSync(join(dir, 'supabase', 'migrations')) && existsSync(join(dir, 'app', 'src'))) {
      return dir;
    }
    dir = join(dir, '..');
  }
  throw new Error('raiz do repositório não encontrada subindo a partir de ' + process.cwd());
}

const RAIZ = raizDoRepo();

/** As três pastas onde um verbo pode ser IMPOSTO — ver o cabeçalho. */
const ZONA_DE_MOTOR = [
  join('supabase', 'migrations'),
  join('supabase', 'functions'),
  join('app', 'src', 'lib'),
];

/**
 * Arquivos que DECLARAM o vocabulário em vez de aplicá-lo. Sem tirá-los da
 * conta, todo verbo teria "ponto de aplicação" só por existir: a 0030 cria o
 * enum e o default da coluna, a 0042 acrescenta valores de enum sem aplicá-los,
 * e `permissoes.ts` é a lista e os rótulos. `types/database.ts` NÃO entra aqui
 * porque importa a união de `permissoes.ts` em vez de repetir os literais — é o
 * mesmo problema, resolvido na origem.
 */
const DECLARACOES = [
  join('supabase', 'migrations', '0030_setores_e_cargos.sql'),
  join('supabase', 'migrations', '0042_verbos_de_gestao.sql'),
  // A 0050 escreve os NOVE verbos, um a um, no `insert` do cargo Admin (o
  // brief exige explícito: o default da coluna é `proprios` + três verbos, e um
  // Admin assim mentiria sobre o que é). Isso é PAYLOAD — a lista de verbos que
  // um cargo recebe —, nunca ponto de aplicação: nenhum `if` da 0050 pergunta
  // se alguém TEM um verbo. Sem esta linha os dois testes abaixo perdem a força
  // de uma vez: `usar_consultor` e `anexar_nota` ganhariam "ponto de aplicação"
  // de mentira (a exceção declarada viraria falsa), e todo verbo futuro
  // passaria no primeiro teste só por estar nesta lista.
  join('supabase', 'migrations', '0050_cargo_admin_protegido.sql'),
  // A 0070 (fase Hierarquia, 22/09) e a MESMA familia da 0030 e da 0042: ela so
  // acrescenta os oito `ver_<modulo>` ao enum, um `alter type` por verbo, e o
  // 55P04 a obriga a ser isso e mais nada. Declaracao, nao aplicacao -- nenhuma
  // linha dela pergunta se um cargo TEM o verbo. O ponto de aplicacao dos oito
  // e a 0071 (policies, views, RPCs, gatilho e a concessao em massa), que
  // continua DENTRO do corpus e e o que tira os oito de `MOTOR_PENDENTE` na
  // Task 7.
  join('supabase', 'migrations', '0070_verbos_ver_modulo.sql'),
  join('app', 'src', 'lib', 'permissoes.ts'),
];

const EXTENSOES = ['.sql', '.ts', '.tsx'];

function arquivosDe(dir: string): string[] {
  const saida: string[] = [];
  for (const entrada of readdirSync(dir, { withFileTypes: true })) {
    if (entrada.name === 'node_modules' || entrada.name.startsWith('.')) continue;
    const caminho = join(dir, entrada.name);
    if (entrada.isDirectory()) saida.push(...arquivosDe(caminho));
    else if (EXTENSOES.some((e) => entrada.name.endsWith(e))) saida.push(caminho);
  }
  return saida;
}

/**
 * Tira os comentários antes de procurar. Sem isto, a própria prosa que explica
 * a decisão ("`anexar_nota` fica sem aplicação") contaria como aplicação — e o
 * efeito colateral seria pior que o bug: gente apagando comentário para o CI
 * passar. O `--` só é comentário em SQL (`i--` em TS é decremento).
 */
function semComentarios(codigo: string, ehSql: boolean): string {
  const semBloco = codigo.replace(/\/\*[\s\S]*?\*\//g, ' ');
  return ehSql ? semBloco.replace(/--.*$/gm, ' ') : semBloco.replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const CORPUS = ZONA_DE_MOTOR.flatMap((pasta) => arquivosDe(join(RAIZ, pasta)))
  .map((absoluto) => ({ caminho: relative(RAIZ, absoluto), absoluto }))
  .filter(({ caminho }) => !DECLARACOES.includes(caminho))
  .map(({ caminho, absoluto }) => ({
    caminho,
    codigo: semComentarios(readFileSync(absoluto, 'utf8'), absoluto.endsWith('.sql')),
  }));

/** Onde o verbo aparece como palavra inteira, fora de comentário. */
function ondeSeAplica(verbo: string): string[] {
  const re = new RegExp(`(?<![a-z_])${verbo}(?![a-z_])`, 'i');
  return CORPUS.filter(({ codigo }) => re.test(codigo)).map(({ caminho }) => caminho);
}

// ─── As exceções, DECLARADAS ────────────────────────────────────────────────

/**
 * Verbo que entra no enum SEM ponto de aplicação, e isso é decisão registrada
 * do plano (2026-08-20, Divergência 4) — não descuido.
 */
const INERTE_POR_DECISAO: Record<string, string> = {
  anexar_nota:
    'A Edge Function `ler-nota` é chamada por qualquer pessoa logada, e restringi-la ' +
    'exigiria passar espaço e permissão numa function que hoje nem sabe o que é espaço. ' +
    'Cortar o verbo também não serve: o spec D6 o nomeia. Então ele fica DECLARADO — ' +
    'o checkbox existe, é gravado, e hoje não impede ninguém de fotografar nota. ' +
    'Isso vai escrito na tela do editor de cargo, não só aqui.',
};

/**
 * Verbo cujo motor ainda não existe, mas VAI existir — é o que separa esta
 * lista de `INERTE_POR_DECISAO` (onde a ausência de mecanismo é definitiva).
 * A maioria dos casos chega NESTA MESMA FASE, em Task posterior a esta; nem
 * todos: `usar_consultor` abaixo é uma exceção registrada, com prazo em
 * aberto — o dono decidiu ADIAR o motor (2026-08-22), não construí-lo agora
 * (o deploy da Edge Function `consultor-ia` exige o token de Management API,
 * que hoje devolve 401). Isso NÃO vira `INERTE_POR_DECISAO`: a Divergência 4
 * do plano continua querendo o mecanismo, só que depois do prazo desta fase.
 * Em QUALQUER um dos dois casos a entrada é TEMPORÁRIA: quando o motor entrar,
 * o teste logo abaixo fica vermelho de propósito e obriga a tirar o verbo
 * daqui. Lista que só cresce não vale nada.
 */
const MOTOR_PENDENTE: Record<string, string> = {
  // `gerir_pessoas` SAIU daqui na Task 5: `criar-funcionario` agora consulta
  // `espacos_onde_posso('gerir_pessoas')` e aceita dono OU o verbo. Foi o teste
  // logo abaixo ("a exceção declarada continua sendo verdade") que exigiu a
  // remoção — é para isso que ele existe.
  // `usar_consultor` SAIU daqui na Task 4 da Fase C: `consultor-ia/permissao.ts`
  // agora consulta `espacos_onde_posso('usar_consultor')` e aceita dono OU o
  // verbo, antes de qualquer chamada ao modelo. Foi o teste logo abaixo ("a
  // exceção declarada continua sendo verdade") que exigiu a remoção — é para
  // isso que ele existe. E a entrada apontava para uma "Task 6" que nunca
  // existiu (divergência registrada em ROADMAP PARTE 5.1, agora resolvida).
  // `gerir_categorias` SAIU daqui na Tarefa 2 (Fase Empresa 6): a 0043 agora
  // exige o verbo nas três policies de escrita de `categorias`. Foi o teste
  // logo abaixo ("a exceção declarada continua sendo verdade") que exigiu a
  // remoção — é para isso que ele existe.
  // `gerir_cargos` SAIU daqui na Tarefa 4 (Fase Empresa 6): a 0045 agora
  // exige o verbo (mais nível estrito e subconjunto de verbos) nas três
  // policies de escrita de `cargos`. Foi o teste logo abaixo ("a exceção
  // declarada continua sendo verdade") que exigiu a remoção.

  // Fase Hierarquia (22/09): os OITO verbos de leitura por modulo entram pela
  // 0070 (que e so o `alter type`, sozinho, por causa do 55P04). O ponto de
  // aplicacao de todos e a 0071 -- as policies de SELECT, as duas views de
  // escolha, as sete RPCs e o gatilho de coerencia. As entradas abaixo SAEM
  // na Task 7, e o teste "a excecao declarada continua sendo verdade" e quem
  // obriga a tirar.
  //  `ver_dre_analises` NAO tem tabela propria: DRE e Analises somam
  // `transacoes`, que continua recortada so por escopo. O ponto de aplicacao
  // dele na 0071 e a CONCESSAO EM MASSA (BLOCO E) e a assercao G2 (BLOCO G) --
  // codigo executavel que o nomeia. Ele NAO esta no gatilho de coerencia: o
  // modulo `dre_analises` nao tem acoes. O motor de NAVEGACAO (aba, rota,
  // blocos do Painel) vive no cliente, e `lib/permissoes.ts` e DECLARACAO, fora
  // do corpus deste varredor.
  ver_dre_analises: 'motor na 0071: concessao em massa (BLOCO E) e assercao G2; a navegacao fica no cliente',
  //  `ver_comercial`, `ver_vendas` e `ver_contratos` SAIRAM daqui na Task 3, e
  // NAO na Task 7 como o comentario acima previa: o BLOCO A da 0071 ja e o
  // motor dos tres (policies de `pedidos`, `contratos` + as tres filhas e
  // `oportunidades`). Foi o teste logo abaixo ("a excecao declarada continua
  // sendo verdade") que exigiu a remocao no instante em que o motor chegou --
  // e para isso que ele existe. Os cinco que sobram saem quando o bloco deles
  // entrar (Tasks 4-7).
  //  `ver_faturamento`, `ver_suporte` e `ver_orcamento` SAIRAM daqui na Task 4,
  // pelo mesmo motivo e pelo mesmo teste: o BLOCO B da 0071 ja e o motor dos
  // tres (policies de `faturas`/`fatura_itens`, `chamados`, e `orcamentos`/
  // `metas`). As RPCs de Faturamento e de Suporte que ainda faltam entram na
  // Task 6 e NAO mudam isto -- o verbo ja governa linha de banco hoje.
  //  `ver_contas` SAIU daqui na Task 5, pelo mesmo motivo e pelo mesmo teste: o
  // BLOCO C da 0071 ja e o motor dele (policies de `contas` e `fornecedores`,
  // mais a uniao de `contas_para_escolha`). `conciliacoes` continua DELEGANDO a
  // `contas` por `exists` -- ela nao repete o verbo, e isso e desenho, nao
  // omissao. As RPCs de conta que faltam entram na Task 6 e NAO mudam isto.
  // Sobra `ver_dre_analises` (Task 7).
};

const DECLARADOS: Record<string, string> = { ...INERTE_POR_DECISAO, ...MOTOR_PENDENTE };

test('todo verbo tem ponto de aplicacao — ou uma excecao declarada', () => {
  for (const verbo of PERMISSOES) {
    if (verbo in DECLARADOS) continue;
    expect(
      ondeSeAplica(verbo),
      `o verbo "${verbo}" não é consultado em lugar nenhum de ${ZONA_DE_MOTOR.join(', ')}.\n\n` +
        'Um checkbox que não governa nada é promessa falsa — num controle de acesso, a pior ' +
        'espécie. Ou o verbo ganha mecanismo, ou entra em INERTE_POR_DECISAO / MOTOR_PENDENTE ' +
        '(neste arquivo) com o motivo escrito.',
    ).not.toEqual([]);
  }
});

test('a excecao declarada continua sendo verdade — ninguem ganhou motor calado', () => {
  for (const [verbo, motivo] of Object.entries(DECLARADOS)) {
    expect(
      ondeSeAplica(verbo),
      `"${verbo}" está declarado como SEM ponto de aplicação (${motivo}), mas passou a ser ` +
        'consultado no código.\n\nSe o mecanismo chegou: tire o verbo de INERTE_POR_DECISAO / ' +
        'MOTOR_PENDENTE — a declaração virou mentira e o teste está avisando.',
    ).toEqual([]);
  }
});

test('nao sobra excecao para verbo que nao existe', () => {
  for (const verbo of Object.keys(DECLARADOS)) {
    expect(
      (PERMISSOES as readonly string[]).includes(verbo),
      `"${verbo}" está na lista de exceção mas não é um verbo do enum`,
    ).toBe(true);
  }
  // As duas listas não podem se sobrepor: um verbo é inerte POR DECISÃO ou está
  // esperando motor — nunca as duas coisas.
  for (const verbo of Object.keys(MOTOR_PENDENTE)) {
    expect(verbo in INERTE_POR_DECISAO, `"${verbo}" está nas duas listas`).toBe(false);
  }
});

// ─── `podeOutorgar` — o espelho CLIENTE de `public.pode_outorgar_cargo` ─────
//
// Os mesmos SEIS vereditos de `app/tests/migration-0039.spec.ts` (Task 2),
// lado a lado de propósito: quem revisa consegue comparar os dois arquivos e
// ver a MESMA regra escrita duas vezes, banco e cliente. `podeOutorgar` é só
// o espelho de EXIBIÇÃO — nunca a defesa (essa é a RPC, ver o docblock em
// `lib/permissoes.ts`).

const CARGO_GERENTE = { escopo: 'setor' as const, permissoes: ['lancar', 'gerir_pessoas'] as const };
const CARGO_DIRETOR = { escopo: 'tudo' as const, permissoes: ['lancar'] as const };
const CARGO_AUDITOR = { escopo: 'setor' as const, permissoes: ['lancar', 'apagar_lancamento'] as const };
const SETOR_COMERCIAL = 'setor-comercial';
const SETOR_OPERACOES = 'setor-operacoes';

test('podeOutorgar: o dono outorga qualquer cargo e qualquer setor', () => {
  expect(podeOutorgar(null, CARGO_DIRETOR, null, SETOR_OPERACOES, true)).toBe(true);
});

test('podeOutorgar: gerente NAO outorga fora do proprio setor', () => {
  expect(podeOutorgar(CARGO_GERENTE, null, SETOR_COMERCIAL, SETOR_OPERACOES, false)).toBe(false);
});

test('podeOutorgar: gerente NAO outorga permissao que ele nao tem', () => {
  expect(podeOutorgar(CARGO_GERENTE, CARGO_AUDITOR, SETOR_COMERCIAL, SETOR_COMERCIAL, false)).toBe(false);
});

test('podeOutorgar: gerente NAO outorga escopo maior que o dele -- setor nao da tudo', () => {
  expect(podeOutorgar(CARGO_GERENTE, CARGO_DIRETOR, SETOR_COMERCIAL, SETOR_COMERCIAL, false)).toBe(false);
});

test('podeOutorgar: dado faltando (sem cargo proprio) nao outorga um cargo com permissao nenhuma', () => {
  // Espelha "sem sessao, pode_outorgar_cargo devolve false" da 0039: sem o
  // PRÓPRIO cargo resolvido, `cargoNaoMaiorQue` trata `meu` como o mais
  // restrito possível (zero permissões, escopo mínimo) -- um alvo com
  // QUALQUER permissão real não cabe nisso.
  expect(podeOutorgar(null, CARGO_GERENTE, null, null, false)).toBe(false);
});

test('podeOutorgar: "desligado" (sem cargo proprio resolvido) tambem nao outorga nada', () => {
  // Não há eixo `ativo` neste espelho -- `podeAdministrar` (PessoasPage) já
  // decide ANTES de chamar `podeOutorgar` se o próprio usuário administra
  // (verbo `gerir_pessoas` + não é a própria linha); um membro desligado
  // nunca chega a montar o `<select>` que consulta esta função. O que SOBRA
  // para provar aqui é a mesma garantia fail-closed do caso anterior: sem
  // `meuCargo`, nenhum cargo com permissão real passa.
  expect(podeOutorgar(null, CARGO_AUDITOR, SETOR_COMERCIAL, SETOR_COMERCIAL, false)).toBe(false);
});

test('podeOutorgar: gerente TROCA setor implicito (nulo) e cargo dentro do proprio alcance', () => {
  // A positiva que falta acima: gerente outorga o PRÓPRIO cargo (não maior
  // que ele mesmo) dentro do próprio setor -- é o caso comum da tela.
  expect(podeOutorgar(CARGO_GERENTE, CARGO_GERENTE, SETOR_COMERCIAL, SETOR_COMERCIAL, false)).toBe(true);
  expect(podeOutorgar(CARGO_GERENTE, null, SETOR_COMERCIAL, null, false)).toBe(true);
});

// ─── `podeEditarTransacao` — o espelho CLIENTE da policy de UPDATE da 0032 ──
//
// Ajustes pós-teste (02/09): a policy `transacoes_update` libera dono,
// `editar_alheio`, ou autor com `editar_proprio`. Quem não passa recebe 0
// linhas (PGRST116). Este espelho decide só o que a lista OFERECE.

const EU = 'usuario-eu';
const COLEGA = 'usuario-colega';

test('podeEditarTransacao: dono edita qualquer lançamento, mesmo sem cargo', () => {
  expect(podeEditarTransacao({ criado_por: COLEGA }, { papel: 'dono', permissoes: null }, EU)).toBe(true);
});

test('podeEditarTransacao: editar_alheio libera o lançamento do colega', () => {
  expect(
    podeEditarTransacao({ criado_por: COLEGA }, { papel: 'lancador', permissoes: ['lancar', 'editar_alheio'] }, EU),
  ).toBe(true);
});

test('podeEditarTransacao: editar_proprio so libera o que EU lancei -- o do colega fica fechado', () => {
  const vinculo = { papel: 'lancador' as const, permissoes: ['lancar', 'editar_proprio'] as const };
  expect(podeEditarTransacao({ criado_por: EU }, { ...vinculo, permissoes: [...vinculo.permissoes] }, EU)).toBe(true);
  expect(podeEditarTransacao({ criado_por: COLEGA }, { ...vinculo, permissoes: [...vinculo.permissoes] }, EU)).toBe(
    false,
  );
});

test('podeEditarTransacao: sem vinculo resolvido (null) nunca oferece -- fail-closed', () => {
  expect(podeEditarTransacao({ criado_por: EU }, null, EU)).toBe(false);
  // Autor sem `editar_proprio` também não: o verbo é o que libera, não a autoria.
  expect(podeEditarTransacao({ criado_por: EU }, { papel: 'lancador', permissoes: ['lancar'] }, EU)).toBe(false);
});

test('o varredor esta lendo codigo de verdade (ancora)', () => {
  // Sem esta âncora, um caminho errado esvaziaria o CORPUS e as asserções de
  // exceção passariam no vácuo.
  expect(CORPUS.length, 'o varredor não achou arquivo nenhum').toBeGreaterThan(20);

  const motor = CORPUS.find((a) => a.caminho.endsWith('0032_motor_de_permissao.sql'));
  expect(motor, 'a 0032 (o motor de permissão) não entrou no CORPUS').toBeTruthy();
  expect(
    motor?.codigo,
    'a 0032 entrou vazia — o removedor de comentários comeu o SQL inteiro?',
  ).toContain('espacos_onde_posso');

  // E as declarações estão MESMO fora — se a 0030 fosse varrida, todo verbo
  // teria "ponto de aplicação" só por o enum existir.
  for (const declaracao of DECLARACOES) {
    expect(existsSync(join(RAIZ, declaracao)), `declaração sumiu: ${declaracao}`).toBe(true);
    expect(
      CORPUS.some((a) => a.caminho === declaracao),
      `${declaracao} deveria estar fora do CORPUS`,
    ).toBe(false);
  }
});


// ── T21 rodada 1: podeBaixarTitulo espelha posso_no_setor(..., 'baixar_titulo') ──

test('podeBaixarTitulo: o dono baixa qualquer titulo; sem vinculo, ninguem baixa', () => {
  const dono = { papel: 'dono' as const, permissoes: null, escopo: 'tudo', setorId: null };
  // Ancora positiva: o dono passa, com e sem setor no titulo.
  expect(podeBaixarTitulo(dono, { setor_id: 's1' })).toBe(true);
  expect(podeBaixarTitulo(dono, { setor_id: null })).toBe(true);
  // Fail-closed.
  expect(podeBaixarTitulo(null, { setor_id: null })).toBe(false);
});

test('podeBaixarTitulo: o VERBO e a alcada -- sem baixar_titulo nao baixa, nem com editar_alheio', () => {
  const com = { papel: 'financeiro' as const, permissoes: ['baixar_titulo' as const], escopo: 'setor', setorId: 's1' };
  const sem = { papel: 'financeiro' as const, permissoes: ['editar_alheio' as const, 'editar_proprio' as const], escopo: 'tudo', setorId: 's1' };
  expect(podeBaixarTitulo(com, { setor_id: 's1' })).toBe(true);
  expect(podeBaixarTitulo(sem, { setor_id: 's1' })).toBe(false);
  expect(podeBaixarTitulo(sem, { setor_id: null })).toBe(false);
});

test('podeBaixarTitulo: o ALCANCE -- setor nulo passa, escopo tudo passa, setor alheio nao', () => {
  const doSetor = { papel: 'financeiro' as const, permissoes: ['baixar_titulo' as const], escopo: 'setor', setorId: 's1' };
  const deTudo = { ...doSetor, escopo: 'tudo' };
  expect(podeBaixarTitulo(doSetor, { setor_id: null })).toBe(true);
  expect(podeBaixarTitulo(doSetor, { setor_id: 's1' })).toBe(true);
  expect(podeBaixarTitulo(doSetor, { setor_id: 's2' })).toBe(false);
  expect(podeBaixarTitulo(deTudo, { setor_id: 's2' })).toBe(true);
});

// ── T21 rodada 2: os TRES escopos de `escopo_cargo` (0030), como `meus_setores` (0032:137-151) ──

const COM_VERBO = ['baixar_titulo' as const];
const SEM_VERBO = ['editar_alheio' as const];
for (const escopo of ['tudo', 'setor', 'proprios'] as const) {
  test(`podeBaixarTitulo: escopo ${escopo} -- verbo, setor proprio, setor alheio e setor nulo`, () => {
    // Ancora: o dono passa em todos os casos, com o mesmo titulo.
    const dono = { papel: 'dono' as const, permissoes: null, escopo: 'tudo', setorId: null };
    expect(podeBaixarTitulo(dono, { setor_id: 's2' })).toBe(true);

    const com = { papel: 'financeiro' as const, permissoes: COM_VERBO, escopo, setorId: 's1' };
    const sem = { ...com, permissoes: SEM_VERBO };
    // Sem o verbo, nenhum escopo salva -- nem o setor nulo.
    expect(podeBaixarTitulo(sem, { setor_id: null })).toBe(false);
    expect(podeBaixarTitulo(sem, { setor_id: 's1' })).toBe(false);
    // Com o verbo, o setor nulo passa em qualquer escopo (o nulo dispensa a prova de setor).
    expect(podeBaixarTitulo(com, { setor_id: null })).toBe(true);
    // O proprio setor: so `tudo` e `setor` alcancam. `proprios` NAO esta em `meus_setores`.
    expect(podeBaixarTitulo(com, { setor_id: 's1' })).toBe(escopo !== 'proprios');
    // Setor alheio: so `tudo`.
    expect(podeBaixarTitulo(com, { setor_id: 's2' })).toBe(escopo === 'tudo');
  });
}

// ── T22: os espelhos de conciliar e de mover dinheiro entre contas ──────────

test('podeConciliarBanco: verbo conciliar_banco E escopo tudo (0068, bloco 6); fail-closed', () => {
  const dono = { papel: 'dono' as const, permissoes: null, escopo: 'tudo' };
  const comTudo = { papel: 'financeiro' as const, permissoes: ['conciliar_banco' as const], escopo: 'tudo' };
  // ANCORA POSITIVA: o dono e quem tem o verbo com escopo tudo passam.
  expect(podeConciliarBanco(dono)).toBe(true);
  expect(podeConciliarBanco(comTudo)).toBe(true);
  // O verbo sem escopo de empresa inteira NAO passa (a RPC levanta 55000).
  expect(podeConciliarBanco({ ...comTudo, escopo: 'setor' })).toBe(false);
  // Escopo tudo sem o verbo NAO passa (42501), nem com baixar_titulo.
  expect(podeConciliarBanco({ ...comTudo, permissoes: ['baixar_titulo' as const] })).toBe(false);
  expect(podeConciliarBanco(null)).toBe(false);
});

test('podeMoverEntreContas: dono ou o verbo lancar (transferir_entre_contas); escopo nao entra', () => {
  const comLancar = { papel: 'financeiro' as const, permissoes: ['lancar' as const], escopo: 'proprios' };
  expect(podeMoverEntreContas({ papel: 'dono' as const, permissoes: null, escopo: 'tudo' })).toBe(true);
  expect(podeMoverEntreContas(comLancar)).toBe(true);
  expect(podeMoverEntreContas({ ...comLancar, permissoes: ['baixar_titulo' as const, 'conciliar_banco' as const] })).toBe(false);
  expect(podeMoverEntreContas(null)).toBe(false);
});
