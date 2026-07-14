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
  }
}

/** Converte a conversa em Markdown legível, para o usuário baixar/consultar fora do app. */
export function conversaParaMarkdown(messages: ChatMessage[]): string {
  const linhas: string[] = ['# Conversa com o Consultor IA — Meus Gastos', ''];
  for (const m of messages) {
    if (m.role === 'aviso') continue;
    linhas.push(`## ${m.role === 'user' ? 'Você' : 'Consultor'}`, '', m.content, '');
    if (m.proposta) {
      const status = m.propostaStatus ? ` — ${m.propostaStatus}` : '';
      linhas.push(`> Proposta: ${resumoProposta(m.proposta)}${status}`, '');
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
