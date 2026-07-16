import { useEffect, useRef, useState } from 'react';
import { Button, Input } from '../../../components/ui';
import { useAtivarMfa, useVerificarMfa } from '../../../lib/hooks';
import { Dialog } from '../../gastos/components/Dialog';

type Ativar2FADialogProps = {
  open: boolean;
  onClose: () => void;
  onAtivado: () => void;
};

type DadosEnroll = { factorId: string; qrCode: string; secret: string };

/**
 * Ativação do 2FA (TOTP): ao abrir, faz o enroll e mostra o QR code + o segredo
 * (fallback para digitar) para o usuário escanear no app autenticador; depois ele
 * confirma o código de 6 dígitos (challenge + verify). Só ao verificar o fator
 * vira "ativo" e a sessão sobe para AAL2.
 */
export function Ativar2FADialog({ open, onClose, onAtivado }: Ativar2FADialogProps) {
  const ativar = useAtivarMfa();
  const verificar = useVerificarMfa();
  const [enroll, setEnroll] = useState<DadosEnroll | null>(null);
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const iniciouRef = useRef(false);

  useEffect(() => {
    if (!open) {
      iniciouRef.current = false;
      setEnroll(null);
      setCodigo('');
      setErro(null);
      return;
    }
    if (iniciouRef.current) return;
    iniciouRef.current = true;
    ativar
      .mutateAsync()
      .then((d) => setEnroll({ factorId: d.id, qrCode: d.totp.qr_code, secret: d.totp.secret }))
      .catch(() => setErro('Não consegui iniciar a ativação. Feche e tente de novo.'));
    // ativar é estável; guardado por iniciouRef para rodar uma vez por abertura.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function confirmar() {
    if (!enroll || codigo.length !== 6) return;
    setErro(null);
    try {
      await verificar.mutateAsync({ factorId: enroll.factorId, code: codigo });
      onAtivado();
      onClose();
    } catch {
      setErro('Código inválido. Confira o código atual no seu app e tente de novo.');
      setCodigo('');
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo="Ativar autenticação em dois fatores"
      descricao="Escaneie o QR code com um app autenticador (Google Authenticator, Authy, 1Password)."
      footer={
        <div className="flex gap-3">
          <Button variant="secondary" fullWidth onClick={onClose}>
            Cancelar
          </Button>
          <Button
            fullWidth
            onClick={confirmar}
            disabled={!enroll || codigo.length !== 6 || verificar.isPending}
          >
            {verificar.isPending ? 'Confirmando…' : 'Confirmar'}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {!enroll ? (
          <div className="flex h-52 items-center justify-center rounded-glass bg-surface" role="status">
            <span className="text-sm text-text-secondary">
              {erro ?? 'Gerando o QR code…'}
            </span>
          </div>
        ) : (
          <>
            <div className="flex justify-center">
              <img
                src={enroll.qrCode}
                alt="QR code para o app autenticador"
                className="h-48 w-48 rounded-glass bg-white p-2"
              />
            </div>

            <div className="flex flex-col gap-1">
              <p className="text-xs text-text-muted">Não consegue escanear? Digite este código no app:</p>
              <code className="select-all break-all rounded-control border border-border-glass bg-surface px-3 py-2 text-center text-sm tracking-wider text-text-primary">
                {enroll.secret}
              </code>
            </div>

            <Input
              label="Código do app (6 dígitos)"
              type="text"
              name="mfa-enroll-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="000000"
              value={codigo}
              onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))}
            />

            {erro && (
              <p
                role="alert"
                className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative"
              >
                {erro}
              </p>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
