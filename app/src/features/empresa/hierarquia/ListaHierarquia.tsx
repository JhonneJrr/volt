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
import { useState, useSyncExternalStore } from 'react';
import { Plus } from 'lucide-react';
import { cn } from '../../../components/ui/utils';
import { formatBRLSemCentavos } from '../../../lib/format';
import type { UUID } from '../../../types';
import { CriacaoInline } from '../components/CriacaoInline';
import type { CriacaoNaHierarquia } from './autoridadeDeCriacao';
import { corDoSetor } from './corDoSetor';
import { GatilhoDeGrauNovo, menorGrauAoAlcance } from './GatilhoDeGrauNovo';
import type { ColunaDeSetor, FaixaDeGrau, MatrizDaHierarquia, PessoaNaMatriz } from './montarMatriz';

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
// oxlint-disable-next-line react/only-export-components -- hook reexportado de propósito: `HierarquiaPage.tsx` precisa dele, mesmo padrão de `useAbaixoDoBreakpointLg`/`lerVisaoLembrada` acima.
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

/** Uma pessoa dentro do cartão do setor — a pastilha de duas colunas. */
function PastilhaDePessoa({
  pessoa,
  nivel,
  nomeDoSetor,
  corDoAnel,
  aoAbrirPessoa,
}: {
  pessoa: PessoaNaMatriz;
  /** O grau da faixa em que ela está; `null` = "Sem cargo definido". */
  nivel: number | null;
  nomeDoSetor: string;
  corDoAnel: string;
  aoAbrirPessoa: (usuarioId: UUID) => void;
}) {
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
    <button
      type="button"
      onClick={() => aoAbrirPessoa(pessoa.usuarioId)}
      aria-label={`${pessoa.nome} — ${descricao}`}
      className={cn(
        'flex min-h-12 w-full items-center gap-[9px] rounded-[10px] border',
        'bg-surface-hover px-[11px] py-2 text-left transition-colors',
        'duration-[var(--duration-fast)] ease-glass hover:bg-surface',
        FOCO_VISIVEL,
        pessoa.ativo ? 'border-border-glass' : 'border-dashed border-border-glass-strong',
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
  aoAbrirSetor: (setorId: UUID) => void;
  aoAbrirPessoa: (usuarioId: UUID) => void;
}) {
  const rotuloQuantidade = coluna.quantidade === 1 ? '1 pessoa' : `${coluna.quantidade} pessoas`;
  const semSetor = coluna.setorId === null;

  return (
    <section
      data-grupo-setor={coluna.setorId ?? 'sem-setor'}
      aria-label={coluna.nome}
      className={cn(
        'rounded-[14px] border',
        semSetor
          ? 'border-dashed border-border-glass-strong bg-surface'
          : 'border-border-glass bg-surface shadow-glass-sm',
      )}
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
          {pessoas.map(({ pessoa, nivel }) => (
            <li key={pessoa.usuarioId}>
              <PastilhaDePessoa
                pessoa={pessoa}
                nivel={nivel}
                nomeDoSetor={coluna.nome}
                corDoAnel={corDoSetor({ id: coluna.setorId, cor: coluna.cor })}
                aoAbrirPessoa={aoAbrirPessoa}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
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
}: {
  matriz: MatrizDaHierarquia;
  criacao: CriacaoNaHierarquia;
  aoAbrirCargo: (cargoId: UUID) => void;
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
      className={cn(
        'flex w-full shrink-0 flex-col gap-3 rounded-[14px] border border-border-glass',
        'bg-surface px-3.5 pt-3.5 pb-3 shadow-glass-sm lg:w-[332px]',
      )}
    >
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h3 className="font-display text-[14px] font-semibold tracking-[-0.012em] text-text-primary">
          Cargos por grau
        </h3>
        <span className="text-[11px] text-text-muted">1 é o mais forte</span>
      </div>

      <ul className="flex flex-col">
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
                <CriacaoInline
                  rotulo="cargo"
                  aoCriar={(nome) => criacao.aoCriarCargo(nivel, nome)}
                  // Ver o comentário do container de chips acima: o gatilho
                  // cola na borda DIREITA da linha, então o popover tem de
                  // crescer para dentro do painel.
                  ancora={{ x: 'direita' }}
                  renderGatilho={(abrir) => (
                    <button
                      type="button"
                      onClick={abrir}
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
                />
              )}
            </li>
          );
        })}
      </ul>

      {/* "Cargo num grau novo" (canvas `:294-298`) — o equivalente da faixa
          "+ Novo grau" da grade. Some inteiro (junto com a legenda) para quem
          não alcança grau nenhum: é `GatilhoDeGrauNovo` que decide, com o
          MESMO `podeCriarCargoNoGrau`. */}
      {ofereceGrauNovo && (
        <div className="flex flex-col gap-1">
          <GatilhoDeGrauNovo
            matriz={matriz}
            criacao={criacao}
            // `y: 'acima'` porque este é o ÚLTIMO elemento do painel: não há
            // nada abaixo dele para o popover ocupar. O eixo x fica no padrão
            // pela mesma medição do gatilho de cargo acima.
            ancora={{ y: 'acima' }}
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
          <p className="text-center text-[10.5px] text-text-muted">
            o grau você escolhe ao criar — 4, 6, 7…
          </p>
        </div>
      )}
    </aside>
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
  gastoPorSetorId = null,
  mesRotulo = null,
}: {
  matriz: MatrizDaHierarquia;
  /** As travas já resolvidas — o MESMO objeto que `GradeHierarquia` recebe. */
  criacao: CriacaoNaHierarquia;
  aoAbrirSetor: (setorId: UUID) => void;
  aoAbrirCargo: (cargoId: UUID) => void;
  aoAbrirPessoa: (usuarioId: UUID) => void;
  /** Gasto do período por setor — a MESMA fonte que a grade usa no cabeçalho
   *  de coluna, nunca um segundo número. `null` enquanto está em voo. */
  gastoPorSetorId?: ReadonlyMap<UUID | null, number> | null;
  /** "agosto", "setembro"… — o mês ativo, para o gasto não ser um número sem
   *  período. `null` = não mostra o sufixo. */
  mesRotulo?: string | null;
}) {
  return (
    <div className="flex flex-col items-start gap-4 lg:flex-row">
      <div className="flex w-full min-w-0 flex-col gap-3">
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

      <PainelDeCargosPorGrau matriz={matriz} criacao={criacao} aoAbrirCargo={aoAbrirCargo} />
    </div>
  );
}
