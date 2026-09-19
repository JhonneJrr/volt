import type { ReactNode } from 'react';
import { RotuloDeMicroprocesso } from '../RotuloDeMicroprocesso';

/**
 * O cabeçalho de cada bloco da tela única de Contas (fase Contas, setor 12).
 *
 * Gramática do mockup aprovado (`docs/superpowers/mockups/
 * 2026-09-16-contas-fusao-aprovado.html:188-196`, classes `.titulo-bloco` e
 * `.rotulo`): título em caixa alta e tracking largo na fonte dos números
 * (Sora = `font-numero` no app), e à direita uma legenda micro em mono. O
 * `RotuloDeMicroprocesso` de sempre fica embaixo, porque é o vocabulário que
 * indexa todo bloco do Volt Empresa pelo Mapa de Processos.
 *
 * ⚠️ A legenda da direita NUNCA leva número nem carimbo: o bloco 1 compara a
 * contagem de `[data-valor]` com a de `time[data-carimbo]`, e um carimbo solto
 * no cabeçalho é justamente o que aquela prova existe para recusar.
 */
export function CabecalhoDeBloco({
  id,
  titulo,
  legenda,
  codigo,
  texto,
  acoes,
}: {
  id: string;
  titulo: string;
  legenda?: string;
  codigo: string;
  texto: string;
  acoes?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={id} className="font-numero text-[13px] font-bold tracking-[0.1em] text-text-primary uppercase">
          {titulo}
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          {legenda ? (
            <p data-legenda className="font-dado text-[10px] font-medium tracking-[0.16em] text-text-secondary uppercase">{legenda}</p>
          ) : null}
          {acoes}
        </div>
      </div>
      <RotuloDeMicroprocesso codigo={codigo} texto={texto} />
    </div>
  );
}
