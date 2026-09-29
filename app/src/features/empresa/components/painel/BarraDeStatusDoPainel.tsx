/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.

/**
 * A barra de status técnica do B2 (`proposta-B2.html:686`): `VOLT EMPRESA //
 * PAINEL · ESPAÇO … · PERÍODO … · VISÃO … · PENDÊNCIAS HOJE N`, e à direita o
 * carimbo de sincronia. Vive na topbar do Volt nesta rota (portal, ver
 * `slotDaTopbar.ts`). O `N lançamentos` (do banco) segue no carimbo da direita:
 * é o dado que a barra antiga já dava e o B2 não tem lugar para ele.
 */
export function BarraDeStatusDoPainel({
  nomeDaEmpresa,
  periodo,
  visao,
  pendenciasHoje,
  sincronizadoEm,
  lancamentos,
}: {
  nomeDaEmpresa: string;
  /** `SET/2026` */
  periodo: string;
  /** `dono · 11 de 11 blocos` */
  visao: string;
  /** `undefined` = o cargo não vê a faixa Hoje (o par some); `null` = ainda contando. */
  pendenciasHoje?: number | null;
  /** `HH:mm` da última resposta, ou `null` enquanto nada chegou. */
  sincronizadoEm: string | null;
  lancamentos: number | null;
}) {
  return (
    <div data-testid="barra-de-status" role="note" aria-label="Barra de status" className="pn-status">
      <span className="marca">
        VOLT EMPRESA<i>//</i>PAINEL
      </span>
      <span className="espaco">
        Espaço <b>{nomeDaEmpresa}</b>
      </span>
      <span>
        Período <b>{periodo}</b>
      </span>
      <span className="visao">
        Visão <b>{visao}</b>
      </span>
      {pendenciasHoje === undefined ? null : (
        <span>
          Pendências hoje <b data-testid="status-pendencias">{pendenciasHoje === null ? '…' : pendenciasHoje}</b>
        </span>
      )}
      {sincronizadoEm !== null || lancamentos !== null ? (
        <span className="fim">
          <i className="ponto" aria-hidden="true" />
          {sincronizadoEm !== null ? (
            <>
              Sinc. <b>{sincronizadoEm}</b>
            </>
          ) : null}
          {lancamentos !== null ? (
            <>
              {sincronizadoEm !== null ? ' · ' : ''}
              <b>{lancamentos}</b> {lancamentos === 1 ? 'lançamento' : 'lançamentos'}
            </>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}
