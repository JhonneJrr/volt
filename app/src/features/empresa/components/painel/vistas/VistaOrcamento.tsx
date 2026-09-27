/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { Link } from 'react-router-dom';
import { paths } from '../../../../../routes/paths';
import { OrcadoPorCentro } from '../../graficos/OrcadoPorCentro';
import { LinhaDeRazao } from '../../terminal/LinhaDeRazao';
import { NumeroLider } from '../../terminal/NumeroLider';
import { idDaChave } from '../blocoDoPainelTipos';
import type { ModeloOrcamento } from '../modelosDosBlocos';
import { EstadoDoCorpo } from './EstadoDoCorpo';
import type { PropsDeVista } from './tiposDasVistas';
import { ValorVivo } from './ValorVivo';

/** Orçamento (`2.1`, `2.6`; spec §6.11). Segue o mês. */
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
      <NumeroLider
        valor={m?.dentroDoTeto ?? 0}
        formatar={(v) => `${v} de ${total}`}
        rotulo="centros dentro do teto"
        destino={destino}
        metrica="centros_dentro_do_teto"
        idDaChave={idDaChave('orcamento')}
        mostrarChave={!recolhido}
        segueOMes
        carregando={m === null}
        testId="painel-orcamento-lider"
      />
      <div className="flex flex-col gap-1.5">
        <LinhaDeRazao indice="a" rotulo="Realizado" valor={<ValorVivo numero={m?.realizado ?? null} metrica="realizado_do_orcamento" segueOMes />} />
        <LinhaDeRazao indice="b" rotulo="Orçado" valor={<ValorVivo numero={m?.orcado ?? null} metrica="orcado" segueOMes />} />
      </div>
      {m === null ? (
        <div aria-hidden="true" className="h-24 rounded-glass-sm bg-surface-sunken" />
      ) : (
        <div data-segue-o-mes className="flex flex-col gap-2">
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
          {m.totalDeCentros > m.centros.length ? (
            <p className="font-dado text-[11px] text-text-muted">
              Mostrando os {m.centros.length} maiores de {m.totalDeCentros} centros
            </p>
          ) : null}
        </div>
      )}
    </EstadoDoCorpo>
  );
}
