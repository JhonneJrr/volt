import { formatBRL } from '../../lib/format';
import type { ChatMessage } from './types';

/** Converte a conversa em Markdown legível, para o usuário baixar/consultar fora do app. */
export function conversaParaMarkdown(messages: ChatMessage[]): string {
  const linhas: string[] = ['# Conversa com o Consultor IA — Meus Gastos', ''];
  for (const m of messages) {
    if (m.role === 'aviso') continue;
    linhas.push(`## ${m.role === 'user' ? 'Você' : 'Consultor'}`, '', m.content, '');
    if (m.proposta) {
      const p = m.proposta;
      const tipo = p.tipo === 'saida' ? 'Saída' : 'Entrada';
      const status = m.propostaStatus ? ` — ${m.propostaStatus}` : '';
      linhas.push(
        `> Proposta: ${tipo} de ${formatBRL(p.valor)} — ${p.descricao} (${p.categoria_nome}, ${p.data})${status}`,
        '',
      );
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
