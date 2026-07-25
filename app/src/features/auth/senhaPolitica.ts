/**
 * Política de senha exigida pelo Supabase Auth (Fase 17, configurada via
 * Management API): mínimo 12 caracteres, com minúscula, maiúscula e dígito.
 * Validar aqui evita depender de um round-trip ao servidor pra descobrir
 * que a senha foi rejeitada — e evita mostrar uma exigência errada.
 */
export const SENHA_MIN_CARACTERES = 12;

export function senhaAtendePolitica(senha: string): boolean {
  return (
    senha.length >= SENHA_MIN_CARACTERES &&
    /[a-z]/.test(senha) &&
    /[A-Z]/.test(senha) &&
    /[0-9]/.test(senha)
  );
}

export const DICA_POLITICA_SENHA = `Mínimo ${SENHA_MIN_CARACTERES} caracteres, com maiúscula, minúscula e número.`;
