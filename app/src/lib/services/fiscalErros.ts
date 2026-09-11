/**
 * O tradutor de erro da fase Fiscal (`definirParametrosFiscais`/
 * `previaFiscal`), em módulo PRÓPRIO -- SEM `import { supabase }` -- de
 * propósito: é PURO (nenhuma rede, nenhum estado), e mora fora de
 * `services/fiscal.ts` só para ficar testável em isolamento (`--project=unit`
 * roda em Node puro; um módulo que importa `../supabase` explode no import
 * por causa de `import.meta.env`, que só existe sob o Vite). `services/
 * fiscal.ts` reexporta `traduzirErroFiscal` -- quem consome de lá não nota
 * a diferença.
 */

/**
 * As mensagens FIXAS (ESTÁTICAS) de `22023` que `definir_parametros_fiscais`
 * e `previa_fiscal` levantam -- molde de `TEXTOS_22023`
 * (`services/faturamento.ts:391`), com UMA diferença deliberada: aqui as
 * mensagens DINÂMICAS (a vigência retroativa citando datas, o campo
 * desconhecido citando a chave, o regime divergente citando os dois
 * valores, e as duas herdadas de `calcular_tributos_da_fatura` -- parâmetro
 * fiscal ausente e tomador indefinido) NÃO caem num texto genérico -- elas
 * não têm chave nesta tabela porque não PODEM ter (o `%s` muda a cada
 * chamada), mas `traduzirErroFiscal` devolve a mensagem CRUA para elas, não
 * a tabela. Achado da revisão da T7: essas são justamente as mais
 * instrutivas ("...abra Perfil da empresa › Fiscal e informe o regime
 * tributário antes de faturar"), e escondê-las atrás de "verifique os dados
 * informados" jogaria fora a orientação que a RPC foi escrita para dar.
 *
 * ⚠️ `gravar_documento_de_cliente` NÃO entra aqui: as recusas dela chegam
 * como `22023` com mensagem própria, e quem as mostra é `mensagemErroDocumento`
 * (diálogo de cliente, T11) -- duas portas, dois tradutores.
 */
const TEXTOS_22023_FISCAL: Record<string, string> = {
  // ── `definir_parametros_fiscais` ──────────────────────────────────────────
  'os parâmetros fiscais precisam da empresa, da data de início da vigência e do regime tributário':
    'Informe a empresa, a data de início da vigência e o regime tributário.',
  'regime tributário desconhecido: informe Simples Nacional, Lucro Presumido ou Lucro Real':
    'Regime tributário desconhecido: informe Simples Nacional, Lucro Presumido ou Lucro Real.',
  'a vigência não pode começar a mais de um ano no futuro':
    'A vigência não pode começar a mais de um ano no futuro.',
  'o Simples Nacional precisa da receita bruta dos últimos 12 meses e da folha dos últimos 12 meses para calcular a alíquota efetiva':
    'Para o Simples Nacional, informe a receita bruta e a folha dos últimos 12 meses.',
  'informe as alíquotas de PIS e COFINS do regime escolhido':
    'Informe as alíquotas de PIS e COFINS do regime escolhido.',
  'a alíquota de ISS fica entre 0% e 5% (LC 116/2003), e vai em FRAÇÃO: informe 0,03 para 3% -- o número 3 seria 300%':
    'A alíquota de ISS fica entre 0% e 5% (LC 116/2003) e vai em fração — informe 0,03 para 3%.',
  'a partir de 2027 a CBS e o IBS deixam de ser informativos -- confirme o efeito com o contador':
    'A partir de 2027 a CBS e o IBS deixam de ser informativos — confirme o efeito com o contador.',

  // ── `previa_fiscal` -- as que não repetem `definir_parametros_fiscais` ────
  'a simulação precisa da empresa, da data e do valor a simular':
    'Informe a empresa, a data e o valor a simular.',
  'o valor a simular precisa ser positivo': 'O valor a simular precisa ser positivo.',
  'a simulação precisa do regime tributário': 'Informe o regime tributário para simular.',
};

/**
 * Traduz o erro de uma chamada de `definirParametrosFiscais`/`previaFiscal`
 * para o que a tela mostra. Molde de `traduzirErroDeFatura`
 * (`services/faturamento.ts:449`).
 *
 * `22023` -- a tabela `TEXTOS_22023_FISCAL` acima, chave pelo `message` cru
 * e exato. 🔴 SEM CHAVE, a mensagem crua é devolvida (nunca um texto
 * genérico): as DINÂMICAS desta fase -- as duas herdadas de
 * `calcular_tributos_da_fatura` (parâmetro fiscal ausente citando a data,
 * tomador indefinido citando o cliente) e as próprias de `definir_`/
 * `previa_fiscal` (vigência retroativa citando as datas, campo desconhecido
 * citando a chave, regime divergente citando os dois valores) -- são
 * JUSTAMENTE as mais instrutivas, e não cabem numa chave exata só porque
 * têm `%s` interpolado. Toda mensagem `22023` desta fase nasce de uma
 * constante `U&'...'` escrita para humano na migration (nunca de texto cru
 * do Postgres) -- devolvê-la à tela é seguro. Achado da revisão da T7:
 * `traduzirErroDeFatura` usa o padrão ANTIGO (genérico sem chave) e por
 * isso PERDE a mesma informação nas dinâmicas de `emitir_credito_de_fatura`
 * -- fica registrado como dívida de fase anterior, fora do escopo daqui.
 * `42501`/`P0002` -- ramos próprios: a alçada NOMEIA o verbo que falta
 * ("só quem tem a permissão de parametrização fiscal..."), e "empresa não
 * encontrada" já é claro por si -- as duas mensagens saem cruas.
 * Demais códigos: devolve a mensagem crua (já escrita para o usuário pelas
 * RPCs desta migration) ou um texto genérico quando ela vier vazia.
 */
export function traduzirErroFiscal(erro: unknown): string {
  const codigo =
    typeof erro === 'object' && erro !== null && 'code' in erro
      ? String((erro as { code: unknown }).code ?? '')
      : '';
  const bruta =
    typeof erro === 'object' && erro !== null && 'message' in erro
      ? String((erro as { message: unknown }).message ?? '')
      : '';

  if (codigo === '22023') {
    return TEXTOS_22023_FISCAL[bruta] ?? (bruta.trim() !== '' ? bruta : 'Não foi possível salvar: verifique os dados informados.');
  }
  if (codigo === '42501' || codigo === 'P0002') {
    return bruta.trim() !== '' ? bruta : 'Você não tem permissão para esta ação.';
  }
  if (bruta.trim() !== '') return bruta;
  return 'Não foi possível salvar agora. Tente de novo.';
}
