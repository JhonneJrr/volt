/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { m } from 'motion/react';
import { GlassCard, Recolhivel } from '../../../../components/ui';
import type { ResumoDeBloco } from '../../../../components/ui';
import { useMenosMovimento } from '../../../../components/ui/useMenosMovimento';
import { DURACAO_DO_ITEM_DA_CHEGADA_MS, entradaDaCascata } from '../../../../lib/movimento';
import { RotuloDeMicroprocesso } from '../RotuloDeMicroprocesso';
import { TELA_PAINEL, idDaChave } from './blocoDoPainelTipos';
import { atrasosDaCascata } from './formulasDoPainel';
import type { IdDoBloco } from './registroDeBlocos';

/**
 * A casca comum de TODO bloco do Painel (spec 2026-09-26-painel-novo §5.3):
 * cabeçalho (seta, título, rótulo do microprocesso, controles do
 * Personalizar), o resumo recolhido e o corpo. O cartão inteiro NÃO é link —
 * ele contém botões; o link é o título (e o número-líder, dentro do corpo),
 * e só existe quando o cargo vê o destino.
 */
export function BlocoDoPainel({
  bloco,
  titulo,
  rotulo,
  destino,
  recolhido,
  aoAlternar,
  resumo,
  chave,
  marcaDeHoje,
  controles,
  indiceDeChegada,
  totalNaChegada,
  children,
}: {
  bloco: IdDoBloco;
  titulo: string;
  rotulo: { codigo: string; texto: string };
  destino: string | null;
  recolhido: boolean;
  aoAlternar: () => void;
  resumo: ResumoDeBloco;
  /** A string do número-chave (a mesma do número-líder e do resumo). `null` no Consultor. */
  chave: string | null;
  marcaDeHoje?: ReactNode;
  controles?: ReactNode;
  indiceDeChegada: number;
  totalNaChegada: number;
  children: ReactNode;
}) {
  const idDoCabecalho = `t-painel-${bloco}`;
  const menos = useMenosMovimento();
  const atraso = atrasosDaCascata(Math.max(totalNaChegada, 1))[indiceDeChegada] ?? 0;
  //  Onda final (achado do Codex): com menos movimento, `entradaDaCascata`
  //  pula o `initial` (o bloco nasce pronto) e zera o atraso -- o
  //  `MotionConfig reducedMotion` sozinho só corta o `y`, não a opacidade nem
  //  a cascata (ver o comentário de `entradaDaCascata`, lib/movimento.ts).
  const entrada = entradaDaCascata(menos, atraso);
  const cabecalho = (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id={idDoCabecalho}
          tabIndex={-1}
          className="font-numero text-[12.5px] font-bold tracking-[0.075em] text-text-primary uppercase focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
        >
          {destino !== null ? (
            <Link
              to={destino}
              className="inline-flex min-h-11 items-center rounded-control underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {titulo}
            </Link>
          ) : (
            titulo
          )}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {marcaDeHoje}
          {controles}
        </div>
      </div>
      <RotuloDeMicroprocesso codigo={rotulo.codigo} texto={rotulo.texto} variante="chip" />
    </div>
  );
  return (
    <m.div
      initial={entrada.pularEntrada ? false : { opacity: 0, y: 8 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.1 }}
      transition={{ duration: DURACAO_DO_ITEM_DA_CHEGADA_MS / 1000, delay: entrada.atrasoMs / 1000 }}
    >
      <GlassCard className="cartao-terminal cartao-painel flex flex-col gap-3" data-bloco-painel={bloco}>
        <section aria-labelledby={idDoCabecalho} className="flex flex-col gap-2.5">
          <Recolhivel
            tela={TELA_PAINEL}
            bloco={bloco}
            idDoCabecalho={idDoCabecalho}
            cabecalho={cabecalho}
            resumo={resumo}
            recolhido={recolhido}
            aoAlternar={aoAlternar}
            animado
            chaveDoResumo={chave === null ? null : { texto: chave, layoutId: idDaChave(bloco) }}
          >
            {children}
          </Recolhivel>
        </section>
      </GlassCard>
    </m.div>
  );
}
