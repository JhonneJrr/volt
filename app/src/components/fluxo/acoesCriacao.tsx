import type { ReactNode } from 'react';
import { Coins, Flag, Landmark, Receipt, Tag, Target, Wallet } from 'lucide-react';
import type { NavigateFunction } from 'react-router-dom';
import { paths } from '../../routes/paths';
import type { AcaoLeque } from './LequeMagnetico';

/** Toda ação de criação que existe em alguma aba do app. */
export type IdCriacao =
  | 'gasto'
  | 'orcamento'
  | 'movimentacao'
  | 'meta'
  | 'aporte'
  | 'conta'
  | 'categoria';

/**
 * Estado de rota que uma aba manda para outra: "ao montar, abra este diálogo".
 * Consumido por `useAberturaPorRota`.
 */
export type EstadoAbertura = { abrirCriacao?: IdCriacao };

const ROTA_DE: Record<IdCriacao, string> = {
  gasto: paths.gastos,
  orcamento: paths.gastos,
  movimentacao: paths.carteira,
  meta: paths.metas,
  aporte: paths.metas,
  conta: paths.ajustes,
  categoria: paths.ajustes,
};

/** Rótulo padrão. É o nome acessível do FAB quando a ação é a primeira do arco. */
const ROTULO_DE: Record<IdCriacao, string> = {
  gasto: 'Novo gasto',
  orcamento: 'Definir orçamento',
  movimentacao: 'Nova movimentação',
  meta: 'Nova meta',
  aporte: 'Aportar em meta',
  conta: 'Nova conta',
  categoria: 'Nova categoria',
};

const ICONE_DE: Record<IdCriacao, ReactNode> = {
  gasto: <Receipt size={19} aria-hidden />,
  orcamento: <Target size={19} aria-hidden />,
  movimentacao: <Wallet size={19} aria-hidden />,
  meta: <Flag size={19} aria-hidden />,
  aporte: <Coins size={19} aria-hidden />,
  conta: <Landmark size={19} aria-hidden />,
  categoria: <Tag size={19} aria-hidden />,
};

/** Ação que já vive NESTA aba: executa direto, sem navegar. */
export function acaoLocal(id: IdCriacao, onExecutar: () => void, rotulo?: string): AcaoLeque {
  return { id, rotulo: rotulo ?? ROTULO_DE[id], icone: ICONE_DE[id], onExecutar };
}

/**
 * Ação de OUTRA aba: navega até ela e pede que abra o diálogo ao montar.
 * É isto que cumpre o spec §2.1 — criar um aporte sem sair da aba Gastos.
 */
export function acaoRemota(navegar: NavigateFunction, id: IdCriacao): AcaoLeque {
  return {
    id,
    rotulo: ROTULO_DE[id],
    icone: ICONE_DE[id],
    onExecutar: () => navegar(ROTA_DE[id], { state: { abrirCriacao: id } }),
  };
}

/**
 * `behavior` para o `window.scrollTo` que antecede a gota (`dispararGota`,
 * nas três páginas de lançamento). Sob `prefers-reduced-motion`, o scroll
 * `smooth` do navegador ignora a preferência — só a opção JS respeita.
 */
export function comportamentoDeScroll(): ScrollBehavior {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}
