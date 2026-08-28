/**
 * A grade: setores nas colunas, graus nas faixas, pessoas nas células.
 *
 * `<table>` de propósito — é uma matriz de verdade, e a semântica de tabela dá
 * de graça a navegação por leitor de tela (cabeçalho de linha e de coluna
 * anunciados junto da célula) que uma malha de `<div>` só simularia.
 *
 * A escala de autoridade (spec A2) vive aqui: grau mais forte tem numeral
 * maior e barra mais espessa. **Cor não participa** — ela é do setor (A1). A
 * placa de cargo é a opção C aprovada pelo dono: fundo `accent-soft`, texto
 * `accent-strong`, tamanho variando com o grau. O `<button>` que a contém leva
 * o piso de 44px; a placa, menor, vive dentro dele.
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
 * escuro), e esta tarefa (3) desfez a exceção: as cinco superfícies da grade
 * voltaram a `text-text-muted`, o mesmo token do resto do Empresa. O ponto
 * mais apertado é o headcount dentro da placa de cargo (`bg-accent-soft`
 * sobre `--bg-base`) — MEDIDO (não calculado) em 4,72:1 no claro / 5,47:1 no
 * escuro (`grade-hierarquia.spec.ts`, anotação "contagem de pessoas na
 * placa"). Passa o piso de 4,5:1, mas por pouco: foi ESTE par que calibrou o
 * valor final de `--text-muted` em `index.css`. Se o token clarear de novo no
 * futuro, é aqui que quebra primeiro — meça antes de mexer nele.
 *
 * A única exceção que resta é o travessão da faixa "sem cargo" em
 * `escalaDaFaixa`: `aria-hidden`, decorativo, sem informação nenhuma.
 */

/** Escala por rank denso — nunca pelo número cru do grau. */
function escalaDaFaixa(faixa: FaixaDeGrau): { numeral: string; placa: string; barra: string } {
  if (faixa.nivel === null) {
    return {
      numeral: 'text-sm text-text-muted',
      placa: 'text-[11px] font-medium',
      barra: 'w-[3px] opacity-15',
    };
  }
  const fracao = faixa.totalDeFaixas <= 1 ? 0 : (faixa.posicao - 1) / (faixa.totalDeFaixas - 1);
  if (fracao < 0.25) {
    return { numeral: 'text-2xl', placa: 'text-[13.5px] font-bold', barra: 'w-[5px] opacity-100' };
  }
  if (fracao < 0.5) {
    return { numeral: 'text-xl', placa: 'text-[13px] font-semibold', barra: 'w-1 opacity-75' };
  }
  if (fracao < 0.75) {
    return { numeral: 'text-lg', placa: 'text-xs font-semibold', barra: 'w-1 opacity-50' };
  }
  return { numeral: 'text-base', placa: 'text-[11.5px] font-medium', barra: 'w-[3px] opacity-30' };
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
            <th scope="col" className="w-52 pr-3 pb-3 text-left align-bottom">
              <span className="text-[10px] font-bold tracking-[0.11em] text-text-muted uppercase">
                Grau · Setor
              </span>
            </th>
            {matriz.colunas.map((coluna) => (
              <th key={coluna.setorId ?? 'sem-setor'} scope="col" className="px-1 pb-3 align-bottom">
                {coluna.setorId === null ? (
                  <div className="rounded-glass-sm border border-dashed border-border-glass-strong px-3 py-2 text-left">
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
                        (ver o comentário do prop `gastoPorSetorId` acima). */}
                    {gastoPorSetorId !== null && (
                      <span className="text-[10.5px] text-text-muted">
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
                      'relative flex min-h-11 w-full flex-col justify-center overflow-hidden',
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
                        a contagem, intocado. */}
                    {gastoPorSetorId !== null && (
                      <span className="text-[10.5px] text-text-muted">
                        {formatBRLSemCentavos(gastoPorSetorId.get(coluna.setorId) ?? 0)}
                      </span>
                    )}
                  </button>
                )}
              </th>
            ))}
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
                              'inline-flex items-center gap-1.5 rounded-glass-sm bg-accent-soft',
                              'px-2.5 py-1 font-display text-accent-strong',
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
                  <td key={coluna.setorId ?? 'sem-setor'} className="px-1 py-1 align-top">
                    <div className="flex min-h-[52px] flex-col gap-1 rounded-glass-sm bg-accent-soft/25 p-1">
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
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
