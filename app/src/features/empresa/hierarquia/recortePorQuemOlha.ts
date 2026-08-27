/**
 * Recorte de LEITURA por quem olha (brief da Task 7, seção 8) — o dono vê a
 * empresa inteira; quem não é dono vê só o que é dele: o próprio setor,
 * cargos que não são maiores que o dele, colegas do mesmo setor. NUNCA a
 * defesa — o RLS já libera a leitura bruta para qualquer membro do espaço
 * (`espaco_membros_select`/`setores_select`/`cargos_select`); isto é só a
 * TELA escolhendo não mostrar mais do que já mostrava.
 *
 * Extraído na correção da Tarefa 6 do plano "Hierarquia A1: a fundação e a
 * grade" — antes, cada consumidor (`AbaCargos`, `AbaSetores`, `PessoasPage`)
 * reescrevia o próprio filtro inline. Isso deixou a Grade (Tarefa 6) livre
 * para "esquecer" o recorte e mostrar mais gente do que as abas mostravam,
 * sem ninguém ter decidido isso deliberadamente. Agora as abas E a grade
 * chamam as MESMAS três funções — uma mudança na regra muda o
 * comportamento dos dois lugares ao mesmo tempo, nunca só de um.
 */
import { cargoNaoMaiorQue } from '../../../lib/permissoes';
import type { Cargo, Setor } from '../../../lib/services/hierarquia';
import type { VinculoDoMembro } from '../../../lib/services/espacos';
import type { MembroDoEspaco, UUID } from '../../../types';

/** Mesma régua que `possoMexerEm` usa por dentro (ver `HierarquiaPage`) — um
 *  cargo maior que o de quem olha fica fora da lista. */
export function cargosVisiveis(todos: Cargo[], souDono: boolean, meuCargo: Cargo | null): Cargo[] {
  return souDono ? todos : todos.filter((c) => cargoNaoMaiorQue(c, meuCargo));
}

/** Quem não é dono vê só o próprio setor — nunca a empresa inteira com linhas
 *  desabilitadas. */
export function setoresVisiveis(todos: Setor[], souDono: boolean, meuSetorId: UUID | null): Setor[] {
  return souDono ? todos : todos.filter((s) => s.id === meuSetorId);
}

/** Quem não é dono vê só colegas do MESMO setor que o dele (`vinculoPorUsuario`
 *  é o cruzamento membro↔vínculo por `usuario_id`, o mesmo critério que
 *  `PessoasPage` já calculava). */
export function membrosVisiveis(
  todos: MembroDoEspaco[],
  vinculoPorUsuario: Map<UUID, VinculoDoMembro>,
  souDono: boolean,
  meuSetorId: UUID | null,
): MembroDoEspaco[] {
  return souDono
    ? todos
    : todos.filter((m) => (vinculoPorUsuario.get(m.usuario_id)?.setor_id ?? null) === meuSetorId);
}
