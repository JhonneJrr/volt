import { Suspense, useMemo } from 'react';
import type { ReactNode } from 'react';
import { ContextoEspacoAtivo } from '../lib/espacoAtivoContexto';
import type { ValorEspacoAtivo } from '../lib/espacoAtivoContexto';
import { AppShell } from './AppShell';
import { RouteFallback } from './RouteFallback';

/**
 * Casca das rotas de PREVIEW de desenvolvimento (`/__preview/<aba>`): a mesma
 * `AppShell` das telas reais, sem auth e sem realtime.
 *
 * Existe por causa da migration 0024. Depois dela, os hooks das seis entidades
 * financeiras só consultam quando há ESPAÇO ATIVO (`enabled: espacoId !== null`)
 * — e o `ProvedorEspacoAtivo` deriva o espaço da sessão, que aqui não existe.
 * Sem este provedor de preview, toda tela de `/__preview/<aba>` renderizaria vazia,
 * e os testes visuais (que interceptam o PostgREST e medem layout com dado na
 * tela) mediriam a tela vazia — passando ou falhando por motivo errado.
 *
 * O id é o mesmo `usuario-mock` que os `features/<aba>/mock.ts` usam em `espaco_id`,
 * para o dado de preview e o espaço ativo contarem a mesma história. Ele nunca
 * chega ao Supabase de verdade: estas rotas não têm sessão, e o que responde é
 * a interceptação de rede dos testes.
 */
const ESPACO_PREVIEW = 'usuario-mock';

export function PreviewShell({
  children,
  ehPessoal = true,
}: {
  children: ReactNode;
  /**
   * `false` para prever uma tela PESSOAL (como `MetasPage`) como veria um
   * membro de empresa que trocou o espaço ativo pela `EspacosCard`
   * (Ajustes) — a mesma `AppShell`, mas `useEspacoAtivo().ehPessoal` muda.
   * Default `true`: preserva o comportamento de toda rota de preview
   * existente, que nunca precisou disto até a Task 11 (Metas).
   */
  ehPessoal?: boolean;
}) {
  const valor = useMemo<ValorEspacoAtivo>(
    () => ({
      espacoId: ESPACO_PREVIEW,
      // Preview não troca de espaço: não há seletor nem lista de espaços aqui.
      setEspacoId: () => {},
      ehPessoal,
      usuarioId: ESPACO_PREVIEW,
    }),
    [ehPessoal],
  );

  return (
    <ContextoEspacoAtivo.Provider value={valor}>
      <AppShell>
        <Suspense fallback={<RouteFallback />}>{children}</Suspense>
      </AppShell>
    </ContextoEspacoAtivo.Provider>
  );
}
