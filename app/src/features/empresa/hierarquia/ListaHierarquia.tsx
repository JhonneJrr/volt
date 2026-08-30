/**
 * A lista: mesma matriz da grade (`useMatrizDaHierarquia`), desenhada como
 * cartões por setor mais um painel lateral de cargos por grau — a segunda
 * visão do canvas aprovado (`Lista.dc.html`, 29/08).
 *
 * ── O QUE O REDESENHO MUDOU, E POR QUÊ ─────────────────────────────────────
 * O dono chamou a lista anterior de "horrível". O canvas conserta assim:
 *
 *  - **Cada setor virou um CARTÃO** com barra de cor, nome, contagem e o gasto
 *    do período — a mesma informação que o cabeçalho de coluna da grade dá,
 *    na gramática vertical.
 *  - **"+ Pessoa" é pequeno, no cabeçalho do cartão.** Era uma tira tracejada
 *    de largura inteira embaixo de cada grupo, que competia com as pessoas.
 *  - **As pessoas viraram pastilhas em DUAS COLUNAS**, com "Grau N" à direita.
 *    O grau era invisível na lista antiga (só a ordem o insinuava).
 *  - **Os cargos saíram do bloco seco do topo** ("Graus e cargos", uma linha
 *    de texto por grau) e viraram o painel lateral "Cargos por grau", com os
 *    MESMOS chips de 28px da grade — é por ele que se abre o painel de Cargo.
 *  - **"Cargo num grau novo"** fecha o painel lateral: o equivalente da faixa
 *    "+ Novo grau" da grade (`GatilhoDeGrauNovo`).
 *  - **O cartão "Categorias" entra ABAIXO do painel lateral, na mesma coluna**
 *    (29/08, fora do canvas — ver `CartaoDeCategorias`): é onde as categorias
 *    SEM setor voltaram a ser gerenciáveis depois que o corte das abas as
 *    deixou órfãs.
 *
 * ⚠️ **O canvas é de DESKTOP.** Abaixo de 640px a Lista continua sendo a única
 * visão (decisão da Tarefa 1, `useVisaoDaHierarquia` abaixo) e o layout
 * degrada por empilhamento: o painel lateral vira um bloco abaixo dos setores
 * (`lg:flex-row`) e as pastilhas caem para uma coluna (`sm:grid-cols-2`).
 * Nenhum breakpoint novo foi inventado — o celular ganha passada própria
 * depois.
 *
 * ── POR QUE NENHUM RECORTE NOVO MORA AQUI ───────────────────────────────────
 * `GradeHierarquia` e `ListaHierarquia` recebem a MESMA `matriz` de
 * `useMatrizDaHierarquia(espacoId)` — o recorte por quem olha
 * (`recortePorQuemOlha.ts`) já foi aplicado UMA vez, antes de chegar aqui.
 * Esta tela não filtra pessoa nem setor: só itera `matriz.colunas` e
 * `matriz.pessoasEm(setorId, nivel)`.
 *
 * ── A ARMADILHA QUE ESTE ARQUIVO EXISTE PARA NÃO REPETIR ───────────────────
 * O único jeito de "vazar" gente para o grupo errado sem tocar no recorte é um
 * bug de AGRUPAMENTO: chamar `matriz.pessoasEm(setorId, nivel)` com o
 * `setorId` errado mostraria TODO MUNDO dentro de TODO grupo — o mesmo efeito
 * prático de "mostrar gente a mais". `lista-hierarquia.spec.ts` prova essa
 * costura por mutação.
 */
import { useDndContext, useDraggable, useDroppable } from '@dnd-kit/core';
import { ChevronRight, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '../../../components/ui/utils';
import { formatBRLSemCentavos } from '../../../lib/format';
import { useCategorias } from '../../../lib/hooks';
import type { Escopo } from '../../../lib/permissoes';
import type { UUID } from '../../../types';
import { CategoriasDoSetor } from '../components/CategoriasDoSetor';
import { CriacaoInline } from '../components/CriacaoInline';
import type { CriacaoNaHierarquia } from './autoridadeDeCriacao';
import type { EstadoDeArrasto } from './CelulaDaGrade';
import { corDoSetor } from './corDoSetor';
import { podeArrastar, podeReceberNoSetor, ROTULO_RECUSA, type QuemOlha } from './destinosDoArrasto';
import { GatilhoDeGrauNovo, menorGrauAoAlcance } from './GatilhoDeGrauNovo';
import { ROLAGEM_DE_REGIAO } from './rolagemDeRegiao';
import type { ColunaDeSetor, FaixaDeGrau, MatrizDaHierarquia, PessoaNaMatriz } from './montarMatriz';

// ── A lista ──────────────────────────────────────────────────────────────

/** Foco visível, idêntico ao dos alvos que já existem na grade. */
const FOCO_VISIVEL = 'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2';

/**
 * Os dois vocabulários de gatilho do canvas — os MESMOS de `GradeHierarquia`,
 * repetidos aqui em vez de importados, de propósito. A distinção importa: o
 * que NÃO pode ser copiado é a REGRA (quem pode criar o quê), e ela não é —
 * chega pronta em `CriacaoNaHierarquia`, o mesmo objeto que a Grade recebe.
 * Isto é vocabulário visual. Exportar uma constante de estilo de
 * `GradeHierarquia.tsx` acionaria `react/only-export-components` lá.
 *
 * `DISCRETO` é o "+ Cargo" que convive com os chips de cargo; `ACENTO` é o dos
 * gatilhos que abrem um EIXO novo da matriz (setor, grau).
 */
const GATILHO_DISCRETO = cn(
  'rounded-[9px] border border-dashed border-border-glass-strong text-text-secondary',
  'transition-colors duration-[var(--duration-fast)] ease-glass',
  'hover:border-accent hover:bg-accent-soft hover:text-accent-strong',
  FOCO_VISIVEL,
);

const GATILHO_ACENTO = cn(
  'rounded-[11px] border-[1.5px] border-dashed border-accent/40 text-accent-strong',
  'transition-colors duration-[var(--duration-fast)] ease-glass',
  'hover:border-accent hover:bg-accent-soft',
  FOCO_VISIVEL,
);

/** O chip de cargo — 28px, igual em toda faixa, igual ao da grade. */
const CHIP_DE_CARGO = cn(
  'inline-flex h-7 max-w-full items-center gap-1.5 rounded-[8px] border border-border-glass-strong',
  'bg-surface px-2.5 text-[12px] font-semibold text-text-primary',
  'shadow-[0_1px_2px_rgb(20_18_31/0.05)] transition-colors',
  'duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
);

/** A moldura de 44px em volta de um chip de 28px — o piso do dedo. */
const ALVO_DO_CHIP = cn('inline-flex min-h-11 items-center rounded-[8px]', FOCO_VISIVEL);

/**
 * ── A MOLDURA DOS DOIS BLOCOS DA COLUNA LATERAL ────────────────────────────
 * Um lugar só, porque os dois blocos ("Cargos por grau" e "Categorias") são
 * lidos como um par: qualquer degrau de padding entre eles apareceria.
 *
 * ⚠️ **Estes números são um TETO, e existe teste que os prende.** Medido em
 * 29/08 numa janela de 1280×800 com as quatro regiões cheias: a coluna tinha
 * 518px, dos quais **356 eram moldura e 162 eram conteúdo** — 69% do espaço
 * vertical sem mostrar nada, e a lista de "Básicas da empresa" com 38px (dois
 * terços de uma linha). O dono viu a proposta de REMOVER elementos e recusou:
 * "gostei do design atual, mas concordo que ficou muito apertado, acho que só
 * precisamos polir o espaçamento geral". Então nada saiu daqui (a única
 * remoção aprovada foi a legenda repetida do gatilho de grau novo) — o que
 * mudou foi o espaço que se SOMAVA sem comunicar nada:
 *
 *   - `pt-3.5 pb-3` (14/12) -> `pt-3 pb-2.5` (12/10): -4px por bloco;
 *   - `gap-3` (12) -> `gap-2` (8) entre as partes de cada bloco: -8px por
 *     bloco, e o mesmo entre os dois blocos na coluna;
 *   - a rubrica com `leading-[1.25]` em vez da entrelinha do corpo (~1.5).
 *
 * O ritmo ENTRE AS LINHAS das listas não foi tocado — é ele que dá a leveza
 * que o dono aprovou. `altura-fixa-hierarquia.spec.ts` prende o resultado
 * ("a moldura da coluna lateral não voltou a inflar").
 */
const MOLDURA_DO_BLOCO_LATERAL = cn(
  'flex w-full flex-col gap-2 rounded-[14px] border border-border-glass',
  'bg-surface px-3.5 pt-3 pb-2.5 shadow-glass-sm',
);

/** A rubrica de cada bloco lateral. `leading-[1.25]` no lugar da entrelinha
 *  herdada do corpo (~1.5): 14px x 1.5 = 21px de linha para um texto de uma
 *  linha só é moldura disfarçada de tipografia, e ainda sobra folga para os
 *  descendentes de "Cargos por grau". */
const RUBRICA_DO_BLOCO = cn(
  'font-display text-[14px] leading-[1.25] font-semibold tracking-[-0.012em]',
  'text-text-primary',
);

/**
 * A escala de força do painel lateral (canvas `Lista.dc.html:236-292`): um
 * degrau menor que a da grade, porque a coluna é mais estreita. Mesma
 * gramática — numeral que encolhe, barra que afina e desbota —, e a mesma
 * regra: **nunca pelo número cru do grau**, sempre pelo rank denso, senão uma
 * empresa com graus 1 e 50 desenharia dois extremos e nada no meio.
 */
function escalaNaLista(faixa: FaixaDeGrau): { numeral: string; barra: string } {
  const fracao = faixa.totalDeFaixas <= 1 ? 0 : (faixa.posicao - 1) / (faixa.totalDeFaixas - 1);
  if (fracao < 0.2) {
    return { numeral: 'pt-[3px] text-[21px] text-text-primary', barra: 'w-[5px] opacity-100' };
  }
  if (fracao < 0.4) {
    return { numeral: 'pt-[5px] text-[18px] text-text-primary', barra: 'w-1 opacity-[72%]' };
  }
  if (fracao < 0.6) {
    return { numeral: 'pt-[6px] text-[17px] text-text-secondary', barra: 'w-1 opacity-[60%]' };
  }
  if (fracao < 0.8) {
    return { numeral: 'pt-[6px] text-[16px] text-text-secondary', barra: 'w-[3px] opacity-50' };
  }
  return { numeral: 'pt-[7px] text-[15px] text-text-secondary', barra: 'w-[3px] opacity-[32%]' };
}

/** Duplicado de propósito de `CartaoDePessoa.tsx` — a função é 4 linhas puras,
 *  e reusar o componente inteiro (um `<button>` com outra caixa e outro
 *  tamanho de avatar) obrigaria a parametrizá-lo para servir a duas
 *  gramáticas. A Grade segue intocada. */
function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/);
  const primeira = partes[0]?.[0] ?? '?';
  const ultima = partes.length > 1 ? (partes.at(-1)?.[0] ?? '') : '';
  return (primeira + ultima).toUpperCase();
}

/**
 * Uma pessoa dentro do cartão do setor — a pastilha de duas colunas.
 *
 * ── A ALÇA (Tarefa 6 do plano A3b) ──────────────────────────────────────────
 * A raiz virou `<div>` (era `<button>`): um `<button>` dentro de outro
 * `<button>` é HTML inválido, e o `jsx-a11y` reclama -- mesmo conserto que
 * `CartaoDePessoa.tsx` já aplicou na Grade (Task 2). A alça é o primeiro
 * filho (`useDraggable`, `@dnd-kit/core`); o botão que já existia (abre o
 * painel de Pessoa) vira o irmão que ocupa o espaço restante, com o MESMO
 * conteúdo interno de antes -- nada dentro dele mudou de posição.
 *
 * Este componente NÃO recalcula autoridade nem decide o gesto: `podeMover`/
 * `motivoDeNaoMover` vêm de `podeArrastar` (`destinosDoArrasto.ts`, a MESMA
 * função que a Grade usa), e `mostrarAlca` vem de `ListaHierarquia` (Ruling 6
 * do controlador -- ponteiro grosso nunca mostra alça).
 */
function PastilhaDePessoa({
  pessoa,
  nivel,
  nomeDoSetor,
  corDoAnel,
  aoAbrirPessoa,
  podeMover,
  motivoDeNaoMover,
  mostrarAlca,
}: {
  pessoa: PessoaNaMatriz;
  /** O grau da faixa em que ela está; `null` = "Sem cargo definido". */
  nivel: number | null;
  nomeDoSetor: string;
  corDoAnel: string;
  aoAbrirPessoa: (usuarioId: UUID) => void;
  /** Vem de `podeArrastar` -- `false` fora de um contexto de arrasto (`quem`
   *  ausente, primeiro uso). */
  podeMover: boolean;
  /** `ROTULO_RECUSA[motivo]` quando `podeMover` é falso; `null` quando pode. */
  motivoDeNaoMover: string | null;
  /** Ruling 6 do controlador (ver `ArrastarNaHierarquia.tsx`): `false` em
   *  ponteiro grosso (toque) OU fora de um contexto de arrasto -- a alça NÃO
   *  é renderizada, não só escondida por CSS. */
  mostrarAlca: boolean;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: pessoa.usuarioId,
    disabled: !podeMover,
    data: { pessoa },
  });

  // Mesma composição de `descricao` que `CartaoDePessoa.tsx` usa no
  // `aria-label` — cargo/setor/situação continuam anunciados no nome acessível.
  // O grau entra junto: ele é VISÍVEL na pastilha (o crachá à direita), e um
  // dado visível fora do nome acessível é dado que só quem enxerga recebe.
  const descricao = [
    pessoa.cargoNome ?? 'sem cargo',
    nivel === null ? null : `grau ${nivel}`,
    nomeDoSetor,
    pessoa.ativo ? null : 'desligada',
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <div
      data-cartao={pessoa.usuarioId}
      data-arrastando={isDragging ? 'sim' : 'nao'}
      className={cn(
        'flex min-h-12 w-full items-center gap-1 rounded-[10px] border',
        'bg-surface-hover transition-colors duration-[var(--duration-fast)] ease-glass',
        // O canvas (artboard NaLista) especifica a origem apagada em
        // `opacity .34` durante o arrasto -- literal, não arredondado para o
        // `opacity-35` que a Grade usa (o canvas é o contrato visual).
        isDragging ? 'opacity-[.34]' : undefined,
        pessoa.ativo ? 'border-border-glass' : 'border-dashed border-border-glass-strong',
      )}
    >
      {/* A ALÇA. 44px de alvo tocável, mesmas dimensões de `CartaoDePessoa.tsx`
          na Grade -- um alvo de arrasto não muda de tamanho por visão. */}
      {mostrarAlca && (
        <span
          ref={setNodeRef}
          {...(podeMover ? listeners : {})}
          {...attributes}
          data-alca={pessoa.usuarioId}
          role="button"
          aria-disabled={!podeMover}
          aria-label={podeMover ? `Mover ${pessoa.nome}` : `${pessoa.nome}: ${motivoDeNaoMover}`}
          className={cn(
            'grid h-11 w-6 shrink-0 place-items-center touch-none',
            FOCO_VISIVEL,
            podeMover ? 'cursor-grab' : 'cursor-default',
          )}
        >
          <span aria-hidden className={cn('grid grid-cols-2 gap-[2px]', podeMover ? 'opacity-40' : 'opacity-15')}>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <span key={i} className="size-[2px] rounded-full bg-text-primary" />
            ))}
          </span>
        </span>
      )}
      <button
        type="button"
        onClick={() => aoAbrirPessoa(pessoa.usuarioId)}
        aria-label={`${pessoa.nome} — ${descricao}`}
        className={cn(
          'flex min-h-12 min-w-0 flex-1 items-center gap-[9px] rounded-[10px]',
          'px-[11px] py-2 text-left transition-colors',
          'duration-[var(--duration-fast)] ease-glass hover:bg-surface',
          FOCO_VISIVEL,
        )}
      >
        <span
          aria-hidden
          className={cn(
            'grid size-[30px] shrink-0 place-items-center rounded-pill bg-text-muted',
            'text-[11px] font-bold text-white',
            // `opacity` aqui é legítima: o avatar é decorativo de ponta a ponta
            // (`aria-hidden`), e as iniciais dentro dele são um eco do nome que
            // está ao lado em contraste cheio.
            pessoa.ativo ? undefined : 'opacity-45',
          )}
          style={{ boxShadow: `0 0 0 1.5px var(--color-surface), 0 0 0 3.5px ${corDoAnel}` }}
        >
          {iniciais(pessoa.nome)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold text-text-primary">{pessoa.nome}</span>
          <span
            className={cn(
              'block truncate text-[11px]',
              pessoa.ativo ? 'text-text-muted' : 'font-medium text-negative',
            )}
          >
            {pessoa.ativo ? (pessoa.cargoNome ?? 'Sem cargo') : 'Desligada'}
          </span>
        </span>
        {/* O crachá de grau (canvas `:77`): o dado que a lista antiga escondia
            — a ordem por grau existia, mas nada na tela dizia qual era. */}
        <span
          aria-hidden
          className={cn(
            'shrink-0 rounded-[7px] bg-surface-sunken px-2 py-1',
            'font-numero text-[10.5px] font-semibold text-text-secondary',
          )}
        >
          {nivel === null ? 'Sem grau' : `Grau ${nivel}`}
        </span>
      </button>
    </div>
  );
}

/**
 * O `<section>` de um cartão de setor QUANDO recebe um arrasto -- Tarefa 6.
 * Vive fora de `CartaoDeSetor` porque `useDroppable` é um hook e precisa de
 * UM componente por cartão (mesmo motivo de `CelulaDaGrade` na Grade). O
 * `data.tipo: 'setor'` é o discriminador que `ArrastarNaHierarquia.aoSoltar`/
 * `aoPassarSobre` usam para saber que este NÃO é um `AlvoDeCelula` da Grade
 * (a Lista não tem faixa nenhuma).
 *
 * Renderiza o `<section>` RAIZ do cartão (não um `<div>` por dentro dele): os
 * testes de contraste (`lista-hierarquia.spec.ts`) miram
 * `[data-grupo-setor] > div > button`, um nível só entre a seção e o
 * cabeçalho -- uma `<div>` extra para os estilos de estado quebraria essa
 * cadeia. As classes de estado entram na MESMA `className` do `<section>`,
 * igual ao que o brief da Tarefa 6 já desenhava.
 */
function CartaoDeSetorQueRecebe({
  setorId,
  nomeDoSetor,
  quem,
  arrastando,
  semSetor,
  children,
}: {
  setorId: UUID | null;
  nomeDoSetor: string;
  /** `undefined` fora de um contexto de arrasto (primeiro uso) -- ver o
   *  docblock da prop homônima em `ListaHierarquia`. */
  quem: QuemOlha | undefined;
  arrastando: boolean;
  semSetor: boolean;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `setor::${setorId ?? '@sem-setor'}`,
    data: { tipo: 'setor' as const, setorId, nomeDoSetor },
  });
  // Na Lista o eixo é só o setor: a régua é `podeOutorgar` com cargo nulo,
  // exatamente o que `celulaAceita` já faz para a faixa "sem cargo" -- aqui
  // simplificada porque não há faixa nenhuma para consultar. `podeReceberNoSetor`
  // (`destinosDoArrasto.ts`) é a MESMA régua que `aoSoltarNaLista` e
  // `aoPassarSobre` aplicam no destino, em `ArrastarNaHierarquia.tsx` -- um
  // lugar decide, os outros desenham.
  const aceita = quem !== undefined && podeReceberNoSetor(setorId, quem);
  const estado: EstadoDeArrasto = !arrastando
    ? 'parado'
    : !aceita
      ? (isOver ? 'recusado' : 'apagado')
      : (isOver ? 'sobre' : 'aceso');

  return (
    <section
      ref={setNodeRef}
      data-grupo-setor={setorId ?? 'sem-setor'}
      data-setor-alvo={setorId}
      data-estado-arrasto={estado}
      aria-label={nomeDoSetor}
      className={cn(
        'rounded-[14px] border',
        semSetor
          ? 'border-dashed border-border-glass-strong bg-surface'
          : 'border-border-glass bg-surface shadow-glass-sm',
        // Mesma gramática visual dos 4 estados de `CelulaDaGrade.tsx`: o que
        // ACENDE é o que se pode fazer, o que não se pode apenas APAGA. O
        // canvas (artboard NaLista) desenha o destino aceso com `outline`
        // sólido -- o mesmo tratamento do estado 'sobre' abaixo.
        estado === 'aceso' && 'outline outline-[1.5px] outline-dashed outline-accent/45 -outline-offset-1',
        estado === 'sobre' && 'outline outline-2 outline-accent -outline-offset-1 ring-[6px] ring-accent/10',
        estado === 'apagado' && 'opacity-45',
        estado === 'recusado' && 'outline outline-2 outline-negative/55 -outline-offset-1',
      )}
    >
      {children}
    </section>
  );
}

/** O cartão de um setor: cabeçalho com barra/nome/contagem/gasto/"+ Pessoa" e
 *  as pastilhas de gente em duas colunas. */
function CartaoDeSetor({
  coluna,
  pessoas,
  gasto,
  mesRotulo,
  criacao,
  quem,
  arrastando,
  ponteiroFino,
  aoAbrirSetor,
  aoAbrirPessoa,
}: {
  coluna: ColunaDeSetor;
  pessoas: { pessoa: PessoaNaMatriz; nivel: number | null }[];
  /** `null` enquanto a query do período está em voo — omitir, nunca afirmar
   *  "R$ 0,00" que pode não ser verdade. */
  gasto: number | null;
  mesRotulo: string | null;
  criacao: CriacaoNaHierarquia;
  /** `undefined` fora de um contexto de arrasto -- ver o docblock da prop
   *  homônima em `ListaHierarquia`. */
  quem: QuemOlha | undefined;
  arrastando: boolean;
  ponteiroFino: boolean;
  aoAbrirSetor: (setorId: UUID) => void;
  aoAbrirPessoa: (usuarioId: UUID) => void;
}) {
  const rotuloQuantidade = coluna.quantidade === 1 ? '1 pessoa' : `${coluna.quantidade} pessoas`;
  const semSetor = coluna.setorId === null;

  return (
    <CartaoDeSetorQueRecebe
      setorId={coluna.setorId}
      nomeDoSetor={coluna.nome}
      quem={quem}
      arrastando={arrastando}
      semSetor={semSetor}
    >
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3.5 py-[11px]">
        {semSetor ? (
          // "Sem setor" não é uma entidade — não tem painel para abrir.
          <span className="flex min-h-11 items-center gap-2.5">
            <span className="font-display text-[15px] font-semibold tracking-[-0.012em] text-text-secondary">
              {coluna.nome}
            </span>
            <span className="text-[11.5px] text-text-muted">{rotuloQuantidade}</span>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => aoAbrirSetor(coluna.setorId as UUID)}
            aria-label={`Setor ${coluna.nome}, ${rotuloQuantidade}`}
            className={cn(
              '-mx-1.5 flex min-h-11 min-w-0 items-center gap-2.5 rounded-[10px] px-1.5 text-left',
              'transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
              FOCO_VISIVEL,
            )}
          >
            <span
              aria-hidden
              className="h-[26px] w-1 shrink-0 rounded-[2px]"
              style={{ backgroundColor: corDoSetor({ id: coluna.setorId, cor: coluna.cor }) }}
            />
            <span className="truncate font-display text-[15px] font-semibold tracking-[-0.012em] text-text-primary">
              {coluna.nome}
            </span>
            <span className="shrink-0 text-[11.5px] text-text-muted">{rotuloQuantidade}</span>
          </button>
        )}

        <span className="flex-1" />

        {gasto !== null && (
          <span className="font-numero text-[12.5px] font-semibold text-text-secondary">
            {formatBRLSemCentavos(gasto)}
            {mesRotulo !== null && (
              <span className="ml-1 font-sans text-[10.5px] font-normal text-text-muted">em {mesRotulo}</span>
            )}
          </span>
        )}

        {/* "+ Pessoa" pequeno, NO CABEÇALHO (canvas `:65`) — era uma tira de
            largura inteira embaixo do grupo. O setor da posição vai
            preenchido; o cargo, não: a posição na lista determina o setor e
            nada mais, e chutar um cargo seria inventar dado que o clique não
            disse. A trava é a mesma da grade — `podeCriarPessoa` espelha a
            guarda da Edge Function `criar-funcionario`.

            O chip mede 32px no canvas; o `<button>` em volta leva o piso de
            44px do dedo, como as placas de cargo já fazem. */}
        {criacao.podeCriarPessoa && (
          <button
            type="button"
            onClick={() => criacao.aoCriarPessoa(coluna.setorId, null)}
            data-criacao="pessoa"
            // WCAG 2.5.3: "Pessoa" é PREFIXO do nome acessível.
            aria-label={`Pessoa nova em ${coluna.nome}`}
            className={cn('inline-flex min-h-11 shrink-0 items-center rounded-[9px]', FOCO_VISIVEL)}
          >
            <span
              className={cn(
                'inline-flex h-8 items-center gap-1.5 px-[11px] text-[11.5px] font-semibold',
                GATILHO_DISCRETO,
              )}
            >
              <Plus size={10} className="shrink-0" aria-hidden />
              Pessoa
            </span>
          </button>
        )}
      </div>

      {pessoas.length === 0 ? (
        <p className="px-3.5 pb-3 text-[11.5px] text-text-muted">Ninguém aqui ainda.</p>
      ) : (
        <ul
          aria-label={`Pessoas de ${coluna.nome}`}
          className="grid grid-cols-1 gap-2 px-3 pb-3 sm:grid-cols-2"
        >
          {pessoas.map(({ pessoa, nivel }) => {
            // Calculado uma vez por pessoa, não a cada leitura -- `podeMover`
            // e `motivoDeNaoMover` vêm do MESMO veredito.
            const veredito = quem !== undefined ? podeArrastar(pessoa, quem) : null;
            return (
              <li key={pessoa.usuarioId}>
                <PastilhaDePessoa
                  pessoa={pessoa}
                  nivel={nivel}
                  nomeDoSetor={coluna.nome}
                  corDoAnel={corDoSetor({ id: coluna.setorId, cor: coluna.cor })}
                  aoAbrirPessoa={aoAbrirPessoa}
                  podeMover={veredito?.pode ?? false}
                  motivoDeNaoMover={veredito && !veredito.pode ? ROTULO_RECUSA[veredito.motivo!] : null}
                  mostrarAlca={quem !== undefined && ponteiroFino}
                />
              </li>
            );
          })}
        </ul>
      )}
    </CartaoDeSetorQueRecebe>
  );
}

/**
 * O painel lateral "Cargos por grau" (canvas `Lista.dc.html:230-299`).
 *
 * ── POR QUE OS CARGOS SAÍRAM DA PASTILHA DA PESSOA ─────────────────────────
 * A lista antiga punha o nome do cargo num SEGUNDO `<button>` ao lado de cada
 * pessoa — o mesmo cargo virava três botões idênticos num setor com três
 * analistas, e a pastilha ficava com dois alvos disputando o mesmo clique. Aqui
 * o cargo aparece UMA vez por grau, no lugar que também mostra a força dele, e
 * é por esse chip que se abre o painel de Cargo. O cargo da pessoa continua
 * escrito na pastilha (texto, não botão) e no nome acessível dela.
 *
 * Este bloco é a tradução em lista da coluna de cabeçalhos de faixa da grade:
 * uma linha por grau, com os chips daquele grau e o "+ Cargo" dali — o grau
 * vem da POSIÇÃO, que é o ponto do spec A3.
 */
function PainelDeCargosPorGrau({
  matriz,
  criacao,
  aoAbrirCargo,
  alturaFixa = false,
}: {
  matriz: MatrizDaHierarquia;
  criacao: CriacaoNaHierarquia;
  aoAbrirCargo: (cargoId: UUID) => void;
  /** Ver o docblock da prop homônima em `ListaHierarquia` — aqui ela só
   *  acrescenta os dois elos da corrente de `min-h-0` (o `<aside>` e a `<ul>`),
   *  sem mexer no teto de 182px. */
  alturaFixa?: boolean;
}) {
  // `flatMap` com objeto novo, e não `filter`: é o que estreita `nivel` de
  // `number | null` para `number` sem `as` — o estreitamento de propriedade se
  // perde na fronteira da closure do `aoCriar`.
  const graus = matriz.faixas.flatMap((faixa) =>
    faixa.nivel === null ? [] : [{ nivel: faixa.nivel, faixa }],
  );
  const ofereceGrauNovo = menorGrauAoAlcance(criacao) !== null;

  // Sem nenhum grau, o painel não existe. Não é só "seria uma caixa vazia": a
  // empresa sem grau nenhum cai na FAIXA DE PRIMEIRO USO, que `HierarquiaPage`
  // monta logo acima desta lista e que já tem o formulário de primeiro cargo
  // com o `<select>` de grau. Oferecer "Cargo num grau novo" aqui seria a
  // MESMA ação duas vezes na mesma tela.
  if (graus.length === 0) return null;

  return (
    <aside
      data-graus-hierarquia
      aria-label="Cargos por grau"
      className={cn(MOLDURA_DO_BLOCO_LATERAL, alturaFixa && 'lg:min-h-0')}
    >
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h3 className={RUBRICA_DO_BLOCO}>Cargos por grau</h3>
        <span className="text-[11px] text-text-muted">1 é o mais forte</span>
      </div>

      {/* ── ROLAGEM PRÓPRIA (pedido do dono, 29/08) ────────────────────────
          "Cargos por grau e categorias devem ter suas rolagens separadas."
          Sem o teto, um grau novo empurra o cartão de categorias para baixo
          indefinidamente; com ele, crescer aqui não desloca mais nada.

          A CONTA do teto (não é número mágico): cada `<li>` mede `py-2`
          (8+8) mais o alvo do chip, que é `min-h-11` = 44px -> 60px por
          linha, e as linhas a partir da segunda ganham `border-t` de 1px.
          Três graus visíveis antes de rolar: 3x60 + 2 = **182px**. Três é o
          ponto em que a coluna ainda cabe numa tela de notebook junto com as
          outras duas regiões (ver o relatório da tarefa).

          `scroll-py-2` é o respiro do FOCO: com rolagem local, o alvo que
          recebe `Tab` é trazido para dentro da caixa, e sem scroll-padding
          ele encosta na borda recortada. Container em vez de item a item —
          mesmo objetivo do `scroll-mb-32` de `CamposDeCargo`, um lugar só.
          `overscroll-contain` evita que o fim desta lista continue rolando a
          PÁGINA. Nada de `scroll-behavior: smooth` (o projeto não usa em
          lugar nenhum), então não há o que reduzir sob
          `prefers-reduced-motion`.

          ⚠️ Tudo em `lg:`: abaixo de 1024px o container é `flex-col` (a
          coluna vira um bloco empilhado), e três caixas de altura limitada
          dentro da rolagem da página é um acordeão de rolagens aninhadas —
          pior que teto nenhum. */}
      <ul
        className={cn(
          'flex flex-col lg:max-h-[182px] lg:scroll-py-2',
          ROLAGEM_DE_REGIAO,
          // Último elo da corrente: sem isto o teto de 182px é um PISO
          // também (item flex não encolhe abaixo do conteúdo), e a lateral
          // estouraria a altura fixa numa janela baixa.
          alturaFixa && 'lg:min-h-0',
        )}
      >
        {graus.map(({ nivel, faixa }, indice) => {
          const escala = escalaNaLista(faixa);
          return (
            <li
              key={nivel}
              className={cn(
                'flex items-start gap-2.5 py-2',
                indice > 0 && 'border-t border-border-glass',
              )}
            >
              <span
                aria-hidden
                className={cn('min-h-8 shrink-0 self-stretch rounded-[3px] bg-accent', escala.barra)}
              />
              <span
                aria-hidden
                className={cn(
                  'w-[22px] shrink-0 text-right font-numero leading-none font-bold',
                  escala.numeral,
                )}
              >
                {nivel}
              </span>
              <span className="sr-only">Grau {nivel}</span>
              {/* ⚠️ Os chips ficam num container `min-w-0 flex-1` e o gatilho
                  "+ Cargo" vem DEPOIS dele, colado na borda DIREITA da linha.
                  Não é estética: é o que torna a posição do gatilho
                  DETERMINÍSTICA, e a âncora do popover depende disso. Inline
                  logo após os chips (como o canvas desenha), o gatilho fica
                  numa coluna que varia com quantos cargos o grau tem — e a
                  âncora certa varia junto: à esquerda o popover de 288px
                  estoura a borda direita num telefone de 375px quando há dois
                  chips antes; à direita, estoura a esquerda quando não há
                  nenhum. Medido nos dois sentidos em `estados-hierarquia.
                  spec.ts` ("em 375px, o painel de Novo cargo da lista nao sai
                  da tela"). Colado na direita, `x: 'direita'` é sempre a
                  âncora certa. */}
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1">
                {faixa.cargos.map((cargo) => (
                  <button
                    key={cargo.id}
                    type="button"
                    onClick={() => aoAbrirCargo(cargo.id)}
                    aria-label={`Cargo ${cargo.nome}, Grau ${nivel}, ${
                      (faixa.quantidadePorCargo.get(cargo.id) ?? 0) === 1
                        ? '1 pessoa'
                        : `${faixa.quantidadePorCargo.get(cargo.id) ?? 0} pessoas`
                    }`}
                    className={ALVO_DO_CHIP}
                  >
                    <span className={CHIP_DE_CARGO}>
                      <span className="truncate">{cargo.nome}</span>
                      <span className="font-numero text-[10px] font-semibold text-text-muted">
                        {faixa.quantidadePorCargo.get(cargo.id) ?? 0}
                      </span>
                    </span>
                  </button>
                ))}
              </div>

              {criacao.podeCriarCargoNoGrau(nivel) && (
                <button
                  type="button"
                  onClick={() =>
                    criacao.aoCriarCargo({ nivel, de: `da linha do grau ${nivel}` })
                  }
                  data-criacao="cargo"
                  // WCAG 2.5.3: "Cargo" é PREFIXO do nome acessível.
                  aria-label={`Cargo novo neste grau, Grau ${nivel}`}
                  className={ALVO_DO_CHIP}
                >
                  <span
                    className={cn(
                      'inline-flex h-7 items-center gap-1.5 rounded-[8px] px-2.5',
                      'text-[11.5px] font-semibold',
                      GATILHO_DISCRETO,
                    )}
                  >
                    <Plus size={10} className="shrink-0" aria-hidden />
                    Cargo
                  </span>
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {/* "Cargo num grau novo" (canvas `:294-298`) — o equivalente da faixa
          "+ Novo grau" da grade. Some inteiro para quem não alcança grau
          nenhum: é `GatilhoDeGrauNovo` que decide, com o MESMO
          `podeCriarCargoNoGrau`.

          ⚠️ A legenda "o grau você escolhe ao criar — 4, 6, 7…" ficava aqui,
          embaixo do gatilho, e SAIU na passada de espaçamento (29/08, única
          remoção que o dono aprovou): ela repetia, em 10,5px, o que o próprio
          rótulo do botão já diz, e custava 18px de moldura (a linha mais o
          `gap-1` do invólucro) numa coluna onde o conteúdo tinha 162px de 518.
          O invólucro `<div>` saiu junto — com um filho só ele não fazia nada.
          A escolha do grau continua explicada onde ela acontece: no `<select>`
          do próprio painel de criação. */}
      {ofereceGrauNovo && (
        <GatilhoDeGrauNovo
          matriz={matriz}
          criacao={criacao}
          renderGatilho={(abrir) => (
            <button
              type="button"
              onClick={abrir}
              data-criacao="grau"
              className={cn(
                'flex min-h-11 w-full items-center justify-center gap-1.5',
                'font-display text-[12.5px] font-semibold',
                GATILHO_ACENTO,
              )}
            >
              <Plus size={12} className="shrink-0" aria-hidden />
              Cargo num grau novo
            </button>
          )}
        />
      )}
    </aside>
  );
}

/**
 * O cartão "Categorias", logo abaixo do painel "Cargos por grau" — a casa que
 * as categorias SEM setor perderam quando o redesign de 29/08 aposentou as
 * abas.
 *
 * ── O BURACO QUE ISTO FECHA ────────────────────────────────────────────────
 * O bloco "Básicas da empresa" (`CategoriasDoSetor` com `setorId={null}`) só
 * era montado dentro do ramo `visao === 'abas'` de `HierarquiaPage`, que o
 * alternador não oferece mais. Nenhum DADO se perdeu — `listarCategorias`
 * (`lib/services/categorias.ts`) nunca filtrou por setor, então as categorias
 * sem setor seguiram aparecendo em Lançamentos/DRE/Orçamento/Análises. O que
 * sumiu foi a TELA de gerenciá-las: criar, renomear, apagar.
 *
 * ── UM LUGAR SÓ GERENCIA CADA COISA (decisão do dono, vendo o desenho) ─────
 * Este cartão **gerencia** as categorias SEM setor e apenas **atalha** as de
 * setor: cada linha de "Por setor" mostra a contagem e abre o Painel daquele
 * setor, onde `CategoriasDoSetor` (com o setor real) já as gerencia desde a
 * Tarefa 3 do plano A2. Duas telas editando o mesmo dado divergem.
 *
 * ── A TRAVA É A DO COMPONENTE REUSADO, NÃO UMA CÓPIA ───────────────────────
 * `CategoriasDoSetor` é montado por INTEIRO, com `setorId={null}` — o mesmo
 * uso que `HierarquiaPage.tsx:1025` fazia no ramo `abas`. Quem decide se o
 * gatilho de criar existe continua sendo o `podeEscrever` de lá
 * (`ehBasica ? souDono : …`), espelho das policies `categorias_insert/update/
 * delete` da 0040 Bloco C: **categoria sem setor é DONO-SÓ, sem exceção
 * nenhuma** (nem `gerir_pessoas`, nem escopo `tudo`). Não há um segundo
 * predicado aqui — só o repasse de `souDono`, e é isso que impede as duas
 * regras de divergirem.
 *
 * ── DE ONDE VEIO O VISUAL (o canvas NÃO desenha esta UI) ───────────────────
 * O dono foi avisado e aceitou. Nada de linguagem nova: a moldura, o título e
 * a legenda são os do `PainelDeCargosPorGrau` logo acima (mesma borda,
 * `rounded-[14px]`, mesma tipografia de `h3`); a linha de setor reusa o
 * cabeçalho do `CartaoDeSetor` (barra de cor de 4px, nome truncado, alvo de
 * 44px com `hover:bg-surface-hover`); o crachá de contagem é o mesmo crachá
 * de "Grau N" da `PastilhaDePessoa`.
 *
 * ── TRÊS REGIÕES, TRÊS ROLAGENS (pedido do dono, 29/08) ────────────────────
 * "Cargos por grau e categorias devem ter suas rolagens separadas; básicas da
 * empresa devem ter sua rolagem, assim como por setor deve ter a sua." Sem
 * teto, crescer uma região empurra as outras para baixo indefinidamente —
 * quem tem 20 setores perde os cargos de vista. Com teto, cada uma rola no
 * próprio espaço e as outras **não saem do lugar**.
 *
 * As três caixas são a `<ul>` dos graus (`PainelDeCargosPorGrau`), a `<ul>`
 * das básicas (dentro de `CategoriasDoSetor`, via `listaComRolagemPropria`) e
 * a `<ul>` de "Por setor" logo abaixo. Cada teto tem a conta escrita ao lado.
 * Nada disso toca o modelo de rolagem da página: quem rola continua sendo a
 * `window`.
 */
function CartaoDeCategorias({
  espacoId,
  matriz,
  souDono,
  meuSetorId,
  meuEscopo,
  aoAbrirSetor,
  alturaFixa = false,
}: {
  espacoId: UUID;
  matriz: MatrizDaHierarquia;
  souDono: boolean;
  meuSetorId: UUID | null;
  meuEscopo: Escopo | null;
  aoAbrirSetor: (setorId: UUID) => void;
  /** Ver o docblock da prop homônima em `ListaHierarquia`. Aqui ela desce por
   *  três elos: a `<section>`, o bloco "Por setor" e — via
   *  `alturaFlexivel` — a `<ul>` das básicas, que vive dentro de
   *  `CategoriasDoSetor`. */
  alturaFixa?: boolean;
}) {
  // A MESMA query que `CategoriasDoSetor` consome (react-query dedupe, uma
  // requisição só) — usada aqui apenas para CONTAR por setor. A lista de
  // setores vem da `matriz`, já recortada por quem olha: contar a partir de
  // `categorias` e desenhar a partir da matriz é o que impede este cartão de
  // revelar um setor que o recorte escondeu.
  const categorias = useCategorias();
  const quantidadePorSetor = new Map<UUID, number>();
  for (const categoria of categorias.data ?? []) {
    if (categoria.setor_id === null) continue;
    quantidadePorSetor.set(categoria.setor_id, (quantidadePorSetor.get(categoria.setor_id) ?? 0) + 1);
  }

  const setores = matriz.colunas.flatMap((coluna) =>
    coluna.setorId === null ? [] : [{ setorId: coluna.setorId, nome: coluna.nome, cor: coluna.cor }],
  );

  return (
    <section
      data-categorias-hierarquia
      aria-labelledby="categorias-hierarquia-titulo"
      className={cn(MOLDURA_DO_BLOCO_LATERAL, alturaFixa && 'lg:min-h-0')}
    >
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h3 id="categorias-hierarquia-titulo" className={RUBRICA_DO_BLOCO}>
          Categorias
        </h3>
        <span className="text-[11px] text-text-muted">as do setor ficam no painel dele</span>
      </div>

      {/* Reaproveitado por INTEIRO, com o MESMO `setorId={null}` do ramo
          `abas` — leitura, criação com ícone/cor e edição/exclusão vêm de lá,
          e a trava dono-só junto. */}
      <CategoriasDoSetor
        espacoId={espacoId}
        setorId={null}
        nomeSetor={null}
        souDono={souDono}
        meuSetorId={meuSetorId}
        meuEscopo={meuEscopo}
        // A segunda das três regiões com rolagem própria (pedido do dono,
        // 29/08). Opt-in: o painel de Setor não liga isso e continua igual.
        listaComRolagemPropria
        // A corrente de `min-h-0` atravessando o `GlassCard` deste bloco —
        // ver o docblock da prop lá.
        alturaFlexivel={alturaFixa}
        // Cartão dentro de cartão: o `p-4` dele somava com o `px-3.5 pt-3`
        // deste. Ver `molduraCompacta` e `MOLDURA_DO_BLOCO_LATERAL`. Ligado
        // SEMPRE (não só sob altura fixa) — o aninhamento existe nas duas
        // situações, e o painel de Setor não passa esta prop.
        molduraCompacta
      />

      {setores.length > 0 && (
        <div className={cn('flex flex-col gap-1', alturaFixa && 'lg:min-h-0')}>
          {/* `leading-[1.3]` pelo mesmo motivo do `RUBRICA_DO_BLOCO`: 11px com
              a entrelinha do corpo dava 17px de linha para uma palavra só. */}
          <h4 className="text-[11px] leading-[1.3] font-semibold tracking-wide text-text-secondary uppercase">
            Por setor
          </h4>
          {/* A terceira região com rolagem própria (pedido do dono, 29/08) —
              e a que mais cresce: setor é o eixo que a empresa multiplica.
              A CONTA: cada linha é `min-h-11` = 44px, com `border-t` de 1px a
              partir da segunda. Quatro setores visíveis antes de rolar:
              4x44 + 3 = **179px**. Quatro (e não três, como nas outras duas)
              porque a linha aqui é a mais baixa das três e porque é a lista
              que o dono citou primeiro.
              Mesmos `scroll-py`/`overscroll-contain`/`lg:` do painel de
              cargos — ver o comentário longo lá. */}
          <ul
            data-por-setor
            className={cn(
              'flex flex-col lg:max-h-[179px] lg:scroll-py-1',
              ROLAGEM_DE_REGIAO,
              alturaFixa && 'lg:min-h-0',
            )}
          >
            {setores.map(({ setorId, nome, cor }, indice) => {
              const quantidade = quantidadePorSetor.get(setorId) ?? 0;
              return (
                <li key={setorId} className={cn(indice > 0 && 'border-t border-border-glass')}>
                  <button
                    type="button"
                    onClick={() => aoAbrirSetor(setorId)}
                    // WCAG 2.5.3: o texto visível ("Comercial") é PREFIXO do
                    // nome acessível; a contagem é `aria-hidden` na tela e
                    // entra aqui por extenso, mesmo par que o crachá "Grau N"
                    // da pastilha de pessoa já faz.
                    //
                    // ⚠️ O nome NÃO começa com "Setor ": esse prefixo é do
                    // botão do cartão de setor (`Setor Comercial, 2 pessoas`),
                    // e repeti-lo aqui daria dois alvos para o mesmo nome —
                    // ambiguidade para quem navega por voz e violação de modo
                    // estrito para quem testa.
                    aria-label={`${nome}, ${quantidade === 1 ? '1 categoria' : `${quantidade} categorias`}`}
                    className={cn(
                      '-mx-1.5 flex min-h-11 w-full items-center gap-2.5 rounded-[10px] px-1.5 text-left',
                      'transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
                      FOCO_VISIVEL,
                    )}
                  >
                    <span
                      aria-hidden
                      className="h-[22px] w-1 shrink-0 rounded-[2px]"
                      style={{ backgroundColor: corDoSetor({ id: setorId, cor }) }}
                    />
                    <span className="min-w-0 flex-1 truncate text-[13px] text-text-primary">{nome}</span>
                    <span
                      aria-hidden
                      className={cn(
                        'shrink-0 rounded-[7px] bg-surface-sunken px-2 py-1',
                        'font-numero text-[10.5px] font-semibold text-text-secondary',
                      )}
                    >
                      {quantidade}
                    </span>
                    <ChevronRight size={14} className="shrink-0 text-text-muted" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

/**
 * ── ONDE CADA EIXO CRIA, NA GRAMÁTICA DA LISTA (spec A3) ───────────────────
 *
 *   | Eixo   | Na grade                  | Na lista                          |
 *   |--------|---------------------------|-----------------------------------|
 *   | Setor  | coluna fantasma à direita | ao FIM da coluna de cartões       |
 *   | Cargo  | fim da faixa do grau      | linha do grau, no painel lateral  |
 *   | Pessoa | dentro da célula vazia    | chip no cabeçalho de cada cartão  |
 *   | Grau   | faixa "+ Novo grau"       | rodapé do painel lateral          |
 *
 * **"Nova pessoa" aparece em TODO cartão, e não só nos vazios.** Na grade o
 * gatilho vive na CÉLULA (setor × grau) e o spec B4 o restringe à célula
 * vazia — com gente dentro seria ruído em cada uma das dezenas de células. Na
 * lista a unidade é o SETOR INTEIRO: é um gatilho por cartão, não um por
 * cruzamento. E a lista é a ÚNICA visão abaixo de 640px: restringi-la aos
 * setores vazios deixaria quem está no celular sem caminho para admitir
 * alguém num setor que já tem gente.
 *
 * ⚠️ **"Novo setor" NÃO está no canvas da Lista, e fica aqui de propósito.**
 * O quadro desenha a criação de setor só na grade (a coluna fantasma). Mas a
 * Lista é a única visão abaixo de 640px — segui-lo ao pé da letra tiraria do
 * celular o único caminho para criar setor. Divergência deliberada, registrada.
 */
export function ListaHierarquia({
  matriz,
  criacao,
  aoAbrirSetor,
  aoAbrirCargo,
  aoAbrirPessoa,
  espacoId = null,
  souDono = false,
  meuSetorId = null,
  meuEscopo = null,
  gastoPorSetorId = null,
  mesRotulo = null,
  alturaFixa = false,
  quem,
}: {
  matriz: MatrizDaHierarquia;
  /** As travas já resolvidas — o MESMO objeto que `GradeHierarquia` recebe. */
  criacao: CriacaoNaHierarquia;
  aoAbrirSetor: (setorId: UUID) => void;
  aoAbrirCargo: (cargoId: UUID) => void;
  aoAbrirPessoa: (usuarioId: UUID) => void;
  /** Espaço ativo. `null` = ainda carregando: sem ele o cartão "Categorias"
   *  não é montado (é o mesmo `espacoId !== null` que `HierarquiaPage` já
   *  exige para oferecer qualquer gatilho de criação). */
  espacoId?: UUID | null;
  /** Repassados TAL E QUAL para `CategoriasDoSetor` — quem decide o que pode
   *  ser escrito é o `podeEscrever` de lá, nunca um segundo predicado aqui.
   *  Ver o docblock de `CartaoDeCategorias`. */
  souDono?: boolean;
  meuSetorId?: UUID | null;
  meuEscopo?: Escopo | null;
  /** Gasto do período por setor — a MESMA fonte que a grade usa no cabeçalho
   *  de coluna, nunca um segundo número. `null` enquanto está em voo. */
  gastoPorSetorId?: ReadonlyMap<UUID | null, number> | null;
  /** "agosto", "setembro"… — o mês ativo, para o gasto não ser um número sem
   *  período. `null` = não mostra o sufixo. */
  mesRotulo?: string | null;
  /**
   * ── A TELA DE ALTURA FIXA (pedido do dono, 29/08) ────────────────────────
   * Ligada só pela visão Lista com a hierarquia já formada
   * (`HierarquiaPage`, `alturaFixa`) — nunca no primeiro uso, onde a faixa de
   * boas-vindas fica acima desta lista e seria cortada por um teto.
   *
   * O QUE ELA FAZ, e por que é só uma corrente de `min-h-0`: a página já
   * recebeu do `<main>` da casca a altura que sobra depois da topbar; daqui
   * para baixo o trabalho é deixar essa altura DESCER até as quatro caixas
   * que rolam. Item flex nasce com `min-height: auto` (não encolhe abaixo do
   * conteúdo), então cada elo da corrente — a linha das duas colunas, a
   * coluna lateral, os dois blocos dela, as três `<ul>` — precisa dizer
   * `lg:min-h-0` para o excedente virar rolagem interna em vez de estouro.
   *
   * Os TETOS de cada região (`lg:max-h-[182px]` e companhia) continuam onde
   * estavam e continuam valendo: eles são o desenho aprovado numa tela alta.
   * O `min-h-0` só entra quando a janela é MENOR que a soma deles — aí as
   * três encolhem proporcionalmente e a lateral cabe, em vez de a coluna
   * inteira ganhar uma quarta rolagem por fora (acordeão de rolagens
   * aninhadas). Medido: com as três cheias a lateral pede 887px, e num
   * notebook de 800 sobram ~683 para a página inteira.
   */
  alturaFixa?: boolean;
  /**
   * Quem está olhando (Tarefa 6 do plano A3b) — habilita o arrasto entre
   * cartões de setor (troca só o setor, mantém o cargo; sem pergunta nenhuma,
   * ao contrário da Grade). `undefined` no PRIMEIRO USO (`faixaMaisLista` em
   * `HierarquiaPage.tsx`): ali a hierarquia ainda não tem cargo nenhum, e a
   * decisão desta tarefa foi não ligar o gesto nesse recorte -- ver o
   * relatório da Tarefa 6 para a lista completa de motivos. Com `quem`
   * ausente, nenhuma pastilha desenha alça (independente de ponteiro) e
   * nenhum cartão de setor reage a arrasto.
   */
  quem?: QuemOlha;
}) {
  // Ruling 6 do controlador (Tarefa 2, revisão): a alça NÃO some por largura
  // de tela -- some por tipo de PONTEIRO. Um tablet sem trackpad também não
  // tem alça, mesmo que a tela seja larga; mover no toque é dívida (dono,
  // 29/08). Repetido aqui (não importado de `ArrastarNaHierarquia.tsx`)
  // porque a Lista tem sua própria pastilha (`PastilhaDePessoa`), que não
  // reusa `CartaoDePessoa.tsx` da Grade -- ver a Decisão 2 do relatório.
  const [ponteiroFino, setPonteiroFino] = useState(() =>
    typeof window === 'undefined' ? true : window.matchMedia('(any-pointer: fine)').matches,
  );
  useEffect(() => {
    const consulta = window.matchMedia('(any-pointer: fine)');
    const ouvir = (e: MediaQueryListEvent) => setPonteiroFino(e.matches);
    consulta.addEventListener('change', ouvir);
    return () => consulta.removeEventListener('change', ouvir);
  }, []);

  // Há alguém pego agora? O `DndContext` (`ArrastarNaHierarquia`) é o único
  // dono desse estado -- mesmo padrão de `GradeHierarquia.tsx`.
  const { active } = useDndContext();
  const arrastando = active !== null;

  return (
    <div
      className={cn(
        'flex flex-col items-start gap-4 lg:flex-row',
        // `lg:items-stretch` vence `items-start` porque o Tailwind emite as
        // utilitárias com variante DEPOIS das sem variante — o mesmo motivo
        // que faz `lg:flex-row` vencer `flex-col` na linha acima.
        alturaFixa && 'lg:min-h-0 lg:flex-1 lg:items-stretch',
      )}
    >
      <div
        className={cn(
          'flex w-full min-w-0 flex-col gap-3',
          // A QUARTA região que rola por dentro: a coluna dos cartões de
          // setor. `scroll-py-2` dá o respiro do foco na borda recortada,
          // como nas três da lateral.
          alturaFixa && cn('lg:min-h-0 lg:scroll-py-2', ROLAGEM_DE_REGIAO),
        )}
      >
        <ul data-lista-hierarquia className="flex flex-col gap-3">
          {matriz.colunas.map((coluna) => {
            // Ordenado por grau: `matriz.faixas` já vem ascendente por nível
            // (`montarMatriz.ts`, `niveisUsados.sort`), com "sem cargo" por
            // último -- iterar nesta ordem e concatenar é o mesmo "ordenado
            // por grau dentro do grupo" que o spec B5 pede.
            const pessoasDoSetor = matriz.faixas.flatMap((faixa) =>
              matriz.pessoasEm(coluna.setorId, faixa.nivel).map((pessoa) => ({ pessoa, nivel: faixa.nivel })),
            );

            return (
              <li key={coluna.setorId ?? 'sem-setor'}>
                <CartaoDeSetor
                  coluna={coluna}
                  pessoas={pessoasDoSetor}
                  gasto={gastoPorSetorId === null ? null : (gastoPorSetorId.get(coluna.setorId) ?? 0)}
                  mesRotulo={mesRotulo}
                  criacao={criacao}
                  quem={quem}
                  arrastando={arrastando}
                  ponteiroFino={ponteiroFino}
                  aoAbrirSetor={aoAbrirSetor}
                  aoAbrirPessoa={aoAbrirPessoa}
                />
              </li>
            );
          })}

          {/* "Novo setor" no FIM da coluna de cartões. Privilégio do DONO
              (`setores_insert`, 0030): sem ele o `<li>` inteiro não existe,
              nunca um botão desabilitado. */}
          {criacao.podeCriarSetor && (
            <li className="flex flex-col">
              <CriacaoInline
                rotulo="setor"
                aoCriar={criacao.aoCriarSetor}
                // ⚠️ MEDIDO em 29/08, ao ligar a altura fixa: o painel de
                // `CriacaoInline` é `absolute` dentro do fluxo, e "Novo setor"
                // é o ÚLTIMO item da coluna que agora rola por dentro — aberto
                // para baixo ele nascia em 761px com a caixa terminando em
                // 768px, ou seja, 7px visíveis de 160px. Crescendo para CIMA
                // ele cabe inteiro dentro da mesma caixa (que mede ~518px).
                // Sem altura fixa nada muda: a página rola e "abaixo" continua
                // sendo o certo. É o mesmo remédio que a Grade já usa pelo eixo
                // X — ver `AncoraDoPopover` em `CriacaoInline.tsx`.
                ancora={alturaFixa ? { y: 'acima' } : undefined}
                renderGatilho={(abrir) => (
                  <button
                    type="button"
                    onClick={abrir}
                    data-criacao="setor"
                    className={cn(
                      'flex min-h-12 w-full items-center justify-center gap-1.5',
                      'font-display text-[13px] font-semibold',
                      GATILHO_ACENTO,
                    )}
                  >
                    <Plus size={12} className="shrink-0" aria-hidden />
                    Novo setor
                  </button>
                )}
              />
            </li>
          )}
        </ul>
      </div>

      {/* A coluna da direita: o painel de cargos e, ABAIXO dele, o cartão de
          categorias — onde sobra espaço, e onde o dono aprovou o desenho. A
          largura de 332px subiu para esta coluna (o `aside` era quem a tinha)
          para os dois blocos ficarem exatamente do mesmo tamanho; empilhados
          com larguras próprias, um degrau de alguns pixels apareceria entre
          eles. */}
      {/* `gap-2` (e não o `gap-3` da coluna de cartões à esquerda): a distância
          entre os DOIS blocos da lateral é moldura pura — os dois já têm borda
          e sombra próprias, que é o que os separa. Ver
          `MOLDURA_DO_BLOCO_LATERAL`. */}
      <div
        className={cn(
          'flex w-full shrink-0 flex-col gap-2 lg:w-[332px]',
          alturaFixa && 'lg:min-h-0',
        )}
      >
        <PainelDeCargosPorGrau
          matriz={matriz}
          criacao={criacao}
          aoAbrirCargo={aoAbrirCargo}
          alturaFixa={alturaFixa}
        />
        {espacoId !== null && (
          <CartaoDeCategorias
            espacoId={espacoId}
            matriz={matriz}
            souDono={souDono}
            meuSetorId={meuSetorId}
            meuEscopo={meuEscopo}
            aoAbrirSetor={aoAbrirSetor}
            alturaFixa={alturaFixa}
          />
        )}
      </div>
    </div>
  );
}
