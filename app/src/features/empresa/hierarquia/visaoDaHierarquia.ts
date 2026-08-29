/**
 * A escolha lembrada de visão + o padrão por largura (Step 4 e Step 5 do
 * brief da Lista).
 *
 * ── POR QUE ISTO SAIU DE `ListaHierarquia.tsx` (29/08) ─────────────────────
 * `lista-hierarquia.spec.ts` importa `CHAVE_VISAO_HIERARQUIA` do CÓDIGO (para
 * semear `localStorage` com a mesma chave que o produto usa, em vez de uma
 * string repetida que envelhece sozinha) — e um `import` de spec é avaliado em
 * NODE, não no navegador. Quando `ListaHierarquia.tsx` passou a montar
 * `CategoriasDoSetor` (o cartão "Categorias"), a cadeia de imports dele
 * alcançou `lib/hooks` → `lib/supabase`, que lê `import.meta.env` no topo do
 * módulo: o arquivo inteiro de teste morria com
 * `Cannot read properties of undefined (reading 'VITE_SUPABASE_URL')` antes do
 * primeiro `test()`.
 *
 * Estas quatro peças são `localStorage` + `matchMedia` puros — nada de React
 * data-layer —, então morar num módulo próprio corta a cadeia na raiz e ainda
 * apaga os três `oxlint-disable react/only-export-components` que existiam só
 * porque um arquivo de componente exportava helpers.
 */
import { useState, useSyncExternalStore } from 'react';

export type VisaoDaHierarquia = 'abas' | 'grade' | 'lista';

/**
 * Mesmo padrão de `navEmpresaEstado.ts` (`volt.nav.empresa.recolhida`):
 * chave nomeada com o prefixo `volt.`, leitura/escrita cercadas de
 * `try/catch` porque em Safari com navegação privada o próprio ACESSOR
 * `localStorage` lança antes de chamar `getItem`/`setItem` — um throw aqui
 * subiria até o render de `HierarquiaPage` por causa de uma preferência
 * cosmética. Falhar em silêncio é a degradação certa.
 */
export const CHAVE_VISAO_HIERARQUIA = 'volt.hierarquia.visao';

function armazenamento(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function ehVisaoValida(valor: string | null): valor is VisaoDaHierarquia {
  return valor === 'abas' || valor === 'grade' || valor === 'lista';
}

/** `null` sem valor guardado, ou com valor ilegível/corrompido. */
export function lerVisaoLembrada(): VisaoDaHierarquia | null {
  try {
    const valor = armazenamento()?.getItem(CHAVE_VISAO_HIERARQUIA) ?? null;
    return ehVisaoValida(valor) ? valor : null;
  } catch {
    return null;
  }
}

export function gravarVisaoLembrada(visao: VisaoDaHierarquia): void {
  try {
    armazenamento()?.setItem(CHAVE_VISAO_HIERARQUIA, visao);
  } catch {
    // Preferência cosmética não vale uma exceção que sobe até o render.
  }
}

/**
 * O breakpoint `sm:` do Tailwind deste projeto é `min-width: 640px` (sem
 * override de `screens`, mesma base que `NavEmpresa.tsx` documenta para o
 * `lg:`) — "abaixo do tablet" é o complemento `max-width: 639.98px`, na
 * mesma convenção (0,02px de folga) que `CONSULTA_ABAIXO_DO_BREAKPOINT_LG`
 * já usa ali para não haver 1px de sobreposição/lacuna entre as duas
 * consultas.
 *
 * `useSyncExternalStore` + `matchMedia`, não `useEffect`+`useState`: o mesmo
 * raciocínio de `useAbaixoDoBreakpointLg` — sem isso o primeiro paint
 * pintaria com o valor errado até o efeito rodar.
 */
const CONSULTA_ABAIXO_DO_BREAKPOINT_SM = '(max-width: 639.98px)';

function useAbaixoDoBreakpointSm(): boolean {
  return useSyncExternalStore(
    (notificarMudanca) => {
      const consulta = window.matchMedia(CONSULTA_ABAIXO_DO_BREAKPOINT_SM);
      consulta.addEventListener('change', notificarMudanca);
      return () => consulta.removeEventListener('change', notificarMudanca);
    },
    () => window.matchMedia(CONSULTA_ABAIXO_DO_BREAKPOINT_SM).matches,
    // Server snapshot: SPA puro (Vite), sem SSR -- nunca servido de verdade.
    () => false,
  );
}

/**
 * ── QUEM VENCE QUANDO A ESCOLHA LEMBRADA E O PADRÃO POR LARGURA DISCORDAM ──
 *
 * DECISÃO: abaixo do breakpoint tablet (`sm`, 640px), a visão é SEMPRE lista —
 * mesmo que o usuário tenha uma escolha lembrada de "grade". A escolha
 * lembrada só vale a partir do tablet.
 *
 * PORQUÊ: a grade é uma `<table>` com `min-w-[860px]` que PRECISA rolar
 * horizontalmente pra caber qualquer coisa, e a Lista existe exatamente para
 * não depender dessa rolagem em tela pequena. Largura é um limite físico da
 * tela atual; escolha lembrada é uma preferência sobre uma tela que pode caber
 * os dois jeitos. O limite físico vence.
 *
 * ── O PADRÃO PASSOU A SER "GRADE" (redesign de 29/08) ──────────────────────
 * Era `'abas'`. O canvas aprovado desenha um alternador de DUAS opções (Grade
 * e Lista) — o dono aposentou as abas antigas —, e um padrão que aponta para
 * uma visão que o alternador não oferece deixaria toda sessão nova caindo
 * numa tela que o desenho não descreve.
 *
 * ⚠️ **`'abas'` continua sendo um valor VÁLIDO de propósito.** O código das
 * abas (`BarraDeAbas`, `AbaCargos`, `AbaSetores`) não foi apagado — só ficou
 * inalcançável pelo alternador. O inventário que provaria que grade+lista+
 * painéis cobrem tudo o que as abas faziam não foi rodado nesta passada;
 * enquanto isso, restaurar é reverter uma linha no alternador em vez de
 * recuperar 400 linhas de um commit. É também por isso que os testes que
 * exercitam as abas por dentro continuam válidos: eles gravam `'abas'` em
 * `localStorage` antes de navegar.
 */
export function useVisaoDaHierarquia(): [VisaoDaHierarquia, (visao: VisaoDaHierarquia) => void] {
  const [escolha, setEscolha] = useState<VisaoDaHierarquia>(() => lerVisaoLembrada() ?? 'grade');
  const abaixoDoTablet = useAbaixoDoBreakpointSm();

  function escolher(visao: VisaoDaHierarquia): void {
    setEscolha(visao);
    gravarVisaoLembrada(visao);
  }

  const visaoEfetiva: VisaoDaHierarquia = abaixoDoTablet ? 'lista' : escolha;
  return [visaoEfetiva, escolher];
}
