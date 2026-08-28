/**
 * A região única do painel (spec A4 do plano "Hierarquia A2: painéis e abas
 * somem", Tarefa 2) — cada borda da grade (coluna de setor, placa de cargo,
 * cartão de pessoa) abre ESTE mesmo componente, sempre no mesmo lugar. Ele
 * NÃO SABE o que mostra: recebe `children` e desenha só a moldura —
 * cabeçalho com título genérico (derivado só do `tipo` da seleção, nunca do
 * nome da entidade — esse dado é conteúdo, e conteúdo é das Tarefas 3-5),
 * botão de fechar, foco preso, `Esc` fecha, foco volta a quem abriu.
 *
 * ── ONDE O PAINEL VIVE NA TELA — sobreposto, não espremendo a grade ────────
 * A decisão: `fixed` à direita, por cima da grade (mesmo padrão de
 * `DrawerDetalhes.tsx`, já em produção em Lançamentos), NÃO um painel lateral
 * que reduz a largura da grade.
 *
 * Evidência: `GradeHierarquia.tsx:84-85` já embrulha a tabela num
 * `overflow-x-auto` com `min-w-[860px]` — a grade ASSUME que vai ficar
 * estreita e já sabe rolar sozinha (prova em
 * `grade-hierarquia.spec.ts:172-196`, que força 8 setores e verifica que é o
 * WRAPPER que rola, não a página). Espremer a grade para caber um painel de
 * ~380px ao lado, a partir de 1024px, com a nav aberta (`--nav-empresa-
 * largura: 16rem` = 256px, `index.css:349`) e o padding da página
 * (`lg:px-8` = 32px por lado), sobraria ~1024 - 256 - 64 - 380 ≈ 324px de
 * área útil para uma tabela que meandra 860px mínimos — ou seja, o squeeze
 * NÃO evita rolagem nenhuma, só a torna permanente e mais estreita, sem
 * ganhar nada em troca (a grade já rola por conta própria). Sobrepor deixa a
 * largura da grade INTACTA (ela continua rolando exatamente como já rola
 * hoje) e resolve "sempre no mesmo lugar" de graça — a posição do painel não
 * depende de quanto espaço sobrou.
 *
 * Em 1024px: o painel ocupa `max-w-sm` (~384px) da direita, com um backdrop
 * cobrindo o resto — mesmo comportamento em qualquer largura ≥1024px, sem
 * breakpoint próprio. Abaixo de 1024px (fora do piso deste plano) ele
 * continua funcional: `w-full` até `max-w-sm`, então em telas pequenas cobre
 * a tela inteira, o mesmo padrão que `DrawerDetalhes` já usa em Lançamentos.
 *
 * `prefers-reduced-motion`: como este componente não pode tocar em
 * `index.css` (fora do escopo desta tarefa), a entrada não usa `@keyframes`
 * — usa `transition-transform` do Tailwind, disparada por um `useState` que
 * vira `true` um quadro depois do primeiro paint (mesmo truque que qualquer
 * "entrar" via CSS transition pura precisa, já que uma transition não anima
 * a partir do PRIMEIRO valor renderizado). `motion-reduce:transition-none`
 * desliga a transição — o painel aparece direto na posição final.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../../components/ui/utils';
import type { UUID } from '../../../types';

export type SelecaoDoPainel =
  | { tipo: 'setor'; id: UUID }
  | { tipo: 'cargo'; id: UUID }
  | { tipo: 'pessoa'; id: UUID }
  | null;

const ROTULO_DO_TIPO: Record<Exclude<SelecaoDoPainel, null>['tipo'], string> = {
  setor: 'Setor',
  cargo: 'Cargo',
  pessoa: 'Pessoa',
};

export interface PainelHierarquiaProps {
  selecao: SelecaoDoPainel;
  aoFechar: () => void;
  children: ReactNode;
}

const FOCAVEIS = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function PainelHierarquia({ selecao, aoFechar, children }: PainelHierarquiaProps) {
  const painelRef = useRef<HTMLDivElement>(null);
  const aberto = selecao !== null;

  // Mesmo cuidado de `DrawerDetalhes.tsx`/`MenuAvatar.tsx`: `aoFechar` é
  // redefinida a cada render do pai — guardar num ref permite que o efeito
  // abaixo dependa só de `aberto`, sem reregistrar o listener a cada tecla.
  const aoFecharRef = useRef(aoFechar);
  aoFecharRef.current = aoFechar;

  // Dispara a transição de entrada um quadro depois do primeiro paint —
  // ver o docblock acima ("prefers-reduced-motion") para o motivo de não
  // usar `@keyframes`.
  const [entrouNaTela, setEntrouNaTela] = useState(false);
  useEffect(() => {
    if (!aberto) {
      setEntrouNaTela(false);
      return;
    }
    const quadro = requestAnimationFrame(() => setEntrouNaTela(true));
    return () => cancelAnimationFrame(quadro);
  }, [aberto]);

  useEffect(() => {
    if (!aberto) return;

    const anteriormenteFocado = document.activeElement as HTMLElement | null;
    const body = document.body;
    const overflowAnterior = body.style.overflow;
    body.style.overflow = 'hidden';

    const painel = painelRef.current;
    const primeiro = painel?.querySelector<HTMLElement>(FOCAVEIS);
    primeiro?.focus();

    function aoTeclar(evento: KeyboardEvent) {
      // Cede para um diálogo mais interno (achado I1 da revisão da Tarefa 3):
      // `Dialog.tsx` (`ConfirmDialog`, usado por `PainelDeSetor` E por
      // `CategoriasDoSetor` para apagar) não usa portal — renderiza DENTRO
      // de `painelRef`, com o PRÓPRIO listener de `keydown` no `document`.
      // Sem esta cessão, o listener DESTE painel (registrado primeiro) roda
      // ANTES do listener do diálogo aninhado a cada tecla: `Escape` fechava
      // os dois de uma vez, e o trap de `Tab` media o ÚLTIMO focável do
      // PAINEL (o botão destrutivo do `ConfirmDialog`) e devolvia o foco
      // para o "Fechar" do painel, atrás do véu do diálogo de confirmação —
      // o `Tab` escapava para trás do véu. Se o `role="dialog"` mais
      // profundo do documento não é ESTE painel, alguém mais interno está
      // aberto: só ele decide o que a tecla faz.
      const dialogos = document.querySelectorAll('[role="dialog"]');
      if (dialogos.length > 0 && dialogos[dialogos.length - 1] !== painel) return;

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
      // O retorno de foco: sem isto, fechar o painel (Esc, botão "Fechar" ou
      // clique no fundo) larga o foco solto no `<body>` — quem navega por
      // teclado perde o lugar. `?.focus?.()` porque o elemento pode ter
      // saído do DOM entre abrir e fechar (ex.: a linha da grade sumiu numa
      // atualização).
      anteriormenteFocado?.focus?.();
    };
  }, [aberto]);

  if (!selecao) return null;

  const titulo = ROTULO_DO_TIPO[selecao.tipo];

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="presentation">
      {/* Backdrop — clique fecha, mesmo padrão de `DrawerDetalhes.tsx`. */}
      <button
        type="button"
        aria-label={`Fechar painel de ${titulo.toLowerCase()}`}
        tabIndex={-1}
        onClick={aoFechar}
        className={cn(
          'absolute inset-0 cursor-default bg-[rgb(8_10_20/0.45)] backdrop-blur-sm',
          'transition-opacity duration-[var(--duration-slow)] ease-glass motion-reduce:transition-none',
          entrouNaTela ? 'opacity-100' : 'opacity-0',
        )}
      />
      <div
        ref={painelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="painel-hierarquia-titulo"
        data-painel-hierarquia
        className={cn(
          'relative z-10 flex h-full w-full max-w-sm flex-col overflow-y-auto',
          'border-l border-border-glass bg-surface-strong shadow-glass-lg backdrop-blur-2xl',
          'transition-transform duration-[var(--duration-slow)] ease-glass motion-reduce:transition-none',
          entrouNaTela ? 'translate-x-0' : 'translate-x-full',
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border-glass p-5">
          <h2 id="painel-hierarquia-titulo" className="text-lg font-bold text-text-primary">
            {titulo}
          </h2>
          {/* Rótulo em TEXTO, não só ícone (spec A3 — o dono não achou um "+"
              sem rótulo na Grade; "Fechar" sozinho, sem texto, seria o mesmo
              defeito aqui). */}
          <button
            type="button"
            onClick={aoFechar}
            className={cn(
              'flex min-h-11 shrink-0 items-center gap-1.5 rounded-pill px-3 text-sm font-semibold text-text-secondary',
              'transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover hover:text-text-primary',
              'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
            )}
          >
            <X size={16} strokeWidth={2} aria-hidden />
            Fechar
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-4 p-5">{children}</div>
      </div>
    </div>
  );
}
