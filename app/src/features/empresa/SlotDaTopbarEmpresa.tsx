import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ContextoSlotDaTopbar } from './slotDaTopbar';

/** Provedor do vão da topbar (ver `slotDaTopbar.ts`). Montado ao lado do `ProvedorMesAtivo`. */
export function ProvedorSlotDaTopbar({ children }: { children: ReactNode }) {
  const [slot, definir] = useState<HTMLElement | null>(null);
  const valor = useMemo(() => ({ slot, definir }), [slot]);
  return <ContextoSlotDaTopbar.Provider value={valor}>{children}</ContextoSlotDaTopbar.Provider>;
}
