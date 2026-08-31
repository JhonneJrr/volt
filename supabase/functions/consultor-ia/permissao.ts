/** Mensagem do 403 quando o cargo do chamador não traz `usar_consultor`. */
export const ERRO_SEM_PERMISSAO_CONSULTOR =
  'Seu cargo não tem permissão para falar com o Consultor.';

/**
 * Veredito de `usar_consultor` — Fase C, Task 4.
 *
 * ── Por que este arquivo existe ───────────────────────────────────────────
 * O verbo `usar_consultor` está no enum desde a 0030 e nunca teve ponto de
 * aplicação: ele vivia em `MOTOR_PENDENTE` (`app/tests/permissoes.spec.ts`)
 * apontando para uma "Task 6" que não era sobre a `consultor-ia`. Um checkbox
 * que não governa nada é promessa falsa; num controle de acesso, a pior
 * espécie. Esta é a task que o torna verdade.
 *
 * `dono` passa sempre — é o mesmo regime de `criar-funcionario`, e
 * `espacos_onde_posso` já devolve os espaços onde a pessoa é dono.
 *
 * ⚠️ `espacos_onde_posso` devolve `setof uuid`, e o PostgREST serializa isso
 * ora como `["uuid", …]`, ora como `[{ espacos_onde_posso: "uuid" }, …]`.
 * Tratar só uma das formas tranca do lado de fora quem TEM o verbo — o
 * mesmo alerta de `criar-funcionario/autorizacao.ts:95-115`.
 */
export function podeUsarConsultor(
  papel: string | null,
  espacosComOVerbo: unknown,
  espacoId: string,
): boolean {
  if (papel === 'dono') return true;
  if (!Array.isArray(espacosComOVerbo)) return false;
  return espacosComOVerbo.some((linha) => {
    if (typeof linha === 'string') return linha === espacoId;
    if (typeof linha === 'object' && linha !== null) {
      return (linha as Record<string, unknown>).espacos_onde_posso === espacoId;
    }
    return false;
  });
}
