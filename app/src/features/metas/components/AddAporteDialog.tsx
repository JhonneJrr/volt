import { useEffect, useId, useState } from 'react';
import { Button, Input } from '../../../components/ui';
import type { Meta } from '../../../types';
import type { NovoAporteInput } from '../useMetasData';
import { Dialog } from '../../gastos/components/Dialog';

/** Converte "1.234,56" / "1234,56" / "1234.56" em número. */
function parseValor(texto: string): number {
  const t = texto.trim();
  if (!t) return Number.NaN;
  const normalizado = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  return Number(normalizado);
}

export type AddAporteDialogProps = {
  open: boolean;
  onClose: () => void;
  onSalvar: (input: Omit<NovoAporteInput, 'meta_id'>) => void;
  /** Meta que vai receber o aporte — dá contexto ao título do diálogo. */
  meta: Meta | null;
  /** Data pré-preenchida (YYYY-MM-DD). */
  dataPadrao: string;
};

type Erros = Partial<Record<'valor' | 'data', string>>;

export function AddAporteDialog({
  open,
  onClose,
  onSalvar,
  meta,
  dataPadrao,
}: AddAporteDialogProps) {
  const formId = useId();
  const [valor, setValor] = useState('');
  const [data, setData] = useState(dataPadrao);
  const [observacao, setObservacao] = useState('');
  const [erros, setErros] = useState<Erros>({});

  // Reabrir para outra meta / com nova data padrão: parte sempre limpo.
  useEffect(() => {
    if (open) {
      setValor('');
      setData(dataPadrao);
      setObservacao('');
      setErros({});
    }
  }, [open, dataPadrao, meta?.id]);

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
      titulo="Registrar aporte"
      descricao={meta ? `Depósito rumo a “${meta.nome}”.` : 'Adicione um depósito à meta.'}
      footer={
        <div className="flex gap-3">
          <Button variant="secondary" fullWidth onClick={fechar}>
            Cancelar
          </Button>
          <Button type="submit" form={formId} fullWidth>
            Salvar aporte
          </Button>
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
