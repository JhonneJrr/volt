/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { Link } from 'react-router-dom';
import { EsqueletoDeTexto, cn } from '../../../../../components/ui';
import { LinhaDeRazao } from '../../terminal/LinhaDeRazao';
import { NumeroLider } from '../../terminal/NumeroLider';
import { Projecao13Semanas } from '../../graficos/Projecao13Semanas';
import { idDaChave } from '../blocoDoPainelTipos';
import { formatarCentavos } from '../formatacaoDoPainel';
import type { ModeloCaixa } from '../modelosDosBlocos';
import { EstadoDoCorpo } from './EstadoDoCorpo';
import type { PropsDeVista } from './tiposDasVistas';
import { ValorVivo } from './ValorVivo';

/**
 * Caixa (`12.1`–`12.5`; spec §6.3) — o bloco inteiro é DE HOJE (§6.0a): nada
 * aqui segue o mês, nada tem variação (D27). A marca `HOJE` mora no cabeçalho
 * (o contêiner a passa à casca).
 */
export function VistaCaixa({ estado, modelo: m, destino, recolhido, aoTentarDeNovo }: PropsDeVista<ModeloCaixa>) {
  return (
    <EstadoDoCorpo estado={estado} area="Caixa" aoTentarDeNovo={aoTentarDeNovo}>
      <NumeroLider
        valor={m?.emContas.valor ?? 0}
        formatar={formatarCentavos}
        dinheiro
        rotulo="Em contas, efetivado"
        destino={destino}
        metrica="em_contas"
        idDaChave={idDaChave('caixa')}
        mostrarChave={!recolhido}
        segueOMes={false}
        carregando={m === null}
        testId="painel-caixa-em-contas"
      />
      <div className="flex flex-col gap-1.5">
        <LinhaDeRazao
          indice="a"
          rotulo="Projetado"
          valor={
            <ValorVivo
              numero={m === null ? null : { valor: m.projetado_cent, texto: formatarCentavos(m.projetado_cent) }}
              metrica="projetado_em_contas"
              segueOMes={false}
            />
          }
        />
        {(m?.contas ?? []).map((c, i) => (
          <LinhaDeRazao
            key={c.conta_id}
            indice={String.fromCharCode(98 + i)}
            rotulo={c.nome}
            valor={<span className={cn(!c.entra_no_total && 'text-text-muted')}>{c.efetivado.texto}</span>}
          />
        ))}
      </div>
      {m === null ? (
        <div aria-hidden="true" className="h-28 rounded-glass-sm bg-surface-sunken" />
      ) : (
        <div className="flex flex-col gap-2">
          <Projecao13Semanas semanas={m.semanas} destinoNoToque={destino} />
          <p className={cn('font-dado text-xs', m.primeiraNegativa === null ? 'text-text-secondary' : 'text-negative')}>
            {m.primeiraNegativa === null ? 'positivo nas 13 semanas' : `1ª semana negativa ${m.primeiraNegativa}`}
          </p>
        </div>
      )}
      <div className="flex flex-col gap-1">
        <h3 className="num font-dado text-[10px] font-semibold tracking-[0.14em] text-text-muted uppercase">Próximos vencimentos</h3>
        {m === null ? (
          <EsqueletoDeTexto largura="100%" />
        ) : m.proximos.length === 0 ? (
          <p className="text-xs text-text-secondary">Nenhum título a vencer.</p>
        ) : (
          <ul className="flex flex-col">
            {m.proximos.map((p) => (
              <li key={p.id}>
                <Link
                  to={p.destino}
                  className="flex min-h-11 items-center justify-between gap-3 rounded-control px-1 text-xs hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <span className="num font-dado text-text-muted">{p.data}</span>
                  <span className="min-w-0 flex-1 truncate text-text-primary">{p.descricao}</span>
                  <span className={cn('num font-dado font-semibold', p.tipo === 'saida' ? 'text-negative' : 'text-positive')}>
                    {p.valor.texto}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </EstadoDoCorpo>
  );
}
