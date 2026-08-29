import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, Input, cn } from '../../../components/ui';
import { mensagemDoBanco } from '../../../lib/onboarding';

// ── Criação inline (dono só) ──────────────────────────────────────────────
//
// Extraído (achado Importante 7 da revisão da Task 7): "Novo cargo" em
// `ListaCargos` e "Novo setor" em `AbaSetores` eram ~55 linhas quase
// idênticas — estado (`nome`, `erro`), `salvarNovo` (trava de voo, `trim`,
// vazio → mensagem, `try/catch` → `mensagemDoBanco`) e o JSX do par
// Salvar/Cancelar, mudando só a palavra "cargo"/"setor" e a mutação. O
// GATILHO (o elemento que abre o formulário) continua diferente em cada
// lugar — um link de texto dentro da lista de cargos, um `Button` solto na
// aba Setores — por isso é a única parte que fica de fora, via
// `renderGatilho`.
//
// Exportado (Task 14): `CategoriasDoSetor.tsx` reusa o MESMO componente para
// criar categoria — "não inventar outro padrão" também vale para quem chega
// depois. `artigo` é a única generalização nova: "cargo"/"setor" são
// masculinos ("Nome do X"), "categoria" é feminino ("Nome da categoria") —
// sem o parâmetro, o texto sairia com concordância errada.
//
// Popover ancorado (Tarefa 7 do polimento visual, 2026-08-27): a caixa
// inline empurrava a lista/coluna para baixo; agora `CriacaoInline` sempre
// renderiza o gatilho (via `renderGatilho`) e, quando aberto, um painel
// `absolute` ancorado nele — o gatilho nunca sai do DOM, então o foco pode
// voltar para ele ao fechar sem precisar de ref explícita nos chamadores.
//
// ── O seletor de focáveis do trap filtra por VISIBILIDADE REAL ─────────────
// `offsetParent !== null` — não só o seletor CSS — é o mesmo critério que
// corrigiu o Critical 2 da rodada de nav retrátil (`AppShellEmpresa.tsx`,
// `focaveisVisiveisDaGaveta`) e que `Dialog.tsx` (`gastos/components/`) já
// usa: `:not([disabled])` sozinho casa com um nó `display:none`/`hidden`, e
// sem filtrar por visibilidade real o trap tenta focar um elemento que não
// ocupa caixa nenhuma na tela — o wrap-around nunca acontece de verdade e o
// foco escapa. Nenhum campo de `CriacaoInline` esconde assim hoje, mas
// `camposExtras` (a grade de ícone/cor que a Tarefa 8 encaixa aqui) é
// exatamente o tipo de bloco que ganha itens condicionais depois — o filtro
// entra agora, não como reação a um bug futuro.
const FOCAVEIS_POPOVER =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focaveisVisiveis(painel: HTMLElement): HTMLElement[] {
  return Array.from(painel.querySelectorAll<HTMLElement>(FOCAVEIS_POPOVER)).filter(
    (el) => el.offsetParent !== null,
  );
}

/**
 * De que canto do gatilho o painel cresce. O padrão (`esquerda`/`abaixo`) é o
 * que os três chamadores originais sempre tiveram e continua valendo sem
 * ninguém passar nada.
 *
 * Existe por causa da GRADE da Hierarquia (Tarefa 2 do A3a): a tabela dela vive
 * num wrapper `overflow-x-auto`, e por CSS isso faz `overflow-y` computar
 * `auto` também — os DOIS eixos clipam. O gatilho "Novo setor" é a coluna mais
 * à direita: um painel de 288px ancorado em `left-0` estoura a borda direita do
 * container, que então ganha rolagem e SALTA de lado quando o `focus()` do
 * campo traz o painel para a vista. Ancorar pelo canto oposto (`right-0`) faz o
 * painel crescer para DENTRO da tabela, e o salto some.
 *
 * ⚠️ Não é solução geral: um gatilho no meio de um container muito apertado
 * ainda pode não ter espaço de nenhum dos dois lados — a solução geral é
 * ancorar fora do fluxo (portal), o que mexeria em componente compartilhado e
 * está fora do escopo desta fase. `criacao-na-grade.spec.ts` mede a posição do
 * painel contra a borda do container e acende se isso mudar.
 */
export interface AncoraDoPopover {
  /** `direita` alinha a BORDA DIREITA do painel à do gatilho. */
  x?: 'esquerda' | 'direita';
  /** `acima` faz o painel crescer para cima em vez de para baixo. */
  y?: 'abaixo' | 'acima';
}

export function CriacaoInline({
  rotulo,
  artigo = 'o',
  aoCriar,
  className,
  ancora,
  renderGatilho,
  camposExtras,
}: {
  /** "cargo", "setor" ou "categoria"/"categoria básica" — minúsculo, vai direto nas mensagens e no rótulo do campo. */
  rotulo: string;
  /** "o" (cargo, setor) ou "a" (categoria) — concordância de "Nome d{o|a} X". */
  artigo?: 'o' | 'a';
  aoCriar: (nome: string) => Promise<void>;
  className?: string;
  /** Ver `AncoraDoPopover` acima. Omitido = abaixo, alinhado à esquerda. */
  ancora?: AncoraDoPopover;
  renderGatilho: (abrir: () => void) => ReactNode;
  /** Campos extras renderizados entre o Input de nome e os botões
   * Salvar/Cancelar — usado por Categoria (ícone+cor, ver
   * `SeletorDeIconeECor` em `CategoriasDoSetor.tsx`); ausente para
   * Cargo/Setor, que continuam só com o nome. Setor NÃO recebe
   * personalização aqui: `public.setores` nunca teve `icone`/`cor` em
   * nenhuma camada, e dar isso exigiria migration fora do escopo da
   * Tarefa 8 (retargetada de Setor para Categoria — ver
   * `.superpowers/sdd/2026-08-27-polimento-visual-empresa/
   * task-8-brief-correcao.md`). */
  camposExtras?: ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [criando, setCriando] = useState(false);
  // Elemento que disparou `abrir()` — capturado via `document.activeElement`
  // no momento do clique (ver `renderGatilho` abaixo), não por ref explícita
  // dos 3 chamadores. Um clique de mouse real sempre deixa o elemento
  // clicado como `activeElement` antes do handler de `onClick` rodar.
  const gatilhoRef = useRef<HTMLElement | null>(null);
  const painelRef = useRef<HTMLDivElement | null>(null);
  const primeiroInputRef = useRef<HTMLInputElement | null>(null);

  function fechar() {
    setAberto(false);
    setNome('');
    setErro(null);
    gatilhoRef.current?.focus();
  }

  async function salvarNovo() {
    if (criando) return; // trava de voo — mesmo padrão de `DialogoCriarFuncionario`.
    const limpo = nome.trim();
    if (limpo === '') {
      setErro(`Informe o nome d${artigo} ${rotulo}.`);
      return;
    }
    setCriando(true);
    try {
      await aoCriar(limpo);
      fechar();
    } catch (e) {
      setErro(mensagemDoBanco(e));
    } finally {
      setCriando(false);
    }
  }

  // Foco entra no campo de nome ao abrir (mesmo princípio da Gaveta/paleta:
  // capturado no render, `useEffect` roda de baixo pra cima e um `focus()`
  // ali perderia a corrida contra o primeiro paint do popover).
  useEffect(() => {
    if (aberto) primeiroInputRef.current?.focus();
  }, [aberto]);

  // Esc fecha; clique fora fecha sem salvar; Tab/Shift+Tab não escapam do
  // painel — mesmo mecanismo (Esc/clique-fora) de `AppShellEmpresa.tsx`
  // (Gaveta) e `PaletaComandos.tsx`, e mesmo trap de Tab (ida e volta pelos
  // focáveis VISÍVEIS do painel, não o documento inteiro) de `Dialog.tsx`.
  useEffect(() => {
    if (!aberto) return;

    function aoTeclar(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        fechar();
        return;
      }
      if (e.key !== 'Tab' || !painelRef.current) return;

      const focaveis = focaveisVisiveis(painelRef.current);
      if (focaveis.length === 0) return;
      const primeiroEl = focaveis[0];
      const ultimoEl = focaveis[focaveis.length - 1];
      const ativo = document.activeElement;

      if (e.shiftKey && ativo === primeiroEl) {
        e.preventDefault();
        ultimoEl.focus();
      } else if (!e.shiftKey && ativo === ultimoEl) {
        e.preventDefault();
        primeiroEl.focus();
      }
    }
    function aoClicarFora(e: MouseEvent) {
      if (painelRef.current && !painelRef.current.contains(e.target as Node)) {
        fechar();
      }
    }
    document.addEventListener('keydown', aoTeclar);
    document.addEventListener('mousedown', aoClicarFora);
    return () => {
      document.removeEventListener('keydown', aoTeclar);
      document.removeEventListener('mousedown', aoClicarFora);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `fechar` fecha
    // sobre estado que muda a cada render; recriar o listener a cada render
    // é inócuo aqui (o `useEffect` já reagenda no cleanup), e incluir
    // `fechar` na lista faria o listener trocar toda hora sem necessidade.
  }, [aberto]);

  return (
    <div className="relative inline-block">
      {renderGatilho(() => {
        gatilhoRef.current = document.activeElement as HTMLElement | null;
        setAberto(true);
      })}

      {aberto && (
        <div
          ref={painelRef}
          role="dialog"
          aria-label={`Novo${artigo === 'a' ? 'a' : ''} ${rotulo}`}
          aria-modal="true"
          className={cn(
            'absolute z-40 flex w-[min(288px,92vw)] flex-col gap-3 rounded-glass-sm',
            'border border-border-glass bg-surface-strong p-4 shadow-glass-lg',
            // As duas âncoras saíram da string base porque `cn()` deste
            // projeto é `join(' ')` puro: passar `right-0` por fora NÃO
            // venceria um `left-0` da base — com `left`, `right` e `width` os
            // três definidos, o CSS IGNORA o `right` (e `top`+`bottom`+altura
            // automática esticariam o painel). A escolha tem de ser feita
            // aqui, uma vez, não sobreposta depois.
            ancora?.x === 'direita' ? 'right-0' : 'left-0',
            ancora?.y === 'acima' ? 'bottom-full mb-2' : 'top-full mt-2',
            className,
          )}
        >
          <Input
            ref={primeiroInputRef}
            label={`Nome d${artigo} ${rotulo}`}
            value={nome}
            autoComplete="off"
            disabled={criando}
            onChange={(e) => {
              setNome(e.target.value);
              if (erro) setErro(null);
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              void salvarNovo();
            }}
            error={erro ?? undefined}
          />
          {camposExtras}
          <div className="flex gap-2">
            <Button type="button" disabled={criando} onClick={() => void salvarNovo()}>
              {criando ? 'Salvando…' : `Salvar ${rotulo}`}
            </Button>
            <Button type="button" variant="ghost" onClick={fechar}>
              Cancelar
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
