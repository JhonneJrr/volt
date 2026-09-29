/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.

/**
 * Os ícones do B2, de traço único 1,7 (`proposta-B2.html:1381-1396`, `IC`): os
 * `path`s são copiados tal qual. Sem biblioteca: o mockup os desenha assim.
 */
function Sv({ children, w = 16 }: { children: React.ReactNode; w?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={w} height={w} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export const IcEsq = () => (
  <Sv>
    <path d="M10 3.5L5.5 8l4.5 4.5" />
  </Sv>
);
export const IcDir = () => (
  <Sv>
    <path d="M6 3.5L10.5 8 6 12.5" />
  </Sv>
);
export const IcChev = () => (
  <Sv>
    <path d="M4 6l4 4 4-4" />
  </Sv>
);
export const IcUr = ({ w = 12 }: { w?: number }) => (
  <Sv w={w}>
    <path d="M5 11l6-6M6.5 5H11v4.5" />
  </Sv>
);
export const IcAjustes = () => (
  <Sv>
    <path d="M2.5 4.5h6.5M12.5 4.5h1M2.5 11.5h1.5M7 11.5h6.5" />
    <rect x="9.5" y="3" width="3" height="3" rx="1" />
    <rect x="4" y="10" width="3" height="3" rx="1" />
  </Sv>
);
export const IcRecolher = () => (
  <Sv>
    <path d="M4.5 2.5L8 6l3.5-3.5M4.5 13.5L8 10l3.5 3.5" />
  </Sv>
);
export const IcExpandir = () => (
  <Sv>
    <path d="M4.5 6L8 2.5 11.5 6M4.5 10L8 13.5l3.5-3.5" />
  </Sv>
);

/** A lupa do botão Buscar da barra de status (`Cabecalho-B-Sidebar-recolhida.dc.html`, 14 px). */
export const IcBusca = () => (
  <Sv w={14}>
    <circle cx="7" cy="7" r="4.5" />
    <path d="M10.5 10.5L13.5 13.5" />
  </Sv>
);
