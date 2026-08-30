/**
 * A regra do ARRASTO na Hierarquia, num lugar só — gêmeo de
 * `autoridadeDeCriacao.ts` e pelo mesmo motivo: a Grade e a Lista são duas
 * gramáticas visuais para o mesmo predicado, e duas cópias de uma regra de
 * autoridade divergem em silêncio. Aqui se decide; lá se desenha.
 *
 * ── Isto NUNCA é a defesa ──────────────────────────────────────────────────
 * É espelho de EXIBIÇÃO de `public.pode_outorgar_cargo`
 * (`0039_autoridade_de_pessoas.sql`, Bloco A), que roda dentro da RPC
 * `definir_cargo_do_membro`. Existe para não OFERECER o que o servidor
 * recusaria — o Critical da Fase 6, Task 7. Quem decide continua sendo o
 * banco.
 *
 * ── A armadilha que mora aqui ──────────────────────────────────────────────
 * `definir_cargo_do_membro` NÃO é update parcial: cargo nulo APAGA o cargo.
 * Por isso `resolverSoltura` devolve SEMPRE os dois campos já resolvidos —
 * quem chama não escolhe o que mandar, e não há caminho em que um `undefined`
 * vire `null` sem alguém ter decidido isso.
 */
import { podeOutorgar } from '../../../lib/permissoes';
import type { Cargo } from '../../../lib/services/hierarquia';
import type { FaixaDeGrau, PessoaNaMatriz } from './montarMatriz';
import type { UUID } from '../../../types';

/** Quem está olhando a tela — os mesmos quatro valores que `HierarquiaPage`
 *  já calcula para os painéis (`souDono`, `meuCargo`, `meuVinculo`). */
export interface QuemOlha {
  souDono: boolean;
  meuUsuarioId: UUID | null;
  meuCargo: Cargo | null;
  meuSetorId: UUID | null;
}

/**
 * A régua da Lista: aceita um setor se a pessoa é dona OU se é exatamente o
 * próprio setor. Extraída depois da revisão final do A3b encontrar a mesma
 * conta escrita em TRÊS lugares independentes (visual, anúncio, autoridade)
 * -- exatamente o tipo de divergência silenciosa que este módulo existe para
 * prevenir.
 */
export function podeReceberNoSetor(setorId: UUID | null, quem: QuemOlha): boolean {
  return quem.souDono || setorId === quem.meuSetorId;
}

/**
 * ⚠️ `cargo-acima` é sobre o CARGO, nunca sobre o grau. `podeOutorgar` compara
 * escopo (`proprios < setor < tudo`) e permissões (as do alvo ⊆ as minhas); o
 * `nivel` NÃO entra nessa conta. Um cargo de grau 3 pode estar ao alcance de
 * quem é grau 2 e um de grau 5 pode não estar — quem decide é o que o cargo
 * PODE, não onde ele fica na régua.
 */
export type MotivoDeRecusa = 'dono' | 'voce-mesmo' | 'fora-do-setor' | 'cargo-acima';

/** O texto que a pessoa lê, e que o leitor de tela anuncia. Um lugar só: a
 *  faixa de recusa, o `aria-label` da alça morta e o `aria-live` dizem a
 *  MESMA frase. */
export const ROTULO_RECUSA: Record<MotivoDeRecusa, string> = {
  dono: 'A pessoa dona do espaço não muda de cargo por aqui.',
  'voce-mesmo': 'Ninguém administra a própria linha.',
  'fora-do-setor': 'Você só move gente dentro do seu setor.',
  'cargo-acima': 'Esse cargo está acima do que você pode outorgar.',
};

export interface Veredito {
  pode: boolean;
  motivo: MotivoDeRecusa | null;
}

/**
 * A chave de uma célula (setor × grau), usada como `id` do droppable E pelo
 * `coordinateGetter` do teclado para achar de volta o que aquele id é. Mora
 * aqui, e não na `CelulaDaGrade`, porque duas montagens do mesmo id divergem
 * em silêncio: o mouse continuaria funcionando e só o teclado pararia de
 * andar — sem teste de mouse nenhum ficar vermelho.
 *
 * Mesmo formato de `montarMatriz.chave()`, e pelo mesmo motivo: `null` vira
 * uma string própria, porque `undefined` colidiria com id de verdade.
 */
export function idDaCelula(setorId: UUID | null, nivel: number | null): string {
  return `${setorId ?? '@sem-setor'}::${nivel ?? '@sem-cargo'}`;
}

const SIM: Veredito = { pode: true, motivo: null };
const nao = (motivo: MotivoDeRecusa): Veredito => ({ pode: false, motivo });

/**
 * Quem pode ser PEGO. Espelha `podeAdministrar` de `PainelDePessoa.tsx:255` —
 * a mesma pessoa que o painel deixa editar é a que a alça deixa arrastar.
 */
export function podeArrastar(pessoa: PessoaNaMatriz, quem: QuemOlha): Veredito {
  if (pessoa.papel === 'dono') return nao('dono');
  if (pessoa.usuarioId === quem.meuUsuarioId) return nao('voce-mesmo');
  if (quem.souDono) return SIM;
  if (pessoa.setorId !== quem.meuSetorId) return nao('fora-do-setor');
  return SIM;
}

/**
 * Que célula ACEITA. Uma célula é (setor × faixa de grau); ela aceita se
 * ALGUM cargo da faixa for outorgável por quem olha naquele setor — porque
 * basta um para a soltura ter destino.
 *
 * A faixa "sem cargo definido" (`nivel === null`) não tem cargo nenhum: ali o
 * eixo em jogo é só o setor, e é isso que `podeOutorgar(_, null, ...)` já
 * responde.
 */
export function celulaAceita(setorId: UUID | null, faixa: FaixaDeGrau, quem: QuemOlha): Veredito {
  if (quem.souDono) return SIM;
  if (setorId !== quem.meuSetorId) return nao('fora-do-setor');
  if (faixa.nivel === null) {
    return podeOutorgar(quem.meuCargo, null, quem.meuSetorId, setorId, false) ? SIM : nao('fora-do-setor');
  }
  const algum = faixa.cargos.some((c) => podeOutorgar(quem.meuCargo, c, quem.meuSetorId, setorId, false));
  return algum ? SIM : nao('cargo-acima');
}

/** Os cargos da faixa que quem olha consegue de fato outorgar naquele setor. */
export function cargosOutorgaveis(setorId: UUID | null, faixa: FaixaDeGrau, quem: QuemOlha): Cargo[] {
  return faixa.cargos.filter((c) => podeOutorgar(quem.meuCargo, c, quem.meuSetorId, setorId, quem.souDono));
}

export type Soltura =
  | { tipo: 'recusado'; motivo: MotivoDeRecusa }
  | { tipo: 'sem-efeito' }
  | { tipo: 'mover'; setorId: UUID | null; cargoId: UUID | null }
  | { tipo: 'perguntar'; setorId: UUID | null; cargos: Cargo[] };

/**
 * O que soltar SIGNIFICA. Quatro respostas, e nenhuma delas é "talvez":
 *
 * - **recusado** — a RLS negaria. Nada é chamado.
 * - **sem-efeito** — soltou onde já estava. Nada é chamado (uma chamada aqui
 *   gastaria uma escrita e um invalidate para reafirmar o que já vale).
 * - **mover** — os dois campos já resolvidos, prontos para
 *   `definir_cargo_do_membro`. Note que `cargoId` sai preenchido mesmo quando
 *   só o setor mudou: o contrato da RPC não aceita omissão.
 * - **perguntar** — o grau de destino tem mais de um cargo outorgável E o
 *   grau realmente mudou. Quem escolhe é a pessoa, nunca o primeiro da lista.
 */
export function resolverSoltura(
  pessoa: PessoaNaMatriz,
  setorId: UUID | null,
  faixa: FaixaDeGrau,
  quem: QuemOlha,
): Soltura {
  const pega = podeArrastar(pessoa, quem);
  if (!pega.pode) return { tipo: 'recusado', motivo: pega.motivo! };

  const aceita = celulaAceita(setorId, faixa, quem);
  if (!aceita.pode) return { tipo: 'recusado', motivo: aceita.motivo! };

  const grauAtual = pessoa.cargoId === null ? null : nivelDoCargoDaPessoa(pessoa, faixa);
  const mesmoGrau = grauAtual !== null && grauAtual === faixa.nivel;

  if (setorId === pessoa.setorId && mesmoGrau) return { tipo: 'sem-efeito' };

  // Grau não mudou: o cargo dela continua valendo, e reenviá-lo é obrigatório
  // (nulo apagaria). Não há o que perguntar mesmo numa faixa ambígua.
  if (mesmoGrau) return { tipo: 'mover', setorId, cargoId: pessoa.cargoId };

  if (faixa.nivel === null) return { tipo: 'mover', setorId, cargoId: null };

  const opcoes = cargosOutorgaveis(setorId, faixa, quem);
  if (opcoes.length === 0) return { tipo: 'recusado', motivo: 'cargo-acima' };
  if (opcoes.length === 1) return { tipo: 'mover', setorId, cargoId: opcoes[0].id };
  return { tipo: 'perguntar', setorId, cargos: opcoes };
}

/**
 * O grau da pessoa. A faixa recebida é a de DESTINO, então ela só serve para
 * comparar quando o cargo dela está nela; fora disso o grau vem do próprio
 * cargo. `PessoaNaMatriz` não carrega o nível, e carregar seria uma quinta
 * cópia do dado — a célula em que a pessoa está desenhada já É o grau dela.
 */
function nivelDoCargoDaPessoa(pessoa: PessoaNaMatriz, faixaDeDestino: FaixaDeGrau): number | null {
  const naFaixa = faixaDeDestino.cargos.find((c) => c.id === pessoa.cargoId);
  return naFaixa ? naFaixa.nivel : null;
}
