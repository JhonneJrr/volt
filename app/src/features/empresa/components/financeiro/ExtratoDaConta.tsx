import { useId, useMemo, useState } from 'react';
import { CheckCircle2, Clock } from 'lucide-react';
import { CLASSE_SELECT_VIDRO, GlassCard, Input, cn } from '../../../../components/ui';
import { formatBRL, formatDiaMes, hojeBrasilISO } from '../../../../lib/format';
import { useEspacoAtivo } from '../../../../lib/espacoAtivoContexto';
import { montarExtrato, pendentesDaConta } from '../../../../lib/extrato';
import type { LinhaDoExtrato } from '../../../../lib/extrato';
import { useCategorias, useContas, useExtratoDaConta, useSetores, useTitulosEmAberto } from '../../../../lib/hooks';
import { OPCOES_DE_PERIODO, janelaDoPeriodo } from '../../../../lib/periodoDoExtrato';
import type { PeriodoDoExtrato } from '../../../../lib/periodoDoExtrato';
import { CabecalhoDeBloco } from './CabecalhoDeBloco';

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
 * NENHUM TOTAL: o extrato lista; o saldo é o bloco 1, do banco. Cada perna
 * respeita o teto de 1.000 linhas do PostgREST e a tela DIZ quando bate nele.
 *
 * Data de negócio: a janela sai de `hojeBrasilISO()` (fuso de São Paulo) por
 * `janelaDoPeriodo`, pura — nunca `new Date()` do navegador.
 *
 * ⚠️ Quem rola é a `window`: a ÚNICA exceção é `overflow-x: auto` na tabela
 * (`data-rolagem-x`). Alvo de 44px e anel de foco: `Input` e
 * `CLASSE_SELECT_VIDRO` (h-11, `focus:ring-2`).
 *
 * `contaId` é a conta que o bloco abre selecionada; nulo = a primeira ativa.
 */

const TETO_DO_POSTGREST = 1000;

type Situacao = 'todas' | 'efetivadas' | 'pendentes';

const OPCOES_DE_SITUACAO: { id: Situacao; rotulo: string }[] = [
  { id: 'todas', rotulo: 'Todas' },
  { id: 'efetivadas', rotulo: 'Efetivadas' },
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

  const hojeISO = useMemo(hojeBrasilISO, []);
  const janela = useMemo(() => janelaDoPeriodo(periodo, hojeISO), [periodo, hojeISO]);
  const { baixas, diretos } = useExtratoDaConta(contaAtual, janela);
  const pendentesAReceber = useTitulosEmAberto('entrada');
  const pendentesAPagar = useTitulosEmAberto('saida');

  const setorPorId = useMemo(() => new Map((setores ?? []).map((s) => [s.id, s.nome])), [setores]);
  const categoriaPorId = useMemo(() => new Map((categorias ?? []).map((c) => [c.id, c.nome])), [categorias]);

  const efetivadas = useMemo(
    () => montarExtrato({ baixas: baixas.data ?? [], diretos: diretos.data ?? [] }),
    [baixas.data, diretos.data],
  );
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
  const visiveisEfetivadas = situacao === 'pendentes' ? [] : efetivadas.filter(bate);
  const visiveisPendentes = situacao === 'efetivadas' ? [] : pendentes.filter(bate);

  const consultas = [baixas, diretos, pendentesAReceber, pendentesAPagar];
  const erro = contas.isError || (contaAtual !== null && consultas.some((q) => q.isError));
  const carregando = contas.isPending || (contaAtual !== null && consultas.some((q) => q.isPending));
  const total = efetivadas.length + pendentes.length;
  const bateuNoTeto = (baixas.data?.length ?? 0) >= TETO_DO_POSTGREST || (diretos.data?.length ?? 0) >= TETO_DO_POSTGREST;

  const nomeDaCategoriaESetor = (l: LinhaDoExtrato) =>
    [l.categoria_id ? categoriaPorId.get(l.categoria_id) : null, l.setor_id ? setorPorId.get(l.setor_id) : null]
      .filter(Boolean)
      .join(' · ') || '—';

  return (
    <section data-bloco="extrato" aria-labelledby="t-extrato" className="flex flex-col gap-3">
      <CabecalhoDeBloco
        id="t-extrato"
        titulo="Extrato por conta"
        legenda={nomeDaConta || 'movimento com procedência'}
        codigo="12.4"
        texto="conciliação bancária"
      />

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
        ) : total === 0 ? (
          <p className="text-sm text-text-secondary">Nenhum movimento nesta conta no período escolhido.</p>
        ) : visiveisEfetivadas.length + visiveisPendentes.length === 0 ? (
          <p className="text-sm text-text-secondary">Nada no extrato bate com os filtros escolhidos.</p>
        ) : (
          <div data-rolagem-x className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-sm">
              <caption className="sr-only">
                Movimentos da conta {nomeDaConta}, com a origem de cada um, e os títulos pendentes pelo saldo em aberto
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
              {visiveisEfetivadas.length > 0 ? (
                <tbody>
                  {visiveisEfetivadas.map((l) => (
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

        {!erro && !carregando && total > 0 ? (
          <p className="font-dado text-[11px] text-text-muted">
            Mostrando {visiveisEfetivadas.length + visiveisPendentes.length} de {total}{' '}
            {total === 1 ? 'linha' : 'linhas'} no período
            {bateuNoTeto ? ' — a consulta parou no limite de 1.000 linhas; encurte o período para ver tudo' : ''}
          </p>
        ) : null}
      </GlassCard>
    </section>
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
        ) : (
          <span className="inline-flex items-center gap-1 text-alerta">
            <Clock size={14} aria-hidden /> Pendente
          </span>
        )}
      </td>
    </tr>
  );
}
