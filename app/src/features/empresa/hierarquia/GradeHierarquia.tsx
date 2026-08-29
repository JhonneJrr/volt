/**
 * A grade: setores nas colunas, graus nas faixas, pessoas nas células.
 *
 * `<table>` de propósito — é uma matriz de verdade, e a semântica de tabela dá
 * de graça a navegação por leitor de tela (cabeçalho de linha e de coluna
 * anunciados junto da célula) que uma malha de `<div>` só simularia.
 *
 * A escala de autoridade (spec A2) vive aqui: grau mais forte tem numeral
 * maior, barra mais espessa e fundo de célula mais forte (`escalaDaFaixa`).
 * **Cor não participa** — ela é do setor (A1). A placa de cargo é um chip
 * afundado — fundo `surface-sunken`, texto `text-secondary`, tamanho variando
 * com o grau — a tradução do `.cg` do mockup aprovado (`matriz-v2.html:88`,
 * divergência #5 do realinhamento visual de 28/08). Não é mais `accent-soft`/
 * `accent-strong`: aquele par era acento demais para uma etiqueta que existe
 * em toda faixa da grade, e a Lista já tinha trocado por essa mesma razão
 * (`ListaHierarquia.tsx`, comentário junto da placa de cargo lá). O `<button>`
 * que a contém leva o piso de 44px; a placa, menor, vive dentro dele.
 */
import { Plus } from 'lucide-react';
import { cn } from '../../../components/ui/utils';
import { formatBRLSemCentavos } from '../../../lib/format';
import { CriacaoInline } from '../components/CriacaoInline';
import { CartaoDePessoa } from './CartaoDePessoa';
import { corDoSetor } from './corDoSetor';
import type { CriacaoNaHierarquia } from './autoridadeDeCriacao';
import type { FaixaDeGrau, MatrizDaHierarquia } from './montarMatriz';
import type { UUID } from '../../../types';

/**
 * ── CONTRASTE: NENHUM TEXTO DAQUI USA `opacity` ─────────────────────────────
 * O spec A6 ("AA conferido por medição, nunca por estimativa") não abre
 * exceção, e `grade-hierarquia.spec.ts` MEDE o pixel realmente pintado de todo
 * texto desta tela, nos dois temas (achado Important 2 da revisão final).
 * Esmaecer com `opacity` está proibido aqui — a contagem da placa usava
 * `opacity-60` e media 2,60:1 no claro. A separação visual vem de TAMANHO,
 * PESO e TOKEN DE COR, nunca de apagar o glifo.
 *
 * Esta tela usou `text-text-secondary` como exceção deliberada até a Tarefa 2
 * (commit `ba00291`): sob `.tema-empresa` o `--text-muted` de então valia
 * `#918dab` no claro e `#7d7996` no escuro — 3,18:1 e 4,03:1 sobre a
 * superfície branca/escura, reprovado nos DOIS temas. Era defeito do TOKEN,
 * válido para o Volt Empresa inteiro, não desta grade, então ela tomou
 * emprestado o token mais escuro para não nascer quebrada.
 *
 * A Tarefa 2 consertou o token (hoje `#605d71` no claro, `#9691b4` no
 * escuro), e a Tarefa 3 desfez a exceção: as cinco superfícies ESTRUTURAIS da
 * grade (canto, nome/contagem do cabeçalho de coluna, nome/contagem de "Sem
 * setor") voltaram a `text-text-muted`, o mesmo token do resto do Empresa. O
 * ponto mais apertado é o headcount dentro da placa de cargo, MEDIDO (não
 * calculado) em 4,99:1 no claro / 6,69:1 no escuro (`grade-hierarquia.spec.ts`,
 * anotação "contagem de pessoas na placa"). Passa o piso de 4,5:1 com folga
 * maior do que antes do realinhamento (28/08): o fundo por trás dele deixou
 * de ser `bg-accent-soft` e virou `bg-surface-sunken` (divergência #5, ver o
 * docblock do topo do arquivo) — remeça se esse fundo mudar de novo.
 *
 * `text-text-secondary` no NOME da placa (não no headcount) não é a mesma
 * exceção de acima ressuscitada: a placa nunca esteve entre as "cinco
 * superfícies estruturais" — usava `text-accent-strong` desde sempre, e virou
 * `text-text-secondary` na Tarefa de realinhamento por ser a tradução literal
 * do `.cg{color:var(--t2)}` do mockup aprovado, MEDIDO em 5,41:1 no claro /
 * 9,94:1 no escuro sobre `bg-surface-sunken` (mesmo teste, anotação "nome do
 * cargo na placa"). Ver `contraste-tokens.spec.ts` para o mesmo par medido de
 * novo, em fixture independente.
 *
 * A única exceção que resta é o travessão da faixa "sem cargo" em
 * `escalaDaFaixa`: `aria-hidden`, decorativo, sem informação nenhuma.
 */

/**
 * Escala por rank denso — nunca pelo número cru do grau. Cinco degraus, não
 * quatro: o mockup aprovado (`matriz-v2.html`, divergência #4 da tarefa de
 * realinhamento) varia a barra em cinco valores (`g1..g9` → opacidade
 * 100/62/42/26/15) e o fundo da célula acompanha (`b1..b9`). Com só quatro
 * baldes o rank 4 e o rank 5+ caíam no MESMO balde (opacidade 30 para os
 * dois) — em qualquer matriz com mais de quatro graus distintos as duas
 * faixas mais fracas ficavam visualmente idênticas, que é exatamente a
 * "uniforme" que o dono apontou. `fundo` é NOVO (a célula era chapada,
 * `bg-accent-soft/25` fixo, divergência #3): reaproveita o mesmo token
 * `accent-soft` do resto do app — nunca uma cor nova — só variando a fração
 * de opacidade com o rank, no mesmo sentido da barra.
 */
function escalaDaFaixa(faixa: FaixaDeGrau): { numeral: string; placa: string; barra: string; fundo: string } {
  if (faixa.nivel === null) {
    return {
      numeral: 'text-sm text-text-muted',
      placa: 'text-[11px] font-medium',
      barra: 'w-[3px] opacity-15',
      fundo: 'bg-accent-soft/10',
    };
  }
  const fracao = faixa.totalDeFaixas <= 1 ? 0 : (faixa.posicao - 1) / (faixa.totalDeFaixas - 1);
  if (fracao < 0.2) {
    return {
      numeral: 'text-2xl',
      placa: 'text-[13.5px] font-bold',
      barra: 'w-[5px] opacity-100',
      fundo: 'bg-accent-soft',
    };
  }
  if (fracao < 0.4) {
    return {
      numeral: 'text-xl',
      placa: 'text-[13px] font-semibold',
      barra: 'w-1 opacity-[62%]',
      fundo: 'bg-accent-soft/70',
    };
  }
  if (fracao < 0.6) {
    return {
      numeral: 'text-lg',
      placa: 'text-xs font-semibold',
      barra: 'w-1 opacity-[42%]',
      fundo: 'bg-accent-soft/45',
    };
  }
  if (fracao < 0.8) {
    return {
      numeral: 'text-base',
      placa: 'text-[11.5px] font-medium',
      barra: 'w-[3px] opacity-[26%]',
      fundo: 'bg-accent-soft/25',
    };
  }
  return {
    numeral: 'text-sm',
    placa: 'text-[11px] font-medium',
    barra: 'w-[3px] opacity-15',
    fundo: 'bg-accent-soft/10',
  };
}

/**
 * O visual comum aos três gatilhos de criação: caixa TRACEJADA com texto em
 * `text-text-muted` — tradução direta do `--t3` que o mockup dá a `.plus`,
 * `.addcg` e `.addp` (`matriz-v2.html:75,92,120`), e o mesmo vocabulário que a
 * coluna "Sem setor" já usa nesta grade (e a Lista no cabeçalho de grupo) para
 * "aqui ainda não há entidade nenhuma". No hover/foco acende em acento, que é
 * o `.plus.on` / `.addp.show` do mockup (`:77,122`).
 *
 * ⚠️ **O ponto mais apertado de AA da tela nova é o gatilho de PESSOA**: ele
 * vive DENTRO da célula, e o fundo dela é a tinta de acento que fica mais
 * forte quanto mais alto o grau (`escalaDaFaixa.fundo`). MEDIDO sobre a tinta
 * mais forte (`bg-accent-soft` cheio, faixa de topo): **4,72:1 no claro /
 * 5,47:1 no escuro** — passa, com pouca margem no claro. Se essa tinta
 * escurecer, REMEÇA antes de assumir que continua passando;
 * `criacao-na-grade.spec.ts` mede os três nos dois temas a cada rodada.
 *
 * A cor mora AQUI, uma vez, e nunca sobreposta por fora: `cn()` deste projeto
 * é `join(' ')` puro, então um `text-*` passado por cima desta constante NÃO
 * vence — quem decide entre duas utilitárias de `color` é a ordem no CSS
 * gerado, não a ordem na string.
 *
 * O piso de 44px também não está aqui: a caixa que precisa medir 44px é
 * diferente em cada gatilho (o `<button>` inteiro no setor e na pessoa; no
 * cargo, o `<button>` em volta do chip pequeno, exatamente como as placas de
 * cargo vizinhas já fazem).
 */
const GATILHO_DE_CRIACAO = cn(
  'rounded-glass-sm border border-dashed border-border-glass-strong text-text-muted',
  'transition-colors duration-[var(--duration-fast)] ease-glass',
  'hover:border-accent hover:bg-accent-soft hover:text-accent-strong',
);

/** Foco visível, idêntico ao dos alvos que já existem na grade. */
const FOCO_VISIVEL = 'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2';

/**
 * `data-criacao="setor|cargo|pessoa"` nos três gatilhos — mesma família do
 * `data-hierarquia` da raiz da página. Não é enfeite de teste: o piso de AA
 * é medido por `corDoTextoPintadoDe`, que recebe um SELETOR CSS (não um
 * `Locator`), e sem uma âncora estável o alvo do contraste teria de ser uma
 * cadeia de `>` sobre a estrutura interna do `CriacaoInline` — que quebra na
 * primeira mudança daquele componente e mede outra coisa em silêncio.
 */

/**
 * O cargo que a POSIÇÃO determina, para o pré-preenchimento do diálogo de
 * pessoa. Uma faixa é um GRAU, e um grau pode ter vários cargos (0044 permite
 * empate) — com dois, "aquele cargo" simplesmente não existe, e chutar o
 * primeiro seria inventar dado que o clique não disse. Nesse caso o diálogo
 * abre com o setor preenchido e o cargo em aberto, que é a leitura honesta da
 * posição. Zero cargos (a faixa "Sem cargo definido") cai no mesmo `null`.
 */
function cargoDeterminadoPelaFaixa(faixa: FaixaDeGrau): UUID | null {
  return faixa.cargos.length === 1 ? faixa.cargos[0].id : null;
}

/**
 * ── OS TRÊS PONTOS DE CRIAÇÃO (spec A3, "criar é onde você clica") ──────────
 * Cada eixo cria o seu, e a POSIÇÃO já é o dado: setor na coluna fantasma à
 * direita do cabeçalho, cargo no fim da faixa do grau (que já sabe o nível), e
 * pessoa dentro da célula (que já sabe o setor e — quando a faixa tem um cargo
 * só — o cargo). Nenhum formulário pergunta de novo o que o clique respondeu.
 *
 * **Todo gatilho leva rótulo em TEXTO.** O mockup aprovado usa um "+" mudo
 * (`.plus`/`.addcg`/`.addp`, `matriz-v2.html:75,92,120`); o spec A3 registra o
 * corolário medido com o próprio dono, DEPOIS do mockup: um "+" sem rótulo
 * **não é descoberto** — ele não achou o de criar setor e perguntou onde
 * ficava. Onde os dois discordam, o achado medido vence, e é a única
 * divergência deliberada desta tarefa em relação ao mockup (a coluna fantasma
 * deixa de ter os 56px fixos de lá, porque o rótulo não cabe neles).
 *
 * As travas de autoridade NÃO moram aqui: chegam prontas em `criacao`
 * (`autoridadeDeCriacao.ts`), o mesmo objeto que a Lista recebe — duas cópias
 * de uma regra de segurança divergiriam em silêncio. Se quem olha não pode, o
 * gatilho não é renderizado (nem `disabled`, nem escondido por CSS).
 */
export function GradeHierarquia({
  matriz,
  aoAbrirSetor,
  aoAbrirCargo,
  aoAbrirPessoa,
  gastoPorSetorId,
  criacao,
}: {
  matriz: MatrizDaHierarquia;
  aoAbrirSetor: (setorId: UUID) => void;
  aoAbrirCargo: (cargoId: UUID) => void;
  aoAbrirPessoa: (usuarioId: UUID) => void;
  /** Os três pontos de criação, já com as travas resolvidas — ver acima. */
  criacao: CriacaoNaHierarquia;
  /**
   * Gasto do período (reais, só SAÍDAS) por `setorId` -- `null` = a coluna
   * "Sem setor" também usa a chave `null` (mesmo balde de `gastoPorSetor`,
   * `lib/agregacao.ts`). O Map inteiro é `null` enquanto a query de
   * transações do período ainda está em voo (Tarefa 3, B2): omitir o gasto
   * até ele ser dado real, não afirmar "R$ 0,00" que pode não ser verdade --
   * mesma disciplina que `useMatrizDaHierarquia` já segue para "0 pessoas".
   */
  gastoPorSetorId: ReadonlyMap<UUID | null, number> | null;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[860px] border-separate border-spacing-0">
        <caption className="sr-only">
          Pessoas da empresa por setor e por grau. Cada coluna é um setor, cada linha é um grau.
        </caption>
        <thead>
          <tr>
            {/* Largura fixa de 186px e as setas (divergência #1 do
                realinhamento ao mockup, `matriz-v2.html:199`): sem elas o
                rótulo lê como uma etiqueta única ("GRAU · SETOR"), não como
                a leitura dos dois eixos da matriz que o "↓"/"→" dão de
                graça. */}
            {/* ── B7.2, A EMPRESA GRANDE: o cabeçalho de faixa fica FIXO ──────
                O wrapper `overflow-x-auto` já contém a rolagem (provado em
                `grade-hierarquia.spec.ts`, fixture de 8 setores), mas rolar
                levava junto a coluna dos graus — e sem ela cada célula fica
                sem a metade vertical da sua coordenada: numa empresa de 9+
                setores você chega na coluna 7 sem saber mais em que grau está.
                `sticky left-0` prende a coluna dos graus; `bg-canvas` (o MESMO
                token que o `<main>` de `AppShellEmpresa` pinta) é obrigatório,
                senão as células passariam VISÍVEIS por baixo dela.
                O canto leva `z-20` e as faixas `z-10` — ambos acima das
                células, que não são posicionadas. */}
            <th scope="col" className="sticky left-0 z-20 w-[186px] bg-canvas pr-4 pb-3 text-left align-bottom">
              <span className="text-[10px] font-bold tracking-[0.11em] text-text-muted uppercase">
                Grau ↓ · Setor →
              </span>
            </th>
            {matriz.colunas.map((coluna) => (
              <th key={coluna.setorId ?? 'sem-setor'} scope="col" className="px-1 pb-3 align-bottom">
                {coluna.setorId === null ? (
                  <div
                    className={cn(
                      'min-w-[172px] rounded-glass-sm border border-dashed',
                      'border-border-glass-strong px-3 py-2 text-left',
                    )}
                  >
                    {/* `min-w-[172px]` (divergência #6): sem largura mínima
                        própria, "Sem setor" é o único cabeçalho da linha que
                        não é um `<button class="w-full">` -- com layout
                        `auto` de tabela, a coluna sem esse piso tanto podia
                        encolher quanto (com poucos setores reais) esticar
                        para dominar a tela. O mockup dá a MESMA largura
                        mínima às duas variantes via uma única classe `.set`
                        (`matriz-v2.html:69`); aqui são dois ramos por causa
                        do `<button>`/`<div>`, então o número se repete. */}
                    {/* A coluna "Sem setor" continua sendo a mais discreta das
                        colunas — o que a distingue é a borda tracejada, não um
                        cinza mais fraco no nome ou na contagem (ambos usam o
                        mesmo `text-text-muted` do resto do Empresa). */}
                    <span className="block text-[13px] font-semibold text-text-muted">
                      {coluna.nome}
                    </span>
                    <span className="text-[10.5px] text-text-muted">
                      {coluna.quantidade === 1 ? '1 pessoa' : `${coluna.quantidade} pessoas`}
                    </span>
                    {/* Gasto do período (B2, Tarefa 3) -- só depois de resolvido
                        (ver o comentário do prop `gastoPorSetorId` acima).
                        `block` de propósito (conserto do Bug 1, 28/08): sem
                        ele, a contagem e o gasto são dois `<span>` inline que
                        só quebravam de linha por ACASO, quando a coluna era
                        estreita demais para caber os dois -- numa coluna
                        larga eles colavam ("1 pessoaR$ 2.301.296.213"). Com
                        `block`, o gasto sempre cai para a própria linha,
                        qualquer que seja a largura. */}
                    {gastoPorSetorId !== null && (
                      <span className="block text-[10.5px] text-text-muted">
                        {formatBRLSemCentavos(gastoPorSetorId.get(coluna.setorId) ?? 0)}
                      </span>
                    )}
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
                      'relative flex min-h-11 w-full min-w-[172px] flex-col justify-center overflow-hidden',
                      'rounded-glass-sm border border-border-glass bg-surface py-2 pr-3 pl-4',
                      'text-left shadow-glass-sm transition-colors',
                      'duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
                      'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                    )}
                  >
                    <span
                      aria-hidden
                      className="absolute inset-y-0 left-0 w-1"
                      style={{ backgroundColor: corDoSetor({ id: coluna.setorId, cor: coluna.cor }) }}
                    />
                    <span className="block truncate text-[13px] font-semibold text-text-primary">
                      {coluna.nome}
                    </span>
                    <span className="text-[10.5px] text-text-muted">
                      {coluna.quantidade === 1 ? '1 pessoa' : `${coluna.quantidade} pessoas`}
                    </span>
                    {/* Gasto do período (B2, Tarefa 3) -- terceiro `<span>`
                        DEPOIS da contagem, de propósito: o teste de
                        contraste já existente (`grade-hierarquia.spec.ts`,
                        seletor "`.truncate + span`") mira o irmão IMEDIATO
                        do nome -- inserir o gasto ali quebraria aquele
                        alvo. Como sufixo, o seletor antigo continua achando
                        a contagem, intocado.

                        `block` de propósito (conserto do Bug 1, 28/08),
                        pela MESMA razão do ramo "Sem setor" -- não porque
                        este `<button>` já colava na tela (o próprio
                        `flex-col` do botão já "blockifica" os `<span>`
                        filhos e os empilha, então este ramo nunca reproduziu
                        o "1 pessoaR$ 2.301.296.213" que o dono viu). É
                        defensivo: deixa o empilhamento EXPLÍCITO em vez de
                        depender do container flex por acaso, para o dia em
                        que o `flex-col` do botão mudar. Como só acrescenta
                        uma classe ao MESMO `<span>`, sem mexer na ordem dos
                        irmãos, o alvo do teste de contraste continua
                        intocado. */}
                    {gastoPorSetorId !== null && (
                      <span className="block text-[10.5px] text-text-muted">
                        {formatBRLSemCentavos(gastoPorSetorId.get(coluna.setorId) ?? 0)}
                      </span>
                    )}
                  </button>
                )}
              </th>
            ))}
            {/* A COLUNA FANTASMA "Novo setor" (divergência #7 do
                realinhamento ao mockup + Tarefa 2 do A3a). A coluna nasceu na
                tarefa de design com o botão `disabled`; aqui ela ganha o
                handler e o RÓTULO EM TEXTO.

                Duas divergências deliberadas do mockup, as duas registradas
                no docblock do componente: o `.plus` de lá é um "+" mudo de
                56px de coluna (`matriz-v2.html:74-76,205`), e (1) o spec A3
                exige rótulo em texto, que não cabe em 56px -- a coluna passa
                a ser dimensionada pelo conteúdo; (2) o botão deixa de existir
                para quem não é dono, em vez de aparecer desabilitado:
                `setores_insert` (0030) é privilégio do dono, e um botão morto
                na tela é a mesma promessa falsa que "oferecer o que o
                servidor recusa". */}
            {criacao.podeCriarSetor && (
              <th scope="col" className="pb-3 pl-1.5 align-bottom">
                <CriacaoInline
                  rotulo="setor"
                  aoCriar={criacao.aoCriarSetor}
                  // A coluna fantasma é a MAIS À DIREITA da tabela, e a tabela
                  // vive num wrapper `overflow-x-auto` (que por CSS clipa nos
                  // dois eixos). Um painel de 288px ancorado à esquerda estoura
                  // a borda direita do container, que ganha rolagem e salta de
                  // lado quando o `focus()` do campo o traz para a vista —
                  // justo no gatilho que o dono não conseguia achar. Ancorado
                  // pela direita, ele cresce para dentro da tabela.
                  ancora={{ x: 'direita' }}
                  renderGatilho={(abrir) => (
                    <button
                      type="button"
                      onClick={abrir}
                      data-criacao="setor"
                      className={cn(
                        'flex min-h-11 items-center gap-1.5 px-3 text-[13px] font-semibold whitespace-nowrap',
                        GATILHO_DE_CRIACAO,
                        FOCO_VISIVEL,
                      )}
                    >
                      <Plus size={14} aria-hidden />
                      Novo setor
                    </button>
                  )}
                />
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {matriz.faixas.map((faixa, indiceDaFaixa) => {
            const escala = escalaDaFaixa(faixa);
            const rotuloFaixa = faixa.nivel === null ? 'Sem cargo definido' : `Grau ${faixa.nivel}`;
            // `const` local, e não `faixa.nivel` direto: é o que deixa o
            // TypeScript estreitar `number | null` para `number` DENTRO do
            // callback de `aoCriar` -- com a propriedade, o estreitamento se
            // perde na fronteira da closure e sobraria um `as number`.
            const nivelDaFaixa = faixa.nivel;
            // Mesmo problema do gatilho de setor, no eixo VERTICAL: o wrapper
            // `overflow-x-auto` da tabela também clipa embaixo, e a altura do
            // container é a da própria tabela — um painel aberto para baixo nas
            // faixas do FIM não tem tabela abaixo dele para ocupar.
            //
            // A régua é o espaço que sobra, não "é a última": o painel mede
            // ~155px e uma faixa ~70px, então com menos de TRÊS faixas abaixo
            // ele não cabe para baixo. (Medido: com uma faixa abaixo, o painel
            // estourava a borda de baixo em 73px.)
            //
            // ⚠️ Não é solução geral, e o limite está medido em
            // `criacao-na-grade.spec.ts`: numa grade de 2-3 faixas a tabela
            // inteira é mais curta que o painel e ele não cabe de lado nenhum.
            // A solução geral é ancorar fora do fluxo (portal), que mexeria em
            // componente compartilhado e está fora do escopo desta fase.
            const faixasAbaixo = matriz.faixas.length - 1 - indiceDaFaixa;
            const abrirParaCima = faixasAbaixo < 3;
            return (
              <tr key={faixa.nivel ?? 'sem-cargo'}>
                {/* `aria-label` no `<th>` dá o nome acessível conciso do
                    cabeçalho de linha ("Grau 3"). Sem ele, o nome acessível
                    vira a concatenação de todo texto da célula (o rótulo do
                    `sr-only` mais os `aria-label` de cada placa de cargo
                    daquela faixa) — verboso e repetido a cada célula da
                    linha, já que `scope="row"` faz o leitor de tela repetir
                    o cabeçalho ao navegar pela tabela.

                    O `sr-only` abaixo continua existindo como o único texto
                    de VERDADE no DOM (a barra e o numeral são `aria-hidden`,
                    e "3" sozinho não diz "Grau 3") porque `grade-
                    hierarquia.spec.ts` o lê por `getByText`. Ele leva
                    `aria-hidden="true"` para não duplicar o anúncio do
                    `aria-label` do `<th>` na árvore de acessibilidade —
                    continua "visível" para o Playwright (`sr-only` é
                    `position: absolute`, não `display: none`), só some para
                    tecnologia assistiva.

                    Ele é filho DIRETO do `<th>` por causa do oxlint: aninhado
                    dentro do `<div>` (profundidade 3), `jsx-a11y(control-has-
                    associated-label)` não o enxergava e acusava o cabeçalho
                    como controle sem rótulo. `sr-only` é `position: absolute`,
                    então sair do flex não muda um pixel. */}
                {/* `sticky left-0 z-10 bg-canvas`: ver o comentário do canto,
                    no `<thead>`. É a metade do B7.2 que faltava — a rolagem
                    horizontal já estava contida no wrapper. */}
                <th
                  scope="row"
                  className="sticky left-0 z-10 bg-canvas py-1.5 pr-3 text-left align-top"
                  aria-label={rotuloFaixa}
                >
                  <span className="sr-only" aria-hidden="true">
                    {rotuloFaixa}
                  </span>
                  <div className="flex items-start gap-2.5 pt-1">
                    <span
                      aria-hidden
                      className={cn('shrink-0 self-stretch rounded-sm bg-accent', escala.barra)}
                    />
                    <span
                      aria-hidden
                      className={cn(
                        'w-7 shrink-0 text-right font-numero leading-none font-bold text-text-primary',
                        escala.numeral,
                      )}
                    >
                      {faixa.nivel ?? '—'}
                    </span>
                    {/* `<div>`, não `<span>` (Tarefa 2): o gatilho "Novo cargo
                        neste grau" é um `CriacaoInline`, cuja raiz é um
                        `<div class="relative inline-block">` — `<div>` dentro
                        de `<span>` é aninhamento inválido. Como este elemento
                        é filho de um container `flex`, ele já era blockificado
                        antes: a troca não move um pixel, e os seletores dos
                        testes miram `th > div > span` (a barra) e
                        `th button > span` (a placa), nenhum dos dois este nó. */}
                    <div className="min-w-0">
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
                          className={cn(
                            'mr-1.5 mb-0.5 inline-flex min-h-11 items-center rounded-glass-sm',
                            'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                          )}
                        >
                          <span
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-glass-sm bg-surface-sunken',
                              'px-2.5 py-1 font-display text-text-secondary',
                              escala.placa,
                            )}
                          >
                            {cargo.nome}
                            {/* O headcount é conteúdo de primeira classe (spec
                                B3), não decoração: ele fica secundário pelo
                                tamanho, pelo `font-numero` e pelo token
                                neutro ao lado do violeta do nome — nunca por
                                `opacity`, que o media em 2,60:1. */}
                            <span className="font-numero text-[10px] font-semibold text-text-muted">
                              {faixa.quantidadePorCargo.get(cargo.id) ?? 0}
                            </span>
                          </span>
                        </button>
                      ))}

                      {/* "Novo cargo neste grau" — o gatilho de cargo, no FIM
                          da faixa (`.addcg` do mockup, `matriz-v2.html:92`,
                          que vem logo depois dos chips de cargo). O grau JÁ
                          VEM PREENCHIDO: é o ponto da decisão A3 — criar aqui
                          sabe o nível, e nenhum formulário volta a perguntar.

                          `podeCriarCargoNoGrau` (não um booleano solto) porque
                          a trava tem DOIS eixos: o verbo e o grau. Um delegado
                          de grau 3 pode criar no grau 4 e não no 2, então a
                          faixa 2 não pode oferecer o gatilho — nem a faixa
                          "Sem cargo definido", que não é grau nenhum. */}
                      {nivelDaFaixa !== null && criacao.podeCriarCargoNoGrau(nivelDaFaixa) && (
                        <CriacaoInline
                          rotulo="cargo"
                          aoCriar={(nome) => criacao.aoCriarCargo(nivelDaFaixa, nome)}
                          ancora={abrirParaCima ? { y: 'acima' } : undefined}
                          renderGatilho={(abrir) => (
                            <button
                              type="button"
                              onClick={abrir}
                              data-criacao="cargo"
                              // WCAG 2.5.3 "Label in Name" (nível A): o nome
                              // acessível tem de CONTER o texto visível, senão
                              // quem usa controle por voz diz o que lê na tela
                              // ("novo cargo neste grau") e o comando não casa.
                              // Era `Novo cargo no ${rotuloFaixa}` — o visível
                              // não era subconjunto do acessível. O gatilho
                              // irmão de pessoa sempre acertou ("Nova pessoa
                              // em X, Grau N" contém "Nova pessoa"); este é o
                              // mesmo formato: texto visível, depois a posição.
                              aria-label={`Novo cargo neste grau, ${rotuloFaixa}`}
                              className={cn(
                                'mr-1.5 mb-0.5 inline-flex min-h-11 items-center rounded-glass-sm',
                                FOCO_VISIVEL,
                              )}
                            >
                              <span
                                className={cn(
                                  'inline-flex items-center gap-1 px-2.5 py-1 text-left',
                                  'font-display text-[11.5px] font-medium',
                                  GATILHO_DE_CRIACAO,
                                )}
                              >
                                <Plus size={12} className="shrink-0" aria-hidden />
                                Novo cargo neste grau
                              </span>
                            </button>
                          )}
                        />
                      )}
                    </div>
                  </div>
                </th>

                {matriz.colunas.map((coluna) => {
                  const pessoas = matriz.pessoasEm(coluna.setorId, faixa.nivel);
                  return (
                    <td key={coluna.setorId ?? 'sem-setor'} className="px-1 py-[5px] align-top">
                      {/* Densidade (divergência #2): `min-h-14` = 56px e
                          `p-[5px]` batem exatamente com `.cell` do mockup
                          (`matriz-v2.html:98`), contra os 52px/4px de antes --
                          era o "muito espaço morto" que o dono apontou.
                          `escala.fundo` (divergência #3) troca o chapado
                          `bg-accent-soft/25` fixo por uma tinta que desbota
                          com o grau, igual a barra ao lado. */}
                      <div
                        className={cn(
                          'flex min-h-14 flex-col gap-[5px] rounded-glass-sm p-[5px]',
                          escala.fundo,
                        )}
                      >
                        {pessoas.map((pessoa) => (
                          <CartaoDePessoa
                            key={pessoa.usuarioId}
                            pessoa={pessoa}
                            nomeDoSetor={coluna.nome}
                            corDoAnel={corDoSetor({ id: coluna.setorId, cor: coluna.cor })}
                            aoAbrir={aoAbrirPessoa}
                          />
                        ))}

                        {/* "Nova pessoa" — o terceiro gatilho, DENTRO da
                            célula, que já sabe o setor e (quando a faixa tem
                            um cargo só) o cargo. Só na célula VAZIA, verbatim
                            do spec B4: "Célula vazia oferece '+ pessoa'". Com
                            gente dentro, o convite viraria ruído em toda
                            célula da matriz — e o caminho de admitir alguém
                            para um lugar já ocupado continua sendo o mesmo
                            gatilho na célula vizinha vazia ou a aba Pessoas.

                            Cabe nos 56px do mockup sem inchar a célula: 44
                            (piso do dedo) + 2×5 de `p-[5px]` = 54. A densidade
                            que o dono aprovou fica de pé, e o buraco da matriz
                            deixa de ser espaço morto. */}
                        {pessoas.length === 0 && criacao.podeCriarPessoa && (
                          <button
                            type="button"
                            onClick={() =>
                              criacao.aoCriarPessoa(coluna.setorId, cargoDeterminadoPelaFaixa(faixa))
                            }
                            data-criacao="pessoa"
                            aria-label={`Nova pessoa em ${coluna.nome}, ${rotuloFaixa}`}
                            className={cn(
                              'flex min-h-11 w-full items-center justify-center gap-1',
                              'text-[11.5px] font-medium',
                              GATILHO_DE_CRIACAO,
                              FOCO_VISIVEL,
                            )}
                          >
                            <Plus size={12} className="shrink-0" aria-hidden />
                            Nova pessoa
                          </button>
                        )}
                      </div>
                    </td>
                  );
                })}
                {/* Célula vazia sob a coluna fantasma "Novo setor"
                    (divergência #7) -- mantém uma célula por linha do
                    cabeçalho, como o mockup faz (`matriz-v2.html:218` etc.).
                    Some junto com a coluna quando quem olha não é dono: uma
                    `<td>` a mais que o `<thead>` desalinha a tabela inteira. */}
                {criacao.podeCriarSetor && <td aria-hidden="true" />}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
