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
import { cn } from '../../../components/ui/utils';
import { formatBRLSemCentavos } from '../../../lib/format';
import { CartaoDePessoa } from './CartaoDePessoa';
import { corDoSetor } from './corDoSetor';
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

export function GradeHierarquia({
  matriz,
  aoAbrirSetor,
  aoAbrirCargo,
  aoAbrirPessoa,
  gastoPorSetorId,
}: {
  matriz: MatrizDaHierarquia;
  aoAbrirSetor: (setorId: UUID) => void;
  aoAbrirCargo: (cargoId: UUID) => void;
  aoAbrirPessoa: (usuarioId: UUID) => void;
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
            <th scope="col" className="w-[186px] pr-4 pb-3 text-left align-bottom">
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
            {/* Coluna "+ Novo setor" (divergência #7): só a coluna e o botão,
                no piso de 44px do mockup (`.plus`, `matriz-v2.html:75`) --
                SEM handler. Ligar o "+" é a Tarefa 2 do A3a, que vem depois
                desta tarefa de realinhamento visual; construir o fluxo aqui
                atropelaria essa tarefa. `disabled` deixa a intenção
                inequívoca (não é "esqueceram o onClick"), e o teste do piso
                de 44px (`grade-hierarquia.spec.ts`) mede a caixa de todo
                `button`/`a` da tabela, disabled ou não -- o botão precisa do
                mesmo tamanho que teria ligado. */}
            <th scope="col" className="w-14 pb-3 pl-1.5 align-bottom">
              <button
                type="button"
                disabled
                aria-label="Novo setor"
                title="Novo setor"
                className={cn(
                  'flex size-11 items-center justify-center rounded-glass-sm border border-dashed',
                  'border-border-glass-strong text-lg text-text-muted disabled:cursor-not-allowed',
                )}
              >
                +
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          {matriz.faixas.map((faixa) => {
            const escala = escalaDaFaixa(faixa);
            const rotuloFaixa = faixa.nivel === null ? 'Sem cargo definido' : `Grau ${faixa.nivel}`;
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
                <th scope="row" className="py-1.5 pr-3 text-left align-top" aria-label={rotuloFaixa}>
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
                    <span className="min-w-0">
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
                    </span>
                  </div>
                </th>

                {matriz.colunas.map((coluna) => (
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
                      {matriz.pessoasEm(coluna.setorId, faixa.nivel).map((pessoa) => (
                        <CartaoDePessoa
                          key={pessoa.usuarioId}
                          pessoa={pessoa}
                          nomeDoSetor={coluna.nome}
                          corDoAnel={corDoSetor({ id: coluna.setorId, cor: coluna.cor })}
                          aoAbrir={aoAbrirPessoa}
                        />
                      ))}
                    </div>
                  </td>
                ))}
                {/* Célula vazia sob a coluna "+ Novo setor" (divergência #7)
                    -- mantém uma célula por linha do cabeçalho, como o
                    mockup faz (`matriz-v2.html:218` etc.); sem conteúdo
                    algum, porque a linha não tem ação de setor. */}
                <td aria-hidden="true" />
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
