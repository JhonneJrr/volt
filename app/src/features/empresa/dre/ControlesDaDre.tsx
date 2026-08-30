import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { ChevronDown, Download } from 'lucide-react';
import { cn } from '../../../components/ui/utils';
import { baixarArquivo } from '../../consultor/exportar';
import { corDoSetor } from '../hierarquia/corDoSetor';
import type { Setor } from '../../../lib/services/hierarquia';
import type { UUID } from '../../../types';
import { csvDoDemonstrativo } from './csvDaDre';
import type { LinhaDoDemonstrativo } from './Demonstrativo';
import type { VisaoDaDre } from './visaoDaDre';

export interface ControlesDaDreProps {
  setores: Setor[];
  /** `null` = "Todos os setores". */
  setorId: UUID | null;
  aoMudarSetor: (setorId: UUID | null) => void;
  /** Task 6, Fase B — o alternador Demonstrativo/Matriz. */
  visao: VisaoDaDre;
  aoMudarVisao: (visao: VisaoDaDre) => void;
  /**
   * Task 7, Fase B — o que o botão "Exportar CSV" baixa: as MESMAS linhas do
   * Demonstrativo (já recortadas pelo setor/período ativos, Task 4) — o CSV
   * é sempre "o que está na tela", nunca uma consulta paralela.
   */
  linhasParaCsv: LinhaDoDemonstrativo[];
  /** Rótulo do período ativo, para o cabeçalho do CSV: "Agosto de 2026". */
  rotuloPeriodo: string;
  /** `AAAA-MM` do mês ativo, para o nome do arquivo: `dre-2026-08.csv`. */
  mesReferencia: string;
  /**
   * `true` durante carregando/erro/vazio (achado da revisão final da Fase
   * B) — sem isto, "Exportar CSV" ficava clicável nesses três estados e
   * baixava `dre-2026-08.csv` com Receita/Despesa/Resultado todos zerados
   * (`itens ?? []`) — um artefato financeiro plausível e FALSO, o mesmo
   * princípio que `EstadoVazioDaDre` já defende para a tela.
   */
  csvDesabilitado?: boolean;
}

const VISOES: ReadonlyArray<{ id: VisaoDaDre; rotulo: string }> = [
  { id: 'demonstrativo', rotulo: 'Demonstrativo' },
  { id: 'matriz', rotulo: 'Matriz por setor' },
];

/**
 * Ids do trio `id`/`aria-controls`/`role="tabpanel"`/`aria-labelledby` —
 * EXPORTADOS porque o painel de verdade (o `GlassCard` que hospeda o
 * Demonstrativo/Matriz) mora em `DrePage.tsx`, não aqui. Mesmo par de ids
 * de `HierarquiaPage.tsx` (`aba-X`/`painel-X`), com o prefixo `dre-` para
 * não colidir se as duas telas algum dia compartilharem página (não
 * compartilham hoje, mas `id` é global no documento).
 *
 * UM painel só, não um por aba: o conteúdo já alterna condicionalmente
 * (`DrePage` monta OU o Demonstrativo OU a Matriz, nunca os dois) — ao
 * contrário de `HierarquiaPage`, que tem três `<div id="painel-X">`
 * DIFERENTES (uma por aba), aqui as duas abas apontam pro MESMO
 * `aria-controls`, e é o `aria-labelledby` do painel que muda para
 * apontar pro tab ativo.
 */
export const ID_TAB_DEMONSTRATIVO = 'dre-tab-demonstrativo';
export const ID_TAB_MATRIZ = 'dre-tab-matriz';
export const ID_PAINEL_VISAO = 'dre-painel-visao';

const ID_DO_TAB: Record<VisaoDaDre, string> = {
  demonstrativo: ID_TAB_DEMONSTRATIVO,
  matriz: ID_TAB_MATRIZ,
};

/**
 * O alternador de visão (Task 6, Fase B) — `role="tablist"`/`role="tab"`,
 * porque as duas visões são conteúdo mutuamente exclusivo da MESMA seção
 * (não duas configurações independentes, que seria o par `aria-pressed` que
 * o alternador Grade/Lista da Hierarquia usa). Mesmo par `aria-selected`/
 * `aria-controls` de `BarraDeAbas` (`HierarquiaPage.tsx`) — e, achado da
 * revisão do fix round, o MESMO trio completo: `id` no `<button role="tab">`,
 * `aria-controls` apontando para o painel, e `role="tabpanel"` +
 * `aria-labelledby` no painel (`DrePage.tsx`, ver `ID_PAINEL_VISAO` acima).
 * Sem navegação por seta — clique/Enter/Espaço bastam para duas opções lado
 * a lado.
 *
 * `min-h-11` em cada `<button>` (não no contêiner) força o piso de 44px do
 * dedo mesmo com a altura visual de 34px do canvas — mesmo padrão do
 * alternador Grade/Lista da Hierarquia (`HierarquiaPage.tsx`): o contêiner
 * cresce para caber o botão maior, sem precisar de uma altura fixa própria.
 */
function AlternadorDeVisao({ visao, aoMudarVisao }: { visao: VisaoDaDre; aoMudarVisao: (v: VisaoDaDre) => void }) {
  return (
    <div
      role="tablist"
      aria-label="Visão da DRE"
      className="inline-flex items-center gap-0.5 rounded-control border border-border-glass bg-surface p-0.5"
    >
      {VISOES.map((v) => (
        <button
          key={v.id}
          type="button"
          role="tab"
          id={ID_DO_TAB[v.id]}
          aria-selected={visao === v.id}
          aria-controls={ID_PAINEL_VISAO}
          onClick={() => aoMudarVisao(v.id)}
          className={cn(
            'flex min-h-11 items-center rounded-[7px] px-3 text-xs font-semibold whitespace-nowrap',
            'transition-colors duration-[var(--duration-fast)] ease-glass',
            'outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
            visao === v.id ? 'bg-accent-soft text-accent-strong' : 'text-text-secondary hover:bg-surface-hover',
          )}
        >
          {v.rotulo}
        </button>
      ))}
    </div>
  );
}

interface OpcaoDeSetor {
  id: UUID | null;
  nome: string;
  cor: string;
}

/**
 * A faixa de controles da DRE (microprocesso `2.3`, Fase B) — nasceu na
 * Task 4 com só o filtro de setor; a Task 6 acrescenta o alternador de
 * visão (Demonstrativo/Matriz), que o canvas desenha na mesma faixa.
 *
 * O filtro é botão + listbox no padrão ARIA APG (`aria-activedescendant`,
 * roving via `<ul tabIndex={-1}>`) — a MESMA técnica de `IconeSelect`
 * (`components/ui/IconeSelect.tsx`), mas não é reaproveitado: `IconeSelect`
 * só oferece duas combinações de rótulo — (1) sem a prop `aria-label`: o
 * `<span>` de rótulo visível é desenhado (ex.: "Categoria"); (2) COM
 * `aria-label`: esse `<span>` some, e o nome acessível vira a string fixa
 * que quem chama passar. Nenhuma das duas é "sem rótulo visível, com nome
 * acessível que muda sozinho conforme a seleção" — que é o que o chip do
 * canvas pede aqui (só a bolinha de cor + o valor + o chevron, sem rótulo,
 * mas anunciando o setor escolhido para o leitor de tela). É essa
 * combinação ausente, não um rótulo fixo obrigatório, que faz este chip
 * implementar o próprio listbox em vez de reaproveitar `IconeSelect`.
 *
 * A escolha de SETOR não é lembrada em `localStorage` — é uma pergunta do
 * momento, nunca um estado que sobrevive à troca de mês ou de aba. A escolha
 * de VISÃO é o oposto: `useVisaoDaDre` (`visaoDaDre.ts`) já grava e lê a
 * chave lembrada; `ControlesDaDre` só recebe o valor e o `setter` prontos de
 * `DrePage`, sem saber de `localStorage`.
 */
export function ControlesDaDre({
  setores,
  setorId,
  aoMudarSetor,
  visao,
  aoMudarVisao,
  linhasParaCsv,
  rotuloPeriodo,
  mesReferencia,
  csvDesabilitado,
}: ControlesDaDreProps) {
  function aoExportarCsv() {
    if (csvDesabilitado) return;
    const csv = csvDoDemonstrativo(linhasParaCsv, rotuloPeriodo);
    baixarArquivo(`dre-${mesReferencia}.csv`, csv, 'text/csv;charset=utf-8');
  }

  const baseId = useId();
  const listaId = `${baseId}-lista`;
  const optId = (i: number) => `${baseId}-opt-${i}`;

  const opcoes: OpcaoDeSetor[] = [
    { id: null, nome: 'Todos os setores', cor: 'var(--color-accent)' },
    ...setores.map((s) => ({ id: s.id, nome: s.nome, cor: corDoSetor(s) })),
  ];
  const selecionadoIdx = Math.max(
    0,
    opcoes.findIndex((o) => o.id === setorId),
  );
  const selecionado = opcoes[selecionadoIdx]!;

  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(selecionadoIdx);
  const raizRef = useRef<HTMLDivElement>(null);
  const botaoRef = useRef<HTMLButtonElement>(null);
  const listaRef = useRef<HTMLUListElement>(null);

  // Ao abrir, foca a opção selecionada e leva o foco pra lista (mesmo padrão de `IconeSelect`).
  useEffect(() => {
    if (!aberto) return;
    setAtivo(selecionadoIdx);
    listaRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);

  // Fecha ao clicar fora.
  useEffect(() => {
    if (!aberto) return;
    function aoClicarFora(e: MouseEvent) {
      if (!raizRef.current?.contains(e.target as Node)) setAberto(false);
    }
    document.addEventListener('mousedown', aoClicarFora);
    return () => document.removeEventListener('mousedown', aoClicarFora);
  }, [aberto]);

  function escolher(i: number) {
    const opt = opcoes[i];
    if (!opt) return;
    aoMudarSetor(opt.id);
    setAberto(false);
    botaoRef.current?.focus();
  }

  function onKeyDownBotao(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setAberto(true);
    }
  }

  function onKeyDownLista(e: KeyboardEvent<HTMLUListElement>) {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setAtivo((i) => Math.min(i + 1, opcoes.length - 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setAtivo((i) => Math.max(i - 1, 0));
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        escolher(ativo);
        break;
      case 'Escape':
        e.preventDefault();
        setAberto(false);
        botaoRef.current?.focus();
        break;
      case 'Tab':
        setAberto(false);
        break;
      default:
        break;
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <AlternadorDeVisao visao={visao} aoMudarVisao={aoMudarVisao} />
      <div className="relative inline-flex" ref={raizRef}>
      <button
        ref={botaoRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={aberto}
        aria-controls={listaId}
        onClick={() => setAberto((v) => !v)}
        onKeyDown={onKeyDownBotao}
        className={cn(
          // `min-h-11` = o piso de 44px do dedo, que a altura visual de 34px
          // (o chip do canvas) não alcança sozinha -- mesmo conserto de
          // `CategoriasDoSetor.tsx` (`renderGatilho`): `min-height` e
          // `height` são propriedades DIFERENTES, a maior vence na caixa, e
          // `cn()` deste projeto não faz merge (é `join(' ')` puro), então
          // as duas classes convivem sem conflito.
          'flex h-[34px] min-h-11 items-center gap-2 rounded-control border border-border-glass bg-surface px-3',
          'text-xs font-semibold text-text-primary outline-none',
          'transition-[border-color,box-shadow,background-color] duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none',
          'focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/40',
        )}
      >
        <span aria-hidden className="h-3.5 w-1 shrink-0 rounded-full" style={{ background: selecionado.cor }} />
        <span className="max-w-[160px] truncate">{selecionado.nome}</span>
        <ChevronDown
          aria-hidden
          size={13}
          className={cn(
            'shrink-0 text-text-muted transition-transform duration-[var(--duration-fast)] motion-reduce:transition-none',
            aberto && 'rotate-180',
          )}
        />
      </button>

      {aberto ? (
        // padrão ARIA APG "listbox" com aria-activedescendant — ul/li com role é o correto aqui
        <ul
          ref={listaRef}
          id={listaId}
          // eslint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role
          role="listbox"
          tabIndex={-1}
          aria-label="Setor"
          aria-activedescendant={optId(ativo)}
          onKeyDown={onKeyDownLista}
          className={cn(
            'absolute top-full left-0 z-50 mt-1.5 max-h-64 min-w-full overflow-y-auto rounded-control border border-border-glass whitespace-nowrap',
            'bg-surface-strong p-1.5 shadow-glass-lg outline-none',
          )}
        >
          {opcoes.map((opt, i) => {
            const escolhido = opt.id === setorId;
            const focado = i === ativo;
            return (
              // oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- navegação por teclado é no <ul> pai (aria-activedescendant)
              <li
                key={opt.id ?? 'todos'}
                id={optId(i)}
                // eslint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role
                role="option"
                aria-selected={escolhido}
                onClick={() => escolher(i)}
                onMouseEnter={() => setAtivo(i)}
                className={cn(
                  'flex cursor-pointer items-center gap-2.5 rounded-glass-sm px-2.5 py-2 text-sm text-text-primary',
                  focado && 'bg-surface-hover',
                  escolhido && 'font-semibold text-accent-strong',
                )}
              >
                <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: opt.cor }} />
                {opt.nome}
              </li>
            );
          })}
        </ul>
      ) : null}
      </div>

      {/*
       * Task 7, Fase B — "Exportar CSV". A parte suja (Blob + `<a download>`)
       * mora no `onClick` (`aoExportarCsv`, definido acima); a parte pura
       * (o texto do CSV) é `csvDoDemonstrativo`, testada sozinha em `unit`.
       * `min-h-11`: mesmo piso de 44px dos outros dois controles desta faixa.
       */}
      <button
        type="button"
        onClick={aoExportarCsv}
        disabled={csvDesabilitado}
        aria-disabled={csvDesabilitado}
        className={cn(
          'flex h-[34px] min-h-11 items-center gap-1.5 rounded-control border border-border-glass bg-surface px-3',
          'text-xs font-semibold text-text-primary outline-none',
          'transition-[border-color,box-shadow,background-color] duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none',
          'hover:bg-surface-hover focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/40',
          'disabled:pointer-events-none disabled:opacity-50',
        )}
      >
        <Download aria-hidden size={13} />
        Exportar CSV
      </button>
    </div>
  );
}
