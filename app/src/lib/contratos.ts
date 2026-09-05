/**
 * As oito puras da fase Contratos 1 (setor 6 do mapa: `6.1` geracao, `6.2`
 * analise e aprovacao, `6.3` assinatura, `6.4` vigencia e SLA, `6.7`
 * encerramento e rescisao).
 *
 * Nada de React, nada de Supabase aqui: e o que torna o teste barato. Molde:
 * `lib/vendas.ts`.
 */

/** Espelha, valor a valor, o enum `public.status_contrato` da migration 0057. */
export type StatusContrato =
  | 'rascunho'
  | 'em_analise'
  | 'aprovado'
  | 'vigente'
  | 'encerrado'
  | 'cancelado';

/**
 * Os seis gravados mais os cinco derivados que so existem dentro de
 * 'vigente' (§7.1). O aviso de encerramento vence os outros derivados na
 * mesma linha -- ver `situacaoDoContrato`.
 */
export type SituacaoContrato =
  | StatusContrato
  | 'a_iniciar'
  | 'a_vencer'
  | 'vencido'
  | 'encerramento_avisado'
  | 'encerramento_vencido';

/**
 * Dia do vencimento, com o teto em 28 (dia 29/30/31 nao existe em todo mes --
 * um vencimento "dia 31" viraria 28/02 em fevereiro sem ninguem decidir). A
 * tela normaliza ANTES de enviar, para o usuario nao levar `23514` na cara
 * (o `check` do banco e a rede; isto e a porta). `null` cai no default de 10.
 */
export function normalizarDiaDeVencimento(n: number | null): number {
  if (n === null) return 10;
  if (n < 1) return 1;
  if (n > 28) return 28;
  return n;
}

function paraData(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

function inicioDoDia(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/**
 * A situacao do contrato: `status` gravado mais os derivados de `6.4` e
 * `8.3`, so dentro de 'vigente' (§4.2, §7.1). O GRAVADO VENCE O DERIVADO --
 * por isso os quatro estados que nao dependem do calendario (`'rascunho'`,
 * `'em_analise'`, `'aprovado'`, `'cancelado'`) e o `'encerrado'` devolvem o
 * proprio `status`, sem olhar nenhuma data. So `'vigente'` entra na conta do
 * calendario, e nesta ordem: 1) ainda nao comecou (`vigente_desde` no
 * futuro) -- `'a_iniciar'`; 2) aviso de encerramento presente -- vence os
 * outros derivados (`'encerramento_vencido'` se a data ja passou, senao
 * `'encerramento_avisado'`); 3) vencido (`data_fim` no passado);
 * 4) a vencer (`data_fim` dentro de `aviso_dias`); 5) `'vigente'`.
 */
export function situacaoDoContrato(
  contrato: {
    status: StatusContrato;
    data_fim: string | null;
    vigente_desde: string | null;
    aviso_dias: number;
    aviso_encerramento_em: string | null;
  },
  hoje: Date,
): SituacaoContrato {
  if (contrato.status !== 'vigente') return contrato.status;

  const hojeUtc = inicioDoDia(hoje);

  const aindaNaoComecou =
    contrato.vigente_desde !== null && paraData(contrato.vigente_desde) > hojeUtc;
  if (aindaNaoComecou) return 'a_iniciar';

  if (contrato.aviso_encerramento_em !== null) {
    return paraData(contrato.aviso_encerramento_em) < hojeUtc
      ? 'encerramento_vencido'
      : 'encerramento_avisado';
  }

  if (contrato.data_fim === null) return 'vigente';

  const dataFim = paraData(contrato.data_fim);
  if (dataFim < hojeUtc) return 'vencido';

  const avisoMs = contrato.aviso_dias * 24 * 60 * 60 * 1000;
  if (dataFim.getTime() - hojeUtc.getTime() <= avisoMs) return 'a_vencer';

  return 'vigente';
}

/**
 * "Qual e a saida deste contrato" -- NAO "o que a secao 4 desenha" (§9.3).
 * `'apagar'` faz a secao 4 renderizar `null` e a secao 1 mostrar o botao
 * "Apagar"; nao existe um quinto valor `'nada'`, porque isso obrigaria a
 * secao 1 a decidir por um segundo predicado -- a duplicata da regra da
 * policy `contratos_delete` que esta pura existe para evitar.
 *
 * 🔴 O par decisivo: 'vigente' com `vigente_desde` no passado ou hoje ja
 * VIGOROU -- a saida e encerrar. 'vigente' com `vigente_desde` no futuro
 * AINDA NAO comecou -- a saida e cancelar, igual a um 'aprovado' ou
 * 'em_analise' (§8.2, a mesma distincao da guarda `v_ja_vigorou`).
 */
export function desfechoDoContrato(
  contrato: {
    status: StatusContrato;
    vigente_desde: string | null;
    analisado_em: string | null;
  },
  hoje: Date,
): 'encerrar' | 'cancelar' | 'apagar' | 'registro' {
  if (contrato.status === 'encerrado' || contrato.status === 'cancelado') return 'registro';

  if (contrato.status === 'vigente') {
    const hojeUtc = inicioDoDia(hoje);
    const jaVigorou =
      contrato.vigente_desde !== null && paraData(contrato.vigente_desde) <= hojeUtc;
    return jaVigorou ? 'encerrar' : 'cancelar';
  }

  if (contrato.status === 'em_analise' || contrato.status === 'aprovado') return 'cancelar';

  // 'rascunho': nunca analisado -- apagar; ja analisado (devolvido) -- cancelar.
  return contrato.analisado_em === null ? 'apagar' : 'cancelar';
}

/**
 * `gerir_contratos` e a prova inteira -- quem tem `aprovar_desconto` e NAO
 * tem `gerir_contratos` recebe `false` (§9.4). NAO reusar
 * `podeAgirSobrePedido`/`podeAbrirProjeto` (`lib/vendas.ts:265-285`): os dois
 * olham `aprovar_desconto`, que e OUTRO verbo -- reusar mostraria o botao
 * habilitado a quem levaria `42501`.
 */
export function podeGerirContrato(
  vinculo: { papel: string; permissoes?: readonly string[] | null; escopo: string; setorId: string | null } | null,
  contrato: { setor_id: string | null },
): boolean {
  if (vinculo === null) return false;
  const temAlcada =
    vinculo.papel === 'dono' || vinculo.permissoes?.includes('gerir_contratos') === true;
  if (!temAlcada) return false;
  return vinculo.escopo === 'tudo' || contrato.setor_id === vinculo.setorId;
}

/**
 * O contrato vivo entre os do aninhado de um pedido (§9.5). `find`, NUNCA
 * `filter(...)[0]` nem `[0]`: `uq_contrato_por_pedido_vivo` e indice PARCIAL
 * e garante no maximo um vivo, em ordem nao especificada -- `[0]` pegaria
 * arbitrariamente o cancelado.
 */
export function contratoVivoDoPedido<T extends { status: StatusContrato }>(
  contratos: readonly T[] | null | undefined,
): T | undefined {
  return contratos?.find((c) => c.status !== 'cancelado');
}

const ROTULOS_PERIODICIDADE: Record<string, string> = {
  unica: 'Única',
  mensal: 'Mensal',
  trimestral: 'Trimestral',
  semestral: 'Semestral',
  anual: 'Anual',
};

/** Rotulo em portugues da periodicidade. Valor desconhecido devolve ele mesmo. */
export function rotuloDePeriodicidade(v: string): string {
  return ROTULOS_PERIODICIDADE[v] ?? v;
}

const ROTULOS_MOTIVO: Record<string, string> = {
  vencimento: 'Vencimento',
  rescisao: 'Rescisão',
  distrato: 'Distrato',
};

/** Rotulo em portugues do motivo de encerramento. Valor desconhecido devolve ele mesmo. */
export function rotuloDeMotivo(v: string): string {
  return ROTULOS_MOTIVO[v] ?? v;
}

const ROTULOS_SITUACAO: Record<string, string> = {
  rascunho: 'Rascunho',
  em_analise: 'Em análise',
  aprovado: 'Aprovado',
  vigente: 'Vigente',
  encerrado: 'Encerrado',
  cancelado: 'Cancelado',
  a_iniciar: 'A iniciar',
  a_vencer: 'A vencer',
  vencido: 'Vencido',
  encerramento_avisado: 'Encerramento avisado',
  encerramento_vencido: 'Encerramento vencido',
};

/** Rotulo em portugues da situacao (gravada ou derivada). Valor desconhecido devolve ele mesmo. */
export function rotuloDeSituacao(v: string): string {
  return ROTULOS_SITUACAO[v] ?? v;
}
