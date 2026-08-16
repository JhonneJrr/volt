import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';

function arquivosDe(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) return arquivosDe(caminho);
    return /\.(ts|tsx)$/.test(nome) ? [caminho] : [];
  });
}

test('nenhum código do app menciona convite — a 0027 tirou o caminho do banco', () => {
  const suspeitos = arquivosDe(join(process.cwd(), 'src'))
    .filter((f) => /\bconvite/i.test(readFileSync(f, 'utf8')));
  expect(suspeitos, `ainda citam convite:\n${suspeitos.join('\n')}`).toHaveLength(0);
});
