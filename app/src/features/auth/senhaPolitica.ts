/**
 * Política de senha exigida pelo Supabase Auth (configurada via Management
 * API): mínimo 6 caracteres, com minúscula, maiúscula e dígito. Era 12 desde
 * a Fase 17; baixou para 6 em 02/09/2026 a pedido do dono (ajustes pós-teste),
 * no cliente E no servidor (`password_min_length`).
 * Validar aqui evita depender de um round-trip ao servidor pra descobrir
 * que a senha foi rejeitada — e evita mostrar uma exigência errada.
 */
export const SENHA_MIN_CARACTERES = 6;

export function senhaAtendePolitica(senha: string): boolean {
  return (
    senha.length >= SENHA_MIN_CARACTERES &&
    /[a-z]/.test(senha) &&
    /[A-Z]/.test(senha) &&
    /[0-9]/.test(senha)
  );
}

export const DICA_POLITICA_SENHA = `Mínimo ${SENHA_MIN_CARACTERES} caracteres, com maiúscula, minúscula e número.`;
