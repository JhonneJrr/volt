import { Link } from 'react-router-dom';
import { GlassCard } from '../../../components/ui';
import { RodapeTributosDaPrevia } from './RodapeTributosDaPrevia';
import {
  agruparTributos,
  formatarAliquota,
  retidoAMaior,
  rotuloRecolhimento,
  rotuloTributo,
  type LinhaDeTributo,
} from '../../../lib/fiscal';
import { ehTabelaAusente } from '../../../lib/tabelaAusente';
import { formatBRL, formatData } from '../../../lib/format';
import { paths } from '../../../routes/paths';

/**
 * O quadro "Tributos e retenções" da ficha de uma fatura (fase Fiscal, setor
 * 11 do `docs/MAPA-DE-PROCESSOS.md`: `11.2` cálculo de tributos e `11.3`
 * retenções na fonte). Spec §8.2 (a forma), §8.3 (os estados vazios) e §8.6
 * (de onde os dados vêm).
 *
 * ── UM componente, e é por isso que ele é arquivo próprio ────────────────────
 * A ficha da fatura aparece em DOIS lugares -- `FaturamentoPage` (bloco 3, as
 * faturas do período) e `FichaDoContrato` (seção 6, as faturas do contrato) --
 * e o rodapé da prévia mostra A MESMA CONTA com outra origem. Três cópias
 * divergiriam no primeiro ajuste, e o sintoma seria duas telas mostrando
 * líquidos diferentes para a mesma fatura.
 * 🔴 As TRÊS LINHAS DO FECHO (`Bruto` · `(−) Retenções` · `= Líquido previsto
 * a receber`) NÃO são reescritas aqui: elas vêm de `RodapeTributosDaPrevia`
 * (T9), o componente que as duas portas de emissão e o bloco Simular já
 * usam. O contrato dele é `Pick<ResultadoPrevia, 'total' | 'tributos'>`, e
 * `ResultadoPrevia['tributos']` É `LinhaDeTributo[]` -- a mesma forma que
 * este quadro lê de `fatura_tributos`, então a reutilização é direta.
 *
 * ── 🔴 A conta NÃO é reimplementada em TypeScript (§8.5) ─────────────────────
 * `agruparTributos` é a PORTA ÚNICA (ela descarta as gerações antigas por
 * dentro: `fatura_tributos` é *append-only* por geração e nada no PostgREST
 * recorta isso sozinho) e `liquidoPrevisto` só aceita a saída dela -- as duas
 * dentro de `RodapeTributosDaPrevia`. Nenhuma soma de tributo e nenhuma
 * multiplicação de base por alíquota é escrita neste arquivo: o que aparece
 * na coluna da direita é `valor`, como o servidor o gravou.
 *
 * ── 🔴 As duas naturezas NUNCA aparecem somadas ──────────────────────────────
 * NÃO existe "total de tributos" nesta tela. Um número que some o ISS
 * incidente com o IRRF retido não corresponde a nada: o primeiro a empresa
 * paga, o segundo o cliente já pagou por ela.
 *
 * ── 🔴 NADA aqui lê `parametros_fiscais` (§8.6) ──────────────────────────────
 * O operador financeiro tem `faturar` e não tem `parametrizar_fiscal`, e
 * `select` sob RLS FILTRA sem levantar: um embed voltaria `null` e o
 * cabeçalho omitiria o regime EM SILÊNCIO, justamente para quem mais precisa
 * dele. O regime e a vigência saem do SNAPSHOT da própria linha de
 * `fatura_tributos` (`regime`, `parametro_vigencia_inicio`), e o município e
 * o item da LC 116 saem da `explicacao` gravada.
 *
 * ── 🔴 `setor` é embed PARA-UM: `linha.setor?.nome`, SEM `[0]` ───────────────
 * A direção da FK decide a forma (`CLAUDE.md`), e para-um volta OBJETO. Ler
 * com `?.[0]` daria `undefined` para sempre e passaria em toda a suíte --
 * nenhum teste de rede mockada pega, só olhar a tela.
 *
 * ── Direção (`impeccable`) ───────────────────────────────────────────────────
 * Tudo quieto: selos tipográficos, NENHUMA cor categórica por
 * `recolhimento`, tabela de verdade com `<caption class="sr-only">`, casco
 * reusado das seções existentes. A única ênfase são as três linhas do fecho,
 * e ela é do `RodapeTributosDaPrevia`: é ali que o dono vê que o Painel
 * parou de prometer o que não entra.
 */

/** O texto fixo do rodapé (§8.2) -- a decisão mais fácil de reabrir por engano. */
const RODAPE_IRPJ_CSLL =
  'IRPJ e CSLL não aparecem aqui: são apurados por período (trimestre), não por documento. A retenção de 1% de CSLL que o cliente faz está na linha CSRF, acima.';

/**
 * Rótulo do `regime_tributario` no cabeçalho. Gêmeo do `rotuloRegime` de
 * `FiscalPage.tsx`: o mapa NÃO foi promovido a `lib/fiscal.ts` porque as
 * nove puras daquele arquivo são o contrato fechado da T1 e um rótulo de
 * enum de três valores não é apresentação de tributo nenhum. Se um quarto
 * regime nascer, os dois pontos mudam juntos -- está escrito nos dois.
 */
function rotuloRegime(regime: string): string {
  switch (regime) {
    case 'simples_nacional':
      return 'Simples Nacional';
    case 'lucro_presumido':
      return 'Lucro Presumido';
    case 'lucro_real':
      return 'Lucro Real';
    default:
      return regime;
  }
}

/**
 * A fatura tem MAIS DE UM setor? Só então a coluna de setor aparece (§8.2):
 * com um setor só ela não informa nada e só faz a tela mais larga. Conta
 * `setor_id` DISTINTOS e NÃO NULOS -- linhas sem setor (o incidente, que é
 * sobre a receita inteira) não são "um setor a mais".
 */
function temMaisDeUmSetor(linhas: readonly LinhaDeTributo[]): boolean {
  const setores = new Set(linhas.filter((l) => l.setor_id !== null).map((l) => l.setor_id));
  return setores.size > 1;
}

/**
 * Os estados vazios de §8.3 que ESTA tela decide, e cada um só com o que ela
 * legitimamente sabe.
 *
 * ⚠️ O quinto estado de §8.3 -- *"Esta empresa ainda não tem parâmetros
 * fiscais"* -- NÃO mora aqui, e a ausência é a decisão: a guarda 13 da `0062`
 * é fail-closed e RECUSA a emissão sem parâmetro, então uma fatura EMITIDA
 * nunca é prova de empresa sem parâmetro. Decidi-lo aqui exigiria ler
 * `parametros_fiscais`, que a policy recorta por `parametrizar_fiscal` e que
 * `select` sob RLS FILTRA sem levantar -- o operador financeiro veria "esta
 * empresa não tem parâmetros" sobre uma empresa parametrizada. Aquele estado
 * vive em `FiscalPage.tsx` (`fiscal-sem-parametros`, T10), onde quem olha
 * tem o verbo e a resposta é verdadeira.
 *
 * 🔴 E `'simples'` NÃO É UM ESTADO VAZIO DO QUADRO INTEIRO -- ele substitui a
 * ITEMIZAÇÃO DOS INCIDENTES, e só ela. **ISS retido EXISTE no Simples**: a
 * `0062` grava a linha no ramo `elsif v_regime = 'simples_nacional'`
 * (`0062_fiscal.sql:1288`, explicação `ISS retido pelo tomador — abata no
 * PGDAS da competência`), dentro do laço que carimba `natureza = 'retido'`, e
 * a tabela de decisão de §7.1 põe o Simples com ISS retido conforme §6.4.
 * ⚠️ Engolir o grupo "Retenções na fonte" e as três linhas do fecho aqui faria
 * o Painel PROMETER O QUE NÃO ENTRA para a empresa do Simples cujo tomador
 * retém o ISS -- exatamente a falha que F4 existe para matar, e o dinheiro só
 * reapareceria em Lançamentos, no título de retenção.
 */
type EstadoDoQuadro = 'sem-apuracao' | 'simples' | 'normal';

function estadoDoQuadro(linhas: readonly LinhaDeTributo[]): EstadoDoQuadro {
  if (linhas.length === 0) return 'sem-apuracao';
  return linhas[0].regime === 'simples_nacional' ? 'simples' : 'normal';
}

export function QuadroDeTributos({
  bruto,
  linhas,
  carregando,
  erro,
  clienteTemDocumento,
  testId,
}: {
  /** `fatura.total` -- o bruto continua na tela, acima do líquido (§8.2, F4). */
  bruto: number;
  /**
   * TODAS as gerações, como o serviço as devolve: quem recorta é
   * `agruparTributos`. Mutável (não `readonly`) porque é exatamente o que
   * `RodapeTributosDaPrevia` recebe em `resultado.tributos`.
   */
  linhas: LinhaDeTributo[] | undefined;
  carregando: boolean;
  erro: unknown;
  /**
   * `clientes.tem_documento` do tomador desta fatura (§8.3) -- a marca que o
   * gatilho da `0055` mantém e que TODO membro do espaço lê, dizendo SE o
   * documento existe sem dizer QUAL. `undefined` é "esta superfície não
   * sabe", e a tela então NÃO AFIRMA ausência: só `false` acende o aviso.
   */
  clienteTemDocumento?: boolean;
  testId: string;
}) {
  const vigentes = agruparTributos(linhas);
  // As linhas da geração vigente, na ordem em que o quadro as mostra --
  // reunidas só para o cabeçalho e para a contagem de setores, nunca somadas.
  const linhasVigentes = [...vigentes.incidentes, ...vigentes.retidos];
  const estado = estadoDoQuadro(linhasVigentes);
  const mostrarSetor = temMaisDeUmSetor(linhasVigentes);
  const colunas = mostrarSetor ? 3 : 2;
  const cabecalho = linhasVigentes[0] ?? null;
  const temISS = vigentes.incidentes.some((l) => l.tributo === 'iss') || vigentes.retidos.some((l) => l.tributo === 'iss');

  // 🔴 No Simples o parágrafo de §8.3 SUBSTITUI A ITEMIZAÇÃO DOS INCIDENTES --
  // eles estão mesmo dentro do DAS da competência. A RETENÇÃO NÃO: o ISS
  // retido pelo tomador existe no Simples (ver o docblock de
  // `estadoDoQuadro`), é dinheiro que o cliente segura, e por isso o grupo
  // "Retenções na fonte" e as três linhas do fecho continuam na tela.
  const ehSimples = estado === 'simples';
  const mostrarIncidentes = !ehSimples && vigentes.incidentes.length > 0;
  const mostrarRetidos = vigentes.retidos.length > 0;
  const mostrarConta = mostrarIncidentes || mostrarRetidos;

  return (
    <GlassCard padding="none" data-testid={testId} className="overflow-x-auto">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 p-4 sm:px-5">
        <h4 className="text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">Tributos e retenções</h4>
        {cabecalho ? (
          <span data-testid={`${testId}-snapshot`} className="num font-dado text-xs text-text-secondary">
            {rotuloRegime(cabecalho.regime)} · vigência {formatData(cabecalho.parametro_vigencia_inicio)}
          </span>
        ) : null}
      </div>

      {carregando ? (
        <div className="px-4 pb-4 sm:px-5" role="status" aria-live="polite">
          <span className="sr-only">Carregando os tributos desta fatura…</span>
          <div className="h-16 animate-pulse rounded-glass-sm bg-surface-sunken" />
        </div>
      ) : erro ? (
        <p role="alert" className="px-4 pb-4 text-sm text-negative sm:px-5">
          {ehTabelaAusente(erro)
            ? 'Esta área ainda não foi publicada nesta empresa. Fale com quem cuida do sistema.'
            : 'Não consegui carregar os tributos desta fatura agora.'}
        </p>
      ) : estado === 'sem-apuracao' ? (
        // §8.3 -- fatura anterior à fase. A guarda 13 da `0062` recusa emitir
        // sem parâmetro, então nenhuma linha só pode ser fatura de antes.
        <div className="flex flex-col gap-0.5 px-4 pb-4 text-sm sm:px-5">
          <p className="font-medium text-text-primary">Fatura emitida antes da parametrização fiscal.</p>
          <p className="text-text-secondary">Não há apuração para ela.</p>
        </div>
      ) : (
        <>
          {/* §8.3 -- fatura do Simples Nacional, texto literal. Ele fica ACIMA
              da tabela porque é a itemização dos incidentes, não o quadro
              inteiro: a retenção continua abaixo. */}
          {ehSimples ? (
            <div className="flex flex-col gap-0.5 px-4 pb-4 text-sm sm:px-5">
              <p className="font-medium text-text-primary">Simples Nacional.</p>
              <p className="text-text-secondary">
                Os tributos estão no DAS da competência — o Volt não os separa. Este regime não sofre retenção
                federal (IN RFB 765/2007; Lei 10.833/2003, art. 32) e fica fora do ano-teste de CBS e IBS em 2026
                (LC 214/2025, art. 348): os dois seguem dentro do DAS.
              </p>
            </div>
          ) : null}

          {mostrarConta ? (
            <table className="w-full min-w-[520px] border-collapse text-sm">
              <caption className="sr-only">
                {ehSimples
                  ? 'Retenções na fonte desta fatura do Simples Nacional — o que o cliente retém do pagamento. Os tributos incidentes estão no DAS da competência e não são itemizados aqui.'
                  : `Tributos e retenções desta fatura, apurados sob ${rotuloRegime(cabecalho?.regime ?? '')}: os tributos incidentes que a empresa recolhe e as retenções na fonte que o cliente retém, em dois grupos que nunca se somam.`}
              </caption>
              <thead>
                <tr className="num border-y border-border-glass text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">
                  <th scope="col" className="px-4 py-2 text-left sm:px-5">
                    Tributo
                  </th>
                  {mostrarSetor ? (
                    <th scope="col" className="px-3 py-2 text-left">
                      Setor
                    </th>
                  ) : null}
                  <th scope="col" className="px-4 py-2 text-right sm:px-5">
                    Valor
                  </th>
                </tr>
              </thead>

              <tbody>
                <tr className="border-b border-border-glass/60">
                  <th
                    scope="row"
                    colSpan={colunas - 1}
                    className="px-4 py-2.5 text-left font-medium text-text-primary sm:px-5"
                  >
                    Valor bruto da fatura
                  </th>
                  <td className="num font-dado px-4 py-2.5 text-right tabular-nums text-text-primary sm:px-5">
                    {formatBRL(bruto)}
                  </td>
                </tr>
              </tbody>

              {mostrarIncidentes ? (
                <GrupoDeTributos
                  titulo="Tributos incidentes (a empresa recolhe)"
                  linhas={vigentes.incidentes}
                  mostrarSetor={mostrarSetor}
                  colunas={colunas}
                />
              ) : null}
              <GrupoDeTributos
                titulo="Retenções na fonte (o cliente retém)"
                linhas={vigentes.retidos}
                mostrarSetor={mostrarSetor}
                colunas={colunas}
              />
            </table>
          ) : null}

          {mostrarConta ? (
            <div className="flex flex-col gap-3 p-4 sm:p-5">
              {/* 🔴 As três linhas do fecho, pelo componente compartilhado da T9 --
                  `Bruto` · `(−) Retenções` · `= Líquido previsto a receber`,
                  sobre a saída de `agruparTributos`. */}
              <RodapeTributosDaPrevia
                resultado={{ total: bruto, tributos: linhas ?? [] }}
                testId={`${testId}-fecho`}
              />

              {!temISS ? (
                // §8.3 -- ISS não parametrizado, texto literal, no MESMO padrão
                // tipográfico dos outros estados: o lead em `<p>` próprio.
                <div data-testid={`${testId}-sem-iss`} className="flex flex-col gap-0.5 text-xs">
                  <p className="font-medium text-text-primary">ISS não parametrizado.</p>
                  <p className="text-text-secondary">
                    Nenhum ISS foi calculado nesta fatura. Informe o município, o item da LC 116 e a alíquota nos
                    parâmetros fiscais.
                  </p>
                </div>
              ) : null}

              {clienteTemDocumento === false ? (
                // §8.3 -- o cliente não tem documento cadastrado, e a tela sabe
                // disso por `clientes.tem_documento` (a marca do gatilho da
                // 0055), NUNCA lendo `cliente_documentos`: aquela leitura exige
                // escopo `tudo` e faria a tela omitir o aviso EM SILÊNCIO
                // justamente para quem mais precisa dele.
                <p data-testid={`${testId}-sem-documento`} className="flex flex-wrap items-baseline gap-x-2 text-xs text-text-secondary">
                  <span>
                    Não dá para saber se este cliente é pessoa física ou jurídica, e é isso que decide a retenção na
                    fonte.
                  </span>
                  <Link
                    to={paths.empresaComercial}
                    className="rounded-control font-medium text-accent underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
                  >
                    Abrir cadastro do cliente
                  </Link>
                </p>
              ) : null}

              {/* Não no Simples: o rodapé manda ler "a linha CSRF, acima", e no
                  Simples ela não existe -- IRPJ e CSLL estão no DAS. */}
              {!ehSimples ? <p className="text-xs text-text-muted">{RODAPE_IRPJ_CSLL}</p> : null}
            </div>
          ) : null}
        </>
      )}
    </GlassCard>
  );
}

/**
 * Um grupo do quadro -- `<tbody>` próprio, com a linha-título em
 * `scope="rowgroup"` (ela rotula as LINHAS abaixo dela, não colunas: com
 * `colgroup` um leitor de tela anuncia a associação invertida, e nenhum
 * linter pega). Os dois grupos existem lado a lado e NUNCA somados
 * (§8.2): não há linha de subtotal aqui, e não existe "total de tributos".
 *
 * 🔴 A segunda linha do `retido_a_maior` EXPLICA, não soma: ela ocupa a
 * largura inteira e NÃO tem valor na coluna da direita. Pôr os R$ 75 ali
 * faria alguém subtraí-los duas vezes -- o líquido já deduziu os R$ 150 que
 * o cliente reteve, e o excedente é crédito da apuração do prestador, não
 * deste recebível (§4.10.2.2). Ela só aparece quando `retidoAMaior > 0`.
 */
function GrupoDeTributos({
  titulo,
  linhas,
  mostrarSetor,
  colunas,
}: {
  titulo: string;
  linhas: readonly LinhaDeTributo[];
  mostrarSetor: boolean;
  colunas: number;
}) {
  if (linhas.length === 0) return null;

  return (
    <tbody>
      <tr className="border-b border-border-glass/60 bg-surface-sunken/40">
        <th
          scope="rowgroup"
          colSpan={colunas}
          className="px-4 py-2 text-left text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase sm:px-5"
        >
          {titulo}
        </th>
      </tr>
      {linhas.map((linha, indice) => {
        const dispensa = rotuloRecolhimento(linha.recolhimento);
        const aMaior = retidoAMaior(linha);
        return (
          <ImagemDeLinha
            key={`${linha.tributo}-${indice}`}
            linha={linha}
            dispensa={dispensa}
            aMaior={aMaior}
            mostrarSetor={mostrarSetor}
            colunas={colunas}
          />
        );
      })}
    </tbody>
  );
}

/** Uma linha de tributo, mais a segunda linha do `retido_a_maior` quando ela existe. */
function ImagemDeLinha({
  linha,
  dispensa,
  aMaior,
  mostrarSetor,
  colunas,
}: {
  linha: LinhaDeTributo;
  dispensa: string;
  aMaior: number;
  mostrarSetor: boolean;
  colunas: number;
}) {
  return (
    <>
      <tr className="border-b border-border-glass/60 last:border-0">
        <th scope="row" className="px-4 py-2 text-left font-normal sm:px-5">
          <span className="num font-dado text-text-primary">
            {rotuloTributo(linha.tributo)} {formatarAliquota(linha.aliquota)}
          </span>
          {dispensa !== '' ? <span className="text-text-secondary"> · {dispensa}</span> : null}
          {linha.vencimento !== null ? (
            <span className="text-text-secondary"> · venc. {formatData(linha.vencimento)}</span>
          ) : null}
          {/* A `explicacao` GRAVADA (§8.6) -- é ela que traz o município e o
              item da LC 116 da linha de ISS, sem esta tela tocar
              `parametros_fiscais`. */}
          <span className="block text-xs text-text-muted">{linha.explicacao}</span>
        </th>
        {mostrarSetor ? (
          // 🔴 Embed PARA-UM: `linha.setor?.nome`, SEM `[0]`.
          <td className="px-3 py-2 text-left text-text-secondary">{linha.setor?.nome ?? 'sem setor'}</td>
        ) : null}
        <td className="num font-dado px-4 py-2 text-right tabular-nums text-text-primary sm:px-5">
          {formatBRL(Number(linha.valor))}
        </td>
      </tr>
      {aMaior > 0 ? (
        <tr className="border-b border-border-glass/60 last:border-0">
          {/* Largura inteira, SEM valor na coluna da direita: esta linha
              explica, não soma. `aMaior` vem em CENTAVOS da pura `retidoAMaior`
              (T1); `/ 100` é conversão de unidade para exibir, não conta de
              tributo. */}
          <td colSpan={colunas} className="px-4 pb-2 text-xs text-text-muted sm:px-5">
            dos quais {formatBRL(aMaior / 100)} foram recolhidos a maior após a nota de crédito — crédito do
            prestador, a compensar na apuração
          </td>
        </tr>
      ) : null}
    </>
  );
}
