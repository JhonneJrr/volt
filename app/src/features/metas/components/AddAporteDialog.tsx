import { useEffect, useId, useState } from 'react';
import { Button, Input } from '../../../components/ui';
import type { Aporte, Meta } from '../../../types';
import type { NovoAporteInput } from '../useMetasData';
import { Dialog } from '../../gastos/components/Dialog';
import { BotaoDestrutivo } from '../../gastos/components/ConfirmDialog';

/** Converte "1.234,56" / "1234,56" / "1234.56" em número. */
function parseValor(texto: string): number {
  const t = texto.trim();
  if (!t) return Number.NaN;
  const normalizado = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  return Number(normalizado);
}

/** Número → string editável em pt-BR ("1234.5" → "1234,5"). */
function valorParaInput(valor: number): string {
  return String(valor).replace('.', ',');
}

export type AddAporteDialogProps = {
  open: boolean;
  onClose: () => void;
  onSalvar: (input: Omit<NovoAporteInput, 'meta_id'>) => void;
  /** Meta que vai receber o aporte — dá contexto ao título do diálogo. */
  meta: Meta | null;
  /** Data pré-preenchida (YYYY-MM-DD) no modo criação. */
  dataPadrao: string;
  /** Quando presente, o diálogo abre em modo edição pré-preenchido. */
  registroEmEdicao?: Aporte | null;
  /** Aciona o fluxo de exclusão (com confirmação) — só no modo edição. */
  onExcluir?: () => void;
};

type Erros = Partial<Record<'valor' | 'data', string>>;

export function AddAporteDialog({
  open,
  onClose,
  onSalvar,
  meta,
  dataPadrao,
  registroEmEdicao = null,
  onExcluir,
}: AddAporteDialogProps) {
  const formId = useId();
  const editando = registroEmEdicao !== null;
  const [valor, setValor] = useState('');
  const [data, setData] = useState(dataPadrao);
  const [observacao, setObservacao] = useState('');
  const [erros, setErros] = useState<Erros>({});

  // Reabrir para outra meta / editar / nova data padrão: sincroniza os campos.
  useEffect(() => {
    if (!open) return;
    if (registroEmEdicao) {
      setValor(valorParaInput(registroEmEdicao.valor));
      setData(registroEmEdicao.data);
      setObservacao(registroEmEdicao.observacao ?? '');
      setErros({});
    } else {
      setValor('');
      setData(dataPadrao);
      setObservacao('');
      setErros({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, dataPadrao, meta?.id, registroEmEdicao?.id]);

  function fechar() {
    onClose();
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const valorNum = parseValor(valor);
    const novosErros: Erros = {};
    if (!Number.isFinite(valorNum) || valorNum <= 0)
      novosErros.valor = 'Informe um valor maior que zero.';
    if (!data) novosErros.data = 'Informe a data.';

    if (Object.keys(novosErros).length > 0) {
      setErros(novosErros);
      return;
    }

    onSalvar({ valor: valorNum, data, observacao: observacao.trim() || undefined });
  }

  return (
    <Dialog
      open={open}
      onClose={fechar}
      titulo={editando ? 'Editar aporte' : 'Registrar aporte'}
      descricao={meta ? `Depósito rumo a “${meta.nome}”.` : 'Adicione um depósito à meta.'}
      footer={
        <div className="flex flex-col gap-3">
          <div className="flex gap-3">
            <Button variant="secondary" fullWidth onClick={fechar}>
              Cancelar
            </Button>
            <Button type="submit" form={formId} fullWidth>
              {editando ? 'Salvar alterações' : 'Salvar aporte'}
            </Button>
          </div>
          {editando && onExcluir ? (
            <BotaoDestrutivo onClick={onExcluir}>Excluir aporte</BotaoDestrutivo>
          ) : null}
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <Input
          label="Valor"
          leadingSlot="R$"
          inputMode="decimal"
          placeholder="0,00"
          autoComplete="off"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          error={erros.valor}
        />
        <Input
          label="Data"
          type="date"
          value={data}
          onChange={(e) => setData(e.target.value)}
          error={erros.data}
        />
        <Input
          label="Observação (opcional)"
          placeholder="Ex.: sobra do mês, 13º salário…"
          autoComplete="off"
          value={observacao}
          onChange={(e) => setObservacao(e.target.value)}
        />
      </form>
    </Dialog>
  );
}
