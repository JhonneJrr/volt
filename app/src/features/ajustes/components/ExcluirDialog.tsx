import type { ReactNode } from 'react';
import { Archive } from 'lucide-react';
import { Button } from '../../../components/ui';
import { Dialog } from '../../gastos/components/Dialog';
import { BotaoDestrutivo } from '../../gastos/components/ConfirmDialog';

export type ExcluirDialogProps = {
  open: boolean;
  onClose: () => void;
  titulo: string;
  /** Corpo do aviso — aceita destaque (ReactNode) para a consequência destrutiva. */
  descricao: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  /** Quando presente e a entidade NÃO estiver arquivada, mostra a alternativa
   * não-destrutiva (recomendada) de arquivar em vez de excluir. */
  onArquivar?: () => void;
  jaArquivada?: boolean;
};

/**
 * Confirmação de exclusão destrutiva que promove o **Arquivar** como caminho
 * seguro. O botão de arquivar (quando disponível) fica em destaque acima do
 * botão vermelho de excluir, reforçando a recomendação de preservar o histórico.
 */
export function ExcluirDialog({
  open,
  onClose,
  titulo,
  descricao,
  confirmLabel,
  onConfirm,
  onArquivar,
  jaArquivada = false,
}: ExcluirDialogProps) {
  const mostrarArquivar = Boolean(onArquivar) && !jaArquivada;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo={titulo}
      footer={
        <div className="flex flex-col gap-3">
          {mostrarArquivar ? (
            <Button fullWidth onClick={onArquivar}>
              <Archive size={17} strokeWidth={2} aria-hidden />
              Arquivar (recomendado)
            </Button>
          ) : null}
          <div className="flex gap-3">
            <Button variant="secondary" fullWidth onClick={onClose}>
              Cancelar
            </Button>
            <BotaoDestrutivo onClick={onConfirm}>{confirmLabel}</BotaoDestrutivo>
          </div>
        </div>
      }
    >
      <div className="text-sm text-text-secondary">{descricao}</div>
    </Dialog>
  );
}
