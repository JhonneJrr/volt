import type { Atualizacao, Criacao, RegistroBase } from './common';

/** Classe do ativo — define de onde sai a cotação (brapi para bolsa, CoinGecko para cripto). */
export type ClasseAtivo = 'acao' | 'fii' | 'cripto';

/**
 * Uma POSIÇÃO da carteira (Fase 7b v1): quantidade e preço médio editáveis
 * direto, sem histórico de compras/vendas. Comprar mais = editar o ativo.
 */
export type Ativo = RegistroBase & {
  /** Símbolo usado para cotar: 'PETR4', 'HGLG11' ou o id da CoinGecko ('bitcoin'). */
  ticker: string;
  /** Rótulo humano do usuário (ex.: "Petrobras PN"). */
  nome: string;
  classe: ClasseAtivo;
  /**
   * Quantidade de cotas/unidades. É FRACIONÁRIA (numeric(18,8) — cripto tem 8
   * casas): nunca arredonde para inteiro. Só o dinheiro vira centavos inteiros.
   */
  quantidade: number;
  /** Preço médio pago por unidade, em REAIS (como o resto do app). */
  preco_medio: number;
};

export type NovoAtivo = Criacao<Ativo>;
export type AtualizarAtivo = Atualizacao<Ativo>;
