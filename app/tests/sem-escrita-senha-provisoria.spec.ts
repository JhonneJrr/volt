import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';

/**
 * Tripwire (mesmo padrão de `sem-convite.spec.ts`): amarra por escrito o
 * desenho que sustenta a Task 8 inteira.
 *
 * `perfis.senha_provisoria` só pode ser limpa pelo gatilho
 * `on_auth_user_password_changed` (migration 0026), reagindo ao HASH da
 * senha mudar de verdade — nunca por um `.update(...)` de tela. É esse
 * desenho que impede alguém de "marcar como trocada" sem ter trocado (ver os
 * cabeçalhos de `useTrocarSenha`, em `lib/hooks/usePerfilAcesso.ts`, e de
 * `TrocarSenhaPage.tsx`).
 *
 * O banco já recusaria um `update` direto — a 0021 revogou `update` de
 * `authenticated` sobre as colunas sensíveis de `perfis`, e `senha_provisoria`
 * nunca entrou no regrant. Mas essa recusa é SILENCIOSA (a promise do
 * PostgREST rejeita, o resultado não aparece em lugar nenhum sem alguém ler o
 * `error`) — nada no client IMPEDE que um código futuro tente. Este teste
 * torna a tentativa visível ANTES de chegar à rede: nenhum `.update(...)` no
 * código do app pode sequer MENCIONAR `senha_provisoria`.
 */
function arquivosDe(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) return arquivosDe(caminho);
    return /\.(ts|tsx)$/.test(nome) ? [caminho] : [];
  });
}

test('tripwire: nenhum `.update(...)` do app escreve em `senha_provisoria` — só o gatilho da 0026 pode limpar essa marca', () => {
  const violacoes: string[] = [];

  for (const arquivo of arquivosDe(join(process.cwd(), 'src'))) {
    const fonte = readFileSync(arquivo, 'utf8');
    // Cada `.update({ ... })` de UMA chamada — não-guloso até o primeiro `}`
    // que fecha o objeto, suficiente para os updates (todos de uma linha só)
    // que este código faz hoje. Um update mais elaborado que escapasse dessa
    // suposição faria o tripwire falhar por segurança, não por silêncio — o
    // caso é para ser revisto manualmente, não ignorado.
    const chamadas = fonte.matchAll(/\.update\(\s*\{[^}]*\}/g);
    for (const chamada of chamadas) {
      if (/senha_provisoria/.test(chamada[0])) {
        violacoes.push(`${arquivo}: ${chamada[0].replace(/\s+/g, ' ')}`);
      }
    }
  }

  expect(
    violacoes,
    'um `.update(...)` está escrevendo em `senha_provisoria` fora do gatilho `on_auth_user_password_changed` ' +
      '(migration 0026) — isso quebra o invariante que sustenta a Task 8: só o HASH da senha mudar de verdade ' +
      `pode limpar a marca de senha provisória.\n${violacoes.join('\n')}`,
  ).toHaveLength(0);
});
