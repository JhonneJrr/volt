import { useId, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Button, CLASSE_SELECT_VIDRO, Input, InputMoeda } from '../../../../components/ui';
import { Dialog } from '../../../gastos/components/Dialog';
import { formatBRL, parseValorBRL } from '../../../../lib/format';
import { useContas, useHojeDoEspaco } from '../../../../lib/hooks';

/**
 * Transferência entre contas (`12.5`, spec §12) — o corpo do bloco (d) do
 * mockup aprovado (`:483-503`: Sai de · Entra em · Valor · Data · Motivo, e a
 * prévia `aria-live`), servido como DIÁLOGO (spec §6, dívida 245). Estado na
 * URL (`?transferencia=1`), aberto pelo "Transferir entre contas" do bloco 1.
 *
 * 🔴 UMA RPC, DUAS PERNAS: `transferir_entre_contas` cria a saída e a entrada
 * amarradas por `transferencia_id` na mesma transação. Dois inserts do
 * cliente poderiam falhar pela metade. E transferência NÃO é receita nem
 * despesa — a prévia diz isso.
 *
 * 🔴 CARTÃO FICA FORA DAS DUAS LISTAS: pagar a fatura é
 * `pagar_fatura_de_cartao`, que também carimba `paga_em` na fatura selada.
 * Uma transferência crua para o cartão moveria o saldo e deixaria a fatura
 * "não paga" para sempre. O diálogo aponta o caminho certo.
 *
 * Origem igual a destino é recusada NA TELA, antes de sair da máquina (a RPC
 * também recusa, com `22023`). Data padrão: o hoje DO ESPAÇO (ruling R3), que é
 * também o TETO (rodada 1, M6): as duas pernas nascem efetivadas.
 */

const CLASSE_ROTULO = 'font-dado text-[10px] font-medium tracking-[0.16em] text-text-secondary uppercase';

function diaMes(iso: string): string {
  const [, mes, dia] = iso.split('-');
  return `${dia}/${mes}`;
}

export interface NovaTransferencia {
  origem: string;
  destino: string;
  valor: number;
  data: string;
  descricao: string;
}

export function DialogoDeTransferencia({
  aberto,
  enviando = false,
  onFechar,
  onConfirmar,
}: {
  aberto: boolean;
  enviando?: boolean;
  onFechar: () => void;
  /** Devolve o motivo em texto de domínio quando a guarda recusa; `null` quando não há o que mostrar. */
  onConfirmar: (i: NovaTransferencia) => Promise<string | null>;
}) {
  const formId = useId();
  const idOrigem = useId();
  const idDestino = useId();
  const idValor = useId();
  const idData = useId();
  const idMotivo = useId();

  const contas = useContas();
  const { hoje } = useHojeDoEspaco();
  const elegiveis = useMemo(
    () => (contas.data ?? []).filter((c) => !c.arquivada && c.tipo !== 'cartao'),
    [contas.data],
  );

  const [origemEscolhida, setOrigem] = useState<string | null>(null);
  const [destinoEscolhido, setDestino] = useState<string | null>(null);
  const [valor, setValor] = useState('');
  const [dataDigitada, setData] = useState<string | null>(null);
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  const origem = origemEscolhida ?? elegiveis[0]?.id ?? '';
  const destino = destinoEscolhido ?? elegiveis[1]?.id ?? elegiveis[0]?.id ?? '';
  const data = dataDigitada ?? hoje ?? '';
  const n = parseValorBRL(valor);
  const valorCent = Number.isFinite(n) ? Math.round(n * 100) : 0;
  const nome = (id: string) => elegiveis.find((c) => c.id === id)?.nome ?? '—';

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
    if (origem === '' || destino === '') {
      setErro('Escolha de qual conta sai e em qual entra.');
      return;
    }
    if (origem === destino) {
      setErro('Origem e destino são a mesma conta: escolha duas contas diferentes.');
      return;
    }
    if (valorCent <= 0) {
      setErro('Informe o valor da transferência, maior que zero.');
      return;
    }
    if (data === '') {
      setErro('Informe a data da transferência.');
      return;
    }
    //  M6 (rodada 1): as duas pernas NASCEM EFETIVADAS — transferência com data
    //  futura contaria como dinheiro que já andou. Teto: o hoje do espaço.
    if (hoje === null) {
      setErro('Não consegui saber o dia de hoje desta empresa. Recarregue a página antes de transferir.');
      return;
    }
    if (data > hoje) {
      setErro(`A transferência nasce efetivada: a data não pode ser depois de hoje (${diaMes(hoje)}).`);
      return;
    }
    await confirmar({ origem, destino, valor: valorCent / 100, data, descricao: motivo.trim() });
  }

  return (
    <Dialog
      open={aberto}
      onClose={onFechar}
      titulo="Transferir entre contas"
      descricao="Uma operação, duas pernas amarradas"
      largura="lg"
      footer={
        <div className="flex gap-3">
          <Button variant="secondary" fullWidth onClick={onFechar}>
            Cancelar
          </Button>
          <Button type="submit" form={formId} fullWidth disabled={enviando || emEnvio}>
            Registrar as duas pernas
          </Button>
        </div>
      }
    >
      <form id={formId} onSubmit={(e) => void enviar(e)} noValidate className="flex flex-col gap-4">
        {elegiveis.length < 2 ? (
          <p className="text-sm text-text-secondary">
            Transferir precisa de duas contas que não sejam cartão. Cadastre outra conta em “Nova conta”.
          </p>
        ) : null}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Campo id={idOrigem} rotulo="Sai de">
            <select id={idOrigem} value={origem} onChange={(e) => setOrigem(e.target.value)} className={CLASSE_SELECT_VIDRO}>
              {elegiveis.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </Campo>
          <Campo id={idDestino} rotulo="Entra em">
            <select id={idDestino} value={destino} onChange={(e) => setDestino(e.target.value)} className={CLASSE_SELECT_VIDRO}>
              {elegiveis.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </Campo>
          <Campo id={idValor} rotulo="Valor (R$)">
            <InputMoeda id={idValor} value={valor} onChange={setValor} placeholder="0,00" />
          </Campo>
          <Campo id={idData} rotulo="Data">
            <Input id={idData} type="date" value={data} max={hoje ?? undefined} onChange={(e) => setData(e.target.value)} />
          </Campo>
          <div className="sm:col-span-2">
            <Campo id={idMotivo} rotulo="Motivo">
              <Input
                id={idMotivo}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Transferência entre contas"
              />
            </Campo>
          </div>
        </div>

        <p
          aria-live="polite"
          data-previa-transferencia
          className="rounded-glass-sm border border-border-glass bg-surface-sunken p-3 text-[13px] text-text-secondary"
        >
          {valorCent > 0 && origem !== '' && destino !== '' && origem !== destino
            ? `Sai ${formatBRL(valorCent / 100)} de ${nome(origem)} e entra ${formatBRL(valorCent / 100)} em ${nome(destino)}${data ? `, em ${diaMes(data)}` : ''}. Não conta como receita nem despesa.`
            : 'Escolha as duas contas e o valor para ver o que acontece em cada uma.'}
        </p>
        <p className="text-xs text-text-muted">
          Cartão de crédito não aparece aqui: para pagar a fatura, use “Pagar fatura” no bloco do cartão.
        </p>

        {erro ? (
          <p role="alert" className="text-sm text-negative">
            {erro}
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}

function Campo({ id, rotulo, children }: { id: string; rotulo: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={CLASSE_ROTULO}>
        {rotulo}
      </label>
      {children}
    </div>
  );
}
