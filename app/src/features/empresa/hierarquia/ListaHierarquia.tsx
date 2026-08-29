/**
 * A lista: mesma matriz da grade (`useMatrizDaHierarquia`), desenhada como
 * grupos verticais em vez de tabela — a visão que cabe em 390px (spec B5,
 * plano A3a Tarefa 1). Agrupada por setor (`matriz.colunas`), ordenada por
 * grau dentro de cada grupo (`matriz.faixas`, já ascendente por
 * `montarMatriz.ts`). Cada pessoa abre o painel de Pessoa; o cabeçalho do
 * grupo abre o painel de Setor; o rótulo do cargo abre o painel de Cargo —
 * os MESMOS três painéis do A2, recebidos como as três `aoAbrir*` que
 * `HierarquiaPage` já passa para `GradeHierarquia`.
 *
 * ── POR QUE NENHUM RECORTE NOVO MORA AQUI ───────────────────────────────────
 * `GradeHierarquia` e `ListaHierarquia` recebem a MESMA `matriz` de
 * `useMatrizDaHierarquia(espacoId)` — o recorte por quem olha
 * (`recortePorQuemOlha.ts`) já foi aplicado UMA vez, antes de chegar aqui.
 * Esta tela não filtra pessoa nem setor: só itera `matriz.colunas` e
 * `matriz.pessoasEm(setorId, nivel)`. Duplicar o filtro aqui seria o mesmo
 * risco que `useMatrizDaHierarquia` documenta no próprio topo — duas cópias
 * da regra podendo divergir — só que pior, porque a Grade e a Lista
 * precisam mostrar o MESMO conjunto ao MESMO usuário (Step 6 do brief).
 *
 * ── A ARMADILHA QUE ESTE ARQUIVO EXISTE PARA NÃO REPETIR ───────────────────
 * O único jeito de "vazar" gente para o grupo errado sem tocar no recorte é
 * um bug de AGRUPAMENTO: chamar `matriz.pessoasEm(setorId, nivel)` com o
 * `setorId` errado (ex.: esquecer `coluna.setorId` e usar `null` sempre)
 * mostraria TODO MUNDO dentro de TODO grupo — o mesmo efeito prático de
 * "mostrar gente a mais" que o recorte deveria impedir, só que introduzido
 * aqui dentro em vez de na consulta. `lista-hierarquia.spec.ts` prova essa
 * costura por mutação (ver "recorte por grupo" no arquivo de teste).
 */
import { useState, useSyncExternalStore } from 'react';
import { cn } from '../../../components/ui/utils';
import type { UUID } from '../../../types';
import { corDoSetor } from './corDoSetor';
import type { ColunaDeSetor, MatrizDaHierarquia, PessoaNaMatriz } from './montarMatriz';

// ── A escolha lembrada + o padrão por largura (Step 4 e Step 5 do brief) ────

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
// oxlint-disable-next-line react/only-export-components -- helper de localStorage reexportado de propósito (mesmo padrão de `useAbaixoDoBreakpointLg` em NavEmpresa.tsx) para o teste de mutação da persistência poder ler/gravar sem passar pelo React.
export function lerVisaoLembrada(): VisaoDaHierarquia | null {
  try {
    const valor = armazenamento()?.getItem(CHAVE_VISAO_HIERARQUIA) ?? null;
    return ehVisaoValida(valor) ? valor : null;
  } catch {
    return null;
  }
}

// oxlint-disable-next-line react/only-export-components -- mesmo par de `lerVisaoLembrada` acima.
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
 * ── STEP 5: QUEM VENCE QUANDO A ESCOLHA LEMBRADA E O PADRÃO POR LARGURA
 *    DISCORDAM ────────────────────────────────────────────────────────────
 *
 * DECISÃO: abaixo do breakpoint tablet (`sm`, 640px), a visão é SEMPRE
 * lista — mesmo que o usuário tenha uma escolha lembrada de "grade" (ou,
 * quando a Tarefa 4 cortar as abas, de "abas"). A escolha lembrada só vale
 * a partir do tablet.
 *
 * PORQUÊ: o critério de sucesso desta tarefa é "em 390px a Hierarquia fica
 * utilizável" -- e o motivo de ela não ser hoje é físico, não estético: a
 * grade é uma `<table>` com `min-w-[860px]` (`GradeHierarquia.tsx`) que
 * PRECISA rolar horizontalmente pra caber qualquer coisa, e a Lista existe
 * exatamente para não depender dessa rolagem em tela pequena. Se a escolha
 * lembrada pudesse vencer a largura, um usuário que escolheu "Grade" no
 * notebook reabriria uma grade genuinamente inutilizável ao entrar pelo
 * celular -- o MESMO defeito que esta tarefa existe para fechar, só que
 * reintroduzido pela preferência guardada de uma sessão anterior. Largura é
 * um limite físico da tela atual; escolha lembrada é uma preferência sobre
 * uma tela que pode caber os dois jeitos. O limite físico vence.
 *
 * Acima do tablet, ambas as visões cabem -- aí a escolha lembrada governa
 * (Step 4), e sem nada guardado o padrão continua "abas" (não mudado por
 * esta tarefa: trocar o padrão do desktop é decisão de produto fora do
 * escopo da Tarefa 1, e pertence à Tarefa 4, que já vai cortar as abas).
 *
 * Clicar em "Grade"/"Abas" enquanto a tela está abaixo do tablet ainda GRAVA
 * a escolha (via `gravarVisaoLembrada`, sempre chamada) -- só não muda o que
 * está na tela agora; ela passa a valer na próxima vez que a mesma pessoa
 * abrir a Hierarquia a partir do tablet.
 */
// oxlint-disable-next-line react/only-export-components -- hook reexportado de propósito: `HierarquiaPage.tsx` precisa dele, mesmo padrão de `useAbaixoDoBreakpointLg`/`lerVisaoLembrada` acima.
export function useVisaoDaHierarquia(): [VisaoDaHierarquia, (visao: VisaoDaHierarquia) => void] {
  const [escolha, setEscolha] = useState<VisaoDaHierarquia>(() => lerVisaoLembrada() ?? 'abas');
  const abaixoDoTablet = useAbaixoDoBreakpointSm();

  function escolher(visao: VisaoDaHierarquia): void {
    setEscolha(visao);
    gravarVisaoLembrada(visao);
  }

  const visaoEfetiva: VisaoDaHierarquia = abaixoDoTablet ? 'lista' : escolha;
  return [visaoEfetiva, escolher];
}

// ── A lista ──────────────────────────────────────────────────────────────

/** Duplicado de propósito de `CartaoDePessoa.tsx` — a função é 4 linhas
 *  puras, e reusar o componente inteiro (um `<button>` só, sem espaço para
 *  o rótulo de cargo virar um segundo alvo clicável) obrigaria a mexer nele
 *  ou a aninhar `<button>` dentro de `<button>` (HTML inválido). A Grade
 *  segue intocada -- nada aqui muda o contrato dela nem os seletores de
 *  `grade-hierarquia.spec.ts`. */
function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/);
  const primeira = partes[0]?.[0] ?? '?';
  const ultima = partes.length > 1 ? (partes.at(-1)?.[0] ?? '') : '';
  return (primeira + ultima).toUpperCase();
}

function CabecalhoDoGrupo({
  coluna,
  aoAbrirSetor,
}: {
  coluna: ColunaDeSetor;
  aoAbrirSetor: (setorId: UUID) => void;
}) {
  const rotuloQuantidade = coluna.quantidade === 1 ? '1 pessoa' : `${coluna.quantidade} pessoas`;

  // "Sem setor" não é uma entidade -- não tem painel para abrir. Mesmo
  // tratamento (não-botão, borda tracejada) que `GradeHierarquia.tsx` já dá
  // à coluna "Sem setor" no cabeçalho da tabela.
  if (coluna.setorId === null) {
    return (
      <div className="flex items-center gap-2 rounded-glass-sm border border-dashed border-border-glass-strong px-3 py-2">
        <span className="text-sm font-semibold text-text-muted">{coluna.nome}</span>
        <span className="text-xs text-text-muted">{rotuloQuantidade}</span>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => aoAbrirSetor(coluna.setorId as UUID)}
      aria-label={`Setor ${coluna.nome}, ${rotuloQuantidade}`}
      className={cn(
        'flex min-h-11 w-full items-center gap-2.5 rounded-glass-sm border border-border-glass',
        'bg-surface px-3 py-2 text-left shadow-glass-sm transition-colors',
        'duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
        'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
      )}
    >
      <span
        aria-hidden
        className="h-2.5 w-2.5 shrink-0 rounded-pill"
        style={{ backgroundColor: corDoSetor({ id: coluna.setorId, cor: coluna.cor }) }}
      />
      <span className="text-sm font-semibold text-text-primary">{coluna.nome}</span>
      <span className="text-xs text-text-muted">{rotuloQuantidade}</span>
    </button>
  );
}

function LinhaDePessoa({
  pessoa,
  nomeDoSetor,
  corDoAnel,
  aoAbrirPessoa,
  aoAbrirCargo,
}: {
  pessoa: PessoaNaMatriz;
  nomeDoSetor: string;
  corDoAnel: string;
  aoAbrirPessoa: (usuarioId: UUID) => void;
  aoAbrirCargo: (cargoId: UUID) => void;
}) {
  // Mesma composição de `descricao` que `CartaoDePessoa.tsx` usa no
  // `aria-label` -- cargo/setor/situação continuam anunciados no nome
  // acessível da pessoa, mesmo com o cargo ganhando aqui um SEGUNDO alvo
  // clicável próprio (a Grade não tem esse segundo alvo -- lá o cargo abre
  // pela placa da FAIXA, não pelo cartão da pessoa).
  const descricao = [pessoa.cargoNome ?? 'sem cargo', nomeDoSetor, pessoa.ativo ? null : 'desligada']
    .filter(Boolean)
    .join(', ');

  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => aoAbrirPessoa(pessoa.usuarioId)}
        aria-label={`${pessoa.nome} — ${descricao}`}
        className={cn(
          'flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-glass-sm border',
          'bg-surface px-2.5 py-1.5 text-left shadow-glass-sm transition-colors',
          'duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
          'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
          pessoa.ativo ? 'border-border-glass' : 'border-dashed border-border-glass-strong',
        )}
      >
        <span
          aria-hidden
          className={cn(
            'grid size-7 shrink-0 place-items-center rounded-pill bg-text-muted',
            'text-[10px] font-bold text-white',
            pessoa.ativo ? undefined : 'opacity-45',
          )}
          style={{ boxShadow: `0 0 0 1.5px var(--color-surface), 0 0 0 3.5px ${corDoAnel}` }}
        >
          {iniciais(pessoa.nome)}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-xs font-semibold text-text-primary">{pessoa.nome}</span>
          {!pessoa.ativo && <span className="block truncate text-[10px] font-medium text-negative">Desligada</span>}
        </span>
      </button>

      {pessoa.cargoId !== null && (
        <button
          type="button"
          onClick={() => aoAbrirCargo(pessoa.cargoId as UUID)}
          aria-label={`Cargo ${pessoa.cargoNome}`}
          // NÃO é `bg-accent-soft` + `text-accent-strong` (o par que a placa
          // de cargo da Grade usa): MEDIDO nesta tela, nesse par deu 3,96:1
          // no claro -- reprova o piso de 4,5:1 no tamanho de texto de uma
          // placa (`text-[11px]`, abaixo do limiar de "texto grande" do
          // WCAG). A Grade nunca tinha isso medido -- `grade-hierarquia.
          // spec.ts` só mede o headcount `text-text-muted` DENTRO da placa,
          // nunca o nome `text-accent-strong` da placa em si. Trocar de
          // fundo (`bg-surface` + borda, em vez de `bg-accent-soft`) resolve
          // sem tocar token nenhum -- o mesmo texto violeta sobre um fundo
          // mais claro passa a medir acima do piso (ver o teste de
          // contraste desta lista).
          className={cn(
            'inline-flex min-h-11 shrink-0 items-center rounded-glass-sm border border-border-glass',
            'bg-surface px-2.5 font-display text-[11px] font-semibold text-accent-strong transition-colors',
            'duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
            'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
          )}
        >
          {pessoa.cargoNome}
        </button>
      )}
    </div>
  );
}

export function ListaHierarquia({
  matriz,
  aoAbrirSetor,
  aoAbrirCargo,
  aoAbrirPessoa,
}: {
  matriz: MatrizDaHierarquia;
  aoAbrirSetor: (setorId: UUID) => void;
  aoAbrirCargo: (cargoId: UUID) => void;
  aoAbrirPessoa: (usuarioId: UUID) => void;
}) {
  return (
    <ul data-lista-hierarquia className="flex flex-col gap-5">
      {matriz.colunas.map((coluna) => {
        // Ordenado por grau: `matriz.faixas` já vem ascendente por nível
        // (`montarMatriz.ts`, `niveisUsados.sort`), com "sem cargo" por
        // último -- iterar nesta ordem e concatenar é o mesmo "ordenado por
        // grau dentro do grupo" que o spec B5 pede, sem reordenar nada aqui.
        const pessoasDoSetor = matriz.faixas.flatMap((faixa) => matriz.pessoasEm(coluna.setorId, faixa.nivel));
        const corDoAnel = corDoSetor({ id: coluna.setorId, cor: coluna.cor });

        return (
          <li key={coluna.setorId ?? 'sem-setor'} data-grupo-setor={coluna.setorId ?? 'sem-setor'}>
            <CabecalhoDoGrupo coluna={coluna} aoAbrirSetor={aoAbrirSetor} />
            {pessoasDoSetor.length === 0 ? (
              <p className="px-1 pt-2 text-xs text-text-muted">Ninguém aqui ainda.</p>
            ) : (
              <ul className="flex flex-col gap-1.5 pt-2" aria-label={`Pessoas de ${coluna.nome}`}>
                {pessoasDoSetor.map((pessoa) => (
                  <li key={pessoa.usuarioId}>
                    <LinhaDePessoa
                      pessoa={pessoa}
                      nomeDoSetor={coluna.nome}
                      corDoAnel={corDoAnel}
                      aoAbrirPessoa={aoAbrirPessoa}
                      aoAbrirCargo={aoAbrirCargo}
                    />
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}
