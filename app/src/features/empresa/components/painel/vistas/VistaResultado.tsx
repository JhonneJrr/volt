/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { LinhaDeRazao } from '../../terminal/LinhaDeRazao';
import { LinhaDeVariacao } from '../../terminal/LinhaDeVariacao';
import { NumeroLider } from '../../terminal/NumeroLider';
import { SecRot } from '../../terminal/SecRot';
import { BarrasPorSetor } from '../../graficos/BarrasPorSetor';
import { EsqueletoDeTexto } from '../../../../../components/ui';
import { idDaChave } from '../blocoDoPainelTipos';
import { formatarCentavos, formatarPercentual } from '../formatacaoDoPainel';
import type { ModeloResultado } from '../modelosDosBlocos';
import { EstadoDoCorpo } from './EstadoDoCorpo';
import type { PropsDeVista } from './tiposDasVistas';
import { ValorVivo } from './ValorVivo';

/**
 * Resultado (`2.3`; spec §6.4) -- lê a MESMA resposta do bloco 1. Porte do canvas
 * `Claro-2-Resultado-e-caixa.dc.html` (bloco "Resultado", `<div class="cabeca">`
 * + "(e) Gasto por setor"; CSS `proposta-B2.html:383-404,505-510`): o resultado
 * do mês como número-líder, (b) receita, (c) despesa e (d) margem em p.p., e o
 * gasto por setor com o trilho. Segue o mês.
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
      <div className="cabeca">
        <NumeroLider
          valor={m?.resultado.valor ?? 0}
          formatar={formatarCentavos}
          dinheiro
          indice="a"
          tom={m !== null && m.resultado.valor < 0 ? 'neg' : 'pos'}
          rotulo="Resultado do mês"
          destino={destino}
          metrica="resultado"
          idDaChave={idDaChave('resultado')}
          mostrarChave={!recolhido}
          segueOMes
          carregando={m === null}
          testId="painel-resultado"
        >
          {m?.variacoes.resultado ? (
            <span className="kpi-vr">
              <LinhaDeVariacao {...m.variacoes.resultado} />
            </span>
          ) : null}
        </NumeroLider>
        <div className="razao">
          <LinhaDeRazao
            indice="b"
            rotulo="Receita"
            valor={<ValorVivo numero={m?.receita ?? null} metrica="receita" segueOMes />}
            variacao={m?.variacoes.receita ? <LinhaDeVariacao {...m.variacoes.receita} curta /> : undefined}
          />
          <LinhaDeRazao
            indice="c"
            rotulo="Despesa"
            valor={<ValorVivo numero={m?.despesa ?? null} metrica="despesa" segueOMes />}
            variacao={m?.variacoes.despesa ? <LinhaDeVariacao {...m.variacoes.despesa} curta /> : undefined}
          />
          <LinhaDeRazao
            indice="d"
            rotulo="Margem"
            testId="painel-margem"
            valor={m === null ? <EsqueletoDeTexto largura="5ch" /> : <span data-segue-o-mes>{formatarPercentual(m.margem)}</span>}
            variacao={m?.variacoes.margem ? <LinhaDeVariacao {...m.variacoes.margem} curta /> : undefined}
          />
        </div>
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
        <div data-segue-o-mes>
          <SecRot indice="e" topo>
            Gasto por setor · % da despesa
          </SecRot>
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
