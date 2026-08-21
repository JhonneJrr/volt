import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useModo } from '../lib/hooks';
import { raizDoModo } from './paths';

/**
 * Filtro de MODO para rotas que só existem na porta de empresa.
 *
 * Quem chega por outro hostname volta para a raiz do MODO REAL — não para
 * `paths.gastos` fixo, pelo mesmo motivo do item 3 da Task 9a (uma conta de
 * trabalho não tem `/gastos`).
 *
 * ── Por que este componente mora num arquivo próprio ────────────────────────
 * Porque `router.tsx` exporta `router` (um não-componente), e cada componente
 * declarado LÁ custa um aviso novo de `react(only-export-components)` — a
 * mesma razão já registrada no cabeçalho de `features/investir/lazy.ts` e no
 * comentário dos `lazy()` de `router.tsx`. Aqui só há componente, então o
 * aviso não existe.
 *
 * ── O que ele NÃO é ─────────────────────────────────────────────────────────
 * MENSAGEM/navegação, não segurança: quem barra de verdade é o RLS do banco
 * (mesma ressalva de `podeEntrar`, `lib/modo.ts`).
 *
 * ⚠️ NÃO envolva as rotas `/__preview/*` com isto. `useModo()` resolve
 * 'pessoal' em `localhost` sem `VITE_MODO=empresa` (achado da T9a), então as
 * previews passariam a redirecionar sempre que a suíte roda no projeto
 * `visual` — é exatamente por isso que elas renderizam os componentes de
 * empresa DIRETO (ver `router.tsx`).
 */
export function SoNaPortaDeEmpresa({ children }: { children: ReactNode }) {
  const modo = useModo();
  if (modo !== 'empresa') return <Navigate to={raizDoModo(modo)} replace />;
  return <>{children}</>;
}
