/**
 * O tradutor de erro da fase Suporte (`abrirChamado`/`executarAcaoNoChamado`/
 * `apontar`/`fecharPeriodo`/etc.), em módulo PRÓPRIO -- SEM `import {
 * supabase }` -- de propósito: é PURO (nenhuma rede, nenhum estado), e mora
 * fora de `services/suporte.ts` só para ficar testável em isolamento
 * (`--project=unit` roda em Node puro; um módulo que importa `../supabase`
 * explode no import por causa de `import.meta.env`, que só existe sob o
 * Vite -- molde de `services/fiscalErros.ts`). `services/suporte.ts`
 * reexporta `traduzirErroDeSuporte` -- quem consome de lá não nota a
 * diferença.
 */

/**
 * `22023`, `55000`, `42501` e `P0002` das RPCs desta fase saem PRONTOS do
 * banco (textos de domínio, `0064_suporte.sql`, todo `raise exception` com
 * constante `U&'...'` escrita para humano) -- por isso NÃO há uma tabela de
 * tradução fixa aqui: a mensagem crua já é a frase da tela, molde do
 * ramo-sem-chave de `traduzirErroFiscal` (`services/fiscalErros.ts:90-91`),
 * generalizado para os QUATRO códigos porque nenhum deles tem chave exata
 * nesta fase -- inclusive as que citam o nome do setor
 * (`chamado_para_escrita`) ou repetem a MESMA frase para "não encontrado" e
 * "de outra empresa" (a doutrina do oráculo, §determinação 3 da spec).
 *
 * `40001` é corrida (serialização): "tente de novo". `23505` só escapa da
 * abertura de chamado depois das cinco retentativas de `abrir_chamado`
 * (numeração por espaço) -- mensagem própria, não a genérica de corrida.
 */
export function traduzirErroDeSuporte(erro: unknown): string {
  const codigo =
    typeof erro === 'object' && erro !== null && 'code' in erro
      ? String((erro as { code: unknown }).code ?? '')
      : '';
  const bruta =
    typeof erro === 'object' && erro !== null && 'message' in erro
      ? String((erro as { message: unknown }).message ?? '')
      : '';

  if (codigo === '40001') return 'Alguém mexeu nisto agora há pouco. Tente de novo.';
  if (codigo === '23505') return 'Outro chamado foi aberto no mesmo instante. Tente de novo.';
  if (['22023', '55000', '42501', 'P0002'].includes(codigo) && bruta.trim() !== '') return bruta;
  if (bruta.trim() !== '') return bruta;
  return 'Não foi possível concluir agora. Tente de novo.';
}
