/**
 * Quem pode criar o quê na Hierarquia — as TRÊS travas de criação, num lugar
 * só.
 *
 * ── Por que isto existe ────────────────────────────────────────────────────
 * A Tarefa 2 do plano A3a põe os três pontos de criação na GRADE e a Tarefa 3
 * põe os MESMOS três na LISTA. São duas gramáticas visuais para o mesmo
 * predicado — e duas cópias de uma regra de segurança divergem em silêncio:
 * alguém conserta uma e esquece a outra, e a UI passa a oferecer numa visão o
 * que nega na outra. Por isso a decisão de "quem pode criar o quê" mora aqui,
 * e cada visão só desenha o resultado.
 *
 * ── Isto NUNCA é a defesa ──────────────────────────────────────────────────
 * É espelho de EXIBIÇÃO das policies reais, para não OFERECER o que o
 * servidor recusaria (o Critical da Fase 6, Task 7). Quem decide continua
 * sendo o RLS / a Edge Function:
 *
 *   | Criar  | Quem decide de verdade                                  |
 *   |--------|---------------------------------------------------------|
 *   | Setor  | policy `setores_insert` (0030) — privilégio do DONO      |
 *   | Cargo  | policy `cargos_insert` (0045) — dono OU `gerir_cargos`   |
 *   |        | com `nivel > meu_nivel` no cargo criado                  |
 *   | Pessoa | Edge Function `criar-funcionario` — dono OU              |
 *   |        | `gerir_pessoas`                                          |
 *
 * As fórmulas abaixo são as MESMAS que `HierarquiaPage` (`possoCriarCargo`,
 * `nivelMinimo`, `souDono`) e `PessoasPage` (`possoCriarFuncionario`) já
 * calculavam separadamente — os dois passaram a ler daqui na Tarefa 2, para
 * não haver duas verdades.
 */
import type { Cargo } from '../../../lib/services/hierarquia';
import type { UUID } from '../../../types';

export interface AutoridadeDeCriacao {
  /** Espelho de `setores_insert` (0030). */
  setor: boolean;
  /** Espelho do VERBO de `cargos_insert` (0045) — ainda sem o eixo do grau. */
  cargo: boolean;
  /** Espelho da guarda da Edge Function `criar-funcionario`. */
  pessoa: boolean;
  /**
   * O grau mais FORTE que quem olha pode atribuir a um cargo novo — 1 para o
   * dono (sem restrição), `meu_nivel + 1` para um delegado, porque a 0045 exige
   * `nivel > meu_nivel` (estritamente abaixo).
   */
  nivelMinimoDeCargo: number;
}

export function autoridadeDeCriacao(souDono: boolean, meuCargo: Cargo | null): AutoridadeDeCriacao {
  const meuNivel = meuCargo?.nivel ?? null;
  const gerirCargos = meuCargo?.permissoes.includes('gerir_cargos') ?? false;
  const gerirPessoas = meuCargo?.permissoes.includes('gerir_pessoas') ?? false;
  return {
    setor: souDono,
    cargo: souDono || (gerirCargos && meuNivel !== null),
    pessoa: souDono || gerirPessoas,
    nivelMinimoDeCargo: souDono || meuNivel === null ? 1 : meuNivel + 1,
  };
}

/**
 * O segundo eixo de `cargos_insert`: o GRAU do cargo novo. Criar cargo a
 * partir de uma faixa da grade (ou de um grupo da lista) já sabe o nível — e é
 * justamente por saber que a trava tem de ser por faixa, não por tela: um
 * delegado de grau 3 pode criar cargo no grau 4, nunca no grau 2, e oferecer o
 * gatilho na faixa 2 seria oferecer um 42501 garantido.
 *
 * A faixa "Sem cargo definido" (`nivel === null`) nunca recebe o gatilho: ela
 * é o canto de quem não tem cargo, não um grau — não há nível para atribuir.
 */
export function podeCriarCargoNoGrau(autoridade: AutoridadeDeCriacao, nivel: number | null): boolean {
  if (!autoridade.cargo || nivel === null) return false;
  return nivel >= autoridade.nivelMinimoDeCargo;
}

/**
 * O contrato que a Grade (Tarefa 2) e a Lista (Tarefa 3) recebem da página:
 * as travas já resolvidas + o que fazer quando o gatilho é acionado. As duas
 * visões desenham o MESMO objeto — é o que garante que "quem pode criar o
 * quê" não possa divergir entre elas.
 */
export interface CriacaoNaHierarquia {
  podeCriarSetor: boolean;
  /** Já embute o eixo do grau — ver `podeCriarCargoNoGrau`. */
  podeCriarCargoNoGrau: (nivel: number | null) => boolean;
  podeCriarPessoa: boolean;
  aoCriarSetor: (nome: string) => Promise<void>;
  /** O grau vem da POSIÇÃO do gatilho (spec A3), nunca de um formulário. */
  aoCriarCargo: (nivel: number, nome: string) => Promise<void>;
  /**
   * Abre o diálogo de conta de funcionário com o contexto da POSIÇÃO já
   * preenchido. `cargoId` é `null` quando a posição não determina um cargo
   * único — ver o comentário do chamador.
   */
  aoCriarPessoa: (setorId: UUID | null, cargoId: UUID | null) => void;
}
