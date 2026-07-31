import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { Button, GlassCard } from '../../../components/ui';
import { useSair, useSessao } from '../../../lib/hooks';
import { ConfirmDialog } from '../../gastos/components/ConfirmDialog';

/**
 * Aba "Segurança": encerrar a sessão neste aparelho.
 *
 * Até 2026-07-31 o app **não tinha saída**: `useSair` existia em `lib/hooks` e era
 * consumido só pela tela de desafio 2FA, então quem entrasse pelo fluxo normal só
 * saía apagando os dados do site. Num aparelho compartilhado ou perdido isso deixa
 * dados financeiros acessíveis — por isso o botão mora aqui, junto do 2FA, e não
 * escondido num menu.
 */
export function SessaoCard() {
  const { data: sessao } = useSessao();
  const sair = useSair();
  const [confirmarSair, setConfirmarSair] = useState(false);

  const email = sessao?.user?.email;

  return (
    <GlassCard className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="flex size-10 shrink-0 items-center justify-center rounded-glass-sm bg-surface text-text-secondary"
        >
          <LogOut size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold text-text-primary">Sessão</h2>
          {/*
            `break-words` e NÃO `truncate`: em 390px o `truncate` cortava o
            e-mail em "felipefelipejulio242@g…", escondendo justamente a
            informação que este card existe para dar — em qual conta você está.
            E-mail é uma palavra sem espaços, então precisa de quebra forçada
            para caber em vez de estourar a boia.
          */}
          <p className="mt-0.5 break-words text-xs text-text-muted">
            {email ? `Conectado como ${email}.` : 'Conectado neste aparelho.'}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-glass pt-4">
        <p className="text-sm text-text-secondary">
          Encerra a sessão neste aparelho e limpa os dados guardados no navegador.
        </p>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setConfirmarSair(true)}
          disabled={sair.isPending}
        >
          {sair.isPending ? 'Saindo…' : 'Sair'}
        </Button>
      </div>

      <ConfirmDialog
        open={confirmarSair}
        onClose={() => setConfirmarSair(false)}
        titulo="Sair da conta?"
        descricao="Você precisará entrar de novo com e-mail e senha neste aparelho."
        confirmLabel="Sair"
        onConfirm={() => {
          setConfirmarSair(false);
          sair.mutate();
        }}
      />
    </GlassCard>
  );
}
