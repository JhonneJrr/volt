import { useEffect, useId, useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Button, CLASSE_SELECT_VIDRO, Input, InputMoeda } from '../../../components/ui';
import { Dialog } from '../../gastos/components/Dialog';
import { useEmitirFatura, usePreviaDeFatura } from '../../../lib/hooks/useFaturamento';
import { traduzirErroDeFatura, type CobrancaFaturavel, type ResultadoPrevia } from '../../../lib/services/faturamento';
import { agruparTributos, liquidoPrevisto } from '../../../lib/fiscal';
import { formatBRL, parseValorBRL } from '../../../lib/format';
import type { Conta } from '../../../types/conta';
import type { DataISO, UUID } from '../../../types';

/**
 * O diálogo de emissão (§10.1/§10.2, T8) -- carrega a OUSADIA da fase inteira.
 * Abre a partir de um grupo por CLIENTE (N5) da aba Faturamento, com as
 * cobranças JÁ selecionadas pelos checkboxes do bloco 2 (não há um segundo
 * nível de seleção aqui dentro -- este diálogo só EXIBE a mesma seleção, ao
 * lado do campo de item avulso, §10.1 bullet 5, defesa da dívida 194).
 *
 * ── A prévia (`usePreviaDeFatura`, `useMutation`) rechama a cada mudança ────
 * `cliente_id`/`cobrancas` são fixos na abertura; só `vencimento` e
 * `itens_avulsos` mudam DENTRO do diálogo -- e são eles que redisparam a
 * prévia (com um debounce curto, para não martelar a RPC a cada tecla).
 * Enquanto ela não respondeu, `Confirmar` fica DESABILITADO -- nunca mostra
 * zero parcelas numa emissão que vai apagar três (§10.1).
 *
 * ── As parcelas da D3, NOMINALMENTE, é o único elemento com destaque visual ──
 * Ela é irreversível (dívida 198); o resto do diálogo é quieto de propósito
 * (Direção de design do plano).
 *
 * ── O aviso de divergência (§7.1) ────────────────────────────────────────────
 * Quando `contrato_cobrancas.valor` (o planejado, snapshot do plano) diverge
 * de `contrato.valor_periodo` (o valor EM VIGOR, derivado dos aditivos ativos
 * -- decisão fechada da fase anterior, não recalculada aqui), o diálogo AVISA
 * e não conserta: a fatura sai com o valor planejado; quem quer cobrar o
 * valor novo tem de regerar o plano antes de faturar (`0058` §7.5). Molde
 * quieto de `BlocoAditivos`/aviso B13 (`FichaDoContrato.tsx`) -- tokens
 * existentes, sem cor nova.
 */

interface ItemAvulsoLinha {
  descricao: string;
  valor: string;
  vencimento: string;
}

/** `DD/MM`, por split de string -- NUNCA `new Date(iso)` (UTC-3 desloca um dia). */
function formatDiaMes(iso: string): string {
  const [, mes, dia] = iso.split('-');
  return `${dia}/${mes}`;
}

export function DialogoEmitirFatura({
  open,
  onClose,
  espacoId,
  clienteId,
  clienteNome,
  cobrancas,
  contas,
  vencimentoPadrao,
}: {
  open: boolean;
  onClose: () => void;
  espacoId: UUID | null;
  clienteId: UUID;
  clienteNome: string;
  /** As cobranças JÁ selecionadas no bloco 2, deste cliente -- fixas na abertura. */
  cobrancas: readonly CobrancaFaturavel[];
  contas: readonly Conta[];
  vencimentoPadrao: DataISO;
}) {
  const formId = useId();
  const previa = usePreviaDeFatura();
  const emitir = useEmitirFatura(espacoId);

  const [vencimento, setVencimento] = useState<string>(vencimentoPadrao);
  const [contaId, setContaId] = useState<string>('');
  const [observacao, setObservacao] = useState('');
  const [itensAvulsos, setItensAvulsos] = useState<ItemAvulsoLinha[]>([]);

  useEffect(() => {
    if (!open) return;
    setVencimento(vencimentoPadrao);
    setContaId(contas[0]?.id ?? '');
    setObservacao('');
    setItensAvulsos([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const cobrancaIds = useMemo(() => cobrancas.map((c) => c.id), [cobrancas]);

  // O aviso de divergência (§7.1) -- o planejado (`valor`, o snapshot do
  // plano) contra o valor EM VIGOR do contrato (`contrato.valor_periodo`,
  // já derivado dos aditivos). Aritmética na tela, sobre a lista já
  // carregada, no molde do aviso B13 de `BlocoAditivos`.
  const cobrancasDivergentes = useMemo(
    () => cobrancas.filter((c) => c.valor !== c.contrato.valor_periodo),
    [cobrancas],
  );

  const itensAvulsosValidos = useMemo(
    () =>
      itensAvulsos
        .filter((l) => l.descricao.trim() !== '' && l.valor.trim() !== '')
        .map((l) => ({
          descricao: l.descricao.trim(),
          valor: Number.isFinite(parseValorBRL(l.valor)) ? parseValorBRL(l.valor) : 0,
          vencimento: l.vencimento === '' ? null : (l.vencimento as DataISO),
        })),
    [itensAvulsos],
  );

  // A prévia rechama a cada mudança de vencimento/avulsos -- `cliente_id` e
  // `cobrancas` são fixos na abertura. Debounce curto: não martelar a RPC a
  // cada tecla do campo de item avulso.
  useEffect(() => {
    if (!open) return;
    if (cobrancaIds.length === 0 && itensAvulsosValidos.length === 0) return;
    if (vencimento === '') return;
    const t = setTimeout(() => {
      previa.mutate({
        cliente_id: clienteId,
        cobrancas: cobrancaIds.length > 0 ? cobrancaIds : null,
        itens_avulsos: itensAvulsosValidos.length > 0 ? itensAvulsosValidos : null,
        vencimento: vencimento as DataISO,
      });
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, clienteId, vencimento, JSON.stringify(cobrancaIds), JSON.stringify(itensAvulsosValidos)]);

  // `previaDeFatura` (services/faturamento.ts) já declara `Promise<ResultadoPrevia>`
  // -- sem cast: o cast manual era o próprio defeito do fato 1 (T9), porque
  // um tipo escrito à mão à parte perdia `tributos`/`liquido_previsto` sem o
  // TypeScript reclamar.
  const resultado = previa.data;
  const previaPronta = resultado !== undefined && !previa.isPending;
  const semNadaSelecionado = cobrancaIds.length === 0 && itensAvulsosValidos.length === 0;

  function adicionarAvulso() {
    setItensAvulsos((prev) => [...prev, { descricao: '', valor: '', vencimento: '' }]);
  }

  function removerAvulso(indice: number) {
    setItensAvulsos((prev) => prev.filter((_, i) => i !== indice));
  }

  function mudarAvulso(indice: number, campo: keyof ItemAvulsoLinha, valor: string) {
    setItensAvulsos((prev) => prev.map((l, i) => (i === indice ? { ...l, [campo]: valor } : l)));
  }

  function confirmar() {
    emitir.mutate(
      {
        cliente_id: clienteId,
        cobrancas: cobrancaIds.length > 0 ? cobrancaIds : null,
        itens_avulsos: itensAvulsosValidos.length > 0 ? itensAvulsosValidos : null,
        vencimento: vencimento as DataISO,
        conta_id: contaId as UUID,
        observacao: observacao.trim() === '' ? null : observacao.trim(),
        // Nula na porta B (a aba Faturamento) -- o nulo É DADO.
        contrato_origem_id: null,
      },
      { onSuccess: () => onClose() },
    );
  }

  const idVencimento = `${formId}-vencimento`;
  const idConta = `${formId}-conta`;
  const idObservacao = `${formId}-observacao`;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo={`Emitir fatura — ${clienteNome}`}
      largura="lg"
      footer={
        <div className="flex flex-col gap-2">
          {emitir.isError ? (
            <p role="alert" className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative">
              {traduzirErroDeFatura(emitir.error)}
            </p>
          ) : null}
          <div className="flex gap-3">
            <Button variant="secondary" fullWidth onClick={onClose}>
              Cancelar
            </Button>
            <Button
              type="button"
              fullWidth
              disabled={!previaPronta || semNadaSelecionado || contaId === '' || emitir.isPending}
              onClick={confirmar}
            >
              Emitir fatura
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Vencimento"
            id={idVencimento}
            type="date"
            value={vencimento}
            onChange={(e) => setVencimento(e.target.value)}
          />
          <div className="flex flex-col gap-1.5">
            <label htmlFor={idConta} className="text-xs font-semibold tracking-wide text-text-muted uppercase">
              Conta em que o título nasce
            </label>
            <select
              id={idConta}
              className={CLASSE_SELECT_VIDRO}
              value={contaId}
              onChange={(e) => setContaId(e.target.value)}
            >
              {contas.length === 0 ? <option value="">Nenhuma conta cadastrada</option> : null}
              {contas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* As cobranças faturáveis, AO LADO do campo de item avulso -- defesa da
            dívida 194 (nada impede digitar à mão o que o plano já tem). Só
            leitura: a seleção aconteceu no checkbox do bloco 2. */}
        <section className="flex flex-col gap-2">
          <span className="text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">
            Cobranças desta fatura
          </span>
          {cobrancas.length === 0 ? (
            <p className="text-sm text-text-secondary" data-testid="fatura-dialogo-sem-cobrancas">
              Nenhuma cobrança a faturar — esta fatura sairá só com os itens avulsos que você lançar.
            </p>
          ) : (
            <ul className="flex flex-col gap-1.5 rounded-glass-sm border border-border-glass bg-surface-sunken p-3 text-sm">
              {cobrancas.map((c) => (
                <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="text-text-secondary">
                    {c.contrato.titulo}
                    {c.contrato.numero !== null ? ` · #${c.contrato.numero}` : ''}
                    {' — '}
                    vence {formatDiaMes(c.vencimento)}
                  </span>
                  <span className="num font-dado tabular-nums text-text-primary">{formatBRL(c.valor)}</span>
                </li>
              ))}
            </ul>
          )}

          {cobrancasDivergentes.length > 0 ? (
            <div
              data-testid="fatura-dialogo-aviso-divergencia"
              className="flex flex-col gap-1.5 rounded-glass-sm border border-border-glass bg-surface-sunken p-3.5 text-sm text-text-secondary"
            >
              {cobrancasDivergentes.map((c) => (
                <p key={c.id}>
                  {c.contrato.titulo}
                  {c.contrato.numero !== null ? ` · #${c.contrato.numero}` : ''}: esta cobrança foi planejada por{' '}
                  {formatBRL(c.valor)} e o valor em vigor do contrato é {formatBRL(c.contrato.valor_periodo)}. A
                  fatura sairá com {formatBRL(c.valor)}. Para cobrar o valor novo, gere o plano de novo antes de
                  faturar.
                </p>
              ))}
            </div>
          ) : null}
        </section>

        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">
              Itens avulsos
            </span>
            <Button type="button" variant="secondary" size="sm" onClick={adicionarAvulso}>
              <Plus size={14} aria-hidden /> Item avulso
            </Button>
          </div>

          {itensAvulsos.length === 0 ? (
            <p className="text-sm text-text-muted">Nenhum item avulso lançado.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {itensAvulsos.map((linha, i) => (
                <div
                  key={i}
                  className="grid grid-cols-1 gap-2 rounded-glass-sm border border-border-glass bg-surface p-3 sm:grid-cols-[1fr_auto_auto_auto]"
                >
                  <Input
                    label="Descrição"
                    value={linha.descricao}
                    onChange={(e) => mudarAvulso(i, 'descricao', e.target.value)}
                  />
                  <InputMoeda
                    label="Valor"
                    leadingSlot="R$"
                    value={linha.valor}
                    onChange={(v) => mudarAvulso(i, 'valor', v)}
                  />
                  <Input
                    label="Vencimento"
                    type="date"
                    value={linha.vencimento}
                    hint="vazio = o da fatura"
                    onChange={(e) => mudarAvulso(i, 'vencimento', e.target.value)}
                  />
                  <button
                    type="button"
                    aria-label="Remover item avulso"
                    onClick={() => removerAvulso(i)}
                    className="flex h-11 items-center justify-center self-end rounded-control border border-border-glass px-3 text-text-secondary transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover hover:text-negative focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
                  >
                    <X size={16} aria-hidden />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={idObservacao} className="text-xs font-semibold tracking-wide text-text-muted uppercase">
            Observação
          </label>
          <textarea
            id={idObservacao}
            value={observacao}
            rows={2}
            onChange={(e) => setObservacao(e.target.value)}
            className="min-h-16 w-full resize-y rounded-control border border-border-glass bg-surface px-4 py-2.5 text-sm text-text-primary backdrop-blur-xl transition-[border-color,box-shadow,background-color] duration-[var(--duration-fast)] ease-glass outline-none placeholder:text-text-muted focus:border-accent focus:bg-surface-strong focus:ring-2 focus:ring-accent/40"
          />
        </div>

        <PreviaDeFatura
          resultado={resultado}
          pendente={previa.isPending}
          semNadaSelecionado={semNadaSelecionado}
          erro={previa.error}
        />
      </div>
    </Dialog>
  );
}

/**
 * A prévia -- cinco metades (§10.1): total, itens (com o pro rata linha a
 * linha), títulos que vão nascer, as parcelas do pedido que a D3 vai apagar,
 * e o rodapé bruto/retenções/líquido (T9, fato 1). 🔴 A lista nominal das
 * parcelas é a ÚNICA coisa desta fase com destaque visual -- a D3 é
 * irreversível (dívida 198).
 *
 * 🔴 **Fato 5 (T9):** `erro` distingue CARREGANDO de RECUSADO -- antes desta
 * tarefa, um `previa_de_fatura` recusado (`22023`, guardas 13/14 herdadas de
 * `calcular_tributos_da_fatura`) deixava `resultado` `undefined` para
 * sempre, e o `if (resultado === undefined)` só sabia dizer "carregando":
 * skeleton pulsando pra sempre, sem uma palavra sobre o que corrigir. A
 * ordem dos dois `if` importa -- ERRO primeiro: um erro deixa `resultado`
 * `undefined` também, então invertida a recusa nunca apareceria. O ramo de
 * erro é `role="alert"` (molde do bloco de `emitir.isError`, acima nesta
 * mesma tela) -- NUNCA `role="status"`: a mensagem que bloqueia a emissão
 * não é um status. O botão "Emitir fatura" continua desabilitado (o certo:
 * a emissão falharia com o mesmo `22023`) -- o que muda é o operador saber
 * por quê.
 */
function PreviaDeFatura({
  resultado,
  pendente,
  semNadaSelecionado,
  erro,
}: {
  resultado: ResultadoPrevia | undefined;
  pendente: boolean;
  semNadaSelecionado: boolean;
  erro: unknown;
}) {
  if (semNadaSelecionado) return null;

  if (erro !== null && erro !== undefined) {
    return (
      <p role="alert" className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative">
        {traduzirErroDeFatura(erro)}
      </p>
    );
  }

  if (resultado === undefined) {
    return (
      <div role="status" aria-live="polite" className="rounded-glass-sm border border-border-glass bg-surface-sunken p-4">
        <span className="sr-only">Calculando a prévia da fatura…</span>
        <div className="h-16 animate-pulse rounded-glass-sm bg-surface" />
      </div>
    );
  }

  // O rodapé bruto/retenções/líquido (T9, fato 1) -- SEMPRE por
  // `agruparTributos`/`liquidoPrevisto` (T1, `lib/fiscal.ts`), a PORTA
  // ÚNICA: nenhuma soma de tributo é escrita aqui. `retencoes` é derivada
  // por SUBTRAÇÃO de dois números já prontos (bruto e líquido) -- exibição,
  // não conta de tributo -- e em centavos inteiros, como o resto do repo.
  const gruposDeTributo = agruparTributos(resultado.tributos);
  const liquido = liquidoPrevisto(resultado.total, gruposDeTributo);
  const retencoes = (Math.round(resultado.total * 100) - Math.round(Number(liquido) * 100)) / 100;

  return (
    <div className="flex flex-col gap-4" aria-busy={pendente}>
      <div className="flex items-baseline justify-between rounded-glass-sm border border-border-glass bg-surface-sunken px-4 py-3">
        <span className="text-sm font-medium text-text-secondary">Total da fatura</span>
        <span className="num font-dado text-lg font-bold tabular-nums text-text-primary">
          {formatBRL(resultado.total)}
        </span>
      </div>

      {resultado.itens.length > 0 ? (
        <section className="flex flex-col gap-1.5">
          <span className="text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">Itens</span>
          <ul className="flex flex-col gap-1 text-sm">
            {resultado.itens.map((item, i) => (
              <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <span className="text-text-secondary">
                  {item.descricao}
                  {item.pro_rata_dias !== null && item.pro_rata_dias_base !== null ? (
                    <span className="ml-1.5 text-xs text-text-muted">
                      proporcional: {item.pro_rata_dias} de {item.pro_rata_dias_base} dias
                    </span>
                  ) : null}
                </span>
                <span className="num font-dado tabular-nums text-text-primary">{formatBRL(item.valor)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {resultado.titulos.length > 0 ? (
        <section className="flex flex-col gap-1.5">
          <span className="text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">
            Títulos que vão nascer
          </span>
          <ul className="flex flex-col gap-1 text-sm">
            {resultado.titulos.map((t, i) => (
              <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <span className="text-text-secondary">
                  vence {formatDiaMes(t.vencimento)}
                  {t.setor !== null ? ` · ${t.setor}` : ''}
                </span>
                <span className="num font-dado tabular-nums text-text-primary">{formatBRL(t.valor)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* 🔴 A ÚNICA coisa desta fase com destaque visual: a lista nominal das
          parcelas que a D3 vai apagar para sempre (dívida 198, dívida 201). */}
      {resultado.parcelas_a_substituir > 0 ? (
        <section
          data-testid="fatura-previa-parcelas"
          className="flex flex-col gap-2 rounded-glass-sm border-2 border-warning/50 bg-warning-soft p-4"
        >
          <span className="text-sm font-bold text-warning">
            Esta emissão vai apagar {resultado.parcelas_a_substituir}{' '}
            {resultado.parcelas_a_substituir === 1 ? 'parcela' : 'parcelas'} do pedido de origem — para sempre
          </span>
          <ul className="flex flex-col gap-1 text-sm">
            {resultado.parcelas.map((p, i) => (
              <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <span className="text-text-primary">
                  {p.pedido_numero !== null ? `Pedido #${p.pedido_numero}` : 'Pedido sem número'} · parcela{' '}
                  {p.parcela_numero} · vence {formatDiaMes(p.vencimento)}
                </span>
                <span className="num font-dado tabular-nums text-text-primary">{formatBRL(p.valor)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* O rodapé bruto -> retenções -> líquido (T9, §8.1). Textos fixos,
          copiados literalmente do plano. */}
      <section
        data-testid="fatura-previa-rodape-tributos"
        className="flex flex-col gap-1.5 rounded-glass-sm border border-border-glass bg-surface-sunken p-4 text-sm"
      >
        <div className="flex items-baseline justify-between">
          <span className="text-text-secondary">Bruto</span>
          <span className="num font-dado tabular-nums text-text-primary">{formatBRL(resultado.total)}</span>
        </div>
        <div className="flex items-baseline justify-between">
          <span className="text-text-secondary">(−) Retenções</span>
          <span className="num font-dado tabular-nums text-text-primary">{formatBRL(retencoes)}</span>
        </div>
        <div className="flex items-baseline justify-between border-t border-border-glass pt-1.5 font-semibold">
          <span className="text-text-primary">= Líquido previsto a receber</span>
          <span className="num font-dado tabular-nums text-text-primary">{formatBRL(liquido)}</span>
        </div>
      </section>
    </div>
  );
}
