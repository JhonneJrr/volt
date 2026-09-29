/** @jsxImportSource react */
import { useMenosMovimento } from '../../../../components/ui/useMenosMovimento';
import { plural } from '../painel/formatacaoDoPainel';
import type { SegmentoDeSla } from '../painel/modelosDosBlocos';
import { atrasoDoPulso, fracoesDaPilha } from './escalas';
import { PilhaB2 } from './PilhaB2';

const CLASSE: Readonly<Record<SegmentoDeSla, string>> = {
  no_prazo: 'sg-prazo',
  em_risco: 'sg-risco',
  estourado: 'sg-est',
  pausado: 'sg-pausa',
};

/** A ordem do B2: no prazo, em risco, estourado -- e o aguardando cliente por último (neutro, D25). */
const ORDEM: readonly SegmentoDeSla[] = ['no_prazo', 'em_risco', 'estourado', 'pausado'];

/**
 * Os abertos por situação de SLA (B2, canvas `Claro-4` Suporte "(e) Abertos por
 * situação"; spec §6.9; `8.2`): a pilha segmentada, segmento a segmento; o
 * "aguardando cliente" é o quarto segmento, neutro (D25). O segmento "em risco"
 * pulsa EM FASE com o item do Hoje -- só quando há risco.
 */
export function PilhaDeSla({
  segmentos,
  total,
  destinoNoToque = null,
}: {
  segmentos: readonly { id: SegmentoDeSla; rotulo: string; quantidade: number }[];
  total: number;
  destinoNoToque?: string | null;
}) {
  const menos = useMenosMovimento();
  if (total === 0) return <p className="text-sm text-text-secondary">Nenhum chamado aberto.</p>;
  const ordenados = ORDEM.map((id) => segmentos.find((s) => s.id === id)).filter((s): s is NonNullable<typeof s> => s !== undefined);
  const fracoes = fracoesDaPilha(ordenados.map((s) => s.quantidade));
  const comChamado = ordenados.filter((s) => s.quantidade > 0);
  const fase = `${atrasoDoPulso(Date.now(), 2400)}ms`;
  return (
    <PilhaB2
      rotulo="Chamados abertos por situação de SLA"
      destinoNoToque={destinoNoToque}
      segmentos={comChamado.map((s) => ({
        id: s.id,
        classe: CLASSE[s.id],
        rotulo: s.rotulo,
        fracao: fracoes[ordenados.indexOf(s)] ?? 0,
        nome: `${s.rotulo}: ${plural(s.quantidade, 'chamado', 'chamados')}`,
        pulsa: s.id === 'em_risco' && s.quantidade > 0 && !menos,
        fase,
      }))}
      legenda={ordenados.map((s) => ({ classe: CLASSE[s.id], texto: s.rotulo.toLowerCase() }))}
    />
  );
}
