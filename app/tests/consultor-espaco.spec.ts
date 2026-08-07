/**
 * Tripwire: o Consultor IA não pode somar espaços.
 *
 * Depois da migration 0024 (`usuario_id → espaco_id` nas SEIS tabelas
 * financeiras), o RLS deixou de ser o `where` e virou o teto: um membro de dois
 * espaços passa nas policies dos DOIS. A Edge Function `consultor-ia` lia
 * `contas`, `categorias`, `transacoes`, `orcamentos`, `metas` e `aportes` sem
 * NENHUM filtro de dono, confiando no RLS — o que somaria o caixa da empresa ao
 * bolso pessoal e responderia a um funcionário convidado o total de tudo que ele
 * alcança. O risco não é só vazamento: é MISTURA silenciosa, bem mais difícil de
 * achar depois.
 *
 * A function roda em Deno, fala com o Gemini e com o Postgres — não há como
 * exercitá-la aqui sem rede. Então este arquivo prova duas coisas de formas
 * diferentes:
 *
 *   1) TEXTO (tripwire): toda cadeia `.from('<uma das 6>')` no `index.ts` tem
 *      `.eq('espaco_id', ...)`. E o inverso: `conversas`, `mensagens`,
 *      `fatos_usuario` e `consultor_insights` NÃO ganharam filtro de espaço —
 *      elas não foram re-chaveadas, são pessoais por decisão da spec, e um
 *      `espaco_id` ali quebraria em runtime (Postgres 42703, coluna inexistente).
 *   2) COMPORTAMENTO: `lerEspacoId` (extraída para `espaco.ts` justamente para
 *      ser testável) roda de verdade, com casos reais de corpo malformado.
 *
 * LIMITE HONESTO do item 1: é texto, não execução. Um `const t = 'contas'` com
 * `.from(t)` passaria batido. Ainda assim pega 100% do caso realista — alguém
 * acrescentando uma query nova do jeito óbvio —, que é exatamente o cenário
 * temido. O parser abaixo é um scanner de cadeia de métodos (não um regex
 * ganancioso) justamente para não confundir a query VIZINHA dentro de um
 * `Promise.all([...])` com a que está sendo auditada.
 */
import { test, expect } from 'playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ERRO_ESPACO_INVALIDO, lerEspacoId } from '../../supabase/functions/consultor-ia/espaco';

/** Sobe a partir do cwd até achar a raiz do repo (npm test roda de `app/`). */
function raizDoRepo(): string {
  let dir = process.cwd();
  for (let i = 0; i < 5; i += 1) {
    if (existsSync(join(dir, 'supabase', 'functions', 'consultor-ia', 'index.ts'))) return dir;
    dir = join(dir, '..');
  }
  throw new Error('não achei a raiz do repo subindo a partir de ' + process.cwd());
}

const RAIZ = raizDoRepo();
const CAMINHO_FUNCTION = join(RAIZ, 'supabase', 'functions', 'consultor-ia', 'index.ts');

/**
 * Remove comentários antes de procurar. Sem isto, a própria prosa que explica a
 * decisão (o bloco "ESPAÇO" no topo do `index.ts`, que cita as quatro tabelas
 * pessoais) derrubaria os testes — e o efeito colateral seria pior que o bug:
 * gente apagando o comentário para o CI passar.
 */
function semComentarios(codigo: string): string {
  return codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/**
 * Fim da cadeia de métodos que começa em `inicio` (índice do `.` de `.from(`).
 *
 * Consome `.metodo(...)` repetidamente, com parênteses balanceados e pulando
 * literais de string — assim `sb.from('a').select(...)` dentro de um array não
 * "vaza" para o item seguinte do array, que é o erro que faria este teste
 * aprovar uma query sem filtro só porque a vizinha tinha um.
 */
function fimDaCadeia(codigo: string, inicio: number): number {
  let i = inicio;
  for (;;) {
    while (i < codigo.length && /\s/.test(codigo[i])) i += 1;
    if (codigo[i] !== '.') return i;
    let j = i + 1;
    while (j < codigo.length && /[\w$]/.test(codigo[j])) j += 1;
    let k = j;
    while (k < codigo.length && /\s/.test(codigo[k])) k += 1;
    if (codigo[k] !== '(') return i; // acesso a propriedade, não chamada → fim
    let nivel = 0;
    let m = k;
    for (; m < codigo.length; m += 1) {
      const c = codigo[m];
      if (c === "'" || c === '"' || c === '`') {
        const aspas = c;
        m += 1;
        while (m < codigo.length && codigo[m] !== aspas) {
          if (codigo[m] === '\\') m += 1;
          m += 1;
        }
        continue;
      }
      if (c === '(') nivel += 1;
      else if (c === ')') {
        nivel -= 1;
        if (nivel === 0) {
          m += 1;
          break;
        }
      }
    }
    i = m;
  }
}

/** Todas as cadeias `.from('<tabela>')…` do código, na ordem em que aparecem. */
function cadeiasDaTabela(codigo: string, tabela: string): string[] {
  const alvo = `.from('${tabela}')`;
  const achadas: string[] = [];
  let de = codigo.indexOf(alvo);
  while (de !== -1) {
    achadas.push(codigo.slice(de, fimDaCadeia(codigo, de)));
    de = codigo.indexOf(alvo, de + 1);
  }
  return achadas;
}

const CODIGO = semComentarios(readFileSync(CAMINHO_FUNCTION, 'utf8'));

/**
 * As SEIS tabelas re-chaveadas pela 0024, com o número de queries medido no
 * momento em que o filtro foi aplicado (T6b). O piso é ÂNCORA CONTRA VÁCUO: se
 * alguém renomear/remover as queries, o teste falha em vez de virar um `for`
 * sobre lista vazia, que passaria verde sem provar nada.
 */
const TABELAS_DO_ESPACO: ReadonlyArray<readonly [string, number]> = [
  ['contas', 4],
  ['categorias', 7],
  ['transacoes', 7],
  ['orcamentos', 2],
  ['metas', 4],
  ['aportes', 4],
];

/**
 * NÃO foram re-chaveadas: continuam por `usuario_id`. `consultor_insights` nem
 * aparece na function (é só do cliente) — a asserção cobre isso também.
 */
const TABELAS_PESSOAIS = ['conversas', 'mensagens', 'fatos_usuario', 'consultor_insights'] as const;

for (const [tabela, piso] of TABELAS_DO_ESPACO) {
  test(`consultor-ia: toda query em '${tabela}' filtra por espaco_id`, () => {
    const cadeias = cadeiasDaTabela(CODIGO, tabela);

    expect(
      cadeias.length,
      `esperava ao menos ${piso} queries em '${tabela}' no index.ts da function; ` +
        'achei ' + cadeias.length + '. Se as queries mudaram de forma legítima, ' +
        'ajuste o piso CONSCIENTEMENTE — ele existe para este teste não virar vácuo.',
    ).toBeGreaterThanOrEqual(piso);

    for (const cadeia of cadeias) {
      expect(
        cadeia.includes(".eq('espaco_id'"),
        `query sem filtro de espaço em '${tabela}':\n\n${cadeia}\n\n` +
          'Depois da 0024 o RLS destas seis tabelas significa "TODOS os meus ' +
          'espaços" — sem `.eq(\'espaco_id\', espacoId)` o consultor soma o caixa ' +
          'da empresa ao bolso pessoal e responde a um convidado o total de tudo ' +
          'que ele alcança. Ver o bloco "ESPAÇO" no topo de index.ts.',
      ).toBe(true);
    }
  });
}

test('consultor-ia: as tabelas pessoais NÃO ganharam filtro de espaço', () => {
  for (const tabela of TABELAS_PESSOAIS) {
    for (const cadeia of cadeiasDaTabela(CODIGO, tabela)) {
      expect(
        cadeia.includes('espaco_id'),
        `'${tabela}' ganhou filtro de espaço:\n\n${cadeia}\n\n` +
          'Ela NÃO foi re-chaveada pela 0024 — continua por `usuario_id` e é ' +
          'pessoal por decisão da spec. A coluna não existe: isto quebra em ' +
          'runtime com 42703 (undefined_column).',
      ).toBe(false);
    }
  }
  // `consultor_insights` é do cliente; se um dia entrar na function, que entre
  // por decisão, não por acidente.
  expect(CODIGO.includes('consultor_insights')).toBe(false);
});

test('serviços do cliente: as quatro tabelas pessoais seguem sem espaco_id', () => {
  const pessoais = ['conversas.ts', 'mensagens.ts', 'fatos.ts', 'consultorInsights.ts'];
  for (const arquivo of pessoais) {
    const caminho = join(RAIZ, 'app', 'src', 'lib', 'services', arquivo);
    expect(existsSync(caminho), `serviço sumiu ou mudou de lugar: ${arquivo}`).toBe(true);
    const codigo = semComentarios(readFileSync(caminho, 'utf8'));
    expect(codigo.length, `${arquivo} está vazio?`).toBeGreaterThan(200);
    expect(
      codigo.includes('espaco_id'),
      `${arquivo} passou a filtrar por espaço. Estas quatro tabelas continuam ` +
        'chaveadas por `usuario_id` (a 0024 não as tocou) — a coluna não existe.',
    ).toBe(false);
  }
});

test('o cliente manda espaco_id do espaço ativo', () => {
  const servico = readFileSync(join(RAIZ, 'app', 'src', 'lib', 'services', 'consultor.ts'), 'utf8');
  expect(servico).toContain('espaco_id');
  expect(servico).toContain("invoke<T>('consultor-ia'");

  // A regra dura do projeto: `lib/` é a única porta para o backend. Se o hook
  // voltar a chamar `functions.invoke` direto, ele volta a poder esquecer o
  // espaço — foi exatamente esse o caminho do bug.
  const hook = semComentarios(
    readFileSync(join(RAIZ, 'app', 'src', 'features', 'consultor', 'useConsultor.ts'), 'utf8'),
  );
  expect(hook).toContain('useEspacoAtivo');
  expect(hook).toContain('conversarComConsultor');
  expect(hook.includes('functions.invoke')).toBe(false);
});

// ── Comportamento de verdade: a validação do corpo ──────────────────────────
test('lerEspacoId aceita uuid e recusa corpo sem espaco_id', () => {
  const uuid = '8f4a1c2e-1b3d-4e5f-a6b7-c8d9e0f1a2b3';
  expect(lerEspacoId({ espaco_id: uuid })).toBe(uuid);
  expect(lerEspacoId({ espaco_id: `  ${uuid}  ` })).toBe(uuid);
  expect(lerEspacoId({ espaco_id: uuid.toUpperCase() })).toBe(uuid.toUpperCase());
  expect(lerEspacoId({ messages: [] })).toBeNull();
});

test('lerEspacoId recusa o que não é uuid — inclusive injeção de filtro', () => {
  const recusados: unknown[] = [
    null,
    undefined,
    'nao-e-uuid',
    '',
    '   ',
    42,
    { espaco_id: 1 },
    { espaco_id: null },
    { espaco_id: ['8f4a1c2e-1b3d-4e5f-a6b7-c8d9e0f1a2b3'] },
    // Um `espaco_id` livre viraria valor de `.eq()`: recusar tudo que não é
    // uuid fecha a porta antes de a string chegar ao PostgREST.
    { espaco_id: '8f4a1c2e-1b3d-4e5f-a6b7-c8d9e0f1a2b3,is,null' },
    { espaco_id: '*' },
  ];
  for (const caso of recusados) {
    expect(lerEspacoId(caso), `deveria recusar: ${JSON.stringify(caso)}`).toBeNull();
  }
});

test('a mensagem do 400 diz o que falta (o app mostra o `erro` cru)', () => {
  expect(ERRO_ESPACO_INVALIDO).toContain('espaco_id');
  // O handler responde 400 com essa constante: sem ela o texto viraria literal
  // solto e a mensagem poderia divergir do que este teste garante.
  expect(CODIGO).toContain('ERRO_ESPACO_INVALIDO }, 400)');
  expect(CODIGO).toContain('ERRO_ESPACO_SEM_ACESSO }, 403)');
  // E a associação é validada ANTES de qualquer query de dado: no handler, o
  // `select` em `espaco_membros` vem antes de `const hoje = hojeISO();`, que é
  // a última linha antes de `carregarFatos` (a 1ª query de dado da requisição).
  const ondeVinculo = CODIGO.indexOf(".from('espaco_membros')");
  const ondeHoje = CODIGO.indexOf('const hoje = hojeISO();');
  expect(ondeVinculo).toBeGreaterThan(0);
  expect(ondeHoje).toBeGreaterThan(0);
  expect(ondeVinculo).toBeLessThan(ondeHoje);
});
