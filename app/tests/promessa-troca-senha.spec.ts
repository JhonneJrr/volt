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
 * dela." Isso é verdade no BANCO (`perfis.senha_provisoria`, migration 0026)
 * E, desde a Task 8, também no CLIENTE: `ProtectedRoute.tsx` barra o app
 * inteiro até a troca de verdade (`routes/paths.ts#trocarSenha`,
 * `features/auth/pages/TrocarSenhaPage.tsx`).
 *
 * Achado da revisão da T7 (Importante 2): esta fase já corrigiu sete vezes
 * texto que promete o que o produto ainda não faz (ver os relatórios das
 * tasks 4, 4b, 0028 x2, 0029 x2 e T5) — esta foi a oitava, e a primeira NÃO
 * autodeclarada. Em vez de apagar a frase (ela é honesta sobre o banco) ou
 * deixá-la solta (prometendo um gate de CLIENTE que ainda não existia), este
 * teste AMARROU as duas coisas: enquanto o texto da promessa existir no
 * diálogo, a rota do gate de troca de senha precisa existir em `paths.ts`.
 *
 * ── Este teste ficou vermelho de propósito ATÉ a T8 chegar — HOJE ESTÁ VERDE
 * A T8 (rodada de correção 1 do relatório dela) registrou `paths.trocarSenha`
 * e entregou o gate de verdade. O tripwire continua aqui, montado, porque
 * ele protege o FUTURO: se algum dia a promessa e o gate se desalinharem de
 * novo (a frase mudar, a rota for renomeada, o gate for removido), ele volta
 * a acender sozinho — sem precisar de ninguém lembrando de checar à mão.
 *
 * LIMITE HONESTO: é um tripwire de TEXTO, não uma prova de que o gate
 * funciona de verdade (isso cabe aos testes de comportamento da própria T8 —
 * `tests/visual/troca-senha.spec.ts`). Prova só que ninguém consegue manter a
 * promessa escrita sem o mecanismo registrado em `paths.ts`.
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
      '("...obrigada a trocar..."), mas paths.ts não tem mais uma rota de gate (paths.trocarSenha). ' +
      'A Task 8 entregou esse gate (ver task-8-report.md) — se isto ficou vermelho, ou a rota foi ' +
      'renomeada/removida sem atualizar este teste, ou o gate de verdade saiu do ar. Ajuste a chave ' +
      'checada aqui só se a rota foi RENOMEADA de propósito; se o gate foi removido, apague a frase ' +
      'da promessa também.',
  ).toBe(true);
});
