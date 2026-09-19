import { mensagemDoBanco } from '../onboarding';

/**
 * O tradutor de erro do CADASTRO de fornecedores (`12.3`, `0068` bloco 8A).
 * PURO -- sem `import { supabase }` -- para rodar no projeto `unit`.
 *
 * ⚠️ Fornecedor é CRUD direto em tabela, não RPC: os erros NÃO saem prontos do
 * banco. Os dois que a tela vê de verdade:
 * - `42501` do `WITH CHECK` das policies `fornecedores_insert`/`_update`
 *   (exigem o verbo `lancar` no espaço) -- o texto cru é o do Postgres, em
 *   inglês: "new row violates row-level security policy for table ...";
 * - `PGRST116` do `.single()` quando o `USING` do `update` recorta a linha
 *   (zero linhas, sucesso) -- "Cannot coerce the result to a single JSON
 *   object".
 * `23514` de `fornecedores_nome_nao_vazio` também ganha frase de domínio.
 *
 * O resto (sessão expirada, rede) cai em `mensagemDoBanco` (`lib/onboarding.ts`),
 * a tradução genérica de CRUD do projeto -- reaproveitada, não copiada.
 */
export function traduzirErroDeFornecedor(erro: unknown): string {
  const codigo =
    typeof erro === 'object' && erro !== null && 'code' in erro
      ? String((erro as { code: unknown }).code ?? '')
      : '';
  const bruta =
    typeof erro === 'object' && erro !== null && 'message' in erro
      ? String((erro as { message: unknown }).message ?? '')
      : '';

  if (codigo === '42501') {
    return 'Você não tem permissão para cadastrar ou alterar fornecedores nesta empresa.';
  }
  if (codigo === 'PGRST116') {
    return 'Este fornecedor não está ao seu alcance para alteração (sem permissão ou já removido).';
  }
  if (codigo === '23514' && bruta.includes('fornecedores_nome_nao_vazio')) {
    return 'Informe o nome do fornecedor.';
  }
  return mensagemDoBanco(erro);
}
