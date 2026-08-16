import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import { paths } from '../src/routes/paths';

/**
 * Tripwire (mesmo padrão de `sem-convite.spec.ts`): "se a tela PROMETE, o
 * produto PRECISA CUMPRIR — ou o teste fica vermelho".
 *
 * `DialogoCriarFuncionario.tsx` diz ao admin, no aviso da senha: "No primeiro
 * acesso, ela é obrigada a trocar, e a partir daí nem você conhece a senha
 * dela." Isso é verdade no BANCO (`perfis.senha_provisoria`, migration 0026),
 * mas o CLIENTE ainda não força nada — não existe gate que barre o app até a
 * troca. O gate é a Task 8, que ainda não foi escrita.
 *
 * Achado da revisão da T7 (Importante 2): esta fase já corrigiu sete vezes
 * texto que promete o que o produto ainda não faz (ver os relatórios das
 * tasks 4, 4b, 0028 x2, 0029 x2 e T5) — esta seria a oitava, e a primeira NÃO
 * autodeclarada. Em vez de apagar a frase (ela é honesta sobre o banco) ou
 * deixá-la solta (ela promete um gate de CLIENTE que não existe), este teste
 * AMARRA as duas coisas: enquanto o texto da promessa existir no diálogo, a
 * rota do gate de troca de senha precisa existir em `paths.ts`.
 *
 * ── Este teste está VERMELHO agora, DE PROPÓSITO ───────────────────────────
 * `paths.ts` ainda não tem `trocarSenha` — a T8 é quem entrega isso. NÃO é
 * regressão: é o tripwire fazendo o trabalho dele até a T8 chegar. Quando a
 * T8 registrar o gate (ajustando o nome abaixo se ela escolher outro), este
 * teste vira verde sozinho. Se, em vez disso, alguém apagar a frase da
 * promessa sem entregar o gate, o teste também vira verde — o que é correto:
 * sem promessa, não há nada para cobrar.
 *
 * LIMITE HONESTO: é um tripwire de TEXTO, não uma prova de que o gate
 * funciona de verdade (isso cabe a um teste da própria T8, de comportamento).
 * Prova só que ninguém consegue manter a promessa escrita sem o mecanismo
 * registrado em `paths.ts`.
 */
const CAMINHO_DIALOGO = join(
  process.cwd(),
  'src/features/empresa/components/DialogoCriarFuncionario.tsx',
);

test('se o diálogo promete troca obrigatória de senha, o gate correspondente precisa existir em paths.ts', () => {
  const fonte = readFileSync(CAMINHO_DIALOGO, 'utf8');
  const prometeTrocaObrigatoria = /obrigada a trocar/i.test(fonte);

  // Sem a promessa no texto, não há nada a cobrar — o teste não afirma que a
  // promessa PRECISA existir, só que, existindo, o gate precisa acompanhá-la.
  test.skip(!prometeTrocaObrigatoria, 'a promessa de troca obrigatória não está mais no diálogo');

  expect(
    'trocarSenha' in paths,
    'DialogoCriarFuncionario.tsx promete troca obrigatória de senha no primeiro acesso ' +
      '("...obrigada a trocar..."), mas paths.ts não tem uma rota de gate (paths.trocarSenha). ' +
      'Isto é esperado ficar VERMELHO até a Task 8 entregar o gate — ver task-7-report.md, ' +
      '"Rodada de correção 1". Se a T8 nomeou a rota diferente, ajuste a chave checada aqui.',
  ).toBe(true);
});
