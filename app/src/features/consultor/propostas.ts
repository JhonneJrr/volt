/**
 * Conversão pura entre o array persistido `mensagens.propostas` e as propostas
 * da UI do chat. Sem nenhum import de `lib/` — só tipos — para ser testável em
 * Node puro.
 *
 * Regra dura (bug 2 da Fase 21): a releitura NUNCA descarta uma proposta. O
 * caminho de escrita regrava o array inteiro (`atualizarPropostas`), então
 * qualquer item perdido na leitura seria apagado do banco na próxima decisão do
 * usuário. Tipo que esta versão do app não conhece entra marcado como
 * `desconhecida` — não vira card, mas faz a ida e volta intacto.
 */
import type { Mensagem, PropostaArmazenada, TipoProposta } from '../../types';
import type { ChatMessage, Proposta, PropostaChat } from './types';

// `satisfies Record<TipoProposta, true>` torna a lista exaustiva por
// construção: um tipo novo em TipoProposta sem entrada aqui quebra o build.
const TIPOS_PROPOSTA_CONHECIDOS = {
  transacao: true,
  aporte: true,
  meta: true,
  ajuste_meta: true,
  edicao_transacao: true,
  exclusao_transacao: true,
  orcamento: true,
  lembrar_fato: true,
  esquecer_fato: true,
} satisfies Record<TipoProposta, true>;

const TIPOS_PROPOSTA: ReadonlySet<string> = new Set(Object.keys(TIPOS_PROPOSTA_CONHECIDOS));

/** Item persistido → PropostaChat da UI. Nunca devolve null. */
export function propostaArmazenadaParaChat(prop: PropostaArmazenada): PropostaChat {
  const base = {
    id: prop.id,
    // `dados` é validado no backend por tipo; aqui reconstruímos a união etiquetada.
    proposta: { tipo: prop.tipo, dados: prop.dados } as Proposta,
    status: prop.status,
  };
  return TIPOS_PROPOSTA.has(prop.tipo) ? base : { ...base, desconhecida: true };
}

/** Linha do banco → bolha da UI (as propostas persistidas viram `propostas[]`). */
export function mensagemParaChat(m: Mensagem): ChatMessage {
  const propostas = (m.propostas ?? []).map(propostaArmazenadaParaChat);
  return {
    id: m.id,
    role: m.papel,
    content: m.conteudo,
    criadoEm: m.criado_em,
    propostas: propostas.length > 0 ? propostas : undefined,
  };
}

/** Monta o array `propostas` (JSONB) a persistir para uma bolha do assistente. */
export function propostasDe(msg: ChatMessage): PropostaArmazenada[] {
  return (msg.propostas ?? []).map((p) => ({
    id: p.id,
    tipo: p.proposta.tipo,
    dados: p.proposta.dados,
    status: p.status,
  }));
}
