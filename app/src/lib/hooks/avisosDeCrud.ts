import { avisar } from '../avisos';
import { mensagemDoBanco } from '../onboarding';

/**
 * Textos de aviso que um hook de entidade declara UMA vez para o trio
 * criar/atualizar/remover de `criarHooksCrud` — spec Avisos §3.3. Entidade
 * sem `avisos` = comportamento antigo, byte a byte (é assim que o lado
 * pessoal fica intacto: `useMetas`/`useAportes`/`useFatos`/`useAtivos` não
 * declaram nada nesta fase).
 */
export interface AvisosCrud {
  criar?: string;
  atualizar?: string;
  remover?: string;
  /**
   * Quando `true`, erro de CRIAR/ATUALIZAR nao vira toast -- o dialogo de
   * cadastro continua aberto e mostra o erro inline (spec Comercial §7.4:
   * "sucesso avisa por toast, erro fica inline"). Erro de REMOVER continua
   * toast: o `ConfirmDialog` ja fechou, nao ha formulario aberto para mostrar
   * nada inline. Sem esta flag, comportamento identico a antes (toast sempre).
   */
  erroDeSalvarInline?: boolean;
}

export type OperacaoCrud = 'criar' | 'atualizar' | 'remover';

/** O que o store expõe; injetável para o teste em Node. */
export interface Emissor {
  sucesso(texto: string): string;
  erro(texto: string): string;
}

export function avisarSucessoDe(avisos: AvisosCrud | undefined, operacao: OperacaoCrud, emissor: Emissor = avisar): void {
  const texto = avisos?.[operacao];
  if (texto) emissor.sucesso(texto);
}

/**
 * Erro vira toast sempre que a entidade declarou `avisos` (mesmo que só um
 * dos três textos): a Família A não tem formulário aberto para mostrar o
 * erro inline — a linha otimista já sumiu. `mensagemDoBanco` é a tradução
 * única do projeto (RLS, sessão expirada, rede).
 *
 * Exceção: `avisos.erroDeSalvarInline` cala o toast para `criar`/`atualizar`
 * — o diálogo aberto já mostra o mesmo erro inline, e as duas frases juntas
 * seriam a mesma informação duas vezes. `remover` nunca é calado por essa
 * flag: apagar não tem diálogo de formulário aberto para exibir nada inline.
 */
export function avisarErroDe(
  avisos: AvisosCrud | undefined,
  operacao: OperacaoCrud,
  erro: unknown,
  emissor: Emissor = avisar,
): void {
  if (!avisos) return;
  if (avisos.erroDeSalvarInline && operacao !== 'remover') return;
  emissor.erro(mensagemDoBanco(erro));
}
