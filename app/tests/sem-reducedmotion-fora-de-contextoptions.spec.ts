import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'playwright/test';

const ESTE_ARQUIVO = fileURLToPath(import.meta.url);

// Guarda contra o gerador de verde falso medido em 29/08: nesta versão do
// Playwright (1.61.1), `reducedMotion` NÃO é uma opção de topo de
// `PlaywrightTestOptions` -- só existe aninhada em `contextOptions`. Chamar
// `test.use({ reducedMotion: 'reduce' })` compila (o tipo de `test.use` é
// frouxo, pensado pra fixtures customizadas) e RODA sem erro, mas a emulação
// nunca chega na página: dentro dela, `matchMedia('(prefers-reduced-motion:
// reduce)')` responde `false`. Um teste escrito assim passa dizendo que
// mediu o que não mediu.
//
// A forma que funciona, medida aqui: `test.use({ contextOptions: {
// reducedMotion: 'reduce' } })`. `page.emulateMedia({ reducedMotion })`
// também funciona (é outra API, não passa por esta mesma armadilha).
//
// Este teste falha se `reducedMotion` voltar a aparecer como chave direta
// de `test.use({...})` em qualquer spec -- sem cruzar uma chave aninhada
// (`contextOptions`, `viewport`, etc.) antes dela.
function arquivosDeSpec(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) return arquivosDeSpec(caminho);
    return /\.spec\.ts$/.test(nome) ? [caminho] : [];
  });
}

// Só o CÓDIGO conta -- comentários citam o padrão quebrado como documentação
// (é exatamente o que este arquivo faz, e o que `empresa-vistas.spec.ts` já
// fazia antes deste guarda existir). Uma linha cujo conteúdo, sem espaço à
// esquerda, começa com `//` ou `*` (continuação de bloco `/** */`) vira
// vazia antes da busca.
function semComentarios(fonte: string): string {
  return fonte
    .split('\n')
    .map((linha) => (/^\s*(\/\/|\*)/.test(linha) ? '' : linha))
    .join('\n');
}

test('reducedMotion nunca é chave direta de test.use -- só dentro de contextOptions', () => {
  // `[^{}]*` não atravessa chave aninhada nenhuma (nem `contextOptions: {`,
  // nem `viewport: {`): se `reducedMotion` aparece antes da primeira `{` ou
  // `}` depois de `test.use({`, ela está solta no objeto de topo -- a forma
  // que não funciona.
  const padraoQuebrado = /test\.use\(\{[^{}]*reducedMotion\s*:/;

  const suspeitos = arquivosDeSpec(join(process.cwd(), 'tests'))
    .filter((f) => f !== ESTE_ARQUIVO)
    .filter((f) => padraoQuebrado.test(semComentarios(readFileSync(f, 'utf8'))));

  expect(
    suspeitos,
    `test.use({ reducedMotion }) direto (sem contextOptions) não emula nada -- use test.use({ contextOptions: { reducedMotion } }) ou page.emulateMedia:\n${suspeitos.join('\n')}`,
  ).toHaveLength(0);
});
