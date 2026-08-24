import { supabase } from '../supabase';
import { montarCaminhoAnexo, validarArquivo } from '../anexosValidacao';
import { atualizarTransacao } from './transacoes';
import type { UUID } from '../../types';

export { TAMANHO_MAXIMO_BYTES, montarCaminhoAnexo, sanitizarNomeArquivo, validarArquivo } from '../anexosValidacao';

/**
 * Anexo de nota fiscal no desktop (Onda A, Task 4, spec §5 decisão f) — a
 * ÚNICA porta ao Storage, mesma regra de `lib/` ser a porta única ao backend.
 *
 * ⛔ GATE DO DONO PENDENTE (24/08): `storage.buckets` e as policies de
 * `storage.objects` para o bucket `notas` estão VAZIOS em produção — medido
 * no brief desta task. O SQL que os cria está reproduzido no relatório da
 * Task 4 (`.superpowers/sdd/2026-08-24-empresa4-de-demo-a-produto/task-4-
 * report.md`) e NÃO foi aplicado nesta sessão: é infraestrutura irreversível
 * de produção, fora da autorização "aceite o recomendado" em vigor enquanto o
 * dono está ausente (mesma régua que gateou o deploy da Edge Function na
 * Task 1). Até o dono autorizar e o SQL ser aplicado (instrução por
 * instrução, pelo pooler, conferindo `rowCount` — regra dura deste projeto),
 * toda chamada real a `subirNota`/`removerNota` falha com "Bucket not
 * found". O código abaixo está escrito para funcionar SEM MUDANÇA nenhuma no
 * momento em que o bucket existir — nenhuma UI hoje chama estas funções (ver
 * `DrawerDetalhes.tsx`/`ListaDeLancamentos.tsx`, que ficam com o "anexar"
 * visivelmente desabilitado enquanto o gate não abre).
 *
 * Bucket PRIVADO (`public: false` no SQL) — por isso `boleto_url` grava o
 * CAMINHO do objeto (`<espaco>/<transacao>/<nome>`), nunca uma URL pública
 * (`getPublicUrl` não serviria: bucket privado não tem URL pública estável).
 * Quem precisa EXIBIR o anexo pede uma URL assinada de 60s na hora de abrir
 * (`obterUrlAssinadaDoAnexo`) — nunca guarda a assinada, que expira.
 */

const BUCKET = 'notas';
const SEGUNDOS_URL_ASSINADA = 60;

const FALLBACK_UPLOAD = 'Não consegui enviar o anexo agora. Tente de novo.';
const FALLBACK_REMOCAO = 'Não consegui remover o anexo agora. Tente de novo.';
const FALLBACK_URL_ASSINADA = 'Não consegui abrir o anexo agora. Tente de novo.';

/**
 * Sobe `arquivo` para `notas/<espaco>/<transacao>/<nome-sanitizado>` e grava
 * o CAMINHO em `transacoes.boleto_url`. Devolve o caminho gravado (não uma
 * URL — ver o docblock do arquivo).
 *
 * Validação (tipo/tamanho) roda ANTES de qualquer rede — Step 3 do brief:
 * "recusar antes da rede com mensagem pt-BR".
 */
export async function subirNota(espacoId: UUID, transacaoId: string, arquivo: File): Promise<string> {
  const motivoRecusa = validarArquivo(arquivo);
  if (motivoRecusa) throw new Error(motivoRecusa);

  const caminho = montarCaminhoAnexo(espacoId, transacaoId, arquivo.name);

  const { error: erroUpload } = await supabase.storage.from(BUCKET).upload(caminho, arquivo, { upsert: false });
  if (erroUpload) throw new Error(erroUpload.message || FALLBACK_UPLOAD);

  try {
    // Reusa `atualizarTransacao` (`services/transacoes.ts`) em vez de um
    // `supabase.from('transacoes').update(...)` cru: mesma policy, mesmo
    // `.eq('espaco_id', ...)`, um lugar só para a regra de update de transação.
    await atualizarTransacao(transacaoId, { boleto_url: caminho }, espacoId);
  } catch (erro) {
    // O arquivo subiu mas o registro não gravou o caminho — desfaz o upload
    // para não deixar um objeto órfão no bucket, sem NENHUMA linha apontando
    // para ele. Falha silenciosa da limpeza (`.catch`) é aceitável aqui: o
    // erro principal (o PATCH que falhou) é o que precisa chegar a quem chamou.
    await supabase.storage.from(BUCKET).remove([caminho]).catch(() => {});
    throw erro instanceof Error ? erro : new Error(FALLBACK_UPLOAD);
  }

  return caminho;
}

/**
 * Remove o objeto do bucket e limpa `boleto_url` (`null`) na transação.
 * `url` é na verdade o CAMINHO gravado por `subirNota` (mesmo nome de
 * parâmetro da interface do brief da Task 4 — o bucket privado nunca gerou
 * uma URL de verdade).
 */
export async function removerNota(espacoId: UUID, transacaoId: string, url: string): Promise<void> {
  const { error: erroRemocao } = await supabase.storage.from(BUCKET).remove([url]);
  if (erroRemocao) throw new Error(erroRemocao.message || FALLBACK_REMOCAO);

  try {
    await atualizarTransacao(transacaoId, { boleto_url: null }, espacoId);
  } catch (erro) {
    throw erro instanceof Error ? erro : new Error(FALLBACK_REMOCAO);
  }
}

/**
 * Bucket privado: a URL de EXIBIÇÃO é assinada por 60s, pedida só na hora de
 * abrir o anexo (nunca guardada — ela expira, `boleto_url` guarda o caminho).
 */
export async function obterUrlAssinadaDoAnexo(caminho: string): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(caminho, SEGUNDOS_URL_ASSINADA);
  if (error || !data?.signedUrl) throw new Error(FALLBACK_URL_ASSINADA);
  return data.signedUrl;
}
