/**
 * A grade: setores nas colunas, graus nas faixas, pessoas nas células.
 *
 * `<table>` de propósito — é uma matriz de verdade, e a semântica de tabela dá
 * de graça a navegação por leitor de tela (cabeçalho de linha e de coluna
 * anunciados junto da célula) que uma malha de `<div>` só simularia.
 *
 * ── ESTE ARQUIVO É A TRADUÇÃO DE UM CANVAS APROVADO ────────────────────────
 * `Main.dc.html` (canvas do redesign, 29/08). O dono olhou a tela anterior e
 * reprovou quatro coisas; o desenho conserta as quatro, e é ele — não a
 * crítica reinterpretada — que este arquivo implementa:
 *
 *  1. **Espaçamento.** A grade agora é `200px | 5×1fr | 132px`, com 12px de
 *     calha vertical e 8px de horizontal (`py-1.5`/`px-1` nas células, com
 *     `border-spacing-0`). Célula com 56px de piso e 5px de respiro interno.
 *  2. **Placas de cargo IGUAIS.** Todo chip tem 28px de altura, 12px de texto
 *     e o mesmo par borda+fundo, em qualquer faixa. Antes o chip crescia com o
 *     grau (`placa` em `escalaDaFaixa`) e o primeiro cargo do grau 1 saía
 *     gigante ao lado dos outros — a reclamação literal do dono. A força do
 *     grau passou a viver SÓ no numeral (Sora, escalado) e na barra que
 *     desbota, mais o fundo da célula.
 *  3. **Criar num grau que não existe.** A grade fecha com a faixa tracejada
 *     "+ Novo grau" (`GatilhoDeGrauNovo`). Sem ela, o eixo vertical só crescia
 *     por dentro do editor de um cargo já existente.
 *  4. **O canto.** "Grau ↓ · Setor →" morreu. Agora são dois rótulos: uma
 *     linha de legenda com "Setores" fluindo por cima dos cartões de setor, e
 *     "Graus" no CANTO, na mesma linha e altura dos cartões.
 *
 * ── CONTRASTE: NENHUM TEXTO DAQUI USA `opacity` ─────────────────────────────
 * O spec A6 ("AA conferido por medição, nunca por estimativa") não abre
 * exceção, e `grade-hierarquia.spec.ts` MEDE o pixel realmente pintado de todo
 * texto desta tela, nos dois temas. Esmaecer com `opacity` está proibido aqui:
 * a separação visual vem de TAMANHO, PESO e TOKEN DE COR, nunca de apagar o
 * glifo. As únicas `opacity` que restam estão na BARRA do grau (decorativa,
 * `aria-hidden`) e no fundo das células (`escalaDaFaixa.fundo`, que é tinta de
 * superfície, não texto).
 *
 * Os valores de cor do canvas são, um a um, os tokens de `.tema-empresa`
 * (`#ffffff` = `surface`, `rgb(20 18 31/.07)` = `border-glass`, `#605d71` =
 * `text-muted`, `#4a3fd1` = `accent-strong`, `#5b4fe8` = `accent`…), então
 * nada aqui usa cor literal — só o token equivalente, que continua correto no
 * tema escuro.
 */
import { useDndContext } from '@dnd-kit/core';
import { Plus } from 'lucide-react';
import { cn } from '../../../components/ui/utils';
import { formatBRLSemCentavos } from '../../../lib/format';
import { CriacaoInline } from '../components/CriacaoInline';
import { CartaoDePessoa } from './CartaoDePessoa';
import { CelulaDaGrade } from './CelulaDaGrade';
import { corDoSetor } from './corDoSetor';
import { podeArrastar, ROTULO_RECUSA, type QuemOlha } from './destinosDoArrasto';
import { GatilhoDeGrauNovo, menorGrauAoAlcance } from './GatilhoDeGrauNovo';
import type { CriacaoNaHierarquia } from './autoridadeDeCriacao';
import type { FaixaDeGrau, MatrizDaHierarquia } from './montarMatriz';
import type { UUID } from '../../../types';

/**
 * Escala por rank denso — nunca pelo número cru do grau. Cinco degraus para as
 * quatro faixas que o canvas desenha (graus 1, 2, 3 e 5) mais o caso de
 * matrizes muito longas: com só quatro baldes, rank 4 e rank 5+ caíam no
 * MESMO, e em qualquer matriz com mais de quatro graus distintos as duas
 * faixas mais fracas ficavam idênticas — a "uniforme" que o dono apontou.
 *
 * **A placa saiu daqui** (redesign de 29/08): chip de cargo é do mesmo tamanho
 * em toda faixa. O que ainda escala é o numeral (25/21/19/18/16px, com o
 * `padding-top` que o canvas dá a cada um para o algarismo alinhar com o topo
 * do chip), a barra (5/4/4/3/3px e opacidade 100/72/60/50/32) e o fundo da
 * célula (`accent-soft` em frações que vão de ~8% a ~2,4% de tinta, os mesmos
 * valores do canvas).
 */
function escalaDaFaixa(faixa: FaixaDeGrau): { numeral: string; barra: string; fundo: string } {
  const maisFraca = {
    numeral: 'pt-[7px] text-[16px] text-text-secondary',
    barra: 'w-[3px] opacity-[32%]',
    fundo: 'bg-accent-soft/20',
  };
  // A faixa "Sem cargo definido" não é um grau: fica no degrau mais discreto.
  if (faixa.nivel === null) return maisFraca;

  const fracao = faixa.totalDeFaixas <= 1 ? 0 : (faixa.posicao - 1) / (faixa.totalDeFaixas - 1);
  if (fracao < 0.2) {
    return {
      numeral: 'pt-[3px] text-[25px] text-text-primary',
      barra: 'w-[5px] opacity-100',
      fundo: 'bg-accent-soft/67',
    };
  }
  if (fracao < 0.4) {
    return {
      numeral: 'pt-[4px] text-[21px] text-text-primary',
      barra: 'w-1 opacity-[72%]',
      fundo: 'bg-accent-soft/48',
    };
  }
  if (fracao < 0.6) {
    return {
      numeral: 'pt-[5px] text-[19px] text-text-secondary',
      barra: 'w-1 opacity-[60%]',
      fundo: 'bg-accent-soft/40',
    };
  }
  if (fracao < 0.8) {
    return {
      numeral: 'pt-[6px] text-[18px] text-text-secondary',
      barra: 'w-[3px] opacity-50',
      fundo: 'bg-accent-soft/33',
    };
  }
  return maisFraca;
}

/** Foco visível, idêntico ao dos alvos que já existem na grade. */
const FOCO_VISIVEL = 'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2';

/**
 * Os DOIS vocabulários de gatilho do canvas, e por que são dois.
 *
 * `GATILHO_DISCRETO` é o "+ Cargo" que vive no meio dos chips de cargo
 * (`Main.dc.html:135`): tracejado neutro, texto `text-muted`. Ele convive com
 * as placas de cargo e não pode competir com elas — é o mesmo cinza que "Sem
 * setor" já usa nesta grade para dizer "aqui ainda não há entidade".
 *
 * `GATILHO_ACENTO` é o do canvas para "+ Novo setor" e "+ Novo grau"
 * (`:120,311`): tracejado em acento, texto `accent-strong`. Esses dois abrem
 * um EIXO novo da matriz (uma coluna, uma faixa) — são a saída para o "não
 * tem onde criar mais", e o desenho os quer achados de longe. O `accent-strong`
 * sobre a superfície da página mede bem acima do piso de 4,5:1 nos dois temas
 * (`#4a3fd1` no claro, `#a79cff` no escuro), com folga maior que o
 * `text-muted` que estes gatilhos usavam antes.
 *
 * A cor mora AQUI, uma vez, e nunca sobreposta por fora: `cn()` deste projeto
 * é `join(' ')` puro, então um `text-*` passado por cima destas constantes NÃO
 * vence — quem decide entre duas utilitárias de `color` é a ordem no CSS
 * gerado, não a ordem na string.
 *
 * O piso de 44px não está aqui: a caixa que precisa medir 44px é diferente em
 * cada gatilho (o `<button>` inteiro no setor, na pessoa e no grau; no cargo,
 * o `<button>` em volta do chip de 28px, exatamente como as placas de cargo
 * vizinhas já fazem).
 */
const GATILHO_DISCRETO = cn(
  'rounded-[8px] border border-dashed border-border-glass-strong text-text-muted',
  'transition-colors duration-[var(--duration-fast)] ease-glass',
  'hover:border-accent hover:bg-accent-soft hover:text-accent-strong',
);

const GATILHO_ACENTO = cn(
  'rounded-[11px] border-[1.5px] border-dashed border-accent/40 text-accent-strong',
  'transition-colors duration-[var(--duration-fast)] ease-glass',
  'hover:border-accent hover:bg-accent-soft',
);

/**
 * O chip de cargo — **28px de altura, igual em toda faixa** (canvas
 * `Main.dc.html:133`). É a correção #2 do redesign; ver o docblock do topo.
 * O `<button>` que o contém leva o piso de 44px, a placa menor vive dentro.
 */
const CHIP_DE_CARGO = cn(
  'inline-flex h-7 items-center gap-1.5 rounded-[8px] border border-border-glass-strong',
  'bg-surface px-2.5 text-[12px] font-semibold text-text-primary',
  'shadow-[0_1px_2px_rgb(20_18_31/0.05)] transition-colors',
  'duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
);

/** A moldura de 44px em volta de um chip de 28px — o piso do dedo. */
const ALVO_DO_CHIP = cn('inline-flex min-h-11 items-center rounded-[8px]', FOCO_VISIVEL);

/**
 * `data-criacao="setor|cargo|pessoa|grau"` nos gatilhos — mesma família do
 * `data-hierarquia` da raiz da página. Não é enfeite de teste: o piso de AA
 * é medido por `corDoTextoPintadoDe`, que recebe um SELETOR CSS (não um
 * `Locator`), e sem uma âncora estável o alvo do contraste teria de ser uma
 * cadeia de `>` sobre a estrutura interna do `CriacaoInline`.
 */

/**
 * O cargo que a POSIÇÃO determina, para o pré-preenchimento do diálogo de
 * pessoa. Uma faixa é um GRAU, e um grau pode ter vários cargos (0044 permite
 * empate) — com dois, "aquele cargo" simplesmente não existe, e chutar o
 * primeiro seria inventar dado que o clique não disse.
 */
function cargoDeterminadoPelaFaixa(faixa: FaixaDeGrau): UUID | null {
  return faixa.cargos.length === 1 ? faixa.cargos[0].id : null;
}

/**
 * ── OS QUATRO PONTOS DE CRIAÇÃO ────────────────────────────────────────────
 * Cada eixo cria o seu, e a POSIÇÃO já é o dado: setor na coluna fantasma à
 * direita do cabeçalho, cargo no fim da faixa do grau (que já sabe o nível),
 * pessoa dentro da célula (que já sabe o setor e — quando a faixa tem um cargo
 * só — o cargo), e o GRAU NOVO na faixa tracejada que fecha a grade (o único
 * em que o nível não vem da posição, porque a posição ainda não existe: ver
 * `GatilhoDeGrauNovo.tsx`).
 *
 * **Todo gatilho leva rótulo em TEXTO.** O canvas usa "Cargo"/"Pessoa"/"Novo
 * setor"/"Novo grau" — palavras curtas, nunca um "+" mudo: o dono não achou o
 * "+" sem rótulo e perguntou onde ficava.
 *
 * **WCAG 2.5.3 "Label in Name"**: onde há `aria-label`, o texto visível é
 * PREFIXO dele ("Cargo" → "Cargo novo neste grau, Grau 3"), para quem usa
 * comando por voz dizer o que lê na tela e o comando casar.
 *
 * As travas de autoridade NÃO moram aqui: chegam prontas em `criacao`
 * (`autoridadeDeCriacao.ts`), o mesmo objeto que a Lista recebe. Se quem olha
 * não pode, o gatilho não é renderizado (nem `disabled`, nem escondido por CSS).
 */
export function GradeHierarquia({
  matriz,
  aoAbrirSetor,
  aoAbrirCargo,
  aoAbrirPessoa,
  gastoPorSetorId,
  criacao,
  quem,
}: {
  matriz: MatrizDaHierarquia;
  aoAbrirSetor: (setorId: UUID) => void;
  aoAbrirCargo: (cargoId: UUID) => void;
  aoAbrirPessoa: (usuarioId: UUID) => void;
  /** Os quatro pontos de criação, já com as travas resolvidas — ver acima. */
  criacao: CriacaoNaHierarquia;
  /**
   * Gasto do período (reais, só SAÍDAS) por `setorId` -- `null` = a coluna
   * "Sem setor" também usa a chave `null`. O Map inteiro é `null` enquanto a
   * query de transações do período ainda está em voo: omitir o gasto até ele
   * ser dado real, não afirmar "R$ 0,00" que pode não ser verdade.
   */
  gastoPorSetorId: ReadonlyMap<UUID | null, number> | null;
  /**
   * Quem está olhando (Ruling 3 do controlador, Tarefa 2 do plano A3b) — o
   * `CartaoDePessoa` precisa de `podeMover`/`motivoDeNaoMover` e a
   * `CelulaDaGrade` precisa de `quem` para `celulaAceita`; nenhum dos dois é
   * recalculado aqui, só repassado.
   */
  quem: QuemOlha;
}) {
  /** Quantas colunas de dado a legenda "Setores" precisa cobrir. */
  const colunasDeSetor = matriz.colunas.length;
  // Há alguém pego agora? O `DndContext` (`ArrastarNaHierarquia`) é o único
  // dono desse estado; `useDndContext` é o jeito de perguntar sem duplicá-lo
  // aqui dentro.
  const { active } = useDndContext();
  const arrastando = active !== null;

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[860px] border-separate border-spacing-0">
        <caption className="sr-only">
          Pessoas da empresa por setor e por grau. Cada coluna é um setor, cada linha é um grau.
        </caption>
        <thead>
          {/* ── A LINHA DE LEGENDA (canvas `Main.dc.html:57-62`) ──────────────
              "Setores" flui por cima dos cartões de setor, sem caixa nem
              seta. Não é um cabeçalho de dado: é o nome do EIXO, e por isso a
              célula do canto e a da coluna fantasma ficam vazias — quem
              rotula o eixo vertical é o "Graus" da linha de baixo, colado no
              primeiro numeral. */}
          <tr>
            {/* `aria-hidden` nas duas células vazias desta linha: sem ele o
                oxlint as trata como controle sem rótulo (mesma razão do
                `aria-hidden` que a célula fantasma de cada faixa já leva), e
                para leitor de tela elas não têm mesmo nada a dizer. */}
            <td aria-hidden="true" className="sticky left-0 z-20 bg-canvas" />
            <th
              scope="colgroup"
              colSpan={colunasDeSetor}
              className="pb-1.5 pl-[5px] text-left align-bottom"
            >
              <span className="font-display text-[15px] font-bold tracking-[-0.01em] text-text-primary">
                Setores
              </span>
            </th>
            {criacao.podeCriarSetor && <td aria-hidden="true" />}
          </tr>

          <tr>
            {/* ── B7.2, A EMPRESA GRANDE: o cabeçalho de faixa fica FIXO ──────
                O wrapper `overflow-x-auto` já contém a rolagem, mas rolar
                levava junto a coluna dos graus — e sem ela cada célula fica
                sem a metade vertical da sua coordenada. `sticky left-0` prende
                a coluna; `bg-canvas` (o MESMO token que o `<main>` de
                `AppShellEmpresa` pinta) é obrigatório, senão as células
                passariam VISÍVEIS por baixo dela. O canto leva `z-20` e as
                faixas `z-10`.

                A largura subiu de 186px para os 200px do canvas — é a coluna
                que hospeda barra + numeral + a fila de chips de cargo. */}
            <th scope="col" className="sticky left-0 z-20 w-[200px] bg-canvas pr-2 pb-3 pl-0.5 text-left align-middle">
              <span className="font-display text-[15px] font-bold tracking-[-0.01em] text-text-primary">
                Graus
              </span>
            </th>
            {matriz.colunas.map((coluna) => (
              <th key={coluna.setorId ?? 'sem-setor'} scope="col" className="px-1 pb-3 align-bottom">
                {coluna.setorId === null ? (
                  <div
                    className={cn(
                      'flex min-w-[172px] items-center rounded-[11px] border border-dashed',
                      'border-border-glass-strong px-3 py-[9px] text-left',
                    )}
                  >
                    {/* A coluna "Sem setor" continua sendo a mais discreta —
                        o que a distingue é a borda tracejada e o nome em
                        `text-secondary`, não um cinza ilegível. */}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-display text-[13.5px] font-semibold tracking-[-0.012em] text-text-secondary">
                        {coluna.nome}
                      </span>
                      <span className="mt-px flex items-baseline gap-[7px] text-[10.5px] text-text-muted">
                        {/* Contagem e gasto dividem UMA linha, empurrados para
                            as pontas por um espaçador — nunca dois `<span>`
                            inline soltos, que em coluna larga colavam ("1
                            pessoaR$ 2.301.296", Bug 1 de 28/08). Cada um no
                            próprio `<span>` também é o que dá alvo estável de
                            medição para o teste de layout. */}
                        <span>
                          {coluna.quantidade === 1 ? '1 pessoa' : `${coluna.quantidade} pessoas`}
                        </span>
                        <span className="flex-1" />
                        {gastoPorSetorId !== null && (
                          <span className="font-numero text-[11px] font-semibold text-text-secondary">
                            {formatBRLSemCentavos(gastoPorSetorId.get(coluna.setorId) ?? 0)}
                          </span>
                        )}
                      </span>
                    </span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => aoAbrirSetor(coluna.setorId as UUID)}
                    aria-label={`Setor ${coluna.nome}, ${coluna.quantidade} pessoas${
                      gastoPorSetorId !== null
                        ? `, gasto de ${formatBRLSemCentavos(gastoPorSetorId.get(coluna.setorId) ?? 0)} no período`
                        : ''
                    }`}
                    className={cn(
                      'flex min-h-11 w-full min-w-[172px] items-center gap-[9px] overflow-hidden',
                      'rounded-[11px] border border-border-glass bg-surface px-3 py-[9px]',
                      'text-left shadow-glass-sm transition-colors',
                      'duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
                      FOCO_VISIVEL,
                    )}
                  >
                    {/* A cor do setor vira uma BARRA de 4px que atravessa o
                        cartão de cima a baixo (canvas `:69`) — antes era uma
                        faixa `absolute` colada na borda esquerda, que a
                        `overflow-hidden` recortava contra o raio. */}
                    <span
                      aria-hidden
                      className="w-1 shrink-0 self-stretch rounded-[2px]"
                      style={{ backgroundColor: corDoSetor({ id: coluna.setorId, cor: coluna.cor }) }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-display text-[13.5px] font-semibold tracking-[-0.012em] text-text-primary">
                        {coluna.nome}
                      </span>
                      {/* A contagem e o gasto dividem UMA linha, alinhados
                          pela base, com o gasto empurrado para a direita
                          (canvas `:72-76`). O `text-text-muted` fica no
                          CONTAINER: o teste de contraste mira o irmão
                          imediato do nome (`.truncate + span`), e um
                          container sem cor própria mediria a herdada. */}
                      <span className="mt-px flex items-baseline gap-[7px] text-[10.5px] text-text-muted">
                        {/* Contagem e gasto dividem UMA linha, empurrados para
                            as pontas por um espaçador — nunca dois `<span>`
                            inline soltos, que em coluna larga colavam ("1
                            pessoaR$ 2.301.296", Bug 1 de 28/08). Cada um no
                            próprio `<span>` também é o que dá alvo estável de
                            medição para o teste de layout. */}
                        <span>
                          {coluna.quantidade === 1 ? '1 pessoa' : `${coluna.quantidade} pessoas`}
                        </span>
                        <span className="flex-1" />
                        {gastoPorSetorId !== null && (
                          <span className="font-numero text-[11px] font-semibold text-text-secondary">
                            {formatBRLSemCentavos(gastoPorSetorId.get(coluna.setorId) ?? 0)}
                          </span>
                        )}
                      </span>
                    </span>
                  </button>
                )}
              </th>
            ))}
            {/* A COLUNA FANTASMA "Novo setor" (canvas `:120-126`): tracejado
                em acento, rótulo em texto e a linha de apoio "vira uma
                coluna", que diz o que o clique faz com a matriz. O botão
                deixa de existir para quem não é dono, em vez de aparecer
                desabilitado: `setores_insert` (0030) é privilégio do dono, e
                um botão morto na tela é a mesma promessa falsa que "oferecer
                o que o servidor recusa". */}
            {criacao.podeCriarSetor && (
              <th scope="col" className="w-[132px] pb-3 pl-1.5 align-bottom">
                {/* `flex flex-col` em volta: a raiz de `CriacaoInline` é um
                    `<div class="relative inline-block">` (largura do conteúdo),
                    e o `w-full` do botão resolveria contra ela, não contra a
                    coluna. Como item de um container flex, essa raiz estica
                    para a largura do `<th>` e o botão preenche a coluna como o
                    canvas desenha. */}
                <div className="flex flex-col">
                <CriacaoInline
                  rotulo="setor"
                  aoCriar={criacao.aoCriarSetor}
                  // A coluna fantasma é a MAIS À DIREITA da tabela, e a tabela
                  // vive num wrapper `overflow-x-auto` (que por CSS clipa nos
                  // dois eixos). Um painel de 288px ancorado à esquerda estoura
                  // a borda direita do container, que ganha rolagem e salta de
                  // lado quando o `focus()` do campo o traz para a vista.
                  ancora={{ x: 'direita' }}
                  renderGatilho={(abrir) => (
                    <button
                      type="button"
                      onClick={abrir}
                      data-criacao="setor"
                      className={cn(
                        'flex min-h-[52px] w-full flex-col items-start justify-center gap-0.5',
                        'px-3 py-[9px] text-left',
                        GATILHO_ACENTO,
                        FOCO_VISIVEL,
                      )}
                    >
                      <span className="inline-flex items-center gap-1.5 font-display text-[13px] font-semibold">
                        <Plus size={12} className="shrink-0" aria-hidden />
                        Novo setor
                      </span>
                      <span className="text-[10.5px] font-normal text-text-muted">vira uma coluna</span>
                    </button>
                  )}
                />
                </div>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {matriz.faixas.map((faixa) => {
            const escala = escalaDaFaixa(faixa);
            const rotuloFaixa = faixa.nivel === null ? 'Sem cargo definido' : `Grau ${faixa.nivel}`;
            // `const` local, e não `faixa.nivel` direto: é o que deixa o
            // TypeScript estreitar `number | null` para `number` DENTRO do
            // callback do gatilho.
            const nivelDaFaixa = faixa.nivel;
            return (
              <tr key={faixa.nivel ?? 'sem-cargo'}>
                {/* `aria-label` no `<th>` dá o nome acessível conciso do
                    cabeçalho de linha ("Grau 3"). Sem ele, o nome acessível
                    vira a concatenação de todo texto da célula, repetida a
                    cada célula da linha por causa do `scope="row"`.

                    O `sr-only` abaixo continua existindo como o único texto de
                    VERDADE no DOM (a barra e o numeral são `aria-hidden`, e "3"
                    sozinho não diz "Grau 3") porque `grade-hierarquia.spec.ts`
                    o lê por `getByText`. Ele leva `aria-hidden="true"` para não
                    duplicar o anúncio do `aria-label` do `<th>`, e é filho
                    DIRETO do `<th>` por causa do oxlint (aninhado mais fundo,
                    `jsx-a11y(control-has-associated-label)` não o enxerga). */}
                <th
                  scope="row"
                  className="sticky left-0 z-10 bg-canvas py-1.5 pr-2 text-left align-top"
                  aria-label={rotuloFaixa}
                >
                  <span className="sr-only" aria-hidden="true">
                    {rotuloFaixa}
                  </span>
                  <div className="flex h-full items-start gap-2.5 pt-0.5">
                    <span
                      aria-hidden
                      className={cn('shrink-0 self-stretch rounded-[3px] bg-accent', escala.barra)}
                    />
                    <span
                      aria-hidden
                      className={cn(
                        'w-[26px] shrink-0 text-right font-numero leading-none font-bold',
                        escala.numeral,
                      )}
                    >
                      {faixa.nivel ?? '—'}
                    </span>
                    {/* `<div>`, não `<span>`: os chips de cargo e o gatilho
                        "+ Cargo" formam uma linha que quebra, e `<div>` dentro
                        de `<span>` seria aninhamento inválido. */}
                    <div className="flex min-w-0 flex-wrap items-center gap-x-1">
                      {faixa.cargos.map((cargo) => (
                        <button
                          key={cargo.id}
                          type="button"
                          onClick={() => aoAbrirCargo(cargo.id)}
                          aria-label={`Cargo ${cargo.nome}, ${rotuloFaixa}, ${
                            (faixa.quantidadePorCargo.get(cargo.id) ?? 0) === 1
                              ? '1 pessoa'
                              : `${faixa.quantidadePorCargo.get(cargo.id) ?? 0} pessoas`
                          }`}
                          className={ALVO_DO_CHIP}
                        >
                          <span className={cn(CHIP_DE_CARGO, 'max-w-full')}>
                            <span className="truncate">{cargo.nome}</span>
                            {/* O headcount é conteúdo de primeira classe (spec
                                B3), não decoração: fica secundário pelo
                                tamanho, pelo `font-numero` e pelo token neutro
                                ao lado do nome — nunca por `opacity`. */}
                            <span className="font-numero text-[10px] font-semibold text-text-muted">
                              {faixa.quantidadePorCargo.get(cargo.id) ?? 0}
                            </span>
                          </span>
                        </button>
                      ))}

                      {/* "+ Cargo" — o gatilho do eixo do GRAU, no fim da
                          faixa (canvas `:135`). O grau JÁ VEM PREENCHIDO: é o
                          ponto da decisão A3 — criar aqui sabe o nível, e
                          nenhum formulário volta a perguntar.

                          `podeCriarCargoNoGrau` (não um booleano solto) porque
                          a trava tem DOIS eixos: o verbo e o grau. Um delegado
                          de grau 3 pode criar no grau 4 e não no 2, então a
                          faixa 2 não pode oferecer o gatilho — nem a faixa
                          "Sem cargo definido", que não é grau nenhum. */}
                      {nivelDaFaixa !== null && criacao.podeCriarCargoNoGrau(nivelDaFaixa) && (
                        <button
                          type="button"
                          onClick={() =>
                            criacao.aoCriarCargo({
                              nivel: nivelDaFaixa,
                              de: `da faixa do grau ${nivelDaFaixa}`,
                            })
                          }
                          data-criacao="cargo"
                          // WCAG 2.5.3: o texto visível ("Cargo") é
                          // PREFIXO do nome acessível.
                          aria-label={`Cargo novo neste grau, ${rotuloFaixa}`}
                          className={ALVO_DO_CHIP}
                        >
                          <span
                            className={cn(
                              'inline-flex h-7 items-center gap-1.5 px-2.5',
                              'text-[11.5px] font-semibold',
                              GATILHO_DISCRETO,
                            )}
                          >
                            <Plus size={10} className="shrink-0" aria-hidden />
                            Cargo
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                </th>

                {matriz.colunas.map((coluna) => {
                  const pessoas = matriz.pessoasEm(coluna.setorId, faixa.nivel);
                  return (
                    <CelulaDaGrade
                      key={coluna.setorId ?? 'sem-setor'}
                      setorId={coluna.setorId}
                      nomeDoSetor={coluna.nome}
                      faixa={faixa}
                      quem={quem}
                      arrastando={arrastando}
                    >
                      {/* Densidade do canvas (`:141`): 56px de piso, 4px
                          entre cartões, e a tinta de fundo que desbota com o
                          grau — igual a barra ao lado. O PISO e o RESPIRO
                          (`min-h-14`/`p-1.5`) agora vêm de `CelulaDaGrade`
                          (Tarefa 2 do A3b) -- duplicá-los aqui empilhava dois
                          `min-h-14`, e a célula vazia inchava para 68px em vez
                          dos 56px do mockup (`grade-hierarquia.spec.ts`,
                          "a celula vazia da grade nao incha"). Este `<div>`
                          só sobra para a tinta de fundo por faixa. */}
                      <div className={cn('flex h-full flex-col gap-1 rounded-[11px]', escala.fundo)}>
                        {pessoas.map((pessoa) => {
                          const veredito = podeArrastar(pessoa, quem);
                          return (
                            <CartaoDePessoa
                              key={pessoa.usuarioId}
                              pessoa={pessoa}
                              nomeDoSetor={coluna.nome}
                              corDoAnel={corDoSetor({ id: coluna.setorId, cor: coluna.cor })}
                              aoAbrir={aoAbrirPessoa}
                              podeMover={veredito.pode}
                              motivoDeNaoMover={veredito.motivo === null ? null : ROTULO_RECUSA[veredito.motivo]}
                            />
                          );
                        })}

                        {/* "+ Pessoa" — o gatilho DENTRO da célula, que já sabe
                            o setor e (quando a faixa tem um cargo só) o cargo.
                            Só na célula VAZIA, verbatim do spec B4: com gente
                            dentro, o chamado viraria ruído em toda célula da
                            matriz. Cabe nos 56px sem inchar a célula: 44 (piso
                            do dedo) + 2×5 de respiro = 54.

                            Some enquanto há alguém pego (Tarefa 2 do A3b): um
                            alvo de CLIQUE dentro de um alvo de SOLTURA confunde
                            os dois gestos — está no canvas. */}
                        {pessoas.length === 0 && criacao.podeCriarPessoa && !arrastando && (
                          <button
                            type="button"
                            onClick={() =>
                              criacao.aoCriarPessoa(coluna.setorId, cargoDeterminadoPelaFaixa(faixa))
                            }
                            data-criacao="pessoa"
                            // WCAG 2.5.3: "Pessoa" é PREFIXO do nome acessível.
                            aria-label={`Pessoa nova em ${coluna.nome}, ${rotuloFaixa}`}
                            className={cn(
                              'flex min-h-11 w-full items-center justify-center gap-1.5',
                              'rounded-[10px] border border-dashed border-accent bg-accent-soft/45',
                              'text-[11.5px] font-semibold text-accent-strong transition-colors',
                              'duration-[var(--duration-fast)] ease-glass hover:bg-accent-soft',
                              FOCO_VISIVEL,
                            )}
                          >
                            <Plus size={11} className="shrink-0" aria-hidden />
                            Pessoa
                          </button>
                        )}
                      </div>
                    </CelulaDaGrade>
                  );
                })}
                {/* Célula vazia sob a coluna fantasma "Novo setor" — mantém
                    uma célula por linha do cabeçalho. Some junto com a coluna
                    quando quem olha não é dono: uma `<td>` a mais que o
                    `<thead>` desalinha a tabela inteira. */}
                {criacao.podeCriarSetor && (
                  <td aria-hidden="true" className="px-1 py-1.5 align-top">
                    <div className="h-full min-h-14 rounded-[11px] border-[1.5px] border-dashed border-accent/15 bg-accent-soft/20" />
                  </td>
                )}
              </tr>
            );
          })}

          {/* ── A FAIXA QUE ABRE UM GRAU NOVO (canvas `:310-318`) ────────────
              A correção #3: sem ela, o eixo vertical da matriz só crescia por
              dentro do editor de um cargo que já existe. O gatilho fica na
              coluna dos graus — o lugar de todo controle daquele eixo — e a
              frase ao lado explica o que acontece com a matriz.

              Some inteiro para quem não pode criar cargo em grau nenhum: é o
              próprio `GatilhoDeGrauNovo` que devolve `null` (ele consulta
              `podeCriarCargoNoGrau`, nunca uma segunda régua). O `<tr>` em
              volta continua existindo com a frase, que é orientação e não
              oferta — mas só quando há gatilho, senão seria uma linha de
              explicação sobre uma ação que ninguém pode tomar. */}
          {matriz.faixas.length > 0 && (
            <FaixaDeGrauNovo matriz={matriz} criacao={criacao} colunasDeSetor={colunasDeSetor} />
          )}
        </tbody>
      </table>
    </div>
  );
}

/**
 * A última linha da grade. Separada em componente por uma razão de tipo, não
 * de estética: `GatilhoDeGrauNovo` devolve `null` quando quem olha não alcança
 * grau nenhum, e a linha inteira (a frase ao lado, a célula fantasma) tem de
 * sumir junto — o que exige perguntar ANTES de montar o `<tr>`. A pergunta é
 * feita ao MESMO predicado (`podeCriarCargoNoGrau`), nunca a uma cópia.
 */
function FaixaDeGrauNovo({
  matriz,
  criacao,
  colunasDeSetor,
}: {
  matriz: MatrizDaHierarquia;
  criacao: CriacaoNaHierarquia;
  colunasDeSetor: number;
}) {
  // A mesma pergunta que `GatilhoDeGrauNovo` faz por dentro para decidir se
  // existe — feita aqui ANTES de montar a linha, para a frase de apoio e a
  // célula fantasma sumirem junto com o gatilho.
  if (menorGrauAoAlcance(criacao) === null) return null;

  const gatilho = (
    <GatilhoDeGrauNovo
      matriz={matriz}
      criacao={criacao}
      renderGatilho={(abrir) => (
        <button
          type="button"
          onClick={abrir}
          data-criacao="grau"
          className={cn(
            'flex h-12 w-full items-center justify-center gap-1.5',
            'font-display text-[12.5px] font-semibold',
            GATILHO_ACENTO,
            FOCO_VISIVEL,
          )}
        >
          <Plus size={12} className="shrink-0" aria-hidden />
          Novo grau
        </button>
      )}
    />
  );

  return (
    <tr>
      <th scope="row" className="sticky left-0 z-10 bg-canvas py-1.5 pr-2 text-left align-top">
        <span className="sr-only" aria-hidden="true">
          Abrir um grau novo
        </span>
        {/* `flex flex-col` pelo MESMO motivo da coluna fantasma acima — a raiz
            de `CriacaoInline` é `inline-block` e o `w-full` do botão precisa de
            um container flex para esticar até a largura da coluna. */}
        <div className="flex flex-col">{gatilho}</div>
      </th>
      <td colSpan={colunasDeSetor} className="px-1 py-1.5 align-top">
        <p
          className={cn(
            'flex h-12 items-center justify-center rounded-[11px] border-[1.5px] border-dashed',
            'border-accent/15 bg-accent-soft/20 px-3 text-center text-[11.5px] text-text-muted',
          )}
        >
          Crie um cargo no grau que quiser — 4, 6, 7… — e a faixa dele aparece aqui.
        </p>
      </td>
      {criacao.podeCriarSetor && (
        <td aria-hidden="true" className="px-1 py-1.5 align-top">
          <div className="h-12 rounded-[11px] border-[1.5px] border-dashed border-accent/15 bg-accent-soft/20" />
        </td>
      )}
    </tr>
  );
}
