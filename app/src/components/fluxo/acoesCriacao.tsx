import type { LucideIcon } from 'lucide-react';
import { Camera, Coins, Flag, Landmark, Receipt, Tag, Target, TrendingUp, Wallet } from 'lucide-react';
import type { NavigateFunction } from 'react-router-dom';
import { paths } from '../../routes/paths';
import type { AcaoLeque } from './LequeMagnetico';

/** Toda ação de criação que existe em alguma aba do app. */
export type IdCriacao =
  | 'gasto'
  | 'nota'
  | 'orcamento'
  | 'movimentacao'
  | 'meta'
  | 'aporte'
  | 'ativo'
  | 'conta'
  | 'categoria';

/**
 * Estado de rota que uma aba manda para outra: "ao montar, abra este diálogo".
 * Consumido por `useAberturaPorRota`.
 */
export type EstadoAbertura = { abrirCriacao?: IdCriacao };

const ROTA_DE: Record<IdCriacao, string> = {
  gasto: paths.gastos,
  nota: paths.gastos,
  orcamento: paths.gastos,
  movimentacao: paths.carteira,
  meta: paths.metas,
  aporte: paths.metas,
  ativo: paths.investir,
  conta: paths.ajustes,
  categoria: paths.ajustes,
};

/** Rótulo padrão. É o nome acessível do FAB quando a ação é a primeira do arco. */
const ROTULO_DE: Record<IdCriacao, string> = {
  gasto: 'Novo gasto',
  nota: 'Fotografar nota',
  orcamento: 'Definir orçamento',
  movimentacao: 'Nova movimentação',
  meta: 'Nova meta',
  aporte: 'Aportar em meta',
  ativo: 'Novo ativo',
  conta: 'Nova conta',
  categoria: 'Nova categoria',
};

/**
 * O COMPONENTE do ícone, não o elemento pronto: o Leme desenha a mesma ação em
 * 22px no anel principal e em 16px no secundário, então quem escolhe o tamanho
 * é quem renderiza.
 */
const ICONE_DE: Record<IdCriacao, LucideIcon> = {
  gasto: Receipt,
  nota: Camera,
  orcamento: Target,
  movimentacao: Wallet,
  meta: Flag,
  aporte: Coins,
  ativo: TrendingUp,
  conta: Landmark,
  categoria: Tag,
};

/**
 * A segunda linha do letreiro do Leme. Textos do mockup aprovado — são a única
 * informação NOVA da direção, e existem porque o Leme nomeia uma fatia por vez
 * (contra as 5 etiquetas simultâneas das bolhas antigas).
 */
const DICA_DE: Record<IdCriacao, string> = {
  gasto: 'abre o formulário de gasto',
  nota: 'a IA lê a nota e preenche o gasto',
  orcamento: 'teto por categoria no mês',
  movimentacao: 'entrada ou saída na carteira',
  meta: 'objetivo de poupança',
  aporte: 'guardar dinheiro numa meta',
  ativo: 'ação, FII ou cripto na carteira',
  conta: 'banco ou carteira física',
  categoria: 'organize seus lançamentos',
};

/** Ação que já vive NESTA aba: executa direto, sem navegar. */
export function acaoLocal(id: IdCriacao, onExecutar: () => void, rotulo?: string): AcaoLeque {
  return {
    id,
    rotulo: rotulo ?? ROTULO_DE[id],
    dica: DICA_DE[id],
    Icone: ICONE_DE[id],
    onExecutar,
  };
}

/**
 * Ação de OUTRA aba: navega até ela e pede que abra o diálogo ao montar.
 * É isto que cumpre o spec §2.1 — criar um aporte sem sair da aba Gastos.
 */
export function acaoRemota(navegar: NavigateFunction, id: IdCriacao): AcaoLeque {
  return {
    id,
    rotulo: ROTULO_DE[id],
    dica: DICA_DE[id],
    Icone: ICONE_DE[id],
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
