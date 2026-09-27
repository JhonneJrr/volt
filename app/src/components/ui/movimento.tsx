/** @jsxImportSource react */
// A anotação acima é NECESSÁRIA para renderizar em Node (D-P6): o transform
// do Playwright, por padrão, aponta o JSX de todo `.tsx` para o SEU PRÓPRIO
// `playwright/jsx-runtime` (medido em `node_modules/playwright/lib/common/
// index.js:1353`), que devolve descritores planos (`{ __pw_type: 'jsx', ... }`)
// em vez de elementos React reais — `react-dom` então recusa com "Objects are
// not valid as a React child". O pragma por-arquivo (padrão Babel/TS,
// reconhecido pelo próprio bundle do Playwright em
// `babelBundle.js:70388/70460`) devolve este arquivo ao `react/jsx-runtime`
// verdadeiro. Todo `.tsx` renderizado por `renderizar()` (Tasks 11, 12, 16–22)
// precisa da mesma linha.
import type { ReactNode } from 'react';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { ContextoMenosMovimento, useMenosMovimentoDoSistema } from './useMenosMovimento';

/**
 * O provedor de movimento da página (spec 2026-09-26-painel-novo §8.3).
 *
 * - `LazyMotion` + `domMax` (o conjunto com animação de LAYOUT: recolher, o
 *   número que viaja, o FLIP do Personalizar) em modo `strict`: dentro dele,
 *   SÓ `m.*` — `motion.*` quebra de propósito, para o pacote inteiro não voltar.
 * - `MotionConfig reducedMotion`: com movimento reduzido, `motion` desliga
 *   transform e layout; os efeitos próprios (contador, partículas, frente,
 *   pulso) leem o MESMO valor por `useMenosMovimento`.
 * - `menosMovimento` força o valor (testes em Node, D-P6). Sem ele, o sistema.
 *   Não há alternador no app (D30).
 */
export function ProvedorDeMovimento({ children, menosMovimento }: { children: ReactNode; menosMovimento?: boolean }) {
  const doSistema = useMenosMovimentoDoSistema();
  const menos = menosMovimento ?? doSistema;
  return (
    <ContextoMenosMovimento.Provider value={menos}>
      <LazyMotion features={domMax} strict>
        <MotionConfig reducedMotion={menos ? 'always' : 'never'}>{children}</MotionConfig>
      </LazyMotion>
    </ContextoMenosMovimento.Provider>
  );
}
