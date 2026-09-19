import { useId, useMemo, useState } from 'react';
import { CheckCircle2, Clock } from 'lucide-react';
import { CLASSE_SELECT_VIDRO, GlassCard, Input, cn } from '../../../../components/ui';
import { formatBRL, formatDiaMes, hojeBrasilISO } from '../../../../lib/format';
import { useEspacoAtivo } from '../../../../lib/espacoAtivoContexto';
import { useContas, useSetores, useTransacoes } from '../../../../lib/hooks';
import { OPCOES_DE_PERIODO, janelaDoPeriodo } from '../../../../lib/periodoDoExtrato';
import type { PeriodoDoExtrato } from '../../../../lib/periodoDoExtrato';
import type { OrigemTransacao, Transacao } from '../../../../types';
import { CabecalhoDeBloco } from './CabecalhoDeBloco';

/**
 * Bloco 3 — Extrato da conta selecionada (`12.4`). Mockup aprovado, bloco (e)
 * (`docs/superpowers/mockups/2026-09-16-contas-fusao-aprovado.html:509-590`):
 * filtros no topo, tabela com cabeçalho em mono caixa-alta sobre o fundo
 * afundado, e a coluna "Nasceu de" — a ORIGEM de cada movimento.
 *
 * Fonte: `useTransacoes({ contaId, período, ordem: 'desc' })`, com
 * `incluirTransferencias: true` — o extrato é movimento de CONTA, e uma
 * transferência moveu dinheiro de verdade (o oposto da DRE).
 *
 * NENHUMA SOMA: o extrato lista movimentos, não apura saldo (o saldo é o bloco
 * 1, do banco). A lista respeita o teto de 1.000 linhas do PostgREST — e,
 * quando bate nele, DIZ isso em vez de fingir que mostrou tudo.
 *
 * Data de negócio: o período é calculado sobre `hojeBrasilISO()` (fuso de São
 * Paulo) por `janelaDoPeriodo`, pura; nunca `new Date()` do navegador.
 *
 * Foco visível: os três controles usam o vidro de `Input`/`CLASSE_SELECT_VIDRO`,
 * que já desenham o anel `focus:ring-2 ring-accent/40` — o mesmo de todo
 * formulário do app. Alvo de 44px: `h-11` nos três.
 *
 * ⚠️ Quem rola é a `window`: a ÚNICA exceção é `overflow-x: auto` na tabela
 * (`data-rolagem-x`), para a tabela não estourar a página no celular.
 *
 * `contaId` é a conta que o bloco abre selecionada; nulo = a primeira conta
 * ativa. A pessoa troca no seletor "Conta".
 */

const TETO_DO_POSTGREST = 1000;

const ROTULO_ORIGEM: Record<OrigemTransacao, string> = {
  manual: 'Lançamento manual',
  notificacao: 'Automático (notificação)',
  boleto: 'Boleto',
  banco: 'Banco',
};

function origemDe(t: Transacao): string {
  return t.transferencia_id ? 'Transferência entre contas' : ROTULO_ORIGEM[t.origem] ?? t.origem;
}

export function ExtratoDaConta({ contaId }: { contaId: string | null }) {
  const idConta = useId();
  const idPeriodo = useId();
  const idBusca = useId();

  const { espacoId } = useEspacoAtivo();
  const contas = useContas();
  const { data: setores } = useSetores(espacoId);

  const [escolhida, setEscolhida] = useState<string | null>(contaId);
  const [periodo, setPeriodo] = useState<PeriodoDoExtrato>('mes');
  const [busca, setBusca] = useState('');

  const contasAtivas = useMemo(() => (contas.data ?? []).filter((c) => !c.arquivada), [contas.data]);
  const contaAtual = escolhida ?? contasAtivas[0]?.id ?? null;

  const hojeISO = useMemo(hojeBrasilISO, []);
  const janela = janelaDoPeriodo(periodo, hojeISO);
  const extrato = useTransacoes(
    {
      contaId: contaAtual ?? undefined,
      dataInicio: janela.dataInicio,
      dataFim: janela.dataFim,
      ordem: 'desc',
      incluirTransferencias: true,
    },
    { enabled: contaAtual !== null },
  );

  const setorPorId = useMemo(() => new Map((setores ?? []).map((s) => [s.id, s.nome])), [setores]);

  const linhas = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase('pt-BR');
    const todas = extrato.data ?? [];
    if (!termo) return todas;
    return todas.filter((t) =>
      [t.descricao, t.setor_id ? setorPorId.get(t.setor_id) ?? '' : '', origemDe(t)]
        .join(' ')
        .toLocaleLowerCase('pt-BR')
        .includes(termo),
    );
  }, [extrato.data, busca, setorPorId]);

  const carregando = contas.isPending || (contaAtual !== null && extrato.isPending);
  const erro = contas.isError || extrato.isError;
  const total = extrato.data?.length ?? 0;

  return (
    <section data-bloco="extrato" aria-labelledby="t-extrato" className="flex flex-col gap-3">
      <CabecalhoDeBloco
        id="t-extrato"
        titulo="Extrato da conta"
        legenda="movimento com procedência"
        codigo="12.4"
        texto="conciliação bancária"
      />

      <GlassCard padding="sm" className="flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={idConta} className="text-sm font-medium text-text-secondary">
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
            <label htmlFor={idPeriodo} className="text-sm font-medium text-text-secondary">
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
          <Input
            id={idBusca}
            type="search"
            label="Buscar no extrato"
            placeholder="Descrição, setor ou origem"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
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
        ) : linhas.length === 0 ? (
          <p className="text-sm text-text-secondary">Nada no extrato bate com “{busca.trim()}”.</p>
        ) : (
          <div data-rolagem-x className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-sm">
              <caption className="sr-only">Movimentos da conta selecionada, com a origem de cada um</caption>
              <thead>
                <tr>
                  {['Data', 'Movimento', 'Setor', 'Nasceu de', 'Valor', 'Situação'].map((c) => (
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
              <tbody>
                {linhas.map((t) => {
                  const entrada = t.tipo === 'entrada';
                  return (
                    <tr
                      key={t.id}
                      data-linha-extrato
                      className="border-b border-border-glass align-top transition-colors hover:bg-surface-hover motion-reduce:transition-none"
                    >
                      <td className="px-2.5 py-2 font-dado text-xs whitespace-nowrap text-text-secondary">
                        <time dateTime={t.data}>{formatDiaMes(t.data)}</time>
                      </td>
                      <td className="px-2.5 py-2 font-medium text-text-primary">{t.descricao || 'Sem descrição'}</td>
                      <td className="px-2.5 py-2 text-xs text-text-secondary">
                        {t.setor_id ? setorPorId.get(t.setor_id) ?? '—' : '—'}
                      </td>
                      <td className="px-2.5 py-2 text-xs text-text-secondary">{origemDe(t)}</td>
                      <td
                        className={cn(
                          'num px-2.5 py-2 text-right font-dado font-semibold whitespace-nowrap',
                          entrada ? 'text-positive' : 'text-negative',
                        )}
                      >
                        {entrada ? '+' : '−'} {formatBRL(t.valor)}
                      </td>
                      <td className="px-2.5 py-2 text-xs whitespace-nowrap">
                        {t.efetivada ? (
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
                })}
              </tbody>
            </table>
          </div>
        )}

        {!erro && !carregando && total > 0 ? (
          <p className="font-dado text-[11px] text-text-muted">
            Mostrando {linhas.length} de {total} {total === 1 ? 'movimento' : 'movimentos'} no período
            {total >= TETO_DO_POSTGREST ? ' — a consulta parou no limite de 1.000 linhas; encurte o período para ver tudo' : ''}
          </p>
        ) : null}
      </GlassCard>
    </section>
  );
}
