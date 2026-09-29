/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { Link } from 'react-router-dom';
import { EsqueletoDeTexto, cn } from '../../../../../components/ui';
import { ChaveDoBloco } from '../../terminal/NumeroLider';
import { SecRot } from '../../terminal/SecRot';
import { Projecao13Semanas } from '../../graficos/Projecao13Semanas';
import { idDaChave } from '../blocoDoPainelTipos';
import { diaMes, formatarCentavos } from '../formatacaoDoPainel';
import type { ModeloCaixa } from '../modelosDosBlocos';
import { EstadoDoCorpo } from './EstadoDoCorpo';
import type { PropsDeVista } from './tiposDasVistas';

const TIPO_DA_CONTA: Readonly<Record<string, string>> = { banco: 'banco', cartao: 'cartão', dinheiro: 'dinheiro', investimento: 'investimento' };

/**
 * Caixa (`12.1`–`12.5`; spec §6.3) -- o bloco inteiro é DE HOJE (§6.0a): nada
 * aqui segue o mês, nada tem variação (D27). Porte do canvas
 * `Claro-2-Resultado-e-caixa.dc.html` (`<div class="cx">`, CSS
 * `proposta-B2.html:466-500`): (a) a tabela de saldo por conta com o total (a
 * chave que viaja), (b) a projeção de 13 semanas com o alerta da 1ª semana
 * negativa e (c) os próximos vencimentos.
 */
export function VistaCaixa({
  estado,
  modelo: m,
  destino,
  recolhido,
  aoTentarDeNovo,
  hoje,
  fimDoMes,
}: PropsDeVista<ModeloCaixa> & { hoje?: string | null; fimDoMes?: string }) {
  //  A 1ª semana negativa é a que o BANCO diz (`primeira_negativa`); a semana é achada pelo início.
  const negativa = m === null || m.primeiraNegativa === null ? -1 : m.semanas.findIndex((s) => diaMes(s.inicio) === m.primeiraNegativa);
  const semanaNegativa = m !== null && negativa >= 0 ? m.semanas[negativa]! : null;
  const fimDaSemana = (inicio: string) => {
    const [a, mm, d] = inicio.split('-').map(Number);
    const fim = new Date(Date.UTC(a ?? 1970, (mm ?? 1) - 1, (d ?? 1) + 6));
    return `${String(fim.getUTCDate()).padStart(2, '0')}/${String(fim.getUTCMonth() + 1).padStart(2, '0')}`;
  };
  return (
    <EstadoDoCorpo estado={estado} area="Caixa" aoTentarDeNovo={aoTentarDeNovo}>
      <div className="cx">
        <div>
          <SecRot indice="a">
            Saldo por conta <span>{hoje ? `· hoje, ${diaMes(hoje)}` : ''}</span>
          </SecRot>
          <table className="tab">
            <thead>
              <tr>
                <th>Conta</th>
                <th>Efetivado</th>
                <th>{fimDoMes ? `Proj. ${fimDoMes}` : 'Projetado'}</th>
              </tr>
            </thead>
            <tbody>
              {m === null ? (
                <tr>
                  <td colSpan={3}>
                    <EsqueletoDeTexto largura="100%" />
                  </td>
                </tr>
              ) : (
                m.contas.map((c) => (
                  <tr key={c.conta_id}>
                    <td>
                      {c.nome}
                      <small>{TIPO_DA_CONTA[c.tipo] ?? c.tipo}</small>
                    </td>
                    <td className={cn(!c.entra_no_total && 'text-text-muted')}>{c.efetivado.texto}</td>
                    <td className="proj">{c.projetado.texto}</td>
                  </tr>
                ))
              )}
              <tr className="total">
                <td>Total</td>
                <td>
                  <ChaveDoBloco
                    valor={m?.emContas.valor ?? 0}
                    formatar={formatarCentavos}
                    dinheiro
                    destino={destino}
                    metrica="em_contas"
                    idDaChave={idDaChave('caixa')}
                    mostrarChave={!recolhido}
                    segueOMes={false}
                    carregando={m === null}
                    testId="painel-caixa-em-contas"
                    classe=""
                  />
                </td>
                <td className="proj" data-testid="painel-caixa-projetado">
                  {m === null ? '—' : formatarCentavos(m.projetado_cent)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div>
          <SecRot indice="b">Projeção de 13 semanas</SecRot>
          <div className="s13-alerta">
            {m === null ? null : m.primeiraNegativa !== null && semanaNegativa === null ? (
              <>
                <span className="selo neg">1ª semana negativa</span>
                <span>{m.primeiraNegativa}</span>
              </>
            ) : semanaNegativa !== null ? (
              <>
                <span className="selo neg">1ª semana negativa</span>
                <span>
                  S{negativa + 1} · {diaMes(semanaNegativa.inicio)}–{fimDaSemana(semanaNegativa.inicio)} ·{' '}
                  <b className="v-neg">{formatarCentavos(semanaNegativa.saldo_cent)}</b>
                </span>
              </>
            ) : (
              <>
                <span className="selo pos">sem semana negativa</span>
                <span>positivo nas 13 semanas</span>
              </>
            )}
          </div>
          {m === null ? (
            <div aria-hidden="true" className="s13" style={{ background: 'var(--sunken)', borderRadius: 4 }} />
          ) : (
            <Projecao13Semanas semanas={m.semanas} destinoNoToque={destino} />
          )}
        </div>
        <div className="cx-venc">
          <SecRot indice="c">Próximos vencimentos</SecRot>
          {m === null ? (
            <EsqueletoDeTexto largura="100%" />
          ) : m.proximos.length === 0 ? (
            <p className="text-xs text-text-secondary">Nenhum título a vencer.</p>
          ) : (
            <ul className="venc">
              {m.proximos.map((p) => (
                <li key={p.id}>
                  <Link to={p.destino} className="flex min-h-11 flex-col gap-1">
                    <span className="venc-data">
                      {p.data} · {p.tipo === 'saida' ? 'pagar' : 'receber'}
                    </span>
                    <span className="venc-desc">{p.descricao}</span>
                    <span className={cn('venc-val', p.tipo === 'entrada' && 'v-pos')}>
                      {p.tipo === 'saida' ? '−' : '+'}
                      {p.valor.texto}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </EstadoDoCorpo>
  );
}
