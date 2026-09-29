import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut, UserRound } from 'lucide-react';
import { useMeuVinculo, usePerfilAcesso, useSair } from '../../../lib/hooks';
import { cn } from '../../../components/ui';
import { paths } from '../../../routes/paths';
import { Avatar } from './Avatar';

/**
 * O menu do avatar — a única porta de SAIR da casca de Empresa, e agora
 * (Task 9, Onda C) também a porta de "Perfil". Desde a fase Perfil (02/09)
 * "Perfil" NAVEGA para `/empresa/perfil` (página própria) em vez de abrir o
 * `PerfilDialog`, que foi apagado; e o botão do avatar mostra as INICIAIS do
 * nome (`<Avatar>`) em vez do gradiente vazio. O nome vem de
 * `usePerfilAcesso()` (`perfis.nome`, a MESMA leitura que o gate já faz em
 * toda rota protegida) — não de `useMembros`: ligar a RPC
 * `membros_do_espaco` em toda tela quebrava `nav-por-permissao.spec.ts`, que
 * usa essa RPC como prova de que a Hierarquia nunca montou (medido em 02/09).
 *
 * Achado real (não hipotético): até a task que criou este arquivo, o Volt
 * Empresa não tinha NENHUM jeito de encerrar a sessão a partir da própria
 * casca — quem entrava pela porta de empresa ficava sem saída visível.
 * `useSair` (`lib/hooks`, o mesmo hook que `ProtectedRoute.tsx` usa para
 * expulsar por "porta errada") já existia; faltava só um lugar para chamá-lo.
 *
 * Array `ITENS_MENU` porque este menu não tinha mais que UM item ("Sair"),
 * mas a estrutura de lista já existia para telas futuras (perfil,
 * preferências) sem precisar reescrever o menu inteiro — é exatamente essa
 * previsão que a Task 9 cobra agora, acrescentando "Perfil".
 *
 * ── Bloco de contexto (Task 9) ───────────────────────────────────────────────
 * O topo do menu ganhou um bloco NÃO clicável (`role="presentation"`) com
 * `setor · cargo` de quem está olhando (ou "dona da empresa" para o papel
 * `dono`, que não tem cargo — 0029/0032) — `useMeuVinculo()` (Task 6) já
 * resolve isso sem query nova. Só renderiza quando `vinculo` não é `null`:
 * a MESMA disciplina defensiva do hook (nunca um bloco pela metade enquanto
 * setor/cargo ainda não resolveram).
 *
 * O nome vem de `perfis.nome` via `usePerfilAcesso` (ver acima); `PerfilPage`
 * refetcha `CHAVE_PERFIL_ACESSO` depois de salvar o nome, então o avatar e
 * este bloco acompanham a troca sem recarregar a página.
 *
 * ── "Perfil" antes de "Sair", e o foco de ativação segue o primeiro item ───
 * O brief pede "Perfil" ANTES de "Sair" na lista visível. O
 * `primeiroItemRef` que o clique/Enter/Espaço foca (ver `focoPendente`
 * abaixo) mira o PRIMEIRO item renderizado (índice 0 de `ITENS_MENU`), não
 * um rótulo fixo — então, com "Perfil" agora na frente, é "Perfil" quem
 * recebe o foco de ativação. Faz sentido: quem ativa o menu deve pousar no
 * item mais seguro primeiro, não pular direto para o mais destrutivo
 * ("Sair"). Isso é ortogonal à disciplina hover-vs-clique documentada acima
 * em `focoPendente` — hover continua nunca disparando foco; só QUEM recebe o
 * foco numa ativação real mudou, porque a ordem visível mudou.
 */

interface ItemMenu {
  rotulo: string;
  Icone: typeof LogOut;
  aoClicar: () => void;
}

/**
 * `variante="barra"`: o disco de 28 px da barra de status do Painel (canvas
 * `Cabecalho-B-Sidebar-recolhida.dc.html`), com o alvo de toque de 44 px por um
 * `::after` (`.pn-avatar` em `painel-b2.css`). O menu e o foco são os mesmos.
 */
export function MenuAvatar({ variante = 'padrao' }: { variante?: 'padrao' | 'barra' }) {
  const [aberto, setAberto] = useState(false);
  const navigate = useNavigate();
  /**
   * Achado Important #5 da revisão final: o hover abria o menu E roubava o
   * foco do teclado (o `useEffect` abaixo focava "Sair" sempre que `aberto`
   * virava `true`, sem distinguir COMO abriu). Só mouse passando por cima do
   * avatar — em toda tela de empresa — já puxava o foco de qualquer campo que
   * o usuário estivesse usando em outro lugar. Este estado (não ref: PRECISA
   * disparar o efeito de foco abaixo, mesmo quando `aberto` já era `true`)
   * marca um pedido de foco pendente; só a ativação (clique/Enter/Espaço) o
   * liga, nunca o hover.
   *
   * Por que não bastava reescopar isso num `motivoAberturaRef` lido dentro do
   * MESMO efeito que já reagia a `aberto`: um clique real do mouse SEMPRE
   * passa por `onMouseEnter` primeiro (o ponteiro tem que sobrevoar o
   * elemento antes de descer o botão) — então, com o avatar já aberto pelo
   * hover, `aberto` não muda de valor no clique (`true` -> `true`), e um
   * efeito com `[aberto]` nas deps simplesmente não roda de novo. Precisa de
   * um gatilho PRÓPRIO que mude a cada ativação, independente de `aberto`.
   */
  const [focoPendente, setFocoPendente] = useState(false);
  const sair = useSair();
  const { vinculo } = useMeuVinculo();
  const meuNome = usePerfilAcesso().data?.nome ?? null;
  const containerRef = useRef<HTMLDivElement>(null);
  const primeiroItemRef = useRef<HTMLButtonElement>(null);
  const fechamentoAdiado = useRef<ReturnType<typeof setTimeout> | null>(null);

  const ITENS_MENU: ItemMenu[] = [
    {
      rotulo: 'Perfil',
      Icone: UserRound,
      aoClicar: () => {
        setAberto(false);
        navigate(paths.empresaPerfil);
      },
    },
    {
      rotulo: 'Sair',
      Icone: LogOut,
      aoClicar: () => {
        setAberto(false);
        // `.catch()`, não `void` puro: `useSair` lança em erro de rede (sem
        // `onError`) — mesmo cuidado que `ProtectedRoute.tsx` já documenta
        // para este hook.
        sair.mutateAsync().catch(() => {});
      },
    },
  ];

  function cancelarFechamentoAdiado() {
    if (fechamentoAdiado.current !== null) {
      clearTimeout(fechamentoAdiado.current);
      fechamentoAdiado.current = null;
    }
  }

  function agendarFechamento() {
    cancelarFechamentoAdiado();
    fechamentoAdiado.current = setTimeout(() => setAberto(false), 300);
  }

  useEffect(() => {
    if (!aberto) return;

    function aoClicarFora(evento: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(evento.target as Node)) {
        setAberto(false);
      }
    }

    function aoTeclar(evento: KeyboardEvent) {
      if (evento.key === 'Escape') setAberto(false);
    }

    document.addEventListener('mousedown', aoClicarFora);
    document.addEventListener('keydown', aoTeclar);
    if (focoPendente) {
      primeiroItemRef.current?.focus();
      setFocoPendente(false);
    }

    return () => {
      document.removeEventListener('mousedown', aoClicarFora);
      document.removeEventListener('keydown', aoTeclar);
    };
  }, [aberto, focoPendente]);

  useEffect(() => () => cancelarFechamentoAdiado(), []);

  return (
    <div
      ref={containerRef}
      className="relative"
      onMouseEnter={() => {
        cancelarFechamentoAdiado();
        setAberto(true);
        // SEM `setFocoPendente(true)` aqui de propósito — é exatamente essa
        // chamada que a revisão pegou: hover não pode roubar o foco.
      }}
      onMouseLeave={agendarFechamento}
    >
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-label="Menu da conta"
        onClick={() => {
          // Ativação (clique — inclui Enter/Espaço, botão nativo dispara
          // `click` nos dois) sempre GARANTE aberto + foco em "Sair", em vez
          // de alternar (`!atual`). Um clique de mouse de verdade já passou
          // por `onMouseEnter` a caminho (o ponteiro sobrevoa o elemento
          // antes de descer o botão), então `aberto` já pode estar `true`
          // quando o `click` chega — alternar fecharia o menu que acabou de
          // abrir por hover, no MESMO gesto que deveria confirmá-lo.
          setAberto(true);
          setFocoPendente(true);
        }}
        className={cn(
          variante === 'barra' ? 'pn-avatar' : 'size-11 shrink-0 rounded-pill',
          'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        )}
      >
        {variante === 'barra' ? (
          <Avatar nome={meuNome} tamanho="sm" plano className="pn-avatar-disco" />
        ) : (
          <Avatar nome={meuNome} tamanho="md" />
        )}
      </button>
      {aberto && (
        <div
          role="menu"
          aria-label="Menu da conta"
          className={cn(
            'absolute right-0 top-[calc(100%+8px)] z-20 min-w-[160px] overflow-hidden',
            'rounded-glass-sm border border-border-glass bg-surface shadow-glass-sm',
          )}
        >
          {vinculo && (
            <div role="presentation" className="border-b border-border-glass px-4 py-2.5">
              {meuNome && (
                <p className="m-0 truncate text-[13px] font-semibold text-text-primary">{meuNome}</p>
              )}
              <p className="m-0 mt-0.5 text-xs text-text-secondary">
                {vinculo.papel === 'dono'
                  ? 'dona da empresa'
                  : `${vinculo.setorNome ?? '—'} · ${vinculo.cargoNome ?? '—'}`}
              </p>
            </div>
          )}
          {ITENS_MENU.map(({ rotulo, Icone, aoClicar }, indice) => (
            <button
              key={rotulo}
              ref={indice === 0 ? primeiroItemRef : undefined}
              type="button"
              role="menuitem"
              onClick={aoClicar}
              className={cn(
                'flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-text-primary',
                'hover:bg-surface-hover',
                'focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent',
              )}
            >
              <Icone size={16} aria-hidden />
              {rotulo}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
