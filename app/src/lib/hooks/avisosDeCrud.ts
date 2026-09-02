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
 */
export function avisarErroDe(avisos: AvisosCrud | undefined, erro: unknown, emissor: Emissor = avisar): void {
  if (!avisos) return;
  emissor.erro(mensagemDoBanco(erro));
}
