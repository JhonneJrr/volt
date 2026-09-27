/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { LinhaDeRazao } from '../../terminal/LinhaDeRazao';
import { LinhaDeVariacao } from '../../terminal/LinhaDeVariacao';
import { NumeroLider } from '../../terminal/NumeroLider';
import { BarrasPorSetor } from '../../graficos/BarrasPorSetor';
import { EsqueletoDeTexto } from '../../../../../components/ui';
import { idDaChave } from '../blocoDoPainelTipos';
import { formatarCentavos, formatarPercentual } from '../formatacaoDoPainel';
import type { ModeloResultado } from '../modelosDosBlocos';
import { EstadoDoCorpo } from './EstadoDoCorpo';
import type { PropsDeVista } from './tiposDasVistas';
import { ValorVivo } from './ValorVivo';

/**
 * Resultado (`2.3`; spec §6.4) — lê a MESMA resposta do bloco 1: receita,
 * despesa, resultado, margem (p.p.) e o gasto por setor. Segue o mês.
 */
export function VistaResultado({
  estado,
  modelo: m,
  destino,
  recolhido,
  aoTentarDeNovo,
  nomeDoSetor,
  setorDoRecorte,
}: PropsDeVista<ModeloResultado> & { nomeDoSetor: (id: string | null) => string; setorDoRecorte: string | null }) {
  return (
    <EstadoDoCorpo estado={estado} area="o Resultado" aoTentarDeNovo={aoTentarDeNovo}>
      <NumeroLider
        valor={m?.resultado.valor ?? 0}
        formatar={formatarCentavos}
        dinheiro
        rotulo="Resultado do mês"
        destino={destino}
        metrica="resultado"
        idDaChave={idDaChave('resultado')}
        mostrarChave={!recolhido}
        segueOMes
        carregando={m === null}
        testId="painel-resultado"
      />
      {m?.variacoes.resultado ? <LinhaDeVariacao {...m.variacoes.resultado} /> : null}
      <div className="flex flex-col gap-1.5">
        <LinhaDeRazao
          indice="a"
          rotulo="Receita"
          valor={<ValorVivo numero={m?.receita ?? null} metrica="receita" segueOMes />}
          variacao={m?.variacoes.receita ? <LinhaDeVariacao {...m.variacoes.receita} /> : undefined}
        />
        <LinhaDeRazao
          indice="b"
          rotulo="Despesa"
          valor={<ValorVivo numero={m?.despesa ?? null} metrica="despesa" segueOMes />}
          variacao={m?.variacoes.despesa ? <LinhaDeVariacao {...m.variacoes.despesa} /> : undefined}
        />
        <LinhaDeRazao
          indice="c"
          rotulo="Margem"
          testId="painel-margem"
          valor={m === null ? <EsqueletoDeTexto largura="5ch" /> : <span data-segue-o-mes>{formatarPercentual(m.margem)}</span>}
          variacao={m?.variacoes.margem ? <LinhaDeVariacao {...m.variacoes.margem} /> : undefined}
        />
      </div>
      {/*
       * `por_setor` exige `ver_dre_analises` (o MESMO verbo do `destino`
       * deste bloco, spec §6.2/§6.4) -- quem alcança o bloco alcança a
       * seção; o carregando reserva a MESMA linha, em vez de esperar o dado
       * chegar para nascer (fix round 1, achado do revisor). `porSetor`
       * ainda pode vir `null` no PRONTO por razão estrutural (não é mais o
       * verbo): aí a seção some sem erro, como já era.
       */}
      {destino !== null && (m === null || m.porSetor !== null) ? (
        <div data-segue-o-mes className="flex flex-col gap-2">
          <h3 className="num font-dado text-[10px] font-semibold tracking-[0.14em] text-text-muted uppercase">Gasto por setor</h3>
          {m === null ? (
            <div aria-hidden="true" className="flex flex-col gap-2" data-testid="gasto-por-setor-esqueleto">
              <EsqueletoDeTexto largura="100%" />
              <EsqueletoDeTexto largura="100%" />
              <EsqueletoDeTexto largura="60%" />
            </div>
          ) : (
            <BarrasPorSetor
              linhas={m.porSetor!.linhas.map((l) => ({
                chave: l.setor_id ?? 'sem-setor',
                nome: nomeDoSetor(l.setor_id),
                total: l.total,
                fracao: l.fracao,
              }))}
              setorDoRecorte={setorDoRecorte}
              destinoNoToque={destino}
            />
          )}
        </div>
      ) : null}
    </EstadoDoCorpo>
  );
}
