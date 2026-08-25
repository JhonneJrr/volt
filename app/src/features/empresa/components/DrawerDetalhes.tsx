import { useEffect, useRef } from 'react';
import { Paperclip, X } from 'lucide-react';
import { Badge, cn } from '../../../components/ui';
import { formatBRL, formatData } from '../../../lib/format';
import { useCategorias, useSetores } from '../../../lib/hooks';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import type { OrigemTransacao, Transacao } from '../../../types';

export interface DrawerDetalhesProps {
  transacao: Transacao | null;
  aoFechar: () => void;
  /**
   * Task 4 (Onda A, spec §5 decisão f) — DEGRADADO: o gate do dono para a
   * infra de Storage segue PENDENTE (ver o relatório desta task para o SQL
   * exato e o porquê). Nenhum caminho de UI chama estas duas props hoje — a
   * seção de anexo abaixo é um aviso fixo "em breve", não um `<input
   * type="file">` com preview. Ficam na assinatura, não removidas: o dia em
   * que o dono autorizar o SQL, reabilitar é trocar o bloco "em breve" pelo
   * input real chamando `aoAnexar`/`aoRemoverAnexo` — sem mexer em
   * `lib/services/anexos.ts` (já pronto e completo) nem nesta assinatura.
   */
  aoAnexar: (arquivo: File) => void;
  aoRemoverAnexo: () => void;
}

const FOCAVEIS = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

function origemLabel(origem: OrigemTransacao): string {
  switch (origem) {
    case 'manual':
      return 'Manual';
    case 'notificacao':
      return 'Automático';
    case 'boleto':
      return 'Boleto';
    case 'banco':
      return 'Banco';
    default:
      return origem;
  }
}

/**
 * Painel de detalhes de UM lançamento — desliza da direita (`[data-drawer-
 * detalhes]`, `index.css`), mesma disciplina de foco/Esc de `MenuAvatar.tsx`
 * e `Dialog.tsx`: foco preso enquanto aberto, Esc fecha, clique no backdrop
 * fecha, foco volta para quem abriu. `prefers-reduced-motion`: a animação de
 * entrada é desligada em `index.css` (mesmo bloco de `[data-leme]`) — o
 * painel aparece direto, sem deslizar.
 *
 * Task 4 (Onda A, spec §5 decisão f) — DEGRADADO (ver o docblock de
 * `aoAnexar`/`aoRemoverAnexo` acima e o relatório da task): a seção "Anexo"
 * não tem input de arquivo nem preview — é um aviso "Em breve" SEMPRE
 * visível (não escondido atrás de hover; o `aria-label` carrega o mesmo
 * texto para leitor de tela), nunca invisível ou silenciosamente omitido.
 */
export function DrawerDetalhes({ transacao, aoFechar }: DrawerDetalhesProps) {
  const painelRef = useRef<HTMLDivElement>(null);
  const { espacoId } = useEspacoAtivo();
  const { data: categorias } = useCategorias();
  const { data: setores } = useSetores(espacoId);

  // Mesmo cuidado de `MenuAvatar.tsx`/`PaletaComandos.tsx`: `aoFechar` é
  // redefinida a cada render do pai — guardar num ref permite que o efeito
  // abaixo dependa só de `transacao`, sem reregistrar o listener a cada tecla.
  const aoFecharRef = useRef(aoFechar);
  aoFecharRef.current = aoFechar;

  useEffect(() => {
    if (!transacao) return;

    const anteriormenteFocado = document.activeElement as HTMLElement | null;
    const body = document.body;
    const overflowAnterior = body.style.overflow;
    body.style.overflow = 'hidden';

    const painel = painelRef.current;
    const primeiro = painel?.querySelector<HTMLElement>(FOCAVEIS);
    primeiro?.focus();

    function aoTeclar(evento: KeyboardEvent) {
      if (evento.key === 'Escape') {
        evento.preventDefault();
        aoFecharRef.current();
        return;
      }
      if (evento.key !== 'Tab' || !painel) return;
      const focaveis = Array.from(painel.querySelectorAll<HTMLElement>(FOCAVEIS));
      if (focaveis.length === 0) return;
      const primeiroEl = focaveis[0];
      const ultimoEl = focaveis[focaveis.length - 1];
      const ativo = document.activeElement;
      if (evento.shiftKey && ativo === primeiroEl) {
        evento.preventDefault();
        ultimoEl.focus();
      } else if (!evento.shiftKey && ativo === ultimoEl) {
        evento.preventDefault();
        primeiroEl.focus();
      }
    }

    document.addEventListener('keydown', aoTeclar);
    return () => {
      document.removeEventListener('keydown', aoTeclar);
      body.style.overflow = overflowAnterior;
      anteriormenteFocado?.focus?.();
    };
  }, [transacao]);

  if (!transacao) return null;

  const categoria = transacao.categoria_id
    ? (categorias ?? []).find((c) => c.id === transacao.categoria_id)
    : undefined;
  const setor = transacao.setor_id ? (setores ?? []).find((s) => s.id === transacao.setor_id) : undefined;
  const ehEntrada = transacao.tipo === 'entrada';

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="presentation">
      {/* Backdrop — clique fecha, mesmo padrão de `Dialog.tsx`/`PaletaComandos.tsx`. */}
      <button
        type="button"
        aria-label="Fechar detalhes do lançamento"
        tabIndex={-1}
        onClick={aoFechar}
        className="absolute inset-0 cursor-default bg-[rgb(8_10_20/0.45)] backdrop-blur-sm"
      />
      <div
        ref={painelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-detalhes-titulo"
        data-drawer-detalhes
        className={cn(
          'relative z-10 flex h-full w-full max-w-sm flex-col overflow-y-auto',
          'border-l border-border-glass bg-surface-strong shadow-glass-lg backdrop-blur-2xl',
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border-glass p-5">
          <div className="min-w-0">
            <h2 id="drawer-detalhes-titulo" className="truncate text-lg font-bold text-text-primary">
              {transacao.descricao || 'Sem descrição'}
            </h2>
            <p className="mt-0.5 text-sm text-text-secondary">{formatData(transacao.data)}</p>
          </div>
          <button
            type="button"
            onClick={aoFechar}
            aria-label="Fechar"
            className={cn(
              'flex size-9 shrink-0 items-center justify-center rounded-pill text-text-secondary',
              'transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover hover:text-text-primary',
              'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
            )}
          >
            <X size={18} strokeWidth={2} aria-hidden />
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-4 p-5">
          <span
            className={cn('num font-dado w-fit text-2xl font-bold', ehEntrada ? 'text-positive' : 'text-negative')}
          >
            {ehEntrada ? '+' : '−'} {formatBRL(transacao.valor)}
          </span>

          <dl className="grid grid-cols-2 gap-3 text-sm">
            <Campo rotulo="Categoria" valor={categoria?.nome ?? 'Sem categoria'} />
            <Campo rotulo="Setor" valor={setor?.nome ?? 'Sem setor'} />
            <Campo rotulo="Origem" valor={origemLabel(transacao.origem)} />
            <Campo rotulo="Lançado em" valor={formatData(transacao.criado_em)} />
          </dl>

          <div className="mt-2 flex flex-col gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-text-secondary">Anexo</h3>
            {/* Task 4 degradada: aviso fixo, nunca um input de arquivo — ver o
                docblock do componente. `aria-label` repete o texto visível
                para o leitor de tela não depender de hover para descobrir. */}
            <div
              aria-label="Anexar nota fiscal — em breve"
              className="flex items-center gap-2 rounded-glass-sm border border-dashed border-border-glass bg-surface-sunken px-3 py-2.5 text-sm text-text-muted"
            >
              <Paperclip size={16} aria-hidden />
              <span>Anexar nota fiscal</span>
              <Badge variant="neutral" className="ml-auto">
                Em breve
              </Badge>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Campo({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-text-muted">{rotulo}</dt>
      <dd className="truncate font-medium text-text-primary">{valor}</dd>
    </div>
  );
}
