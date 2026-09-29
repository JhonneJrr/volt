/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { m } from 'motion/react';
import { NumeroVivo } from '../../../../components/ui';
import { useMenosMovimento } from '../../../../components/ui/useMenosMovimento';
import { MOLA, PASSO_DA_CASCATA_MS, entradaDaCascata } from '../../../../lib/movimento';
import { atrasoDoPulso } from '../graficos/escalas';
import { formatarCentavos, formatarInteiro } from './formatacaoDoPainel';
import { IcUr } from './iconesB2';
import type { ItemExibido } from './modeloDaFaixa';

/** Menos filas em jogo é bom, mais é ruim -- regra local (D19), não a
 * polaridade genérica de métrica financeira: aqui QUALQUER item que sobe é
 * ruim e qualquer item que desce é bom (fix round 1, achado 1). */
function tomDoNumero(antes: number, atual: number): 'positivo' | 'negativo' | null {
  if (atual < antes) return 'positivo';
  if (atual > antes) return 'negativo';
  return null;
}

/**
 * Um item da faixa Hoje (B2, canvas `Main.dc.html` 1 "Topo e Hoje", `<li class=
 * "pend">`; CSS `proposta-B2.html:232-266`; spec §5.4, §8.3, §8.6): um LINK com o
 * nome completo que leva à fila filtrada, em DUAS linhas -- área mono + chip do
 * microprocesso, e o número (na cor da gravidade) + a frase --, o valor à
 * direita e a seta ↗. No foco/hover, a linha de área vira o caminho e uma
 * régua cresce à esquerda (tudo em CSS). O "chamados em risco" pulsa em fase
 * com o bloco Suporte (\`.led\`, mesmo relógio).
 */
export function ItemDoHoje({
  item,
  indice,
  nova,
  resolvido,
  atravessou,
}: {
  item: ItemExibido;
  indice: number;
  nova: boolean;
  resolvido: boolean;
  atravessou: number | null;
}) {
  const menos = useMenosMovimento();
  //  O LED existe sempre (B2: parado e apagado em "menos movimento", o CSS corta a animacao).
  const pulsa = item.id === 'suporte.sla_em_risco' && !resolvido;
  //  Onda final (achado do Codex, mesmo defeito do BlocoDoPainel): com menos
  //  movimento, a faixa Hoje também aparece pronta -- ver `entradaDaCascata`.
  const entrada = entradaDaCascata(menos, indice * PASSO_DA_CASCATA_MS);
  const [ini, ...resto] = item.caminho.split('›');
  return (
    <m.li
      layout
      initial={entrada.pularEntrada ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ ...MOLA, delay: entrada.atrasoMs / 1000 }}
      data-item-do-hoje={item.id}
      data-resolvido={resolvido ? item.id : undefined}
      className="pend"
    >
      {nova && !menos ? (
        <m.span
          className="pend-fx"
          aria-hidden="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 1, 1, 0] }}
          transition={{ duration: 1.8, times: [0, 0.1, 0.7, 1] }}
        >
          <m.i initial={{ x: '-100%' }} animate={{ x: '300%' }} transition={{ duration: 1.1, ease: [0.4, 0, 0.2, 1] }} />
        </m.span>
      ) : null}
      {resolvido ? <m.span className="pend-ok" aria-hidden="true" initial={menos ? false : { opacity: 0 }} animate={{ opacity: 1 }} /> : null}
      <Link to={item.destino} aria-label={item.nome} className="pend-a">
        <span aria-hidden="true" className="pend-l1">
          <span className="pend-area">
            {pulsa ? <i className="led" style={{ '--fase': `${atrasoDoPulso(Date.now(), 2400)}ms` } as CSSProperties} /> : null}
            {item.area}
            <span className="cod">{item.codigo}</span>
          </span>
          <span className="pend-rota">
            <b>{ini?.trim().toLowerCase()} ›</b>
            {resto.join('›').trim()}
          </span>
        </span>
        <span aria-hidden="true" className="pend-barra" />
        <span aria-hidden="true" className="pend-valor">
          {item.valorCent === null ? null : (
            <>
              <NumeroVivo valor={item.valorCent} formatar={formatarCentavos} dinheiro tomDoFlash={menos ? undefined : tomDoNumero} />
              {item.sufixoDoValor ? <span className="pend-suf">{item.sufixoDoValor}</span> : null}
            </>
          )}
        </span>
        <span aria-hidden="true" className="pend-txt">
          {/* O número-líder rola (fix round 1, achado 1): odômetro, não texto
           * seco -- e é ele que conta até 0 quando o item resolve, em vez de
           * ficar congelado no valor antigo. */}
          <span className="pend-n">
            <NumeroVivo valor={item.quantidade} formatar={formatarInteiro} tomDoFlash={menos ? undefined : tomDoNumero} />
          </span>{' '}
          <span className="pend-frase">{item.restoDoRotulo}</span>
          {resolvido ? <m.i className="pend-risco" aria-hidden="true" initial={menos ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} /> : null}
        </span>
        <span aria-hidden="true" className="pend-seta">
          <IcUr />
        </span>
        {nova ? (
          <span aria-hidden="true" className="selo acc" style={{ position: 'absolute', top: 4, right: 22, height: 16, fontSize: 8.5, padding: '0 5px' }}>
            nova
          </span>
        ) : null}
        {resolvido ? (
          <span aria-hidden="true" className="selo pos" style={{ position: 'absolute', top: 4, right: 22, height: 16, fontSize: 8.5, padding: '0 5px' }}>
            ✓ resolvido
          </span>
        ) : null}
      </Link>
      {atravessou !== null ? (
        <m.span
          aria-hidden="true"
          data-atravessou={item.id}
          className="selo neg cheio"
          style={{ position: 'absolute', top: -8, right: 40, height: 16, fontSize: 8.5, padding: '0 5px', pointerEvents: 'none' }}
          initial={{ opacity: 0, x: -32, y: -24 }}
          animate={{ opacity: [0, 1, 1, 0], x: 0, y: 0 }}
          transition={{ duration: 1.4, times: [0, 0.3, 0.8, 1] }}
        >
          +{atravessou}
        </m.span>
      ) : null}
    </m.li>
  );
}
