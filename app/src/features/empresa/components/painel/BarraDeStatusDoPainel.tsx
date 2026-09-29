/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.

/**
 * O trecho da barra de status do Painel (canvas `Cabecalho-B-Sidebar-recolhida.dc.html`,
 * a faixa de 36 px no topo): `VOLT EMPRESA // PAINEL · ESPAÇO … · VISÃO … ·
 * PENDÊNCIAS HOJE N` à esquerda e, na ponta direita, o carimbo `● SINC. hh:mm`.
 * Busca e avatar são da própria topbar (`TopbarEmpresa`), logo depois do carimbo,
 * na mesma faixa. Vive no vão da topbar (portal, ver `slotDaTopbar.ts`).
 *
 * O prefixo `VOLT EMPRESA // PAINEL` só aparece quando o menu lateral não mostra o
 * wordmark (`comMarca`); com o menu aberto ele sai (`Cabecalho-A-Shell-aberto`).
 * O `N lançamentos` (do banco) segue no carimbo, depois da hora: é o dado real que
 * o canvas cobria com "dados fictícios".
 */
export function BarraDeStatusDoPainel({
  nomeDaEmpresa,
  visao,
  pendenciasHoje,
  sincronizadoEm,
  lancamentos,
  comMarca = true,
}: {
  nomeDaEmpresa: string;
  /** `dono · 11 de 11 blocos` */
  visao: string;
  /** `undefined` = o cargo não vê a faixa Hoje (o par some); `null` = ainda contando. */
  pendenciasHoje?: number | null;
  /** `HH:mm` da última resposta, ou `null` enquanto nada chegou. */
  sincronizadoEm: string | null;
  lancamentos: number | null;
  /** O prefixo `VOLT EMPRESA // PAINEL` (menu lateral sem wordmark). */
  comMarca?: boolean;
}) {
  return (
    <div
      data-testid="barra-de-status"
      role="note"
      aria-label="Barra de status"
      className={comMarca ? 'pn-status' : 'pn-status sem-marca'}
    >
      {comMarca ? (
        <span className="marca">
          VOLT EMPRESA<i>//</i>PAINEL
        </span>
      ) : null}
      <span className="espaco">
        Espaço <b>{nomeDaEmpresa}</b>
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
            <span className="qtd">
              {sincronizadoEm !== null ? ' · ' : ''}
              <b>{lancamentos}</b> {lancamentos === 1 ? 'lançamento' : 'lançamentos'}
            </span>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}
