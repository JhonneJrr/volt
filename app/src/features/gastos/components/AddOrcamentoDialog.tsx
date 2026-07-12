import { useEffect, useId, useState } from 'react';
import type { SelectHTMLAttributes } from 'react';
import { Button, Input } from '../../../components/ui';
import { cn } from '../../../components/ui/utils';
import type { Categoria, Orcamento } from '../../../types';
import { Dialog } from './Dialog';
import { BotaoDestrutivo } from './ConfirmDialog';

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

/** Payload que o formulário devolve. O `mes_referencia` é resolvido na página. */
export type OrcamentoFormValue = {
  categoria_id: string;
  limite: number;
};

export type AddOrcamentoDialogProps = {
  open: boolean;
  onClose: () => void;
  onSalvar: (input: OrcamentoFormValue) => void;
  /** Categorias de despesa AINDA sem orçamento no mês (opções de criação). */
  categoriasDisponiveis: Categoria[];
  /** Rótulo do mês em foco, ex.: "Julho 2026" (contexto no cabeçalho). */
  mesLabel: string;
  /** Quando presente, o diálogo abre em modo edição pré-preenchido. */
  registroEmEdicao?: Orcamento | null;
  /** Categoria do orçamento em edição (para exibir o rótulo fixo). */
  categoriaEmEdicao?: Categoria | null;
  /** Aciona o fluxo de exclusão (com confirmação) — só no modo edição. */
  onExcluir?: () => void;
};

type Erros = Partial<Record<'limite' | 'categoria', string>>;

export function AddOrcamentoDialog({
  open,
  onClose,
  onSalvar,
  categoriasDisponiveis,
  mesLabel,
  registroEmEdicao = null,
  categoriaEmEdicao = null,
  onExcluir,
}: AddOrcamentoDialogProps) {
  const formId = useId();
  const editando = registroEmEdicao !== null;
  // Na criação, só há como orçar se sobrou ao menos uma categoria de despesa.
  const semCategorias = !editando && categoriasDisponiveis.length === 0;

  const [categoriaId, setCategoriaId] = useState('');
  const [limite, setLimite] = useState('');
  const [erros, setErros] = useState<Erros>({});

  // Sincroniza os campos ao abrir: pré-preenche em edição, limpa em criação.
  useEffect(() => {
    if (!open) return;
    if (registroEmEdicao) {
      setCategoriaId(registroEmEdicao.categoria_id);
      setLimite(valorParaInput(registroEmEdicao.limite));
    } else {
      setCategoriaId('');
      setLimite('');
    }
    setErros({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, registroEmEdicao?.id]);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const limiteNum = parseValor(limite);
    const novosErros: Erros = {};
    if (!editando && !categoriaId) novosErros.categoria = 'Escolha uma categoria.';
    if (!Number.isFinite(limiteNum) || limiteNum <= 0)
      novosErros.limite = 'Informe um limite maior que zero.';

    if (Object.keys(novosErros).length > 0) {
      setErros(novosErros);
      return;
    }

    onSalvar({ categoria_id: categoriaId, limite: limiteNum });
  }

  const podeSalvar = editando || !semCategorias;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo={editando ? 'Editar orçamento' : 'Definir orçamento'}
      descricao={
        editando
          ? `Ajuste o limite planejado para ${mesLabel}.`
          : `Defina um teto de gasto por categoria para ${mesLabel}.`
      }
      footer={
        <div className="flex flex-col gap-3">
          <div className="flex gap-3">
            <Button variant="secondary" fullWidth onClick={onClose}>
              {podeSalvar ? 'Cancelar' : 'Fechar'}
            </Button>
            {podeSalvar ? (
              <Button type="submit" form={formId} fullWidth>
                {editando ? 'Salvar alterações' : 'Salvar orçamento'}
              </Button>
            ) : null}
          </div>
          {editando && onExcluir ? (
            <BotaoDestrutivo onClick={onExcluir}>Excluir orçamento</BotaoDestrutivo>
          ) : null}
        </div>
      }
    >
      {semCategorias ? (
        <p className="py-4 text-center text-sm text-text-secondary">
          Todas as categorias de despesa já têm orçamento definido para {mesLabel}. Edite um
          orçamento existente ou crie uma nova categoria de despesa.
        </p>
      ) : (
        <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          {editando ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-text-secondary">Categoria</span>
              <div className="flex h-11 items-center gap-2 rounded-control border border-border-glass bg-surface px-3.5 text-text-primary">
                {categoriaEmEdicao ? (
                  <>
                    <span aria-hidden>{categoriaEmEdicao.icone}</span>
                    <span className="font-medium">{categoriaEmEdicao.nome}</span>
                  </>
                ) : (
                  <span className="text-text-secondary">Categoria</span>
                )}
              </div>
            </div>
          ) : (
            <SelectField
              label="Categoria"
              value={categoriaId}
              onChange={(e) => setCategoriaId(e.target.value)}
              error={erros.categoria}
            >
              <option value="" disabled>
                Selecione…
              </option>
              {categoriasDisponiveis.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icone} {c.nome}
                </option>
              ))}
            </SelectField>
          )}

          <Input
            label="Limite mensal"
            leadingSlot="R$"
            inputMode="decimal"
            placeholder="0,00"
            autoComplete="off"
            value={limite}
            onChange={(e) => setLimite(e.target.value)}
            error={erros.limite}
          />
        </form>
      )}
    </Dialog>
  );
}
