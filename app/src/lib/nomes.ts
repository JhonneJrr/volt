/**
 * Iniciais de um nome para o avatar sem foto (fase Perfil, 02/09/2026):
 * primeira letra do primeiro e do último nome, em maiúscula. Morava
 * DUPLICADA em `CartaoDePessoa.tsx` e `ListaHierarquia.tsx`; agora é uma só,
 * porque o `Avatar` da topbar e o da página de Perfil seriam a terceira e a
 * quarta cópia que não deveriam nascer.
 *
 * Vazio/nulo devolve "?" — a mesma convenção que as duas cópias já tinham.
 */
export function iniciais(nome: string | null | undefined): string {
  const partes = (nome ?? '').trim().split(/\s+/).filter(Boolean);
  const primeira = partes[0]?.[0] ?? '?';
  const ultima = partes.length > 1 ? (partes.at(-1)?.[0] ?? '') : '';
  return (primeira + ultima).toUpperCase();
}
