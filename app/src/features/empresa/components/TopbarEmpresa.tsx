import { ChevronLeft, ChevronRight, Menu, Search, UserRound } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { paths } from '../../../routes/paths';
import { useMesAtivo } from '../mesAtivoContexto';
import { ehRotaDoPainelPath, useSlotDaTopbar } from '../slotDaTopbar';
import { itensParaNav } from '../itensDeNavegacao';
import { MenuAvatar } from './MenuAvatar';
import { ID_NAV_EMPRESA } from './NavEmpresa';
import { cn } from '../../../components/ui';
import type { VinculoParaModulo } from '../../../lib/permissoes';

/**
 * A topbar da casca de Empresa — porta de `.topbar` do protótipo v4
 * (`prototipo-funcional/index.html:331-345`): título da página atual à
 * esquerda, seletor de mês ativo ao centro, busca (quando ligada) e o menu
 * do avatar à direita.
 *
 * `aoBuscar` é opcional e o botão de busca só renderiza quando ele vem — a
 * Task 11 (paleta de comandos) é quem passa a função de verdade. Sem isto,
 * esta task colocaria um botão que não faz nada, e "clique aqui" sem efeito
 * é o defeito reincidente que este projeto já registrou (texto que promete o
 * que não existe).
 */

export interface TopbarEmpresaProps {
  nomeEmpresa: string;
  podeGerirPessoas: boolean;
  /** O vinculo de quem olha. `null` enquanto carrega -- fail-closed. */
  vinculo: VinculoParaModulo;
  aoBuscar?: () => void;
  /**
   * Abre a Gaveta (<1024px). Opcional pelo mesmo motivo de `aoBuscar`: sem a
   * função, o botão não renderiza — "clique aqui" sem efeito é o defeito
   * reincidente que este projeto já registrou.
   *
   * Só é passada aqui quando esta topbar está montada (o ramo "app
   * funcionando" de `AppShellEmpresa`). Nos ramos em que ela NÃO monta (a
   * rota `/__preview/empresa`, `semSessao`), o mesmo botão vive na própria
   * casca — ver o docblock de `tests/visual/empresa-shell.spec.ts` para a
   * bifurcação completa.
   */
  aoAbrirNavegacao?: () => void;
  /**
   * Estado atual da Gaveta — só usado para `aria-expanded` do botão "Menu"
   * (achado dívida 29 do ROADMAP: faltava esse par com `aria-controls`,
   * mesmo padrão que o botão de recolher/expandir da Trilha já usa em
   * `NavEmpresa.tsx`). Sem valor, o botão assume fechado (`false`) — o caso
   * de quem nunca abriu a Gaveta ainda.
   */
  gavetaAberta?: boolean;
}

export function TopbarEmpresa({
  nomeEmpresa,
  podeGerirPessoas,
  vinculo,
  aoBuscar,
  aoAbrirNavegacao,
  gavetaAberta = false,
}: TopbarEmpresaProps) {
  const { periodo, podeAvancar, anterior, proximo } = useMesAtivo();
  const { pathname } = useLocation();
  // A mesma fonte que a barra lateral e a paleta usam -- o título da página
  // nunca pode divergir do rótulo que a pessoa já viu no menu (mesma
  // correção de raiz da Tarefa 2/paleta do plano de navegação retrátil).
  //
  // Ordenado do `para` MAIS LONGO para o mais curto antes do `.find()`:
  // `empresaPainel` é `/empresa`, sem segundo segmento (`routes/paths.ts:71`)
  // -- ao contrário do que o brief desta tarefa presumiu, ELE é um prefixo de
  // todos os outros itens (`/empresa/pendencias`, `/empresa/dre`, ...).
  // `.find()` na ordem declarada de `itensParaNav` bateria em Painel para
  // QUALQUER sub-rota, porque Painel vem primeiro na lista. Checar o `para`
  // mais específico (mais longo) primeiro resolve isso sem precisar
  // hardcodar `/empresa` aqui.
  const itemAtual = [...itensParaNav(podeGerirPessoas, vinculo)]
    .sort((a, b) => b.para.length - a.para.length)
    .find((item) => pathname.startsWith(item.para));
  // Perfil (fase Perfil, 02/09) não é item da nav — chega pelo menu do
  // avatar —, então o `.find()` acima não o acha. Sem este fallback explícito
  // a topbar diria "Empresa" numa tela que se chama Perfil.
  const ehPerfil = pathname.startsWith(paths.empresaPerfil);
  const TituloIcone = ehPerfil ? UserRound : itemAtual?.Icone;
  const tituloDaPagina = ehPerfil ? 'Perfil' : (itemAtual?.rotulo ?? 'Empresa');

  const slotDaTopbar = useSlotDaTopbar();
  if (ehRotaDoPainelPath(pathname)) {
    //  Rota do Painel (B2): UMA barra no topo, no lugar do título + seletor de mês da
    //  topbar do Volt (o Painel tem o próprio título, subtítulo e a régua de meses =
    //  o único seletor de mês). Sobra à esquerda o vão da barra de status técnica
    //  (a página joga o conteúdo nele por portal) e à direita a busca e o avatar.
    return (
      <div className="mx-auto w-full max-w-[1480px] px-6">
        <div className="flex min-h-12 items-center gap-3 border-b border-border-glass-strong py-1">
          {aoAbrirNavegacao && (
            <button
              type="button"
              onClick={aoAbrirNavegacao}
              aria-expanded={gavetaAberta}
              aria-controls={ID_NAV_EMPRESA}
              className={cn(
                'flex size-11 shrink-0 items-center justify-center rounded-glass-sm text-text-secondary lg:hidden',
                'hover:bg-surface-hover',
                'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
              )}
            >
              <Menu size={20} aria-hidden />
              <span className="sr-only">Abrir navegação</span>
            </button>
          )}
          <div ref={slotDaTopbar?.definir} data-slot-da-topbar className="min-w-0 flex-1" />
          {aoBuscar && (
            <button
              type="button"
              onClick={aoBuscar}
              aria-label="Buscar ou comandar…"
              className={cn(
                'hidden h-8 shrink-0 items-center gap-2 rounded-[8px] border border-border-glass-strong bg-surface',
                'px-2.5 text-[12px] text-text-muted sm:flex',
                'hover:shadow-[0_0_0_3px_var(--accent-soft)]',
                'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
              )}
            >
              <Search size={14} aria-hidden />
              Buscar
              <kbd className="ml-1 rounded-[4px] border border-border-glass bg-surface-hover px-1.5 py-0.5 font-dado text-[10px] text-text-muted">
                Ctrl K
              </kbd>
            </button>
          )}
          <MenuAvatar />
        </div>
      </div>
    );
  }

  return (
    <div className="mb-6 flex items-center gap-4">
      {aoAbrirNavegacao && (
        <button
          type="button"
          onClick={aoAbrirNavegacao}
          aria-expanded={gavetaAberta}
          aria-controls={ID_NAV_EMPRESA}
          className={cn(
            'flex size-11 shrink-0 items-center justify-center rounded-glass-sm text-text-secondary lg:hidden',
            'hover:bg-surface-hover',
            'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          )}
        >
          <Menu size={20} aria-hidden />
          <span className="sr-only">Abrir navegação</span>
        </button>
      )}
      <div className="mr-auto flex items-center gap-3.5">
        {TituloIcone && (
          <span
            aria-hidden
            className="flex size-11 shrink-0 items-center justify-center rounded-glass-sm bg-accent-soft text-accent-strong"
          >
            <TituloIcone size={20} />
          </span>
        )}
        <div>
          <h1 className="m-0 flex items-center gap-2 text-lg font-bold tracking-tight text-text-primary sm:text-xl">
            {tituloDaPagina}
            {itemAtual?.emDesenvolvimento && (
              <>
                <span aria-hidden className="led-wip size-[6px] shrink-0 rounded-full bg-warning" title="Em desenvolvimento" />
                <span className="sr-only"> (em desenvolvimento)</span>
              </>
            )}
          </h1>
          <p className="m-0 mt-0.5 text-[13px] text-text-secondary">{nomeEmpresa}</p>
        </div>
      </div>

      <div className="flex items-center gap-0.5 rounded-pill border border-border-glass bg-surface p-1">
        <button
          type="button"
          aria-label="Mês anterior"
          onClick={anterior}
          className={cn(
            'flex size-[34px] items-center justify-center rounded-pill text-text-secondary',
            'hover:bg-surface-hover',
            'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          )}
        >
          <ChevronLeft size={16} aria-hidden />
        </button>
        <span className="min-w-[112px] px-2.5 text-center text-[13.5px] font-semibold text-text-primary">
          {periodo.rotulo}
        </span>
        <button
          type="button"
          aria-label="Próximo mês"
          disabled={!podeAvancar}
          onClick={proximo}
          className={cn(
            'flex size-[34px] items-center justify-center rounded-pill text-text-secondary',
            'hover:enabled:bg-surface-hover disabled:opacity-30',
            'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          )}
        >
          <ChevronRight size={16} aria-hidden />
        </button>
      </div>

      {aoBuscar && (
        <button
          type="button"
          onClick={aoBuscar}
          className={cn(
            'hidden w-[260px] items-center gap-2.5 rounded-pill border border-border-glass bg-surface',
            'px-4.5 py-2.5 text-[13px] text-text-muted sm:flex',
            'hover:shadow-[0_0_0_3px_var(--accent-soft)]',
            'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          )}
        >
          <Search size={15} aria-hidden />
          Buscar ou comandar…
          <kbd className="ml-auto rounded-md border border-border-glass bg-surface-hover px-1.5 py-0.5 font-dado text-[10px] text-text-muted">
            Ctrl K
          </kbd>
        </button>
      )}

      <MenuAvatar />
    </div>
  );
}
