import type { ResumoDeBloco } from '../../../../components/ui';
import { formatarCentavos, formatarInteiro, formatarPercentual, plural } from './formatacaoDoPainel';
import type {
  ModeloCaixa,
  ModeloComercial,
  ModeloContratos,
  ModeloFaturamento,
  ModeloLancamentos,
  ModeloOrcamento,
  ModeloResultado,
  ModeloResultadoCaixa,
  ModeloSuporte,
  ModeloVendas,
} from './modelosDosBlocos';

export { formatarCentavos, formatarPercentual } from './formatacaoDoPainel';

/**
 * Os resumos recolhidos do Painel (spec 2026-09-26-painel-novo §5.6, §9.6;
 * D6) — molde de `components/financeiro/resumosDeBloco.ts`. O texto sai do
 * MESMO modelo que o corpo desenha; nenhuma consulta, nenhuma soma nova.
 */

export type EstadoDaFonte = { estado: 'carregando' } | { estado: 'erro'; semAcesso: boolean } | { estado: 'pronto' };

function codigoDoErro(e: unknown): string | null {
  if (typeof e === 'object' && e !== null && 'code' in e && typeof e.code === 'string') return e.code;
  return null;
}

/**
 * O estado de um bloco a partir da consulta (§9.2, §9.7): `42501` é "sem
 * acesso" SEMPRE (o dono tirou o verbo com a pessoa na tela); uma atualização
 * que falha com dado bom no cache mantém o bloco pronto; sem dado, erro.
 */
export function estadoDaFonte(q: { isError: boolean; error: unknown; data: unknown }): EstadoDaFonte {
  if (q.isError && codigoDoErro(q.error) === '42501') return { estado: 'erro', semAcesso: true };
  if (q.data !== undefined) return { estado: 'pronto' };
  if (q.isError) return { estado: 'erro', semAcesso: false };
  return { estado: 'carregando' };
}

/**
 * Combina o estado de VARIAS fontes independentes que um bloco precisa das
 * DUAS para desenhar o pronto (ex.: os dados do bloco e os nomes dos setores
 * que ele rotula, Task 17 revisão round 1) -- nunca um rótulo inventado
 * (`nomeDoSetor`) enquanto uma delas ainda não chegou ou errou. Erro em
 * QUALQUER fonte vence (o bloco todo mostra o erro, não um "carregando" que
 * nunca termina); carregando em QUALQUER uma mantém o esqueleto; só com
 * TODAS prontas o bloco libera o `modelo`.
 */
export function combinarEstados(...fontes: readonly EstadoDaFonte[]): EstadoDaFonte {
  const erro = fontes.find((f) => f.estado === 'erro');
  if (erro !== undefined) return erro;
  if (fontes.some((f) => f.estado === 'carregando')) return { estado: 'carregando' };
  return { estado: 'pronto' };
}

/**
 * O rótulo de um setor a partir do id (Task 17 revisão round 2, achado 1):
 * `estadoDaFonte` (acima) devolve `pronto` com dado VELHO em cache mesmo em
 * erro -- contrato deliberado (§9.2/§9.7: uma atualização que falha com dado
 * bom no cache mantém o BLOCO pronto) que esta função não muda. Mas para o
 * NOME de um id, isso deixa passar um falso "Setor removido": setores
 * antigos em cache + refetch de setores em erro + um id NOVO que a consulta
 * do bloco trouxe depois que a lista ficou velha -- o id nunca esteve na
 * lista porque a lista é velha, não porque o setor foi removido.
 *
 * Por isso o `setoresEmErro` entra SEPARADO do `estadoDaFonte` do bloco: em
 * erro, um id não encontrado no cache (haja ele ou não) vira "Setor
 * desconhecido" -- rótulo NEUTRO, nunca "removido" (afirma algo que ninguém
 * verificou) e nunca o erro do bloco inteiro (o resto do bloco pode estar
 * perfeitamente pronto; só este rótulo está incerto). Sem erro, um id
 * ausente da lista JÁ CARREGADA é "Setor removido" de verdade.
 */
export function rotuloDoSetor(
  id: string | null,
  setores: readonly { id: string; nome: string }[] | undefined,
  setoresEmErro: boolean,
): string {
  if (id === null) return 'Sem setor';
  if (setoresEmErro) return (setores ?? []).find((s) => s.id === id)?.nome ?? 'Setor desconhecido';
  if (setores === undefined) return 'Carregando…';
  return setores.find((s) => s.id === id)?.nome ?? 'Setor removido';
}

/** §9.2: nunca "nada pendente" no lugar do erro. */
export function mensagemDeErroDoBloco(area: string, semAcesso: boolean): string {
  return semAcesso ? `Seu cargo não dá mais acesso a ${area}.` : `Não consegui carregar ${area} agora.`;
}

export type DadosDoBloco =
  | { bloco: 'resultado_caixa'; modelo: ModeloResultadoCaixa }
  | { bloco: 'caixa'; modelo: ModeloCaixa }
  | { bloco: 'resultado'; modelo: ModeloResultado }
  | { bloco: 'comercial'; modelo: ModeloComercial }
  | { bloco: 'vendas'; modelo: ModeloVendas }
  | { bloco: 'contratos'; modelo: ModeloContratos }
  | { bloco: 'faturamento'; modelo: ModeloFaturamento }
  | { bloco: 'suporte'; modelo: ModeloSuporte }
  | { bloco: 'orcamento'; modelo: ModeloOrcamento }
  | { bloco: 'consultor'; texto: string }
  | { bloco: 'lancamentos'; modelo: ModeloLancamentos };

/** A string que viaja (§5.6) — a MESMA do número-líder. `null` onde não há chave. */
export function chaveDoBloco(d: DadosDoBloco): string | null {
  switch (d.bloco) {
    case 'resultado_caixa':
      return d.modelo.lider.texto;
    case 'caixa':
      return d.modelo.emContas.texto;
    case 'resultado':
      return d.modelo.resultado.texto;
    case 'comercial':
      return d.modelo.emAberto.texto;
    case 'vendas':
      return d.modelo.aprovado.texto;
    case 'contratos':
      return d.modelo.recorrente.texto;
    case 'faturamento':
      return d.modelo.faturado.texto;
    case 'suporte':
      return d.modelo.pctNoSla.texto;
    case 'orcamento':
      return d.modelo.vazio ? null : d.modelo.chave;
    case 'consultor':
      return null;
    case 'lancamentos':
      return d.modelo.ultimo?.valor.texto ?? null;
  }
}

/** O resumo pronto, na tabela da §5.6. A chave vem PRIMEIRO depois do prefixo. */
export function textoDoResumo(d: DadosDoBloco): string {
  switch (d.bloco) {
    case 'resultado_caixa': {
      const m = d.modelo;
      //  Mes FUTURO: nada realizado e o lider e o previsto -- o resumo abre com ele (a
      // chave que viaja e a PRIMEIRA ocorrencia, §5.6) e nao o repete no fim.
      if (m.liderEhPrevisto) return [`Previsto ${m.lider.texto}`, `entradas ${m.entradas.texto}`, `saídas ${m.saidas.texto}`].join(' · ');
      const partes = [`Saldo ${m.saldo.texto}`, `entradas ${m.entradas.texto}`, `saídas ${m.saidas.texto}`];
      if (m.projecao !== null) partes.push(`previsto ${m.projecao.saldoProjetado.texto}`);
      return partes.join(' · ');
    }
    case 'caixa': {
      const m = d.modelo;
      const semana = m.primeiraNegativa === null ? 'positivo nas 13 semanas' : `1ª semana negativa ${m.primeiraNegativa}`;
      return `Em contas ${m.emContas.texto} · projetado ${formatarCentavos(m.projetado_cent)} · ${semana}`;
    }
    case 'resultado': {
      const m = d.modelo;
      return `Resultado ${m.resultado.texto} · margem ${formatarPercentual(m.margem)} · receita ${m.receita.texto} · despesa ${m.despesa.texto}`;
    }
    case 'comercial': {
      const m = d.modelo;
      return `Em aberto ${m.emAberto.texto} (${plural(m.emAberto.quantidade, 'oportunidade', 'oportunidades')}) · ganhos no mês ${m.ganhos.valor.texto} · taxa ${formatarPercentual(m.taxa)}`;
    }
    case 'vendas': {
      const m = d.modelo;
      return `Aprovado ${m.aprovado.texto} (${plural(m.aprovado.quantidade, 'pedido', 'pedidos')}) · ticket ${m.ticket?.texto ?? '—'} · comissões ${m.comissoes.texto}`;
    }
    case 'contratos': {
      const m = d.modelo;
      return `Recorrente ${m.recorrente.texto}/mês · ${plural(m.vigentes, 'vigente', 'vigentes')} · ${formatarInteiro(m.aVencer.quantidade)} a vencer em 90 dias`;
    }
    case 'faturamento': {
      const m = d.modelo;
      const partes = [`Faturado ${m.faturado.texto}`];
      if (m.aFaturarNoMes !== null) partes.push(`a faturar em ${m.nomeDoMes} ${m.aFaturarNoMes.valor.texto}`);
      if (m.horas !== null) partes.push(`${m.horas.texto} h a faturar hoje`);
      return partes.join(' · ');
    }
    case 'suporte': {
      const m = d.modelo;
      return `${m.pctNoSla.texto} no SLA · ${plural(m.abertos, 'aberto', 'abertos')} · ${plural(m.estourados, 'estourado', 'estourados')} · ${formatarInteiro(m.emRisco)} em risco`;
    }
    case 'orcamento': {
      const m = d.modelo;
      if (m.vazio) return `Nenhum orçamento para ${m.nomeDoMes}`;
      return `${m.chave} acima do orçado · orçado ${m.orcado.texto} · realizado ${m.realizado.texto}`;
    }
    case 'consultor':
      return d.texto;
    case 'lancamentos': {
      const m = d.modelo;
      if (m.ultimo === null) return `Nenhum lançamento em ${m.nomeDoMes}`;
      const base = `último ${m.ultimo.valor.texto} (${m.ultimo.descricao})`;
      return m.quantidadeNoMes === null
        ? base
        : `${base} · ${plural(m.quantidadeNoMes, 'lançamento', 'lançamentos')} no mês`;
    }
  }
}

/** Os três estados do `ResumoDeBloco` (`recolhivelEstado.ts:34-37`): só `pronto` tem texto. */
export function resumoDoBloco(estado: EstadoDaFonte, dados: DadosDoBloco | null): ResumoDeBloco {
  if (estado.estado === 'erro') return { estado: 'erro' };
  if (estado.estado === 'carregando' || dados === null) return { estado: 'carregando' };
  return { estado: 'pronto', texto: textoDoResumo(dados) };
}

/** O que o bloco do Consultor diz sem insight do dia (texto do `BlocoDoConsultor` antigo). */
export const FRASE_PADRAO_DO_CONSULTOR =
  'Pergunte ao Consultor sobre o fluxo de caixa, as pendências ou o orçamento do mês.';
