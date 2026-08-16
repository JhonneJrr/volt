/**
 * O que a situação cadastral do CNPJ (devolvida por `consultar-cnpj`, ver
 * `services/identidade.ts`) faz com o cadastro de empresa — módulo PURO, sem
 * UI, sem rede. Task 6b (2026-08-16) do plano `2026-08-15-empresa2a-portas-e-
 * provisionamento`.
 *
 * ── A REGRA (decisão do dono) ────────────────────────────────────────────────
 * `consultar-cnpj` NUNCA bloqueia — o cabeçalho da function é explícito sobre
 * isso: entregar a DISPONIBILIDADE do cadastro a cinco APIs públicas de
 * terceiros trocaria um risco de segurança por um de disponibilidade. Quem
 * bloqueia é o APP, e só diante de uma resposta CONCLUSIVA:
 *
 *  · `baixada` | `inapta` | `nula`  → BLOQUEIA. A fonte respondeu e a situação
 *    é definitiva e desfavorável.
 *  · `nao-verificado` (fonte fora do ar, CNPJ ausente da base, limite
 *    estourado) → AVISA e segue. Ausência de resposta não é motivo de
 *    bloqueio — essa é exatamente a distinção que o contrato de
 *    `consultar-cnpj` protege.
 *  · `ativa` | `suspensa` | `desconhecida` → SEGUE sem aviso.
 *
 * ── ESCOPO DELIBERADAMENTE ESTREITO ─────────────────────────────────────────
 * O brief da task 6b lista só três situações como bloqueio (baixada, inapta,
 * nula) e uma como aviso (nao-verificado). `suspensa` e `desconhecida` não
 * foram mencionadas nem para bloquear nem para avisar — por isso caem em
 * "segue" aqui, tratadas como `ativa`. Se isso for um esquecimento (ex.:
 * `suspensa` merecer aviso, não silêncio), é decisão de produto para a T9
 * revisitar quando a tela existir de verdade — este módulo implementa
 * exatamente o que foi especificado, não mais.
 *
 * ── QUEM CONSOME ISTO ────────────────────────────────────────────────────────
 * A tela de cadastro de empresa que faz a consulta em si (`consultarCnpj()`,
 * `lib/services/identidade.ts`) ainda não existe — ela é construída na T9.
 * Quando existir, o fluxo é: `consultarCnpj(cnpj)` → pega `resultado.situacao`
 * → `decidirPorSituacaoCnpj(resultado.situacao)` → usa o veredito para
 * bloquear o submit (mostrando `mensagemBloqueio`), mostrar aviso, ou seguir
 * quieto. Este arquivo faz só a REGRA; a T9 constrói a tela.
 */
import type { SituacaoCnpj } from './services/identidade';

/** As seis situações que `consultar-cnpj` devolve, mais o estado "sem resposta". */
export type SituacaoCnpjConsultada = SituacaoCnpj | 'nao-verificado';

export type DecisaoCadastroEmpresa = 'segue' | 'bloqueia' | 'avisa';

/** Situações CONCLUSIVAS e desfavoráveis — as únicas que bloqueiam o cadastro. */
const SITUACOES_QUE_BLOQUEIAM: ReadonlySet<SituacaoCnpjConsultada> = new Set([
  'baixada',
  'inapta',
  'nula',
]);

/**
 * Decide o que fazer com o cadastro a partir da situação cadastral consultada.
 * Função pura e total: todo valor de `SituacaoCnpjConsultada` tem um veredito.
 */
export function decidirPorSituacaoCnpj(situacao: SituacaoCnpjConsultada): DecisaoCadastroEmpresa {
  if (SITUACOES_QUE_BLOQUEIAM.has(situacao)) return 'bloqueia';
  if (situacao === 'nao-verificado') return 'avisa';
  return 'segue';
}

/**
 * Mensagem para a tela quando o veredito é "bloqueia" — cita QUAL é a
 * situação, como a task 6b exige. `null` para qualquer situação que não
 * bloqueia (quem chama nem deveria precisar, mas a função fica total).
 */
export function mensagemBloqueio(situacao: SituacaoCnpjConsultada): string | null {
  switch (situacao) {
    case 'baixada':
      return 'Este CNPJ está com a situação cadastral BAIXADA na Receita. Não é possível continuar o cadastro com ele.';
    case 'inapta':
      return 'Este CNPJ está com a situação cadastral INAPTA na Receita. Não é possível continuar o cadastro com ele.';
    case 'nula':
      return 'Este CNPJ está com a situação cadastral NULA na Receita. Não é possível continuar o cadastro com ele.';
    default:
      return null;
  }
}
