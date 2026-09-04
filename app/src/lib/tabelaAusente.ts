/**
 * O erro e "esta tabela ainda nao existe neste banco"?
 *
 * Morava em `lib/projetos.ts` ate 03/09; saiu para modulo proprio na fase
 * Comercial, porque a pergunta nao tem nada de projeto -- `clientes` e
 * `oportunidades` degradam por ela pelo mesmo motivo.
 *
 * Enquanto a migration correspondente nao for aplicada em producao, o
 * PostgREST responde `PGRST205` ("Could not find the table ... in the schema
 * cache") -- a mesma familia que mordeu o `setor_id` antes da 0037. Isso NAO e
 * a mesma coisa que "a rede caiu", e o painel diz frases diferentes para os
 * dois casos: uma manda falar com quem cuida do sistema, a outra manda tentar
 * de novo. Confundir os dois seria mandar o dono esperar por algo que nunca
 * vai chegar sozinho.
 *
 * `42P01` entra porque e o codigo do Postgres cru (o que o PGlite devolve e o
 * que uma RPC propagaria); `PGRST204` e o irmao de COLUNA ausente, que
 * apareceria se uma migration fosse aplicada pela metade.
 *
 * `PGRST202` e `42883` entraram na fase Vendas (04/09) porque a aba Comissoes
 * nao le tabela nenhuma -- ela chama a RPC `comissoes_do_espaco`. Funcao
 * ausente devolve `PGRST202` ("could not find function in schema cache") no
 * PostgREST, ou `42883` (`undefined_function`) quando o erro vem do Postgres
 * cru. O nome desta funcao ficou estreito para o que ela hoje cobre --
 * renomear para algo como `ehAreaNaoPublicada` fica para depois (divida 137).
 */
export function ehTabelaAusente(erro: unknown): boolean {
  if (typeof erro !== 'object' || erro === null) return false;
  const codigo = (erro as { code?: unknown }).code;
  return (
    codigo === 'PGRST205' ||
    codigo === 'PGRST204' ||
    codigo === '42P01' ||
    codigo === 'PGRST202' ||
    codigo === '42883'
  );
}
