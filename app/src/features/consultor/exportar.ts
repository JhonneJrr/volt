import { formatBRL } from '../../lib/format';
import type { StatusMeta } from '../../types';
import type { Proposta } from './types';
import type { ChatMessage } from './types';

const STATUS_META_LABEL: Record<StatusMeta, string> = {
  ativa: 'ativa',
  concluida: 'concluída',
  arquivada: 'arquivada',
};

/** Descreve uma proposta (qualquer tipo) numa linha, para o Markdown exportado. */
function resumoProposta(p: Proposta): string {
  switch (p.tipo) {
    case 'transacao': {
      const d = p.dados;
      const tipo = d.tipo === 'saida' ? 'Saída' : 'Entrada';
      return `${tipo} de ${formatBRL(d.valor)} — ${d.descricao} (${d.categoria_nome}, ${d.data})`;
    }
    case 'aporte': {
      const d = p.dados;
      return `Aporte de ${formatBRL(d.valor)} na meta ${d.meta_nome} (${d.data})`;
    }
    case 'meta': {
      const d = p.dados;
      const prazo = d.prazo ? `, até ${d.prazo}` : '';
      return `Criar meta ${d.nome} — alvo ${formatBRL(d.valor_alvo)}${prazo}`;
    }
    case 'ajuste_meta': {
      const d = p.dados;
      const mudancas = (Object.keys(d.alteracoes) as (keyof typeof d.alteracoes)[]).map((campo) => {
        const valor = d.alteracoes[campo];
        if (campo === 'valor_alvo') return `alvo → ${formatBRL(Number(valor))}`;
        if (campo === 'prazo') return `prazo → ${valor ? String(valor) : 'sem prazo'}`;
        if (campo === 'status') return `status → ${STATUS_META_LABEL[valor as StatusMeta]}`;
        return `nome → ${String(valor ?? '')}`;
      });
      return `Ajustar meta ${d.meta_nome}: ${mudancas.join(', ')}`;
    }
    case 'edicao_transacao': {
      const d = p.dados;
      const mudancas = (Object.keys(d.alteracoes) as (keyof typeof d.alteracoes)[])
        .filter((c) => c !== 'categoria_id' && c !== 'conta_id')
        .map((campo) => {
          const valor = d.alteracoes[campo];
          if (campo === 'valor') return `valor → ${formatBRL(Number(valor))}`;
          if (campo === 'tipo') return `tipo → ${valor === 'saida' ? 'saída' : 'entrada'}`;
          if (campo === 'categoria_nome') return `categoria → ${String(valor ?? '')}`;
          if (campo === 'conta_nome') return `conta → ${String(valor ?? '')}`;
          return `${campo} → ${String(valor ?? '')}`;
        });
      return `Editar transação "${d.descricao_atual}": ${mudancas.join(', ')}`;
    }
    case 'exclusao_transacao': {
      const d = p.dados;
      return `Excluir transação ${d.descricao} — ${formatBRL(d.valor)} (${d.data})`;
    }
    case 'orcamento': {
      const d = p.dados;
      const acao = d.orcamento_id ? 'Ajustar' : 'Criar';
      return `${acao} orçamento de ${d.categoria_nome} (${d.mes_referencia}) → ${formatBRL(d.limite)}`;
    }
    case 'lembrar_fato':
      return `Memorizar: ${p.dados.conteudo}`;
    case 'esquecer_fato':
      return `Esquecer: ${p.dados.conteudo}`;
  }
}

/** Converte a conversa em Markdown legível, para o usuário baixar/consultar fora do app. */
export function conversaParaMarkdown(messages: ChatMessage[]): string {
  const linhas: string[] = ['# Conversa com o Consultor IA — Meus Gastos', ''];
  for (const m of messages) {
    if (m.role === 'aviso') continue;
    linhas.push(`## ${m.role === 'user' ? 'Você' : 'Consultor'}`, '', m.content, '');
    for (const p of m.propostas ?? []) {
      const status = p.status !== 'pendente' ? ` — ${p.status}` : '';
      linhas.push(`> Proposta: ${resumoProposta(p.proposta)}${status}`, '');
    }
  }
  return linhas.join('\n');
}

/** Dispara o download de um texto como arquivo no navegador. */
export function baixarArquivo(nome: string, conteudo: string, tipo = 'text/markdown;charset=utf-8'): void {
  const blob = new Blob([conteudo], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
