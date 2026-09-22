import { useId, useMemo, useState } from 'react';
import { CalendarClock, CheckCircle2, Clock } from 'lucide-react';
import { CLASSE_SELECT_VIDRO, GlassCard, Input, Recolhivel, cn } from '../../../../components/ui';
import { formatBRL, formatDiaMes } from '../../../../lib/format';
import { useEspacoAtivo } from '../../../../lib/espacoAtivoContexto';
import {
  conferirComOBanco,
  corteDoExtrato,
  montarExtrato,
  pendentesDaConta,
  separarAgendados,
  vesperaDe,
} from '../../../../lib/extrato';
import type { LinhaDoExtrato } from '../../../../lib/extrato';
import {
  useCategorias,
  useContas,
  useExtratoDaConta,
  useFusoDoEspaco,
  useHojeDoEspaco,
  usePosicaoDeCaixa,
  useSaldoEfetivadoDaConta,
  useSetores,
  useTitulosEmAberto,
} from '../../../../lib/hooks';
import { OPCOES_DE_PERIODO, janelaDoPeriodo } from '../../../../lib/periodoDoExtrato';
import type { PeriodoDoExtrato } from '../../../../lib/periodoDoExtrato';
import { TELA_CONTAS } from '../../blocosDeContas';
import { CabecalhoDeBloco } from './CabecalhoDeBloco';
import { resumoDoExtrato } from './resumosDeBloco';

/**
 * Bloco 3 — Extrato da conta selecionada (`12.4`). Mockup aprovado, bloco (e)
 * (`docs/superpowers/mockups/2026-09-16-contas-fusao-aprovado.html:509-590`):
 * filtros com rótulo `.rotulo` (mono, caixa-alta, espaçado), o nome da conta
 * na legenda, e a tabela Data · Movimento · Categoria · setor · Nasceu de ·
 * Valor · Situação.
 *
 * 🔴 O EXTRATO É O DINHEIRO QUE ANDOU NA CONTA (T21 rodada 1, spec §4.2:
 * "extrato... nunca valor cru"), com a MESMA definição de
 * `saldo_efetivado_da_conta` (0068:179-212) — é por isso que ele fecha com o
 * bloco 1. As duas pernas (`lib/extrato.ts`, `montarExtrato`):
 * (a) cada BAIXA nesta conta, na `data_baixa`, por principal + juros + multa;
 * (b) cada lançamento efetivado desta conta SEM baixa, pelo `valor`.
 * Título com baixa aparece pelas baixas, nunca também pelo face.
 *
 * Os títulos PENDENTES da conta ficam numa seção separada, marcada
 * "Pendente", pelo SALDO da view `titulos_em_aberto` — nunca o face.
 *
 * 🔴 O EXTRATO FECHA (rodada 2, modelo de mercado do extrato bancário):
 * SALDO ANTERIOR → movimentos → SALDO FINAL. Os dois saldos vêm do BANCO
 * (`saldo_efetivado_da_conta`, 0068 bloco 6): o anterior na VÉSPERA do início
 * da janela, o final no CORTE. O corte é HOJE (nunca depois): o bloco 1 apura
 * até `v_hoje`, e o saldo final daqui é o mesmo número para a mesma conta.
 * Movimento efetivado com data depois de hoje aparece à parte, como
 * "Agendado", fora do saldo final. `conferirComOBanco` confere que as linhas
 * fecham com os dois saldos, e a tela avisa quando não fecham (teto de linhas).
 * A paridade real com a função SQL mora em `tests/extrato-paridade-banco.spec.ts`.
 *
 * Cada lista respeita o teto de 1.000 linhas do PostgREST e a tela DIZ, lista
 * por lista (movimentos e pendentes), quando bate nele.
 *
 * 🔴 O "HOJE" É O DO ESPAÇO (rodada 3), não o de São Paulo fixo: o fuso do
 * calendário padrão (`calendarios_expediente.fuso`, a coluna que
 * `hoje_no_espaco` lê) vai para `hojeNoFuso` (`lib/hojeNoEspaco.ts`) por
 * `useHojeDoEspaco` — que reconfere o instante na virada do dia (M6) —, com
 * paridade provada contra a função SQL em `tests/hoje-no-espaco-paridade.spec.ts`.
 * E, por cima, o CRUZAMENTO: quando o corte é hoje, o saldo final tem de ser o
 * efetivado da mesma conta em `posicao_de_caixa` (bloco 1). Se divergirem, a
 * tela avisa (`data-extrato-diverge-do-bloco-1`) — nunca dois números
 * incoerentes em silêncio.
 *
 * Data de negócio: a janela sai do hoje do espaço por
 * `janelaDoPeriodo`, pura — nunca `new Date()` do navegador.
 *
 * ⚠️ Quem rola é a `window`: a ÚNICA exceção é `overflow-x: auto` na tabela
 * (`data-rolagem-x`). Alvo de 44px e anel de foco: `Input` e
 * `CLASSE_SELECT_VIDRO` (h-11, `focus:ring-2`).
 *
 * `contaId` é a conta que o bloco abre selecionada; nulo = a primeira ativa.
 */

const TETO_DO_POSTGREST = 1000;

type Situacao = 'todas' | 'efetivadas' | 'agendadas' | 'pendentes';

const OPCOES_DE_SITUACAO: { id: Situacao; rotulo: string }[] = [
  { id: 'todas', rotulo: 'Todas' },
  { id: 'efetivadas', rotulo: 'Efetivadas' },
  { id: 'agendadas', rotulo: 'Agendadas' },
  { id: 'pendentes', rotulo: 'Pendentes' },
];

/** O `.rotulo` do mockup, com os tokens do app. */
const CLASSE_ROTULO = 'font-dado text-[10px] font-medium tracking-[0.16em] text-text-secondary uppercase';

export function ExtratoDaConta({ contaId }: { contaId: string | null }) {
  const idConta = useId();
  const idPeriodo = useId();
  const idSituacao = useId();
  const idBusca = useId();

  const { espacoId } = useEspacoAtivo();
  const contas = useContas();
  const { data: setores } = useSetores(espacoId);
  const { data: categorias } = useCategorias();

  const [escolhida, setEscolhida] = useState<string | null>(contaId);
  const [periodo, setPeriodo] = useState<PeriodoDoExtrato>('mes');
  const [situacao, setSituacao] = useState<Situacao>('todas');
  const [busca, setBusca] = useState('');

  const contasAtivas = useMemo(() => (contas.data ?? []).filter((c) => !c.arquivada), [contas.data]);
  const contaAtual = escolhida ?? contasAtivas[0]?.id ?? null;
  const nomeDaConta = contasAtivas.find((c) => c.id === contaAtual)?.nome ?? '';

  //  O DIA sai do fuso do espaço. Enquanto o fuso não chega, o extrato está
  //  carregando; fuso que o ICU do navegador não conhece vira ERRO de tela,
  //  nunca um dia inventado.
  //
  //  🔴 M6 da revisão final: era um `useState(() => new Date())` — o instante
  //  CONGELAVA na montagem. Uma aba aberta na virada do dia seguia cortando o
  //  extrato em ontem enquanto `posicao_de_caixa` (que o banco apura a cada
  //  pedido) já era de hoje, e o cruzamento acusava divergência falsa.
  //  `useHojeDoEspaco` reconfere o instante no foco, na volta da aba e a cada
  //  minuto, e só troca quando o DIA do espaço mudou.
  const fuso = useFusoDoEspaco();
  const posicao = usePosicaoDeCaixa();
  const { hoje: hojeISO, isError: fusoInvalido } = useHojeDoEspaco();
  //  Sem o hoje do espaço ainda, a janela usa uma data-sentinela e as consultas
  //  ficam desligadas (`contaParaConsultar` nula) — nada é pedido com o dia errado.
  const janela = useMemo(() => janelaDoPeriodo(periodo, hojeISO ?? '1970-01-01'), [periodo, hojeISO]);
  const contaParaConsultar = hojeISO === null ? null : contaAtual;
  const { baixas, diretos } = useExtratoDaConta(contaParaConsultar, janela);
  const pendentesAReceber = useTitulosEmAberto('entrada');
  const pendentesAPagar = useTitulosEmAberto('saida');

  const setorPorId = useMemo(() => new Map((setores ?? []).map((s) => [s.id, s.nome])), [setores]);
  const categoriaPorId = useMemo(() => new Map((categorias ?? []).map((c) => [c.id, c.nome])), [categorias]);

  const efetivadas = useMemo(
    () => montarExtrato({ baixas: baixas.data ?? [], diretos: diretos.data ?? [] }),
    [baixas.data, diretos.data],
  );
  const corte = corteDoExtrato(janela, hojeISO ?? '1970-01-01');
  const vespera = vesperaDe(janela.dataInicio);
  const saldoAnterior = useSaldoEfetivadoDaConta(contaParaConsultar, vespera);
  const saldoFinal = useSaldoEfetivadoDaConta(contaParaConsultar, corte);
  //  O CRUZAMENTO com o bloco 1: `posicao_de_caixa` devolve, por conta,
  //  `saldo_efetivado_da_conta(conta, hoje_no_espaco)`. Quando o corte do
  //  extrato é hoje, os dois são o MESMO número — ou algo está errado (o fuso,
  //  o instante, ou o dado mudou entre as leituras) e a tela diz isso.
  const efetivadoNoBloco1 = posicao.data?.find((l) => l.contaId === contaAtual)?.saldoEfetivado;
  const divergeDoBloco1 =
    hojeISO !== null &&
    corte === hojeISO &&
    saldoFinal.data !== undefined &&
    efetivadoNoBloco1 !== undefined &&
    Math.round(saldoFinal.data * 100) !== Math.round(efetivadoNoBloco1 * 100);
  const { movimentos, agendados } = useMemo(() => separarAgendados(efetivadas, corte), [efetivadas, corte]);
  const conferencia =
    saldoAnterior.data !== undefined && saldoFinal.data !== undefined
      ? conferirComOBanco(saldoAnterior.data, movimentos, saldoFinal.data)
      : null;

  const pendentes = useMemo(
    () =>
      contaAtual === null
        ? []
        : pendentesDaConta([...(pendentesAReceber.data ?? []), ...(pendentesAPagar.data ?? [])], contaAtual, janela),
    [pendentesAReceber.data, pendentesAPagar.data, contaAtual, janela],
  );

  const bate = (l: LinhaDoExtrato) => {
    const termo = busca.trim().toLocaleLowerCase('pt-BR');
    if (!termo) return true;
    return [
      l.descricao,
      l.categoria_id ? categoriaPorId.get(l.categoria_id) ?? '' : '',
      l.setor_id ? setorPorId.get(l.setor_id) ?? '' : '',
      l.nasceuDe,
    ]
      .join(' ')
      .toLocaleLowerCase('pt-BR')
      .includes(termo);
  };
  const mostra = (s: Situacao) => situacao === 'todas' || situacao === s;
  const visiveisMovimentos = mostra('efetivadas') ? movimentos.filter(bate) : [];
  const visiveisAgendados = mostra('agendadas') ? agendados.filter(bate) : [];
  const visiveisPendentes = mostra('pendentes') ? pendentes.filter(bate) : [];

  const consultas = [fuso, baixas, diretos, pendentesAReceber, pendentesAPagar, saldoAnterior, saldoFinal];
  const erro = contas.isError || fusoInvalido || (contaAtual !== null && consultas.some((q) => q.isError));
  const carregando = contas.isPending || (contaAtual !== null && consultas.some((q) => q.isPending));
  //  O teto, LISTA POR LISTA: as duas pernas do extrato e as duas leituras de
  //  pendentes (que vêm do espaço inteiro e são recortadas por conta aqui).
  const tetoNosMovimentos =
    (baixas.data?.length ?? 0) >= TETO_DO_POSTGREST || (diretos.data?.length ?? 0) >= TETO_DO_POSTGREST;
  const tetoNosPendentes =
    (pendentesAReceber.data?.length ?? 0) >= TETO_DO_POSTGREST ||
    (pendentesAPagar.data?.length ?? 0) >= TETO_DO_POSTGREST;

  const nomeDaCategoriaESetor = (l: LinhaDoExtrato) =>
    [l.categoria_id ? categoriaPorId.get(l.categoria_id) : null, l.setor_id ? setorPorId.get(l.setor_id) : null]
      .filter(Boolean)
      .join(' · ') || '—';

  //  O RESUMO do bloco recolhido sai do que o extrato JÁ tem em mãos, e depende
  //  de TODAS as consultas dele: `erro` e `carregando` são os mesmos do corpo
  //  (contas, fuso, as duas pernas do extrato, as duas leituras de pendentes e os
  //  dois saldos do banco). Sem isso "0 movimentos" apareceria enquanto uma perna
  //  ainda carrega.
  //  ⚠️ Os movimentos contados são os do PERÍODO (`movimentos`), não os
  //  `visiveisMovimentos` filtrados pela busca e pela situação: o saldo final ao
  //  lado é o do período inteiro, e "nenhum movimento" por causa de uma busca
  //  digitada seria uma frase falsa com o bloco fechado.
  const resumo = resumoDoExtrato({
    erro,
    carregando,
    nomeDaConta: contaAtual === null ? null : nomeDaConta || null,
    movimentos: movimentos.length,
    saldoFinal: saldoFinal.data ?? null,
    //  As duas fontes dos movimentos, e só elas: o aviso "parou no limite" do
    //  corpo aberto nasce da MESMA condição (`tetoNosMovimentos`).
    parouNoLimite: tetoNosMovimentos,
  });

  const cabecalho = (
    <CabecalhoDeBloco
      id="t-extrato"
      titulo="Extrato por conta"
      legenda={nomeDaConta || 'movimento com procedência'}
      codigo="12.4"
      texto="conciliação bancária"
    />
  );

  return (
    <section data-bloco="extrato" aria-labelledby="t-extrato" className="flex flex-col gap-3">
      <Recolhivel tela={TELA_CONTAS} bloco="extrato" idDoCabecalho="t-extrato" cabecalho={cabecalho} resumo={resumo}>
        <GlassCard padding="sm" className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor={idBusca} className={CLASSE_ROTULO}>
                Buscar no extrato
              </label>
              <Input
                id={idBusca}
                type="search"
                placeholder="Descrição, categoria, setor ou origem"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={idConta} className={CLASSE_ROTULO}>
                Conta
              </label>
              <select
                id={idConta}
                value={contaAtual ?? ''}
                onChange={(e) => setEscolhida(e.target.value || null)}
                disabled={contasAtivas.length === 0}
                className={CLASSE_SELECT_VIDRO}
              >
                {contasAtivas.length === 0 ? <option value="">Nenhuma conta</option> : null}
                {contasAtivas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={idPeriodo} className={CLASSE_ROTULO}>
                Período
              </label>
              <select
                id={idPeriodo}
                value={periodo}
                onChange={(e) => setPeriodo(e.target.value as PeriodoDoExtrato)}
                className={CLASSE_SELECT_VIDRO}
              >
                {OPCOES_DE_PERIODO.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.rotulo}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={idSituacao} className={CLASSE_ROTULO}>
                Situação
              </label>
              <select
                id={idSituacao}
                value={situacao}
                onChange={(e) => setSituacao(e.target.value as Situacao)}
                className={CLASSE_SELECT_VIDRO}
              >
                {OPCOES_DE_SITUACAO.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.rotulo}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {erro ? (
            <p role="alert" className="text-sm text-negative">
              Não consegui carregar o extrato agora. Recarregue a página.
            </p>
          ) : carregando ? (
            <div role="status" aria-live="polite" className="h-40 animate-pulse rounded-glass-sm bg-surface motion-reduce:animate-none">
              <span className="sr-only">Carregando o extrato…</span>
            </div>
          ) : contaAtual === null ? (
            <p className="text-sm text-text-secondary">Nenhuma conta ativa para mostrar o extrato.</p>
          ) : (
            <div data-rolagem-x className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-sm">
                <caption className="sr-only">
                  Extrato da conta {nomeDaConta}: saldo anterior, movimentos com a origem de cada um e saldo final;
                  depois os agendados e os títulos pendentes pelo saldo em aberto
                </caption>
                <thead>
                  <tr>
                    {['Data', 'Movimento', 'Categoria · setor', 'Nasceu de', 'Valor', 'Situação'].map((c) => (
                      <th
                        key={c}
                        scope="col"
                        className={cn(
                          'border-b border-border-glass-strong bg-surface-sunken px-2.5 py-2 font-dado text-[10px] font-semibold tracking-[0.12em] whitespace-nowrap text-text-secondary uppercase',
                          c === 'Valor' ? 'text-right' : 'text-left',
                        )}
                      >
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                {mostra('efetivadas') ? (
                  <tbody>
                    <LinhaDeSaldo marca="data-saldo-anterior" rotulo="Saldo anterior" data={vespera} valor={saldoAnterior.data} />
                    {visiveisMovimentos.length > 0 ? (
                      visiveisMovimentos.map((l) => (
                        <Linha key={l.chave} linha={l} categoriaESetor={nomeDaCategoriaESetor(l)} />
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6} className="px-2.5 py-3 text-sm text-text-secondary">
                          {movimentos.length === 0
                            ? 'Nenhum movimento efetivado nesta conta no período.'
                            : 'Nada no extrato bate com a busca.'}
                        </td>
                      </tr>
                    )}
                    <LinhaDeSaldo marca="data-saldo-final" rotulo="Saldo final" data={corte} valor={saldoFinal.data} />
                    {busca.trim() ? (
                      <tr>
                        <td colSpan={6} className="px-2.5 py-1.5 text-xs text-text-muted">
                          Com a busca ativa, as linhas visíveis são parte do período; os dois saldos são do período inteiro.
                        </td>
                      </tr>
                    ) : null}
                    {divergeDoBloco1 ? (
                      <tr>
                        <td data-extrato-diverge-do-bloco-1 colSpan={6} className="px-2.5 py-2 text-xs text-negative">
                          O saldo final deste extrato ({formatBRL(saldoFinal.data)}) não bate com o saldo efetivado da
                          mesma conta na posição de caixa ({formatBRL(efetivadoNoBloco1)}). Recarregue a página antes de
                          usar qualquer um dos dois.
                        </td>
                      </tr>
                    ) : null}
                    {conferencia && !conferencia.fecha ? (
                      <tr>
                        <td data-extrato-nao-fecha colSpan={6} className="px-2.5 py-2 text-xs text-negative">
                          As linhas deste período não fecham com o saldo do banco (falta alguma linha na consulta).
                          Os dois saldos acima são os do banco; encurte o período para ver todos os movimentos.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                ) : null}
                {visiveisAgendados.length > 0 ? (
                  <tbody data-secao-agendados>
                    <tr>
                      <th
                        colSpan={6}
                        scope="colgroup"
                        className="border-b border-border-glass bg-surface-sunken px-2.5 py-1.5 text-left font-dado text-[10px] font-semibold tracking-[0.12em] text-text-secondary uppercase"
                      >
                        Agendado · efetivado com data depois de hoje, fora do saldo final
                      </th>
                    </tr>
                    {visiveisAgendados.map((l) => (
                      <Linha key={l.chave} linha={l} categoriaESetor={nomeDaCategoriaESetor(l)} />
                    ))}
                  </tbody>
                ) : null}
                {visiveisPendentes.length > 0 ? (
                  <tbody data-secao-pendentes>
                    <tr>
                      <th
                        colSpan={6}
                        scope="colgroup"
                        className="border-b border-border-glass bg-surface-sunken px-2.5 py-1.5 text-left font-dado text-[10px] font-semibold tracking-[0.12em] text-alerta uppercase"
                      >
                        A realizar · títulos pendentes pelo saldo em aberto
                      </th>
                    </tr>
                    {visiveisPendentes.map((l) => (
                      <Linha key={l.chave} linha={l} categoriaESetor={nomeDaCategoriaESetor(l)} />
                    ))}
                  </tbody>
                ) : null}
              </table>
            </div>
          )}

          {!erro && !carregando && contaAtual !== null ? (
            <div className="flex flex-col gap-0.5 font-dado text-[11px] text-text-muted">
              <p data-contagem-movimentos>
                Movimentos: {visiveisMovimentos.length} de {movimentos.length} · agendados: {visiveisAgendados.length} de{' '}
                {agendados.length}
                {tetoNosMovimentos ? ' — a consulta de movimentos parou no limite de 1.000 linhas; encurte o período' : ''}
              </p>
              <p data-contagem-pendentes>
                Pendentes: {visiveisPendentes.length} de {pendentes.length}
                {tetoNosPendentes
                  ? ' — a consulta de pendentes parou no limite de 1.000 linhas; parte deles pode não estar aqui'
                  : ''}
              </p>
            </div>
          ) : null}
        </GlassCard>
      </Recolhivel>
    </section>
  );
}

/** Saldo anterior / saldo final: número do BANCO, nunca soma do cliente. */
function LinhaDeSaldo({
  marca,
  rotulo,
  data,
  valor,
}: {
  marca: 'data-saldo-anterior' | 'data-saldo-final';
  rotulo: string;
  data: string;
  valor: number | undefined;
}) {
  return (
    <tr {...{ [marca]: '' }} className="border-b border-border-glass-strong bg-surface-sunken/60">
      <td className="px-2.5 py-2 font-dado text-xs whitespace-nowrap text-text-secondary">
        <time dateTime={data}>{formatDiaMes(data)}</time>
      </td>
      <td colSpan={3} className="px-2.5 py-2 font-dado text-[10px] font-semibold tracking-[0.12em] text-text-secondary uppercase">
        {rotulo}
      </td>
      <td data-saldo-valor className="num px-2.5 py-2 text-right font-dado font-bold whitespace-nowrap text-text-primary">
        {valor === undefined ? '—' : formatBRL(valor)}
      </td>
      <td className="px-2.5 py-2 text-xs whitespace-nowrap text-text-muted">do banco</td>
    </tr>
  );
}

function Linha({ linha: l, categoriaESetor }: { linha: LinhaDoExtrato; categoriaESetor: string }) {
  const entrada = l.tipo === 'entrada';
  const centavos = Math.round(l.valor * 100) * (entrada ? 1 : -1);
  return (
    <tr
      data-linha-extrato
      data-situacao={l.situacao}
      data-centavos={centavos}
      className="border-b border-border-glass align-top transition-colors hover:bg-surface-hover motion-reduce:transition-none"
    >
      <td className="px-2.5 py-2 font-dado text-xs whitespace-nowrap text-text-secondary">
        <time dateTime={l.data}>{formatDiaMes(l.data)}</time>
      </td>
      <td className="px-2.5 py-2 font-medium text-text-primary">{l.descricao || 'Sem descrição'}</td>
      <td className="px-2.5 py-2 text-xs text-text-secondary">{categoriaESetor}</td>
      <td className="px-2.5 py-2 text-xs text-text-secondary">{l.nasceuDe}</td>
      <td
        className={cn(
          'num px-2.5 py-2 text-right font-dado font-semibold whitespace-nowrap',
          entrada ? 'text-positive' : 'text-negative',
        )}
      >
        {entrada ? '+' : '−'} {formatBRL(l.valor)}
      </td>
      <td className="px-2.5 py-2 text-xs whitespace-nowrap">
        {l.situacao === 'efetivada' ? (
          <span className="inline-flex items-center gap-1 text-positive">
            <CheckCircle2 size={14} aria-hidden /> Efetivada
          </span>
        ) : l.situacao === 'agendada' ? (
          <span className="inline-flex items-center gap-1 text-text-secondary">
            <CalendarClock size={14} aria-hidden /> Agendada
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-alerta">
            <Clock size={14} aria-hidden /> Pendente
          </span>
        )}
      </td>
    </tr>
  );
}
