import type { DataISO } from '../../../../types';
import { oportunidadeAberta } from '../../../../lib/comercial';
import type { EstagioOportunidade } from '../../../../lib/comercial';
import { situacaoDoContrato } from '../../../../lib/contratos';
import type { StatusContrato } from '../../../../lib/contratos';
import type { IdDoItemDoHoje, ItemDoHoje } from '../../../../lib/painel/tipos';

/**
 * Os filtros das filas de destino do Hoje (spec §8.9). Cada um repete, do lado
 * do cliente, o critério que a 0073 usa para CONTAR o item — o destino e o
 * número do Hoje concordam por construção (paridade na Task 7).
 */

function diasEntre(de: DataISO, ate: DataISO): number {
  const [a1, m1, d1] = de.split('-').map(Number);
  const [a2, m2, d2] = ate.split('-').map(Number);
  return Math.round((Date.UTC(a2 ?? 0, (m2 ?? 1) - 1, d2 ?? 1) - Date.UTC(a1 ?? 0, (m1 ?? 1) - 1, d1 ?? 1)) / 86_400_000);
}

export type RecorteDeTitulos = 'vencidos' | '7dias';

export function ehRecorteDeTitulos(v: string | null): v is RecorteDeTitulos {
  return v === 'vencidos' || v === '7dias';
}

/** D22: vencido = dias < 0; 7 dias = 0..7 com hoje incluído. Só saldo > 0 é pendência. */
export function tituloNoRecorte(t: { data: DataISO; saldo: number }, recorte: RecorteDeTitulos, hoje: DataISO): boolean {
  if (!(t.saldo > 0)) return false;
  const dias = diasEntre(hoje, t.data);
  return recorte === 'vencidos' ? dias < 0 : dias >= 0 && dias <= 7;
}

export type RecorteDeCartoes = 'vencida' | '7dias';

export function ehRecorteDeCartoes(v: string | null): v is RecorteDeCartoes {
  return v === 'vencida' || v === '7dias';
}

/** Sobre a fatura A PAGAR do cartão (`faturaAPagar`). Fatura zerada não é pendência (§6.10). */
export function cartaoNoRecorte(
  fatura: { vencimento: DataISO; total: number } | null,
  recorte: RecorteDeCartoes,
  hoje: DataISO,
): boolean {
  if (fatura === null || !(fatura.total > 0)) return false;
  const dias = diasEntre(hoje, fatura.vencimento);
  return recorte === 'vencida' ? dias < 0 : dias >= 0 && dias <= 7;
}

/** Oportunidade ABERTA com a data prevista de fechamento antes de hoje (§6.10). */
export function oportunidadeComFechamentoVencido(
  o: { estagio: EstagioOportunidade; data_prevista: DataISO | null },
  hoje: DataISO,
): boolean {
  return oportunidadeAberta(o.estagio) && o.data_prevista !== null && o.data_prevista < hoje;
}

/**
 * D24 (§6.6): rascunho com desconto cujo autor NÃO pode aprová-lo sozinho. É o
 * corpo de `espacos_onde_posso` (0032:95-110) escrito para o AUTOR: dono ativo
 * ou cargo com `aprovar_desconto`, com vínculo ATIVO. Autor desligado ou
 * apagado conta — o pedido dele espera outra pessoa.
 */
export function esperaAprovacaoDeDesconto(
  pedido: { status: string; desconto_pct: number; criado_por: string | null },
  vinculos: readonly { usuario_id: string; papel: string; cargo_id: string | null; ativo: boolean }[],
  cargos: readonly { id: string; permissoes: readonly string[] }[],
): boolean {
  if (pedido.status !== 'rascunho' || !(pedido.desconto_pct > 0)) return false;
  if (pedido.criado_por === null) return true;
  const autor = vinculos.find((v) => v.usuario_id === pedido.criado_por && v.ativo);
  if (autor === undefined) return true;
  if (autor.papel === 'dono') return false;
  const cargo = cargos.find((c) => c.id === autor.cargo_id);
  return !(cargo?.permissoes.includes('aprovar_desconto') ?? false);
}

export type RecorteDeContratos = 'vencido' | 'encerramento_vencido' | 'a_vencer' | 'em_analise';

export function ehRecorteDeContratos(v: string | null): v is RecorteDeContratos {
  return v === 'vencido' || v === 'encerramento_vencido' || v === 'a_vencer' || v === 'em_analise';
}

/** D23: os três derivados de `situacaoDoContrato`; `em_analise` é o status gravado. */
export function contratoNoRecorte(
  c: {
    status: StatusContrato;
    data_fim: string | null;
    vigente_desde: string | null;
    aviso_dias: number;
    aviso_encerramento_em: string | null;
  },
  recorte: RecorteDeContratos,
  hoje: DataISO,
): boolean {
  if (recorte === 'em_analise') return c.status === 'em_analise';
  return situacaoDoContrato(c, new Date(`${hoje}T00:00:00.000Z`)) === recorte;
}

/** D33: o aviso "Mostrando N de M" só quando a lista chegou MENOR que a contagem do banco. */
export function listaParcial(linhas: number, contagem: number | null): boolean {
  return contagem !== null && linhas < contagem;
}

/**
 * A contagem `M` do aviso: a do MESMO resumo que o Painel leu (mesma
 * `queryKey`, servida do cache) — nunca `.length` de uma lista (§8.9).
 */
export function contagemDoHoje(
  resumo: { pendencias: readonly ItemDoHoje[] } | null | undefined,
  id: IdDoItemDoHoje,
): number | null {
  if (resumo === null || resumo === undefined) return null;
  return resumo.pendencias.find((i) => i.id === id)?.quantidade ?? null;
}

/**
 * Fix round 1 (achado Codex, Task 22): o padrão que se repetiu em quatro
 * telas de destino -- um recorte que filtra a lista bruta usando OUTRA
 * consulta (o hoje do espaço, os vínculos/cargos da alçada) checava só se ela
 * tinha `data`/estava carregando, nunca se ela tinha FALHADO. Erro virava
 * "trate como se não houvesse filtro" (mostra a lista inteira) ou, pior,
 * "trate autor não encontrado como esperando aprovação" — as duas mentiras
 * de domínio que a revisão pegou.
 */
export type EstadoDeDependencia = 'carregando' | 'erro' | 'pronto';

/** O estado de uma consulta (React Query) traduzido para as três respostas que importam aqui. */
export function estadoDaConsulta(consulta: { isPending: boolean; isError: boolean }): EstadoDeDependencia {
  if (consulta.isPending) return 'carregando';
  if (consulta.isError) return 'erro';
  return 'pronto';
}

/**
 * Combina VÁRIAS dependências do mesmo recorte (ex.: vínculos E cargos, para
 * a alçada de desconto): carregando se qualquer uma carrega, erro se
 * qualquer uma falhou (e nenhuma ainda carrega), pronto só quando TODAS
 * responderam sem erro.
 */
export function combinarEstados(...estados: readonly EstadoDeDependencia[]): EstadoDeDependencia {
  if (estados.some((e) => e === 'carregando')) return 'carregando';
  if (estados.some((e) => e === 'erro')) return 'erro';
  return 'pronto';
}

/** O estado que a tela vira, com filtro DO HOJE ativo, quando a dependência do recorte está `carregando`. */
export type EstadoDoRecorte = 'sem_filtro' | EstadoDeDependencia;

/**
 * A regra única do fix round 1: sem filtro na URL, a tela é a de sempre
 * (`'sem_filtro'`, nada muda). Com filtro ativo, a tela SEGUE o estado da
 * dependência — nunca mostra a lista bruta sob o rótulo de filtro
 * (`'carregando'`/`'erro'` fecham a lista) nem inventa "nenhum resultado"
 * enquanto a dependência não respondeu.
 */
export function estadoDoRecorte(filtroAtivo: boolean, estadoDaDependencia: EstadoDeDependencia): EstadoDoRecorte {
  return filtroAtivo ? estadoDaDependencia : 'sem_filtro';
}
