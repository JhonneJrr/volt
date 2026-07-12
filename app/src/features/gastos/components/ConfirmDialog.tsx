import type { ButtonHTMLAttributes } from 'react';
import { Button } from '../../../components/ui';
import { cn } from '../../../components/ui/utils';
import { Dialog } from './Dialog';

/**
 * Botão de ação destrutiva. Não reutiliza as variantes do `Button` para evitar
 * conflito de utilitários (o `cn` local não faz merge de Tailwind), então
 * reconstrói a mesma base aplicando apenas os tokens `negative`.
 */
const baseBotao = cn(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap',
  'h-11 w-full select-none rounded-control px-5 text-sm font-medium',
  'transition-[transform,box-shadow,background-color,border-color,color,filter]',
  'duration-[var(--duration-fast)] ease-glass',
  'focus-visible:outline-2 focus-visible:outline-negative focus-visible:outline-offset-2',
  'disabled:pointer-events-none disabled:opacity-50 active:scale-[0.97]',
);

export function BotaoDestrutivo({
  className,
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={cn(
        baseBotao,
        'border border-negative/50 bg-negative-soft text-negative',
        'hover:border-negative hover:brightness-105',
        className,
      )}
      {...props}
    />
  );
}

export type ConfirmDialogProps = {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  titulo: string;
  descricao: string;
  /** Rótulo do botão destrutivo. */
  confirmLabel?: string;
  cancelLabel?: string;
};

/**
 * Confirmação de ação destrutiva sobre o `Dialog` base. Reforça que a ação é
 * irreversível e destaca o botão de confirmação com o tom `negative`.
 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  titulo,
  descricao,
  confirmLabel = 'Excluir',
  cancelLabel = 'Cancelar',
}: ConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo={titulo}
      footer={
        <div className="flex gap-3">
          <Button variant="secondary" fullWidth onClick={onClose}>
            {cancelLabel}
          </Button>
          <BotaoDestrutivo onClick={onConfirm}>{confirmLabel}</BotaoDestrutivo>
        </div>
      }
    >
      <p className="text-sm text-text-secondary">{descricao}</p>
    </Dialog>
  );
}
