/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { AnimatePresence } from 'motion/react';
import { NumeroVivo } from '../../../../components/ui';
import { IDS_DO_HOJE } from '../../../../lib/painel/tipos';
import type { IdDoItemDoHoje } from '../../../../lib/painel/tipos';
import { somarAgregados } from '../graficos/escalas';
import { SeloDeTrilha } from '../terminal/SeloDeTrilha';
import { formatarCentavos, formatarInteiro } from './formatacaoDoPainel';
import { ItemDoHoje } from './ItemDoHoje';
import type { ItemExibido } from './modeloDaFaixa';
import type { Trilha } from './reguaDoHoje';

const POSICAO = new Map<IdDoItemDoHoje, number>(IDS_DO_HOJE.map((id, i) => [id, i]));

/** Nível de gravidade da trilha (o `data-nivel` do B2: régua de 3/2/1 px, contador de 24/19/16 px). */
const NIVEL: Readonly<Record<Trilha, 1 | 2 | 3>> = { atrasado: 1, em_risco: 2, na_fila: 3 };

/** A descrição sob o cabeçalho da trilha (`proposta-B2.html:723-725`). */
const DESCRICAO: Readonly<Record<Trilha, string>> = {
  atrasado: 'venceu ou estourou',
  em_risco: 'vence ou estoura em até 7 dias',
  na_fila: 'esperando alguém agir',
};

/**
 * Uma trilha da faixa (B2, canvas `Main.dc.html` 1 "Topo e Hoje"): cabeçalho com o
 * selo, o contador de FILAS, o dinheiro EM JOGO da trilha e a descrição, sob uma
 * régua da cor da gravidade; embaixo, a `<ul>` rotulada. O selo é o primeiro
 * filho do `<h3>`; a lista se nomeia pelo selo + contador ("Atrasado 3"). Trilha
 * que zera SE ACALMA (\`ul.vazia\`: o CSS recolhe a régua e apaga o selo).
 */
export function TrilhaDoHoje({
  trilha,
  itens,
  filas,
  resolvidos,
  novas,
  atravessados,
}: {
  trilha: Trilha;
  itens: readonly ItemExibido[];
  filas: number;
  resolvidos: ReadonlySet<IdDoItemDoHoje>;
  novas: ReadonlySet<IdDoItemDoHoje>;
  atravessados: ReadonlyMap<IdDoItemDoHoje, number>;
}) {
  const idDoSelo = `t-trilha-${trilha}`;
  const idDoContador = `t-trilha-${trilha}-n`;
  const ordenados = [...itens].sort((a, b) => (POSICAO.get(a.id) ?? 0) - (POSICAO.get(b.id) ?? 0));
  const calma = filas === 0;
  //  O dinheiro em jogo: soma do valor dos itens que têm valor (D16/D17 -- sem valor, sem parcela).
  const comValor = ordenados.filter((i) => i.valorCent !== null && !resolvidos.has(i.id));
  const soma = somarAgregados(comValor.map((i) => i.valorCent ?? 0));
  return (
    <div data-trilha={trilha} data-nivel={NIVEL[trilha]} className="trilha">
      <h3 className="trilha-cab">
        <SeloDeTrilha trilha={trilha} id={idDoSelo} calma={calma} />
        <span id={idDoContador} className="trilha-qtd">
          <NumeroVivo valor={filas} formatar={formatarInteiro} />
        </span>
        <span className="trilha-soma">
          {comValor.length > 0 ? <NumeroVivo valor={soma} formatar={formatarCentavos} dinheiro /> : null}
          {comValor.length > 0 ? <small>em jogo</small> : null}
        </span>
        <span className="trilha-desc">{DESCRICAO[trilha]}</span>
      </h3>
      {calma && ordenados.length === 0 ? <p className="trilha-vazia">✓ em dia nesta faixa</p> : null}
      <ul aria-labelledby={`${idDoSelo} ${idDoContador}`} className={calma ? 'vazia' : undefined}>
        <AnimatePresence initial={false}>
          {ordenados.map((item, i) => (
            <ItemDoHoje
              key={item.id}
              item={item}
              indice={i}
              nova={novas.has(item.id)}
              resolvido={resolvidos.has(item.id)}
              atravessou={atravessados.get(item.id) ?? null}
            />
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}
