import { useEffect, useId, useState } from 'react';
import { Button, Input } from '../../../components/ui';
import { cn } from '../../../components/ui/utils';
import { CATEGORICAL_PALETTE } from '../../../components/charts';
import type { Categoria, TipoCategoria } from '../../../types';
import type { CategoriaInput } from '../useAjustesData';
import { Dialog } from '../../gastos/components/Dialog';
import { BotaoDestrutivo } from '../../gastos/components/ConfirmDialog';

/** Emojis sugeridos para categorias (despesas e receitas). */
const ICONES = [
  '🍔', '🛒', '🚗', '🏠', '💊', '🎮', '👕', '✈️',
  '📚', '🎁', '🐶', '💡', '📱', '💼', '💰', '📈',
  '🏥', '🍺', '☕', '🎬', '💅', '🔧', '🚌', '🧾',
];

const CORES = [...CATEGORICAL_PALETTE];

export type AddCategoriaDialogProps = {
  open: boolean;
  onClose: () => void;
  onSalvar: (input: CategoriaInput) => void;
  registroEmEdicao?: Categoria | null;
  /** Tipo padrão ao criar (a página abre já na aba certa). */
  tipoPadrao?: TipoCategoria;
  /** Aciona o fluxo de exclusão (com confirmação) — só no modo edição. */
  onExcluir?: () => void;
};

type Erros = Partial<Record<'nome', string>>;

export function AddCategoriaDialog({
  open,
  onClose,
  onSalvar,
  registroEmEdicao = null,
  tipoPadrao = 'despesa',
  onExcluir,
}: AddCategoriaDialogProps) {
  const formId = useId();
  const editando = registroEmEdicao !== null;

  const [nome, setNome] = useState('');
  const [tipo, setTipo] = useState<TipoCategoria>(tipoPadrao);
  const [icone, setIcone] = useState<string>(ICONES[0]);
  const [cor, setCor] = useState<string>(CORES[0]);
  const [erros, setErros] = useState<Erros>({});

  useEffect(() => {
    if (!open) return;
    if (registroEmEdicao) {
      setNome(registroEmEdicao.nome);
      setTipo(registroEmEdicao.tipo);
      setIcone(registroEmEdicao.icone ?? ICONES[0]);
      setCor(registroEmEdicao.cor ?? CORES[0]);
      setErros({});
    } else {
      setNome('');
      setTipo(tipoPadrao);
      setIcone(ICONES[0]);
      setCor(CORES[0]);
      setErros({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, registroEmEdicao?.id, tipoPadrao]);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const novosErros: Erros = {};
    if (!nome.trim()) novosErros.nome = 'Dê um nome à categoria.';

    if (Object.keys(novosErros).length > 0) {
      setErros(novosErros);
      return;
    }

    onSalvar({ nome: nome.trim(), tipo, icone, cor });
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo={editando ? 'Editar categoria' : 'Nova categoria'}
      descricao={
        editando
          ? 'Ajuste o nome, o tipo, o ícone e a cor desta categoria.'
          : 'Crie uma categoria para organizar seus gastos e receitas.'
      }
      footer={
        <div className="flex flex-col gap-3">
          <div className="flex gap-3">
            <Button variant="secondary" fullWidth onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" form={formId} fullWidth>
              {editando ? 'Salvar alterações' : 'Criar categoria'}
            </Button>
          </div>
          {editando && onExcluir ? (
            <BotaoDestrutivo onClick={onExcluir}>Excluir categoria</BotaoDestrutivo>
          ) : null}
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <Input
          label="Nome da categoria"
          placeholder="Ex.: Mercado, Salário, Lazer…"
          autoComplete="off"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          error={erros.nome}
        />

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-text-secondary">Tipo</legend>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Tipo da categoria">
            {(['despesa', 'receita'] as const).map((valor) => {
              const ativo = valor === tipo;
              return (
                <button
                  key={valor}
                  type="button"
                  role="radio"
                  aria-checked={ativo}
                  onClick={() => setTipo(valor)}
                  className={cn(
                    'h-11 rounded-control border text-sm font-medium capitalize',
                    'transition-colors duration-[var(--duration-fast)] ease-glass',
                    'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                    ativo
                      ? 'border-accent bg-accent-soft text-accent-strong'
                      : 'border-border-glass bg-surface text-text-secondary hover:bg-surface-hover',
                  )}
                >
                  {valor === 'despesa' ? 'Despesa' : 'Receita'}
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-text-secondary">Ícone</legend>
          <div className="grid grid-cols-8 gap-2" role="radiogroup" aria-label="Ícone da categoria">
            {ICONES.map((emoji) => {
              const ativo = emoji === icone;
              return (
                <button
                  key={emoji}
                  type="button"
                  role="radio"
                  aria-checked={ativo}
                  aria-label={`Ícone ${emoji}`}
                  onClick={() => setIcone(emoji)}
                  className={cn(
                    'flex aspect-square items-center justify-center rounded-glass-sm border text-lg',
                    'transition-colors duration-[var(--duration-fast)] ease-glass',
                    'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                    ativo
                      ? 'border-accent bg-accent-soft'
                      : 'border-border-glass bg-surface hover:bg-surface-hover',
                  )}
                >
                  {emoji}
                </button>
              );
            })}
          </div>
          <Input
            aria-label="Emoji personalizado"
            placeholder="Ou digite um emoji…"
            autoComplete="off"
            maxLength={4}
            value={icone}
            onChange={(e) => setIcone(e.target.value)}
          />
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-text-secondary">Cor</legend>
          <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label="Cor da categoria">
            {CORES.map((hex) => {
              const ativo = hex === cor;
              return (
                <button
                  key={hex}
                  type="button"
                  role="radio"
                  aria-checked={ativo}
                  aria-label={`Cor ${hex}`}
                  onClick={() => setCor(hex)}
                  className={cn(
                    'size-8 rounded-pill transition-transform duration-[var(--duration-fast)] ease-glass',
                    'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                    ativo
                      ? 'ring-2 ring-text-primary ring-offset-2 ring-offset-surface-strong'
                      : 'hover:scale-110',
                  )}
                  style={{ backgroundColor: hex }}
                />
              );
            })}
          </div>
        </fieldset>
      </form>
    </Dialog>
  );
}
