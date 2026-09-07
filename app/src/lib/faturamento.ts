/**
 * As oito puras da fase Faturamento (setor 10 do mapa: `10.1` a `10.4`
 * emissao/cobranca, `10.6` void e nota de credito).
 *
 * Nada de React, nada de Supabase aqui -- e o que torna o teste barato. Molde:
 * `lib/contratos.ts` e `lib/vendas.ts`.
 *
 * `ItemDeFatura` e `CreditoDeFatura` sao declarados aqui na FORMA MINIMA de que
 * estas oito precisam -- nao existe `types/database.ts` nem `services/` ainda
 * (nascem na T5). A T5 produz tipos de linha estruturalmente compativeis com
 * estes.
 *
 * TUDO EM CENTAVOS INTEIROS (`Math.round(v * 100)`) -- regra dura do
 * CLAUDE.md. Float diverge do `numeric` exato do Postgres com dado comum.
 *
 * NENHUMA CONTA DE PRO RATA AQUI, de proposito: a conta mora no servidor
 * (spec §10.4, B14, divida 103). Uma copia dela no cliente seria a regra em
 * dois idiomas.
 */

/** A forma minima de uma linha de `fatura_itens` de que estas puras precisam. */
export type ItemDeFatura = {
  vencimento: string;
  setor_id: string | null;
  valor: number;
  transacao_id: string | null;
  /** Embed para-um (`transacao:transacoes(efetivada)`) -- objeto, nunca array. */
  transacao: { efetivada: boolean } | null;
};

/** A forma minima de uma linha de `fatura_creditos` de que estas puras precisam. */
export type CreditoDeFatura = {
  numero: number;
  valor: number;
  efeito: 'titulo_reduzido' | 'titulo_removido' | 'devolucao_criada' | 'sem_titulo';
  titulo_id: string | null;
  /** Snapshot do vencimento do titulo creditado -- metade da chave de tela. */
  titulo_vencimento: string | null;
  /** Snapshot do setor do titulo creditado -- a outra metade da chave de tela. */
  titulo_setor_id: string | null;
  titulo_valor_antes: number | null;
};

/**
 * O TITULO CARREGA O PROPRIO ESTADO DE RECEBIMENTO. `titulosDaFatura` agrupa
 * os itens por `(vencimento, setor_id)` -- a mesma regua de §8.4 do banco -- e
 * propaga `transacao_id`/`transacao` do grupo, porque o titulo E o recebivel:
 * separar o estado dele do titulo obrigaria a tela a inventar conversao.
 */
export type TituloDaFatura = {
  vencimento: string;
  setor_id: string | null;
  valor: number; // soma dos itens do grupo
  transacao_id: string | null; // do grupo, nao do item
  transacao: { efetivada: boolean } | null; // o embed para-um, OBJETO
};

/** A forma minima de uma linha de `contrato_cobrancas` de que `cobrancasFaturaveis` precisa. */
export type Cobranca = {
  vencimento: string;
  cancelada_em: string | null;
  faturada_em: string | null;
};

/**
 * Os cinco estados de §10.3, por titulo. `'titulo_reduzido'` NAO produz estado
 * novo: o titulo continua existindo, com valor menor, e continua "a receber".
 */
export type EstadoDoTitulo = 'a_receber' | 'recebido' | 'creditado' | 'removido_do_caixa' | 'anulada';

/** Reais -> centavos inteiros. Valor nao-finito vira 0 em vez de contaminar a soma. */
function cent(valor: number): number {
  return Number.isFinite(valor) ? Math.round(valor * 100) : 0;
}

/**
 * A soma dos itens, em centavos, devolvida em reais. Cada item vira centavos
 * ANTES de somar, para o resto de ponto flutuante de um item nunca contaminar
 * a soma dos outros. `null`/`[]` -> 0.
 */
export function totalDosItens(itens: readonly { valor: number }[] | null | undefined): number {
  if (!itens) return 0;
  let total = 0;
  for (const item of itens) total += cent(item.valor);
  return total / 100;
}

/**
 * `total - soma dos creditos`, em centavos. NUNCA devolve negativo -- a tela
 * pode ver dado velho onde os creditos passam do total, e o banco recusaria.
 */
export function saldoCreditavelDaFatura(
  fatura: { total: number },
  creditos: readonly { valor: number }[] | null | undefined,
): number {
  const totalCent = cent(fatura.total);
  let creditadoCent = 0;
  for (const credito of creditos ?? []) creditadoCent += cent(credito.valor);
  const saldoCent = totalCent - creditadoCent;
  return saldoCent > 0 ? saldoCent / 100 : 0;
}

/**
 * Agrupa os itens por `(vencimento, setor_id)` -- NUNCA so por vencimento
 * (§8.4 do banco, mesma regua). O nulo casa com nulo, como o
 * `is not distinct from` do banco. Itens do mesmo grupo com `transacao_id`
 * DIFERENTES devolvem o titulo com `transacao_id`/`transacao` NULOS -- dado
 * incoerente vira o estado de aviso, nunca um palpite pelo primeiro item.
 */
export function titulosDaFatura(itens: readonly ItemDeFatura[] | null | undefined): TituloDaFatura[] {
  if (!itens) return [];

  const grupos = new Map<string, ItemDeFatura[]>();
  for (const item of itens) {
    const chave = `${item.vencimento}|${item.setor_id ?? 'sem-setor'}`;
    const grupo = grupos.get(chave);
    if (grupo) grupo.push(item);
    else grupos.set(chave, [item]);
  }

  const titulos: TituloDaFatura[] = [];
  for (const grupo of grupos.values()) {
    const [primeiro] = grupo;
    const transacoesIdsDistintos = new Set(grupo.map((item) => item.transacao_id));
    const coerente = transacoesIdsDistintos.size === 1;
    titulos.push({
      vencimento: primeiro.vencimento,
      setor_id: primeiro.setor_id,
      valor: totalDosItens(grupo),
      transacao_id: coerente ? primeiro.transacao_id : null,
      transacao: coerente ? primeiro.transacao : null,
    });
  }
  return titulos;
}

/**
 * Soma dos itens do titulo menos os creditos cujo par
 * `(titulo_vencimento, titulo_setor_id)` e o deste titulo. NA TELA a chave e
 * o snapshot, NUNCA o `titulo_id`: o efeito `'titulo_removido'` apaga a
 * transacao e o `on delete set null` zera o ponteiro, entao uma conta por
 * `titulo_id` deixa de abater exatamente o credito que a tela existe para
 * explicar.
 */
export function saldoDoTitulo(
  titulo: TituloDaFatura,
  creditos: readonly CreditoDeFatura[] | null | undefined,
): number {
  const totalCent = cent(titulo.valor);
  let creditadoCent = 0;
  for (const credito of creditos ?? []) {
    if (credito.titulo_vencimento === titulo.vencimento && credito.titulo_setor_id === titulo.setor_id) {
      creditadoCent += cent(credito.valor);
    }
  }
  return (totalCent - creditadoCent) / 100;
}

/**
 * As nao canceladas, nao faturadas, com `vencimento <= ate`. `null`/`[]` -> `[]`.
 *
 * O RECORTE FINO, sobre uma lista JA EM MEMORIA. O recorte GROSSO -- a mesma
 * regra, mas em SQL contra `espaco_id`/periodo -- e
 * `listarCobrancasFaturaveis` (`services/faturamento.ts`, §6.3). As duas nao
 * se sobrepoem: esta funcao nao le o banco nem repete `espaco_id`.
 */
export function cobrancasFaturaveis<T extends Cobranca>(
  cobrancas: readonly T[] | null | undefined,
  ate: string,
): T[] {
  if (!cobrancas) return [];
  return cobrancas.filter(
    (cobranca) =>
      cobranca.cancelada_em === null && cobranca.faturada_em === null && cobranca.vencimento <= ate,
  );
}

/**
 * O estado do titulo, POR TITULO, na ORDEM DE PERGUNTAS de §10.3: "a fatura
 * esta anulada?" -> "existe credito 'titulo_removido' para ESTE titulo?" ->
 * "o transacao_id e nulo?". O terceiro parametro (`creditos`) e OBRIGATORIO --
 * sem os creditos da fatura a funcao nao tem como distinguir "a nota de
 * credito zerou este titulo" de "alguem apagou o lancamento a mao", e
 * chamaria a primeira de falha grave.
 */
export function estadoDoTituloDaFatura(
  fatura: { status: string },
  titulo: TituloDaFatura,
  creditos: readonly CreditoDeFatura[] | null | undefined,
): EstadoDoTitulo {
  if (fatura.status === 'cancelada') return 'anulada';

  const creditoQueRemoveuEsteTitulo = (creditos ?? []).some(
    (credito) =>
      credito.efeito === 'titulo_removido' &&
      credito.titulo_vencimento === titulo.vencimento &&
      credito.titulo_setor_id === titulo.setor_id,
  );
  if (creditoQueRemoveuEsteTitulo) return 'creditado';

  if (titulo.transacao_id === null) return 'removido_do_caixa';

  if (titulo.transacao?.efetivada) return 'recebido';

  return 'a_receber';
}

const ROTULOS_STATUS_FATURA: Record<string, string> = {
  emitida: 'Emitida',
  cancelada: 'Cancelada',
};

/** Rotulo em portugues do status da fatura. Valor desconhecido devolve ele mesmo -- molde de `rotuloDeSituacao` (`lib/contratos.ts:330`). */
export function rotuloDeStatusDeFatura(v: string): string {
  return ROTULOS_STATUS_FATURA[v] ?? v;
}

/**
 * As TRES condicoes CUMULATIVAS de §9.1 (N2 tirou a quarta, a regua de
 * calendario -- por isso NAO ha parametro `hoje` aqui: parametro inerte e o
 * proximo a ser usado errado). `titulos` e o retorno de `titulosDaFatura`,
 * sem transformacao nenhuma.
 */
export function podeAnularFatura(
  fatura: { status: string },
  titulos: readonly TituloDaFatura[],
  creditos: readonly unknown[] | null | undefined,
): boolean {
  if (fatura.status !== 'emitida') return false;
  if (titulos.some((titulo) => titulo.transacao?.efetivada)) return false;
  if (creditos && creditos.length > 0) return false;
  return true;
}
