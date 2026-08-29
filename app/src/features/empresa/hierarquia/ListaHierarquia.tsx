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
import { Plus } from 'lucide-react';
import { cn } from '../../../components/ui/utils';
import type { UUID } from '../../../types';
import { CriacaoInline } from '../components/CriacaoInline';
import type { CriacaoNaHierarquia } from './autoridadeDeCriacao';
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

/**
 * O visual dos três gatilhos de criação — caixa TRACEJADA, texto
 * `text-text-muted` (o `--t3` que o mockup dá a `.plus`/`.addcg`/`.addp`,
 * `matriz-v2.html:75,92,120`), acendendo em acento no hover e no foco
 * (`.plus.on`/`.addp.show`, `:77,122`).
 *
 * É a MESMA decisão visual que `GATILHO_DE_CRIACAO` carrega em
 * `GradeHierarquia.tsx`, repetida aqui em vez de importada — de propósito, e a
 * distinção importa: o que NÃO pode ser copiado é a REGRA (quem pode criar o
 * quê), e ela não é: chega pronta em `CriacaoNaHierarquia`, o mesmo objeto que
 * a Grade recebe. Isto é vocabulário visual. Exportar uma constante de estilo
 * de `GradeHierarquia.tsx` acionaria `react/only-export-components` naquele
 * arquivo, e um terceiro módulo só para uma string de classes seria mais peça
 * do que o plano prevê.
 *
 * O layout NÃO está aqui: na grade os gatilhos são chips e caixas de célula; na
 * lista são linhas de largura cheia. Aqui mora só a cor, a borda e o hover.
 *
 * AA medido em `estados-hierarquia.spec.ts`, nos dois temas — sobre `bg-canvas`
 * (o fundo da lista), que é um fundo mais claro que o da célula da grade, então
 * o número desta tela é mais folgado que os 4,72:1 de lá.
 */
const GATILHO_DE_CRIACAO_NA_LISTA = cn(
  'rounded-glass-sm border border-dashed border-border-glass-strong text-text-muted',
  'transition-colors duration-[var(--duration-fast)] ease-glass',
  'hover:border-accent hover:bg-accent-soft hover:text-accent-strong',
  'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
);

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

/**
 * ── ONDE CADA EIXO CRIA, NA GRAMÁTICA DA LISTA (Tarefa 3, spec A3) ──────────
 * A lista tem UM nível de agrupamento — o setor — e ordena por grau lá dentro.
 * Os três gatilhos da grade se traduzem assim:
 *
 *   | Eixo   | Na grade                  | Na lista                           |
 *   |--------|---------------------------|------------------------------------|
 *   | Setor  | coluna fantasma à direita | ao FIM da lista de grupos          |
 *   | Cargo  | fim da faixa do grau      | no bloco "Graus e cargos", acima   |
 *   | Pessoa | dentro da célula vazia    | ao fim de cada grupo de setor      |
 *
 * **Por que o cargo ganhou um bloco próprio, e não um gatilho por grupo.**
 * Criar cargo é uma operação do eixo do GRAU, e o grau tem de vir da POSIÇÃO
 * (é o ponto inteiro do spec A3: o clique já é o dado). Um gatilho dentro do
 * grupo de um SETOR não sabe grau nenhum — precisaria perguntar num formulário,
 * que é justamente o que o A3 tira — e repeti-lo em cada grupo colocaria a
 * MESMA ação N vezes na tela, uma por setor. O bloco "Graus e cargos" é a
 * tradução em lista da coluna de cabeçalhos de faixa da grade: uma linha por
 * grau, e o gatilho daquele grau ali dentro.
 *
 * **Por que "Nova pessoa" aparece em TODO grupo, e não só nos vazios.** Na
 * grade o gatilho vive na CÉLULA (setor × grau) e o spec B4 o restringe à
 * célula vazia — com gente dentro seria ruído em cada uma das dezenas de
 * células. Na lista a unidade é o SETOR INTEIRO: é um gatilho por grupo, não um
 * por cruzamento, então o argumento do ruído não se transporta. E a lista é a
 * ÚNICA visão abaixo de 640px (ver `useVisaoDaHierarquia`): restringi-la aos
 * setores vazios deixaria quem está no celular sem nenhum caminho para admitir
 * alguém num setor que já tem gente.
 *
 * **O cargo NÃO vem pré-preenchido pela lista** (`aoCriarPessoa(setorId,
 * null)`): a posição na lista determina o setor e nada mais. Chutar um cargo
 * seria inventar dado que o clique não disse — a mesma disciplina que a grade
 * segue quando um grau tem dois cargos.
 *
 * ⚠️ **Limitação herdada da Tarefa 2, e ela permanece:** o gatilho de cargo só
 * existe para grau que JÁ EXISTE, porque as faixas vêm de `montarMatriz`, que
 * as deriva dos cargos. Não há linha "Grau 4" vazia para clicar. Não é
 * regressão (a grade tem a mesma propriedade, e o mockup também), e agora tem
 * uma saída de verdade: numa empresa SEM nenhum grau o estado de primeiro uso
 * (`EstadosDaHierarquia.tsx`) oferece a escada 1/3/5/7/9 num `<select>`. O que
 * continua sem caminho por aqui é abrir um grau NOVO numa empresa que já tem
 * outros — isso segue no editor de cargo (painel de Cargo), que aceita
 * qualquer nível.
 */
export function ListaHierarquia({
  matriz,
  criacao,
  aoAbrirSetor,
  aoAbrirCargo,
  aoAbrirPessoa,
}: {
  matriz: MatrizDaHierarquia;
  /** As travas já resolvidas — o MESMO objeto que `GradeHierarquia` recebe. */
  criacao: CriacaoNaHierarquia;
  aoAbrirSetor: (setorId: UUID) => void;
  aoAbrirCargo: (cargoId: UUID) => void;
  aoAbrirPessoa: (usuarioId: UUID) => void;
}) {
  // `flatMap` com objeto novo, e não `filter`: é o que estreita `nivel` de
  // `number | null` para `number` sem `as` — o estreitamento de propriedade se
  // perde na fronteira da closure do `aoCriar` (achado da auto-revisão da
  // Tarefa 2, mesma armadilha).
  const grausQueOferecemCargo = matriz.faixas.flatMap((faixa) =>
    faixa.nivel !== null && criacao.podeCriarCargoNoGrau(faixa.nivel)
      ? [{ nivel: faixa.nivel, cargos: faixa.cargos }]
      : [],
  );

  return (
    <div className="flex flex-col gap-5">
      {/* O bloco só existe quando há pelo menos um grau que ACEITA cargo novo:
          sem isso ele seria uma lista de faixas sem ação nenhuma — as "faixas
          vazias" que o dono reclamou, reintroduzidas na lista. Quem não pode
          criar cargo vê a lista exatamente como a Tarefa 1 a entregou. */}
      {grausQueOferecemCargo.length > 0 && (
        <section data-graus-hierarquia aria-label="Graus e cargos" className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold tracking-wide text-text-muted uppercase">Graus e cargos</h3>
          <ul className="flex flex-col gap-1.5">
            {grausQueOferecemCargo.map((grau) => (
              <li key={grau.nivel} className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span className="font-numero text-sm font-bold text-text-primary">Grau {grau.nivel}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-text-secondary">
                  {grau.cargos.length > 0
                    ? grau.cargos.map((cargo) => cargo.nome).join(' · ')
                    : 'nenhum cargo ainda'}
                </span>
                <CriacaoInline
                  rotulo="cargo"
                  aoCriar={(nome) => criacao.aoCriarCargo(grau.nivel, nome)}
                  // ⚠️ O gatilho é o ÚLTIMO item de uma linha `flex-wrap` cujo
                  // meio é `min-w-0 flex-1` — ou seja, ele cola na borda
                  // DIREITA. Ancorado à esquerda (o padrão), o painel de
                  // `w-[min(288px,92vw)]` começa perto da borda e TERMINA FORA
                  // DA TELA num telefone de 375px. E abaixo de 640px a lista é
                  // a ÚNICA visão (`useVisaoDaHierarquia`), então este é o caso
                  // mais exposto que existe, não um canto. Mesmo conserto de uma
                  // linha que a Tarefa 2 aplicou à coluna fantasma da grade.
                  // Medido em `estados-hierarquia.spec.ts` a 375px: sem isto o
                  // painel estoura a borda direita.
                  ancora={{ x: 'direita' }}
                  renderGatilho={(abrir) => (
                    <button
                      type="button"
                      onClick={abrir}
                      data-criacao="cargo"
                      // WCAG 2.5.3 "Label in Name": o texto visível ("Novo
                      // cargo neste grau") é subconjunto do nome acessível — a
                      // posição vem depois, como no gatilho irmão da grade.
                      aria-label={`Novo cargo neste grau, Grau ${grau.nivel}`}
                      className={cn(
                        'flex min-h-11 shrink-0 items-center gap-1 px-2.5 text-[11.5px] font-medium',
                        GATILHO_DE_CRIACAO_NA_LISTA,
                      )}
                    >
                      <Plus size={12} className="shrink-0" aria-hidden />
                      Novo cargo neste grau
                    </button>
                  )}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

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

              {/* "Nova pessoa" ao FIM do grupo — FORA da `<ul>` de pessoas, que
                  é uma lista de gente e não deve conter um convite. O setor da
                  posição vai preenchido; o cargo, não (ver o docblock acima).
                  A trava é a mesma da grade: `podeCriarPessoa` espelha a guarda
                  da Edge Function `criar-funcionario`. */}
              {criacao.podeCriarPessoa && (
                <div className="pt-1.5">
                  <button
                    type="button"
                    onClick={() => criacao.aoCriarPessoa(coluna.setorId, null)}
                    data-criacao="pessoa"
                    aria-label={`Nova pessoa em ${coluna.nome}`}
                    className={cn(
                      'flex min-h-11 w-full items-center justify-center gap-1 text-xs font-medium',
                      GATILHO_DE_CRIACAO_NA_LISTA,
                    )}
                  >
                    <Plus size={12} className="shrink-0" aria-hidden />
                    Nova pessoa
                  </button>
                </div>
              )}
            </li>
          );
        })}

        {/* "Novo setor" no FIM da lista de grupos — o equivalente da coluna
            fantasma da grade. Privilégio do DONO (`setores_insert`, 0030): sem
            ele o `<li>` inteiro não existe, nunca um botão desabilitado. */}
        {criacao.podeCriarSetor && (
          <li>
            <CriacaoInline
              rotulo="setor"
              aoCriar={criacao.aoCriarSetor}
              renderGatilho={(abrir) => (
                <button
                  type="button"
                  onClick={abrir}
                  data-criacao="setor"
                  className={cn(
                    'flex min-h-11 items-center gap-1.5 px-3.5 text-[13px] font-semibold whitespace-nowrap',
                    GATILHO_DE_CRIACAO_NA_LISTA,
                  )}
                >
                  <Plus size={14} aria-hidden />
                  Novo setor
                </button>
              )}
            />
          </li>
        )}
      </ul>
    </div>
  );
}
