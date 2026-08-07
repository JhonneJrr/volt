import { useEffect, useRef, useState } from 'react';
import { Copy, Check } from 'lucide-react';
import { Button } from '../../../components/ui';
import { useCriarConvite } from '../../../lib/hooks';
import { mensagemDoBanco } from '../../../lib/onboarding';
import { paths } from '../../../routes/paths';
import type { UUID } from '../../../types';
import { Dialog } from '../../gastos/components/Dialog';

export interface ConviteDialogProps {
  open: boolean;
  onClose: () => void;
  espacoId: UUID;
  /** Nome do espaço — entra no texto pronto para colar no WhatsApp. */
  nomeEspaco: string;
}

/** O que já foi copiado, para o botão dizer "Copiado" no lugar certo. */
type Copiado = null | 'link' | 'codigo';

/**
 * O convite: gera o token e o entrega copiável.
 *
 * ── Duas formas do mesmo token, e a ordem importa ───────────────────────────
 * O LINK é o primário porque é o que funciona no WhatsApp: quem recebe toca,
 * cai em `/convite/<token>` e o app resolve o resto (inclusive se a pessoa
 * ainda nem tem conta). O CÓDIGO existe para o caso em que o link não sobrevive
 * — ele é digitável na tela de cadastro ("Entrar numa empresa").
 *
 * O código aparece em `--font-display` com `tabular-nums`, o mesmo tratamento
 * que o CPF/CNPJ recebem no onboarding e que a MARÉ dá a todo número que é
 * instrumento: 32 caracteres hexadecimais que alguém pode precisar ditar por
 * telefone não podem ser desenhados com a face de texto corrida.
 *
 * ── Uso único, 7 dias, e por que a UI diz isso em voz alta ──────────────────
 * O dono precisa saber que gerar de novo NÃO invalida o anterior e que mandar o
 * mesmo código para duas pessoas só faz a primeira entrar. Descobrir isso pelo
 * erro do colega é caro.
 */
export function ConviteDialog({ open, onClose, espacoId, nomeEspaco }: ConviteDialogProps) {
  const criar = useCriarConvite();
  const [token, setToken] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [copiado, setCopiado] = useState<Copiado>(null);
  // Uma abertura, um convite. Sem esta trava o StrictMode (que dispara todo
  // efeito duas vezes em desenvolvimento) criaria DOIS convites a cada abertura
  // — o segundo nasceria órfão no banco, válido por sete dias e sem ninguém
  // sabendo que existe.
  const pedido = useRef(false);
  // A mutação muda de identidade a cada render (é o padrão do React Query);
  // guardá-la num ref é o que permite o efeito depender SÓ de `open`/`espacoId`
  // — sem isso ele se re-dispararia no meio do próprio pedido. Mesmo recurso do
  // `onCloseRef` em `gastos/components/Dialog.tsx`.
  const criarRef = useRef(criar);
  criarRef.current = criar;

  useEffect(() => {
    if (!open) {
      pedido.current = false;
      return;
    }
    if (pedido.current) return;
    pedido.current = true;

    setToken(null);
    setErro(null);
    setCopiado(null);
    criarRef.current
      .mutateAsync({ espacoId })
      .then(setToken)
      .catch((e: unknown) => setErro(mensagemDoBanco(e)));
  }, [open, espacoId]);

  const link = token === null ? '' : `${window.location.origin}${paths.convite}/${token}`;
  const mensagem =
    token === null
      ? ''
      : `Entre no caixa da ${nomeEspaco} no Volt: ${link}\n(o código vale 7 dias e só funciona uma vez)`;

  async function copiar(qual: Exclude<Copiado, null>) {
    const texto = qual === 'link' ? mensagem : token ?? '';
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(qual);
    } catch {
      // Sem permissão de área de transferência (ou navegador antigo): o código
      // continua na tela, selecionável. Um erro aqui não pode parecer falha do
      // convite, que já foi gerado.
      setErro('Não consegui copiar sozinho — selecione o código acima e copie à mão.');
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo="Convidar para a empresa"
      descricao="Uso único e válido por 7 dias. Não mandamos e-mail: envie o link por WhatsApp, ou como preferir."
    >
      <div className="flex flex-col gap-4">
        {erro && (
          <p
            role="alert"
            className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative"
          >
            {erro}
          </p>
        )}

        {token === null && erro === null ? (
          <p role="status" className="text-sm text-text-secondary">
            Gerando o código…
          </p>
        ) : null}

        {token !== null && (
          <>
            <div className="flex flex-col gap-1.5">
              <span id="convite-codigo-rotulo" className="text-sm font-medium text-text-secondary">
                Código do convite
              </span>
              <p
                aria-labelledby="convite-codigo-rotulo"
                className="rounded-control border border-border-glass bg-surface px-4 py-3 font-display text-sm tracking-[0.06em] tabular-nums break-all text-text-primary select-all"
              >
                {token}
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <Button fullWidth onClick={() => void copiar('link')}>
                {copiado === 'link' ? (
                  <Check size={16} strokeWidth={2.5} aria-hidden />
                ) : (
                  <Copy size={16} strokeWidth={2.5} aria-hidden />
                )}
                {copiado === 'link' ? 'Link copiado' : 'Copiar link do convite'}
              </Button>
              <Button variant="secondary" fullWidth onClick={() => void copiar('codigo')}>
                {copiado === 'codigo' ? 'Código copiado' : 'Copiar só o código'}
              </Button>
            </div>

            <p className="text-xs text-text-muted">
              Quem receber entra com a própria conta. Gerar um convite novo não cancela este —
              cada código serve para uma pessoa.
            </p>
          </>
        )}
      </div>
    </Dialog>
  );
}
