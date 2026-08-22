// Em resposta não-2xx o functions.invoke devolve { data: null, error:
// FunctionsHttpError } com o corpo NÃO-LIDO em error.context — sem ler isso,
// as mensagens específicas que a Edge Function já escreveu para o admin (409
// e-mail já existe, 409 CPF já cadastrado, 429 teto por hora, 403 sem
// permissão, 400 setor/cargo de outra empresa) colapsam todas no fallback
// genérico. Mesmo tratamento de
// `lerNota.ts` e `cotacoes.ts` — auditado ali, reaplicado aqui.
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '../supabase';

/** Espelha o contrato da Edge Function `criar-funcionario` (fase Empresa 2A). */
export interface NovoFuncionario {
  espacoId: string;
  nome: string;
  email: string;
  /** Cru ou com máscara — a função normaliza e confere o DV do lado de lá também. */
  cpf: string;
  /** ISO `AAAA-MM-DD`. */
  dataNascimento: string;
  /**
   * Opcionais no CONTEÚDO, obrigatórios na CHAMADA: a spec D7 manda que todo
   * passo da entrevista seja pulável, mas `null` tem de ser escrito à mão por
   * quem chama — assim uma tela nova que esqueça de perguntar não vira, sem
   * ninguém notar, uma conta sem setor e sem cargo.
   */
  setorId: string | null;
  cargoId: string | null;
}

export interface FuncionarioCriado {
  usuarioId: string;
  /** Mostrada UMA vez. Nunca persista isto em lugar nenhum. */
  senhaProvisoria: string;
}

const FALLBACK = 'Não foi possível criar a conta. Tente de novo.';

export async function criarFuncionario(dados: NovoFuncionario): Promise<FuncionarioCriado> {
  const { data, error } = await supabase.functions.invoke('criar-funcionario', {
    body: {
      espaco_id: dados.espacoId,
      nome: dados.nome,
      email: dados.email,
      cpf: dados.cpf,
      data_nascimento: dados.dataNascimento,
      // snake_case como o resto do corpo — é o contrato que `validarCorpo`
      // (supabase/functions/criar-funcionario/validacao.ts) lê.
      setor_id: dados.setorId,
      cargo_id: dados.cargoId,
    },
  });

  if (error instanceof FunctionsHttpError) {
    // A mensagem específica (409 e-mail, 409 CPF, 429 teto, 403 não-admin) vive
    // no corpo do Response de error.context — já escrita para o usuário pela
    // function (ver supabase/functions/criar-funcionario/index.ts).
    const corpo = (await (error.context as Response).json().catch(() => null)) as
      | { erro?: string }
      | null;
    throw new Error(corpo?.erro ?? FALLBACK);
  }
  if (error) throw error;

  const corpo = data as { usuario_id?: string; senha_provisoria?: string; erro?: string };
  if (corpo.erro || !corpo.usuario_id || !corpo.senha_provisoria) {
    throw new Error(corpo.erro ?? FALLBACK);
  }
  return { usuarioId: corpo.usuario_id, senhaProvisoria: corpo.senha_provisoria };
}
