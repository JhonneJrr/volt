import { useEffect, useId, useState } from 'react';
import { Button, Input, IconeSelect } from '../../../components/ui';
import type { Categoria, Conta, Transacao } from '../../../types';
import type { NovoGastoInput } from '../useGastosData';
import { Dialog } from './Dialog';
import { BotaoDestrutivo } from './ConfirmDialog';
import { parseValorBRL, valorParaInput } from '../../../lib/format';

export type AddGastoDialogProps = {
  open: boolean;
  onClose: () => void;
  onSalvar: (input: NovoGastoInput) => void;
  categorias: Categoria[];
  contas: Conta[];
  /** Data pré-preenchida (YYYY-MM-DD) no modo criação. */
  dataPadrao: string;
  /** Descrição pré-preenchida no modo criação (ex.: boleto compartilhado). */
  descricaoInicial?: string;
  /** Valor pré-preenchido em REAIS no modo criação (ex.: total lido da nota). */
  valorInicial?: number;
  /** Categoria pré-selecionada (id) no modo criação. */
  categoriaInicial?: string;
  /** Quando presente, o diálogo abre em modo edição pré-preenchido. */
  registroEmEdicao?: Transacao | null;
  /** Aciona o fluxo de exclusão (com confirmação) — só no modo edição. */
  onExcluir?: () => void;
};

type Erros = Partial<Record<'valor' | 'descricao' | 'categoria' | 'conta' | 'data', string>>;

export function AddGastoDialog({
  open,
  onClose,
  onSalvar,
  categorias,
  contas,
  dataPadrao,
  descricaoInicial,
  valorInicial,
  categoriaInicial,
  registroEmEdicao = null,
  onExcluir,
}: AddGastoDialogProps) {
  const formId = useId();
  const editando = registroEmEdicao !== null;
  const [valor, setValor] = useState('');
  const [descricao, setDescricao] = useState('');
  const [categoriaId, setCategoriaId] = useState('');
  const [contaId, setContaId] = useState('');
  const [data, setData] = useState(dataPadrao);
  const [erros, setErros] = useState<Erros>({});

  function reset() {
    setValor('');
    setDescricao('');
    setCategoriaId('');
    setContaId('');
    setData(dataPadrao);
    setErros({});
  }

  // Sincroniza os campos ao abrir: pré-preenche em edição, limpa em criação.
  useEffect(() => {
    if (!open) return;
    if (registroEmEdicao) {
      setValor(valorParaInput(registroEmEdicao.valor));
      setDescricao(registroEmEdicao.descricao);
      setCategoriaId(registroEmEdicao.categoria_id ?? '');
      setContaId(registroEmEdicao.conta_id);
      setData(registroEmEdicao.data);
      setErros({});
    } else {
      reset();
      if (descricaoInicial) setDescricao(descricaoInicial);
      if (valorInicial !== undefined && valorInicial > 0) setValor(valorParaInput(valorInicial));
      if (categoriaInicial) setCategoriaId(categoriaInicial);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, registroEmEdicao?.id, descricaoInicial, valorInicial, categoriaInicial]);

  function fechar() {
    reset();
    onClose();
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const valorNum = parseValorBRL(valor);
    const novosErros: Erros = {};
    if (!Number.isFinite(valorNum) || valorNum <= 0)
      novosErros.valor = 'Informe um valor maior que zero.';
    if (!descricao.trim()) novosErros.descricao = 'Descreva o gasto.';
    if (!categoriaId) novosErros.categoria = 'Escolha uma categoria.';
    if (!contaId) novosErros.conta = 'Escolha uma conta.';
    if (!data) novosErros.data = 'Informe a data.';

    if (Object.keys(novosErros).length > 0) {
      setErros(novosErros);
      return;
    }

    onSalvar({
      valor: valorNum,
      descricao: descricao.trim(),
      categoria_id: categoriaId,
      conta_id: contaId,
      data,
    });
    reset();
  }

  return (
    <Dialog
      open={open}
      onClose={fechar}
      titulo={editando ? 'Editar gasto' : 'Adicionar gasto'}
      descricao={
        editando ? 'Atualize os dados desta despesa.' : 'Registre uma despesa rapidamente.'
      }
      footer={
        <div className="flex flex-col gap-3">
          <div className="flex gap-3">
            <Button variant="secondary" fullWidth onClick={fechar}>
              Cancelar
            </Button>
            <Button type="submit" form={formId} fullWidth>
              {editando ? 'Salvar alterações' : 'Salvar gasto'}
            </Button>
          </div>
          {editando && onExcluir ? (
            <BotaoDestrutivo onClick={onExcluir}>Excluir gasto</BotaoDestrutivo>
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
          label="Descrição"
          placeholder="Ex.: Mercado, Uber, farmácia…"
          autoComplete="off"
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
          error={erros.descricao}
        />
        <IconeSelect
          label="Categoria"
          value={categoriaId}
          onChange={setCategoriaId}
          error={erros.categoria}
          options={categorias.map((c) => ({
            value: c.id,
            label: c.nome,
            icone: c.icone,
            cor: c.cor,
          }))}
        />
        <div className="grid grid-cols-2 gap-4">
          <IconeSelect
            label="Conta"
            value={contaId}
            onChange={setContaId}
            error={erros.conta}
            options={contas.map((c) => ({
              value: c.id,
              label: c.nome,
              icone: c.icone,
              cor: c.cor,
            }))}
          />
          <Input
            label="Data"
            type="date"
            value={data}
            onChange={(e) => setData(e.target.value)}
            error={erros.data}
          />
        </div>
      </form>
    </Dialog>
  );
}
