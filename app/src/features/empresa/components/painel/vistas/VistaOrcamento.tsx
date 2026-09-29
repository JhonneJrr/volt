/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { Link } from 'react-router-dom';
import { paths } from '../../../../../routes/paths';
import { OrcadoPorCentro } from '../../graficos/OrcadoPorCentro';
import { ChaveDoBloco } from '../../terminal/NumeroLider';
import { idDaChave } from '../blocoDoPainelTipos';
import type { ModeloOrcamento } from '../modelosDosBlocos';
import { EstadoDoCorpo } from './EstadoDoCorpo';
import type { PropsDeVista } from './tiposDasVistas';

/**
 * Orçamento (`2.1`, `2.6`; spec §6.11). Segue o mês. Porte do canvas
 * `Claro-4-Faturamento-Suporte-Orcamento.dc.html` (bloco "Orçamento"; CSS
 * `proposta-B2.html:567-574`): sem número-líder -- a lista dos maiores centros
 * (orçado × realizado, selo do percentual, barra com o marcador do orçado) e a
 * nota "2 de 4 acima do orçado · maior desvio: Tecnologia, 102%", cujo "2 de 4"
 * é a chave que viaja.
 */
export function VistaOrcamento({
  estado,
  modelo: m,
  destino,
  recolhido,
  aoTentarDeNovo,
  nomeDoSetor,
}: PropsDeVista<ModeloOrcamento> & { nomeDoSetor: (id: string | null) => string }) {
  if (m !== null && m.vazio) {
    return (
      <EstadoDoCorpo estado={estado} area="o Orçamento" aoTentarDeNovo={aoTentarDeNovo}>
        <p data-segue-o-mes className="text-sm text-text-secondary">
          Nenhum orçamento para {m.nomeDoMes}.{' '}
          <Link
            to={paths.empresaOrcamento}
            className="inline-flex min-h-11 items-center rounded-control font-medium text-accent-strong underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Planejar
          </Link>
        </p>
      </EstadoDoCorpo>
    );
  }
  const total = m?.centros.length ?? 4;
  return (
    <EstadoDoCorpo estado={estado} area="o Orçamento" aoTentarDeNovo={aoTentarDeNovo}>
      {m === null ? (
        <div aria-hidden="true" className="h-24 rounded-glass-sm bg-surface-sunken" />
      ) : (
        <div data-segue-o-mes>
          <OrcadoPorCentro
            centros={m.centros.map((c) => ({
              chave: c.setor_id ?? 'sem-setor',
              nome: nomeDoSetor(c.setor_id),
              orcado: c.orcado,
              realizado: c.realizado,
              fracao: c.fracao,
              estourou: c.estourou,
            }))}
            destinoNoToque={destino}
          />
        </div>
      )}
      <p className="nota" data-testid="painel-orcamento-lider-nota">
        <b>
          <ChaveDoBloco
            valor={m?.acimaDoOrcado ?? 0}
            formatar={(v) => `${v} de ${total}`}
            destino={destino}
            metrica="centros_dentro_do_teto"
            idDaChave={idDaChave('orcamento')}
            mostrarChave={!recolhido}
            segueOMes
            carregando={m === null}
            testId="painel-orcamento-lider"
            classe="inline-block"
          />
        </b>{' '}
        {m === null
          ? ''
          : m.acimaDoOrcado > 0 && m.maiorDesvio !== null
            ? `acima do orçado · maior desvio: ${nomeDoSetor(m.maiorDesvio.setor_id)}, ${Math.round(m.maiorDesvio.fracao * 100)}%`
            : `acima do orçado · os ${m.centros.length} centros dentro`}
        {m !== null && m.totalDeCentros > m.centros.length ? ` · ${m.centros.length} maiores de ${m.totalDeCentros} centros` : ''}
      </p>
    </EstadoDoCorpo>
  );
}
