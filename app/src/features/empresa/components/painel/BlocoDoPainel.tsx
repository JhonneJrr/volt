/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { m } from 'motion/react';
import { Recolhivel } from '../../../../components/ui';
import type { ResumoDeBloco } from '../../../../components/ui';
import { useMenosMovimento } from '../../../../components/ui/useMenosMovimento';
import { DURACAO_DO_ITEM_DA_CHEGADA_MS, entradaDaCascata } from '../../../../lib/movimento';
import { TELA_PAINEL, idDaChave } from './blocoDoPainelTipos';
import { atrasosDaCascata } from './formulasDoPainel';
import { IcChev, IcUr } from './iconesB2';
import type { IdDoBloco } from './registroDeBlocos';

/**
 * A casca comum de TODO bloco do Painel (B2, canvas `Claro-2..5` -- o cabeçalho
 * de cada card; CSS `proposta-B2.html:280-321`; spec 2026-09-26-painel-novo
 * §5.3): título + chip do microprocesso na 1ª linha, subtítulo descritivo (ou o
 * resumo, recolhido) na 2ª, e à direita `ABRIR ↗` (no hover), os controles do
 * Personalizar e a seta de recolher. O cartão inteiro NÃO é link -- ele contém
 * botões; o link é o título (e o número-líder, dentro do corpo), e só existe
 * quando o cargo vê o destino.
 */
export function BlocoDoPainel({
  bloco,
  titulo,
  rotulo,
  subtitulo,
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
  /** O subtítulo descritivo do B2 (`DEF[id].sub`); sem ele, o texto do microprocesso. */
  subtitulo?: string;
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
  return (
    <m.div
      initial={entrada.pularEntrada ? false : { opacity: 0, y: 8 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.1 }}
      transition={{ duration: DURACAO_DO_ITEM_DA_CHEGADA_MS / 1000, delay: entrada.atrasoMs / 1000 }}
    >
      <section aria-labelledby={idDoCabecalho} data-bloco-painel={bloco} className={`caixa pn-card${recolhido ? ' recolhido' : ''}`}>
        <Recolhivel
          tela={TELA_PAINEL}
          bloco={bloco}
          idDoCabecalho={idDoCabecalho}
          classeDoCorpo="b-corpo"
          cabecalho={({ propsDoBotao, resumo: linhaDoResumo }) => (
            <header className="b-cab">
              <div className="b-tit">
                <h2 id={idDoCabecalho} tabIndex={-1}>
                  {destino !== null ? (
                    <Link to={destino} className="b-link">
                      {titulo}
                    </Link>
                  ) : (
                    titulo
                  )}
                </h2>
                <span className="cod" data-testid="rotulo-microprocesso" title={rotulo.texto}>
                  {rotulo.codigo}
                </span>
              </div>
              <div className="b-l2">
                <p className="b-sub">
                  <span className="desl">
                    {subtitulo ?? rotulo.texto}
                    {marcaDeHoje ? <> {marcaDeHoje}</> : null}
                  </span>
                </p>
                {linhaDoResumo ?? <p className="b-res" aria-hidden="true" />}
              </div>
              <div className="b-acoes">
                {controles}
                <span className="b-abrir" aria-hidden="true">
                  Abrir <IcUr />
                </span>
                <button {...propsDoBotao} className="ib b-chev">
                  <IcChev />
                </button>
              </div>
            </header>
          )}
          resumo={resumo}
          recolhido={recolhido}
          aoAlternar={aoAlternar}
          animado
          chaveDoResumo={chave === null ? null : { texto: chave, layoutId: idDaChave(bloco) }}
        >
          {children}
        </Recolhivel>
      </section>
    </m.div>
  );
}
