import { useEffect, useId, useMemo, useState } from 'react';
import type { SelectHTMLAttributes } from 'react';
import { Button, Input } from '../../../components/ui';
import { cn } from '../../../components/ui/utils';
import type { Categoria, Conta, TipoTransacao, Transacao } from '../../../types';
import type { NovaMovimentacaoInput } from '../useCarteiraData';
import { Dialog } from '../../gastos/components/Dialog';
import { BotaoDestrutivo } from '../../gastos/components/ConfirmDialog';

type SelectFieldProps = SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  error?: string;
};

function SelectField({ label, error, id, className, children, ...props }: SelectFieldProps) {
  const gerado = useId();
  const selectId = id ?? gerado;
  const errorId = error ? `${selectId}-error` : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={selectId} className="text-sm font-medium text-text-secondary">
        {label}
      </label>
      <select
        id={selectId}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={errorId}
        className={cn(
          'h-11 w-full rounded-control border bg-surface px-3.5 text-text-primary backdrop-blur-xl',
          'transition-[border-color,box-shadow,background-color] duration-[var(--duration-fast)] ease-glass',
          'outline-none focus:bg-surface-strong focus:ring-2 focus:ring-accent/40',
          error ? 'border-negative focus:border-negative' : 'border-border-glass focus:border-accent',
          className,
        )}
        {...props}
      >
        {children}
      </select>
      {error ? (
        <span id={errorId} className="text-sm text-negative">
          {error}
        </span>
      ) : null}
    </div>
  );
}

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

export type AddMovimentacaoDialogProps = {
  open: boolean;
  onClose: () => void;
  onSalvar: (input: NovaMovimentacaoInput) => void;
  /** Todas as categorias (receita + despesa); filtradas pelo tipo escolhido. */
  categorias: Categoria[];
  contas: Conta[];
  /** Data pré-preenchida (YYYY-MM-DD) no modo criação. */
  dataPadrao: string;
  /** Quando presente, o diálogo abre em modo edição pré-preenchido. */
  registroEmEdicao?: Transacao | null;
  /** Aciona o fluxo de exclusão (com confirmação) — só no modo edição. */
  onExcluir?: () => void;
};

type Erros = Partial<Record<'valor' | 'descricao' | 'categoria' | 'conta' | 'data', string>>;

/** Botão do seletor de tipo (entrada/saída) no topo do formulário. */
function TipoOpcao({
  ativo,
  tom,
  onClick,
  children,
}: {
  ativo: boolean;
  tom: 'positive' | 'negative';
  onClick: () => void;
  children: React.ReactNode;
}) {
  const corAtiva =
    tom === 'positive'
      ? 'border-transparent bg-positive-soft text-positive'
      : 'border-transparent bg-negative-soft text-negative';
  return (
    <button
      type="button"
      aria-pressed={ativo}
      onClick={onClick}
      className={cn(
        'flex-1 rounded-control border py-2.5 text-sm font-semibold',
        'transition-colors duration-[var(--duration-fast)] ease-glass',
        'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
        ativo
          ? corAtiva
          : 'border-border-glass bg-surface text-text-secondary hover:bg-surface-hover hover:text-text-primary',
      )}
    >
      {children}
    </button>
  );
}

export function AddMovimentacaoDialog({
  open,
  onClose,
  onSalvar,
  categorias,
  contas,
  dataPadrao,
  registroEmEdicao = null,
  onExcluir,
}: AddMovimentacaoDialogProps) {
  const formId = useId();
  const editando = registroEmEdicao !== null;
  const [tipo, setTipo] = useState<TipoTransacao>('saida');
  const [valor, setValor] = useState('');
  const [descricao, setDescricao] = useState('');
  const [categoriaId, setCategoriaId] = useState('');
  const [contaId, setContaId] = useState('');
  const [data, setData] = useState(dataPadrao);
  const [erros, setErros] = useState<Erros>({});

  const categoriasDoTipo = useMemo(
    () =>
      categorias.filter((c) => c.tipo === (tipo === 'entrada' ? 'receita' : 'despesa')),
    [categorias, tipo],
  );

  function reset() {
    setTipo('saida');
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
      setTipo(registroEmEdicao.tipo);
      setValor(valorParaInput(registroEmEdicao.valor));
      setDescricao(registroEmEdicao.descricao);
      setCategoriaId(registroEmEdicao.categoria_id ?? '');
      setContaId(registroEmEdicao.conta_id);
      setData(registroEmEdicao.data);
      setErros({});
    } else {
      reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, registroEmEdicao?.id]);

  function fechar() {
    reset();
    onClose();
  }

  function trocarTipo(novo: TipoTransacao) {
    if (novo === tipo) return;
    setTipo(novo);
    // A categoria pertence ao outro conjunto agora — limpa para evitar inválido.
    setCategoriaId('');
    setErros((e) => ({ ...e, categoria: undefined }));
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const valorNum = parseValor(valor);
    const novosErros: Erros = {};
    if (!Number.isFinite(valorNum) || valorNum <= 0)
      novosErros.valor = 'Informe um valor maior que zero.';
    if (!descricao.trim()) novosErros.descricao = 'Descreva a movimentação.';
    if (!categoriaId) novosErros.categoria = 'Escolha uma categoria.';
    if (!contaId) novosErros.conta = 'Escolha uma conta.';
    if (!data) novosErros.data = 'Informe a data.';

    if (Object.keys(novosErros).length > 0) {
      setErros(novosErros);
      return;
    }

    onSalvar({
      tipo,
      valor: valorNum,
      descricao: descricao.trim(),
      categoria_id: categoriaId,
      conta_id: contaId,
      data,
    });
    reset();
  }

  const ehEntrada = tipo === 'entrada';

  return (
    <Dialog
      open={open}
      onClose={fechar}
      titulo={editando ? 'Editar movimentação' : 'Adicionar movimentação'}
      descricao={
        editando
          ? 'Atualize os dados deste lançamento.'
          : 'Lance uma entrada ou uma saída rapidamente.'
      }
      footer={
        <div className="flex flex-col gap-3">
          <div className="flex gap-3">
            <Button variant="secondary" fullWidth onClick={fechar}>
              Cancelar
            </Button>
            <Button type="submit" form={formId} fullWidth>
              {editando
                ? 'Salvar alterações'
                : ehEntrada
                  ? 'Salvar entrada'
                  : 'Salvar saída'}
            </Button>
          </div>
          {editando && onExcluir ? (
            <BotaoDestrutivo onClick={onExcluir}>Excluir movimentação</BotaoDestrutivo>
          ) : null}
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <div
          role="group"
          aria-label="Tipo de movimentação"
          className="flex gap-2"
        >
          <TipoOpcao ativo={ehEntrada} tom="positive" onClick={() => trocarTipo('entrada')}>
            + Entrada
          </TipoOpcao>
          <TipoOpcao ativo={!ehEntrada} tom="negative" onClick={() => trocarTipo('saida')}>
            − Saída
          </TipoOpcao>
        </div>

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
          placeholder={ehEntrada ? 'Ex.: Salário, freela, reembolso…' : 'Ex.: Mercado, Uber, farmácia…'}
          autoComplete="off"
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
          error={erros.descricao}
        />
        <SelectField
          label="Categoria"
          value={categoriaId}
          onChange={(e) => setCategoriaId(e.target.value)}
          error={erros.categoria}
        >
          <option value="" disabled>
            Selecione…
          </option>
          {categoriasDoTipo.map((c) => (
            <option key={c.id} value={c.id}>
              {c.icone} {c.nome}
            </option>
          ))}
        </SelectField>
        <div className="grid grid-cols-2 gap-4">
          <SelectField
            label="Conta"
            value={contaId}
            onChange={(e) => setContaId(e.target.value)}
            error={erros.conta}
          >
            <option value="" disabled>
              Selecione…
            </option>
            {contas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </SelectField>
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
