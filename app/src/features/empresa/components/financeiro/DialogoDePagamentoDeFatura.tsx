import { useId, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Button, CLASSE_SELECT_VIDRO, Input } from '../../../../components/ui';
import { Dialog } from '../../../gastos/components/Dialog';
import { formatBRL } from '../../../../lib/format';
import { useContas, useHojeDoEspaco } from '../../../../lib/hooks';
import type { FaturaDeCartao } from '../../../../types';

/**
 * Pagar a fatura do cartão (`12.5`, spec §10). Estado na URL
 * (`?pagarFatura=<id>`), aberto pelo "Pagar fatura" do bloco 6.
 *
 * 🔴 DIÁLOGO PRÓPRIO, e não o de transferência: pagar a fatura carimba
 * `paga_em` e `transferencia_id` numa tabela SELADA (`fatura_de_cartao`), e só
 * `pagar_fatura_de_cartao` faz isso. A transferência crua moveria o saldo e
 * deixaria a fatura "não paga" para sempre.
 *
 * Pergunta SÓ duas coisas — **Sai de** e **Data** —, porque o valor é o
 * `total` da fatura, lido no BANCO, e o destino é o próprio cartão.
 * Perguntá-los seria convidar a divergência entre o que se paga e o que se
 * deve. A conta de origem nunca é cartão (a RPC recusa com `22023`).
 * Data padrão: o hoje DO ESPAÇO (ruling R3), nunca `new Date()`.
 */

const CLASSE_ROTULO = 'font-dado text-[10px] font-medium tracking-[0.16em] text-text-secondary uppercase';

function diaMes(iso: string): string {
  const [, mes, dia] = iso.split('-');
  return `${dia}/${mes}`;
}

export function DialogoDePagamentoDeFatura({
  aberto,
  fatura,
  nomeDoCartao,
  enviando = false,
  onFechar,
  onConfirmar,
}: {
  aberto: boolean;
  fatura: FaturaDeCartao | null;
  nomeDoCartao: string;
  enviando?: boolean;
  onFechar: () => void;
  /** Devolve o motivo em texto de domínio quando a guarda recusa; `null` quando não há o que mostrar. */
  onConfirmar: (i: { contaOrigemId: string; data: string }) => Promise<string | null>;
}) {
  const formId = useId();
  const idOrigem = useId();
  const idData = useId();
  const contas = useContas();
  const { hoje } = useHojeDoEspaco();
  const origens = useMemo(
    () => (contas.data ?? []).filter((c) => !c.arquivada && c.tipo !== 'cartao'),
    [contas.data],
  );

  const [origem, setOrigem] = useState('');
  const [dataDigitada, setData] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const data = dataDigitada ?? hoje ?? '';
  const jaPaga = fatura?.paga_em != null;

  //  Rodada 3: a checagem de período conciliado mora num ponto só — a porta
  //  de escrita (`useEscritaGuardada`, chamada por quem abriu o diálogo). O
  //  `onConfirmar` devolve o MOTIVO quando a guarda recusa, e o diálogo o
  //  mostra aqui. O botão fica desabilitado do PRIMEIRO clique até a resposta.
  const [emEnvio, setEmEnvio] = useState(false);
  async function confirmar(dados: Parameters<typeof onConfirmar>[0]) {
    setErro(null);
    setEmEnvio(true);
    try {
      const motivo = await onConfirmar(dados);
      if (motivo) setErro(motivo);
    } finally {
      setEmEnvio(false);
    }
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!fatura || jaPaga) return;
    if (origem === '') {
      setErro('Escolha de qual conta sai o pagamento.');
      return;
    }
    if (data === '') {
      setErro('Informe a data do pagamento.');
      return;
    }
    //  M6 (rodada 1): o pagamento é uma transferência que NASCE EFETIVADA.
    if (hoje === null) {
      setErro('Não consegui saber o dia de hoje desta empresa. Recarregue a página antes de pagar.');
      return;
    }
    if (data > hoje) {
      setErro(`O pagamento nasce efetivado: a data não pode ser depois de hoje (${diaMes(hoje)}).`);
      return;
    }
    await confirmar({ contaOrigemId: origem, data });
  }

  return (
    <Dialog
      open={aberto}
      onClose={onFechar}
      titulo="Pagar fatura"
      descricao={nomeDoCartao ? `${nomeDoCartao} · o valor é o total da fatura` : undefined}
      footer={
        <div className="flex gap-3">
          <Button variant="secondary" fullWidth onClick={onFechar}>
            Cancelar
          </Button>
          <Button type="submit" form={formId} fullWidth disabled={enviando || emEnvio || !fatura || jaPaga}>
            Pagar fatura
          </Button>
        </div>
      }
    >
      {!fatura ? (
        <p role="alert" className="text-sm text-text-secondary">
          Esta fatura não está na lista (ou ainda não carregou). Feche e confira o bloco do cartão.
        </p>
      ) : (
        <form id={formId} onSubmit={(e) => void enviar(e)} noValidate className="flex flex-col gap-4">
          <div className="grid grid-cols-3 gap-3 rounded-glass-sm bg-surface-sunken p-3">
            <div>
              <p className={CLASSE_ROTULO}>Total</p>
              <p data-total-da-fatura className="num font-dado text-lg font-bold text-text-primary">
                {formatBRL(fatura.total)}
              </p>
            </div>
            <div>
              <p className={CLASSE_ROTULO}>Fechou</p>
              <p className="num font-dado text-sm text-text-primary">{diaMes(fatura.fechamento)}</p>
            </div>
            <div>
              <p className={CLASSE_ROTULO}>Vence</p>
              <p className="num font-dado text-sm text-text-primary">{diaMes(fatura.vencimento)}</p>
            </div>
          </div>
          {jaPaga ? (
            <p role="status" className="text-sm text-positive">
              Esta fatura já foi paga.
            </p>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label htmlFor={idOrigem} className={CLASSE_ROTULO}>
                Sai de
              </label>
              <select
                id={idOrigem}
                value={origem}
                onChange={(e) => setOrigem(e.target.value)}
                className={CLASSE_SELECT_VIDRO}
                data-foco-inicial
              >
                <option value="">Escolha a conta</option>
                {origens.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={idData} className={CLASSE_ROTULO}>
                Data
              </label>
              <Input id={idData} type="date" value={data} max={hoje ?? undefined} onChange={(e) => setData(e.target.value)} />
            </div>
          </div>

          <p className="text-xs text-text-secondary">
            Paga como transferência: sai da conta escolhida e entra no cartão, e a fatura fica marcada como paga.
            Não conta como despesa — a despesa foram as compras.
          </p>

          {erro ? (
            <p role="alert" className="text-sm text-negative">
              {erro}
            </p>
          ) : null}
        </form>
      )}
    </Dialog>
  );
}
