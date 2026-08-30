/**
 * A escolha lembrada de visão da DRE — Demonstrativo (a tabela contábil) ou
 * Matriz por setor (Task 6, Fase B).
 *
 * ── POR QUE ISTO É `.ts` SEM JSX, E NUNCA MORA NUM COMPONENTE ───────────────
 * `visao-da-dre.spec.ts` importa `CHAVE_VISAO_DRE` do CÓDIGO (para semear
 * `localStorage` com a mesma chave que o produto usa, em vez de uma string
 * repetida que envelhece sozinha) — e um `import` de spec é avaliado em
 * NODE, não no navegador. Se esta chave morasse dentro de um componente
 * (`MatrizPorSetor.tsx`, `ControlesDaDre.tsx`), a cadeia de imports
 * alcançaria `lib/hooks` → `lib/supabase`, que lê `import.meta.env` no topo
 * do módulo: o arquivo de teste inteiro morreria com
 * `Cannot read properties of undefined (reading 'VITE_SUPABASE_URL')` antes
 * do primeiro `test()`. Mesma armadilha documentada em
 * `app/src/features/empresa/hierarquia/visaoDaHierarquia.ts:5-19`, copiada
 * daqui — inclusive o `try/catch` em volta do acessor `localStorage` (em
 * Safari com navegação privada o próprio ACESSOR lança, antes de chamar
 * `getItem`/`setItem`).
 */
import { useState } from 'react';

export type VisaoDaDre = 'demonstrativo' | 'matriz';

/** Mesmo padrão de `CHAVE_VISAO_HIERARQUIA`/`navEmpresaEstado.ts`: prefixo `volt.`. */
export const CHAVE_VISAO_DRE = 'volt.dre.visao';

function armazenamento(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function ehVisaoValida(valor: string | null): valor is VisaoDaDre {
  return valor === 'demonstrativo' || valor === 'matriz';
}

/** `null` sem valor guardado, ou com valor ilegível/corrompido. */
export function lerVisaoLembrada(): VisaoDaDre | null {
  try {
    const valor = armazenamento()?.getItem(CHAVE_VISAO_DRE) ?? null;
    return ehVisaoValida(valor) ? valor : null;
  } catch {
    return null;
  }
}

export function gravarVisaoLembrada(visao: VisaoDaDre): void {
  try {
    armazenamento()?.setItem(CHAVE_VISAO_DRE, visao);
  } catch {
    // Preferência cosmética não vale uma exceção que sobe até o render.
  }
}

/**
 * `'demonstrativo'` é o padrão de quem nunca escolheu — a tabela contábil é
 * a visão que a Fase B inteira (Tasks 1-5) já constrói e testa; a Matriz
 * (Task 6) é a visão adicional, não a substituta.
 */
export function useVisaoDaDre(): [VisaoDaDre, (visao: VisaoDaDre) => void] {
  const [visao, setVisao] = useState<VisaoDaDre>(() => lerVisaoLembrada() ?? 'demonstrativo');

  function escolher(v: VisaoDaDre): void {
    setVisao(v);
    gravarVisaoLembrada(v);
  }

  return [visao, escolher];
}
