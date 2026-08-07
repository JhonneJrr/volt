import { useEspacoAtivo, useEspacos } from '../../lib/espacoAtivoContexto';

/**
 * O nome do espaço ativo QUANDO ele não é o pessoal; `null` caso contrário.
 *
 * É o que sustenta o indicador do cabeçalho: `null` significa "não mostre nada",
 * e é o que todo usuário pessoa física recebe — a casca do app fica exatamente
 * como era antes da fase Empresa (teste de aceite). Fora do
 * `ProvedorEspacoAtivo` (rotas de preview, sem sessão) o contexto é inerte e
 * este hook também devolve `null`, sem consultar nada.
 */
export function useNomeDoEspacoAtivo(): string | null {
  const { espacoId, ehPessoal } = useEspacoAtivo();
  const { data: espacos } = useEspacos();

  if (ehPessoal || espacoId === null) return null;
  return espacos?.find((espaco) => espaco.id === espacoId)?.nome ?? null;
}
