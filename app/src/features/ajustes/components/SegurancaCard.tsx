import { useState } from 'react';
import { ShieldCheck, ShieldAlert } from 'lucide-react';
import { Badge, Button, GlassCard } from '../../../components/ui';
import { formatData } from '../../../lib/format';
import { useDesativarMfa, useFatoresMfa } from '../../../lib/hooks';
import { Ativar2FADialog } from './Ativar2FADialog';
import { ConfirmDialog } from '../../gastos/components/ConfirmDialog';

/**
 * Aba "Segurança": estado e gerência do 2FA (MFA/TOTP). Sem fator → convida a
 * ativar; com fator verificado → mostra ativo e permite desativar. A ativação e a
 * imposição no login ficam no Ativar2FADialog e no ProtectedRoute.
 */
export function SegurancaCard() {
  const { data: fatores, isLoading } = useFatoresMfa();
  const desativar = useDesativarMfa();
  const [ativarAberto, setAtivarAberto] = useState(false);
  const [confirmarDesativar, setConfirmarDesativar] = useState(false);

  const fator = fatores?.[0];
  const ativo = Boolean(fator);

  return (
    <GlassCard className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className={
            'flex size-10 shrink-0 items-center justify-center rounded-glass-sm ' +
            (ativo ? 'bg-positive-soft text-positive' : 'bg-accent-soft text-accent-strong')
          }
        >
          {ativo ? <ShieldCheck size={20} /> : <ShieldAlert size={20} />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-text-primary">Autenticação em dois fatores</h2>
            {ativo ? <Badge variant="accent">Ativo</Badge> : null}
          </div>
          <p className="mt-0.5 text-xs text-text-muted">
            Exige um código do seu app autenticador (Google Authenticator, Authy…) a cada login —
            a proteção mais forte contra acesso indevido, mesmo que descubram sua senha.
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="h-10 animate-pulse rounded-glass bg-surface" role="status" />
      ) : ativo ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-glass pt-4">
          <p className="text-sm text-text-secondary">
            Ativado{fator?.created_at ? ` em ${formatData(fator.created_at)}` : ''}. O login pede o
            código do app.
          </p>
          <Button size="sm" variant="secondary" onClick={() => setConfirmarDesativar(true)}>
            Desativar
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-glass pt-4">
          <p className="text-sm text-text-secondary">Sua conta está protegida só pela senha.</p>
          <Button size="sm" onClick={() => setAtivarAberto(true)}>
            Ativar 2FA
          </Button>
        </div>
      )}

      <Ativar2FADialog
        open={ativarAberto}
        onClose={() => setAtivarAberto(false)}
        onAtivado={() => setAtivarAberto(false)}
      />

      <ConfirmDialog
        open={confirmarDesativar}
        onClose={() => setConfirmarDesativar(false)}
        titulo="Desativar 2FA?"
        descricao="Sua conta voltará a ser protegida apenas pela senha. Você pode reativar quando quiser."
        confirmLabel="Desativar"
        onConfirm={() => {
          if (fator) desativar.mutate(fator.id);
          setConfirmarDesativar(false);
        }}
      />
    </GlassCard>
  );
}
