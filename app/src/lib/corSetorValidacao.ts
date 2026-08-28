/**
 * Validação PURA da cor do setor -- vive fora de `services/hierarquia.ts` pelo
 * mesmo motivo de `anexosValidacao.ts`: aquele arquivo importa `lib/supabase.ts`,
 * que EXIGE `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` já no import (via
 * `import.meta.env`, que só existe dentro do bundle do Vite). O projeto `unit`
 * do Playwright roda em Node puro, então qualquer módulo que importe
 * `lib/supabase.ts`, direta ou transitivamente, lança na hora do import.
 * Isolar a validação aqui é o que permite testar a regex de verdade
 * (executando contra entradas, não só grep no arquivo).
 *
 * Por que a validação existe: `criarSetor`/`atualizarSetor` gravavam `cor` sem
 * checar nada, a migration 0048 não tem CHECK, e `corDoSetor()`
 * (features/empresa/hierarquia/corDoSetor.ts) entrega o valor cru para
 * `style={{ backgroundColor }}`. Isso NÃO é risco de execução — o React
 * serializa valores de `style`, nunca os executa. O dano real é silencioso:
 * um valor lixo (`"red"`, um hex incompleto, uma string vazia) não quebra a
 * tela com erro nenhum — vira setor invisível (o navegador ignora a
 * declaração CSS inválida) ou uma cor que não é a que o usuário escolheu.
 */

const COR_HEX = /^#[0-9a-fA-F]{6}$/;

/**
 * `null`/`undefined` são VÁLIDOS -- representam "nenhuma cor escolhida", e
 * quem desenha deriva um neutro estável do id (`corDoSetor.ts`). Só uma
 * STRING mal formada (sem `#`, tamanho errado, caractere fora de hex) é
 * recusada.
 */
export function corHexValida(cor: string | null | undefined): boolean {
  if (cor === null || cor === undefined) return true;
  return COR_HEX.test(cor);
}
