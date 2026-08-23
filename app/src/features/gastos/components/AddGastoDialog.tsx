import { useEffect, useId, useState } from 'react';
import { Button, Input, InputMoeda, IconeSelect } from '../../../components/ui';
import type { Categoria, Conta, Transacao } from '../../../types';
import type { NovoGastoInput } from '../useGastosData';
import { Dialog } from './Dialog';
import { BotaoDestrutivo } from './ConfirmDialog';
import { parseValorBRL, numeroParaMascara } from '../../../lib/format';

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
  /**
   * Dívida 19 (Task 15): habilita o checkbox "marcar como pendente" na
   * criação. **Ausente** (não `false`) na `GastosPage`/`CompartilharPage` —
   * mesmo padrão de `AddOrcamentoDialog.setoresDisponiveis`: o seletor some
   * quando não se aplica, em vez de aparecer desabilitado.
   */
  permitirPendente?: boolean;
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
  permitirPendente = false,
}: AddGastoDialogProps) {
  const formId = useId();
  const editando = registroEmEdicao !== null;
  const [valor, setValor] = useState('');
  const [descricao, setDescricao] = useState('');
  const [categoriaId, setCategoriaId] = useState('');
  const [contaId, setContaId] = useState('');
  const [data, setData] = useState(dataPadrao);
  // Default `false` = liquidada, o comportamento de sempre (dívida 19).
  const [pendente, setPendente] = useState(false);
  const [erros, setErros] = useState<Erros>({});

  function reset() {
    setValor('');
    setDescricao('');
    setCategoriaId('');
    setContaId('');
    setData(dataPadrao);
    setPendente(false);
    setErros({});
  }

  // Sincroniza os campos ao abrir: pré-preenche em edição, limpa em criação.
  useEffect(() => {
    if (!open) return;
    if (registroEmEdicao) {
      setValor(numeroParaMascara(registroEmEdicao.valor));
      setDescricao(registroEmEdicao.descricao);
      setCategoriaId(registroEmEdicao.categoria_id ?? '');
      setContaId(registroEmEdicao.conta_id);
      setData(registroEmEdicao.data);
      setErros({});
    } else {
      reset();
      if (descricaoInicial) setDescricao(descricaoInicial);
      if (valorInicial !== undefined && valorInicial > 0) setValor(numeroParaMascara(valorInicial));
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
      // `pendente` só entra no payload quando o checkbox pode aparecer —
      // omitido (não `false`) fora da Lançamentos, prova em
      // add-gasto-dialog.spec.ts com `'pendente' in corpo`.
      ...(permitirPendente ? { pendente } : {}),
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
        <InputMoeda
          label="Valor"
          leadingSlot="R$"
          placeholder="0,00"
          value={valor}
          onChange={setValor}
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
        {permitirPendente && !editando ? (
          // Dívida 19 (Task 15): a única forma que a UI tem hoje de fazer
          // "A pagar" e "Conferência" encherem. Mesma gramática visual do
          // checkbox de `AddContaDialog.tsx` (label-cartão + título +
          // subtítulo) — só na criação; editar não mexe em `efetivada`
          // (esse caminho continua sendo o "Conferir" da `ConferenciaPage`).
          <label
            aria-label="Ainda não foi pago"
            className="flex cursor-pointer items-start gap-3 rounded-glass-sm border border-border-glass bg-surface p-3.5 transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover"
          >
            <input
              type="checkbox"
              checked={pendente}
              onChange={(e) => setPendente(e.target.checked)}
              className="mt-0.5 size-4 shrink-0 accent-accent-strong focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
            />
            <span className="text-sm">
              <span className="font-medium text-text-primary">Ainda não foi pago</span>
              <span className="mt-0.5 block text-text-muted">
                Fica pendente até você confirmar — aparece em Conferência e A pagar.
              </span>
            </span>
          </label>
        ) : null}
      </form>
    </Dialog>
  );
}
