/**
 * Tripwire: "nível é dado ou não existe".
 *
 * Ajustes, Análises e Consultor NÃO têm número-síntese, e por isso não têm
 * Reservatório nem publicam nível para o Mar. O `contasAtivas` que Ajustes
 * calcula é contagem de mobiliário, não saúde financeira — promovê-lo a "nível"
 * seria inventar um medidor.
 *
 * Até 2026-07-31 esse princípio vivia só num `grep` colado num relatório de
 * tarefa: se alguém acrescentasse `useMar` em Ajustes no dia seguinte, nada
 * ficaria vermelho. As telas são rota PROTEGIDA e não têm rota de preview
 * (`/__preview/*` só cobre gastos|carteira|metas|analises), e a regra dura do
 * projeto proíbe criar usuário real em teste — então nenhum teste de browser
 * alcança `/ajustes`. Este roda em Node puro: sem navegador, sem sessão, sem
 * rede.
 *
 * LIMITE HONESTO: é um tripwire de TEXTO, não uma prova. Um
 * `import { useMar as useNivel }` passaria por ele. Ainda assim pega 100% do
 * caso realista — alguém acrescentando o hook do jeito óbvio —, que é
 * exatamente o cenário que a tese teme.
 */
import { test, expect } from 'playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Sobe a partir do cwd até achar `app/src` (npm test roda de `app/`). */
function raizDoSrc(): string {
  let dir = process.cwd();
  for (let i = 0; i < 5; i += 1) {
    if (existsSync(join(dir, 'src', 'features'))) return join(dir, 'src');
    if (existsSync(join(dir, 'app', 'src', 'features'))) return join(dir, 'app', 'src');
    dir = join(dir, '..');
  }
  throw new Error('não achei app/src subindo a partir de ' + process.cwd());
}

const SRC = raizDoSrc();

/**
 * Remove comentários antes de procurar. Sem isto, a própria prosa que explica a
 * decisão (“esta tela não chama useMar”) derrubaria o teste — e o efeito
 * colateral seria pior que o bug: gente apagando o comentário para o CI passar.
 */
function semComentarios(codigo: string): string {
  return codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const TELAS_SEM_MEDIDOR = [
  ['Ajustes', 'features/ajustes/pages/AjustesPage.tsx'],
  ['Análises', 'features/analises/pages/AnalisesPage.tsx'],
  ['Consultor', 'features/consultor/pages/ConsultorPage.tsx'],
] as const;

/** O que caracteriza "esta tela ganhou um medidor". */
const PROIBIDOS = [
  { nome: 'useMar', re: /\buseMar\s*\(/ },
  { nome: '<Reservatorio>', re: /\bReservatorio\b/ },
  { nome: 'nivelDeOrcamento/nivelDeProporcao', re: /\bnivelDe[A-Z]\w*\s*\(/ },
] as const;

for (const [rotulo, caminho] of TELAS_SEM_MEDIDOR) {
  test(`${rotulo} não inventa medidor: sem nível, sem Reservatório`, () => {
    const arquivo = join(SRC, caminho);
    expect(existsSync(arquivo), `arquivo sumiu ou mudou de lugar: ${caminho}`).toBe(true);

    const codigo = semComentarios(readFileSync(arquivo, 'utf8'));

    for (const { nome, re } of PROIBIDOS) {
      expect(
        re.test(codigo),
        `${rotulo} passou a usar ${nome}.\n\n` +
          'Esta tela não tem número-síntese: nível ali seria um medidor inventado ' +
          '(ver ROADMAP, fase MARÉ, e o spec 2026-07-31-mare-identidade §"calmaria"). ' +
          'Se ela GANHOU um número-síntese de verdade, mude este teste conscientemente ' +
          '— tire a tela da lista e diga por quê no commit.',
      ).toBe(false);
    }
  });
}

test('o tripwire está olhando para arquivos que existem e têm conteúdo', () => {
  // Sem esta âncora, renomear as três telas transformaria o teste em vácuo:
  // `existsSync` falharia... mas só se alguém não tivesse afrouxado a asserção.
  // Aqui a checagem é positiva — os arquivos precisam ter código de verdade.
  for (const [rotulo, caminho] of TELAS_SEM_MEDIDOR) {
    const conteudo = readFileSync(join(SRC, caminho), 'utf8');
    expect(conteudo.length, `${rotulo} está vazio?`).toBeGreaterThan(500);
    expect(conteudo, `${rotulo} não parece uma página React`).toContain('export function');
  }
});
