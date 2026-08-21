import { ehErroDeSenhaFraca } from '../../lib/hooks';
import { DICA_POLITICA_SENHA } from './senhaPolitica';

/** As duas ações de auth que produzem erro do Supabase — entrar ou cadastrar. */
export type AcaoAuth = 'entrar' | 'cadastrar';

/**
 * Traduz os erros do Supabase Auth (em inglês) para mensagens amigáveis em pt-BR.
 * Casa por trechos estáveis da mensagem — o Supabase não expõe códigos de erro
 * consistentes o suficiente para depender só deles (exceto senha fraca, que tem
 * um tipo de erro dedicado — `ehErroDeSenhaFraca` — mais robusto que string).
 *
 * Extraído de `LoginPage.tsx` (T9b): `LoginEmpresaPage`/`CadastroEmpresaPage`
 * precisam da MESMA tradução — o Supabase Auth devolve os mesmos erros nos
 * dois modos, e duplicar o texto é como as mensagens divergem com o tempo.
 */
export function mensagemDeErro(erro: unknown, acao: AcaoAuth): string {
  if (ehErroDeSenhaFraca(erro)) {
    return `A senha não atende aos requisitos do servidor: ${DICA_POLITICA_SENHA.toLowerCase()}`;
  }

  const bruta = erro instanceof Error ? erro.message.toLowerCase() : '';

  if (bruta.includes('invalid login credentials')) return 'E-mail ou senha incorretos.';
  if (bruta.includes('email not confirmed')) return 'Confirme seu e-mail antes de entrar.';
  if (bruta.includes('user already registered') || bruta.includes('already been registered'))
    return 'Já existe uma conta com este e-mail. Tente entrar.';
  if (bruta.includes('unable to validate email') || bruta.includes('invalid email'))
    return 'E-mail inválido.';
  if (bruta.includes('rate limit') || bruta.includes('too many'))
    return 'Muitas tentativas. Aguarde um momento e tente de novo.';
  if (bruta.includes('network') || bruta.includes('fetch'))
    return 'Sem conexão com o servidor. Verifique sua internet.';

  return acao === 'entrar'
    ? 'Não foi possível entrar. Tente novamente.'
    : 'Não foi possível criar a conta. Tente novamente.';
}
