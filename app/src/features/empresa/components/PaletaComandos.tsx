import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { HandCoins, MoonStar, Plus, Receipt, Wallet } from 'lucide-react';
import { paths } from '../../../routes/paths';
import { useTransacoes } from '../../../lib/hooks';
import { formatBRL } from '../../../lib/format';
import { cn } from '../../../components/ui';
import { itensParaNav } from '../itensDeNavegacao';
import { destinoDeTitulo } from '../destinoDeTitulo';
import { podeVerModulo, type VinculoParaModulo } from '../../../lib/permissoes';
import { alternarTemaCircular } from './ToggleTemaEmpresa';

/**
 * A paleta de comandos Ctrl+K (Task 11) — porta de `#palBack`/`#pal` do
 * protótipo v4 (`prototipo-funcional/index.html:452-457,775-831`): overlay +
 * painel flutuante, ações fixas de navegação e busca nos lançamentos do mês.
 *
 * Estrutura em DOIS componentes, de propósito:
 * - `PaletaComandos` (este) fica montado o tempo todo em `AppShellEmpresa`
 *   (mesmo padrão de `MenuAvatar`/`Dialog.tsx`: quem chama não desmonta,
 *   `aberta` é que decide) e cuida só do CHASSI acessível — overlay,
 *   clique no backdrop, foco preso e Esc — igual a `Dialog.tsx`
 *   (`features/gastos/components/Dialog.tsx`), que já resolve o mesmo
 *   problema para o diálogo de lançamento.
 * - `CorpoDaPaleta`, logo abaixo, só é renderizado (portanto só MONTA)
 *   quando `aberta` é verdadeiro — é ELE quem chama `useTransacoes`, então a
 *   busca só dispara quando a paleta abre (o hook real de `lib/hooks` não
 *   tem opção `enabled` própria; o gate aqui é o de montagem/desmontagem do
 *   componente, que é o jeito de fora do hook de conseguir o mesmo efeito).
 *   Fechar a paleta desmonta `CorpoDaPaleta` e limpa a busca sozinho — sem
 *   `useEffect` de reset, é o próprio ciclo de vida do componente que faz
 *   isso.
 */

export interface PaletaComandosProps {
  aberta: boolean;
  aoFechar: () => void;
  /**
   * O MESMO booleano que a barra lateral usa para decidir se "Hierarquia"
   * existe (`useEspacosOndeGerencio`, migration 0032). A paleta não consulta
   * nada por conta própria: ela recebe o veredito já lido pela casca, para
   * que as duas superfícies nunca possam discordar sobre a mesma pessoa.
   */
  podeGerirPessoas: boolean;
  /** O vinculo de quem olha. `null` enquanto carrega -- fail-closed. */
  vinculo: VinculoParaModulo;
}

interface ItemPaleta {
  chave: string;
  rotulo: string;
  Icone: typeof Plus;
  valor?: string;
  emDesenvolvimento?: boolean;
  /** Termos de busca além do rótulo (sinônimos). Casam por substring, sem caixa. */
  termos?: readonly string[];
  executar: () => void;
}

/**
 * Atalhos que SÓ aparecem quando a busca casa com eles (rodada 1 da T23).
 * "Pendências" saiu da barra na absorção de 16/09, mas continua sendo a
 * palavra na cabeça de quem usava a tela: digitar "pendências", "a pagar" ou
 * "a receber" leva ao bloco de títulos de Contas, na sub-aba certa, pelo
 * MESMO destino dos deep links (`destinoDeTitulo`). Não entram na lista
 * vazia: ela espelha a barra lateral item a item (`paleta.spec.ts`).
 */
const ATALHOS_DE_BUSCA: ReadonlyArray<{ chave: string; rotulo: string; aba: 'pagar' | 'receber'; termos: string[]; Icone: typeof Plus }> = [
  { chave: 'titulos-pagar', rotulo: 'Contas a pagar', aba: 'pagar', termos: ['pendências', 'pendencias', 'a pagar'], Icone: Wallet },
  { chave: 'titulos-receber', rotulo: 'Contas a receber', aba: 'receber', termos: ['pendências', 'pendencias', 'a receber'], Icone: HandCoins },
];

function casaComBusca(item: ItemPaleta, q: string): boolean {
  return item.rotulo.toLowerCase().includes(q) || (item.termos ?? []).some((t) => t.toLowerCase().includes(q));
}

const FOCAVEIS = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

const MAXIMO_RESULTADOS_BUSCA = 8;

export function PaletaComandos({ aberta, aoFechar, podeGerirPessoas, vinculo }: PaletaComandosProps) {
  const painelRef = useRef<HTMLDivElement>(null);

  // Mesmo cuidado de `Dialog.tsx`/`MenuAvatar.tsx`: `aoFechar` é redefinida a
  // cada render do pai — guardar num ref permite que o efeito abaixo dependa
  // só de `aberta`, sem reregistrar o listener a cada tecla digitada.
  const aoFecharRef = useRef(aoFechar);
  aoFecharRef.current = aoFechar;

  // Quem tinha o foco ANTES de abrir — capturado durante o RENDER (não num
  // `useEffect`), de propósito: efeitos disparam de baixo para cima (filho
  // antes de pai), e `CorpoDaPaleta` já move o foco para o próprio campo de
  // busca no efeito de montagem DELE. Um `useEffect` aqui leria
  // `document.activeElement` DEPOIS dessa troca — capturaria o próprio campo
  // da paleta, não o botão "Buscar ou comandar…" que a abriu, e o Esc
  // "restauraria" o foco para o lugar errado (efetivamente, lugar nenhum).
  const focoAnteriorRef = useRef<HTMLElement | null>(null);
  const estavaAbertaRef = useRef(false);
  if (aberta && !estavaAbertaRef.current) {
    focoAnteriorRef.current = document.activeElement as HTMLElement | null;
  }
  estavaAbertaRef.current = aberta;

  useEffect(() => {
    if (!aberta) return;

    function aoTeclar(evento: KeyboardEvent) {
      if (evento.key === 'Escape') {
        evento.preventDefault();
        aoFecharRef.current();
        return;
      }
      if (evento.key !== 'Tab') return;
      const painel = painelRef.current;
      if (!painel) return;
      const focaveis = Array.from(painel.querySelectorAll<HTMLElement>(FOCAVEIS));
      if (focaveis.length === 0) return;
      const primeiro = focaveis[0];
      const ultimo = focaveis[focaveis.length - 1];
      const ativo = document.activeElement;
      if (evento.shiftKey && ativo === primeiro) {
        evento.preventDefault();
        ultimo.focus();
      } else if (!evento.shiftKey && ativo === ultimo) {
        evento.preventDefault();
        primeiro.focus();
      }
    }

    document.addEventListener('keydown', aoTeclar);
    return () => {
      document.removeEventListener('keydown', aoTeclar);
      // Restaura o foco para quem abriu a paleta (o botão "Buscar ou
      // comandar…" da topbar, o mais das vezes) — mesma disciplina de
      // `Dialog.tsx`.
      focoAnteriorRef.current?.focus?.();
    };
  }, [aberta]);

  if (!aberta) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[14vh]" role="presentation">
      {/* Backdrop — clique fecha, mesmo padrão de `Dialog.tsx`. */}
      <button
        type="button"
        aria-label="Fechar paleta de comandos"
        tabIndex={-1}
        onClick={aoFechar}
        className="absolute inset-0 cursor-default bg-[rgb(10_8_20/0.4)] backdrop-blur-sm"
      />
      <div
        ref={painelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Paleta de comandos"
        className="relative z-10 w-[min(580px,92vw)] overflow-hidden rounded-glass-lg border border-border-glass bg-surface shadow-glass-lg"
      >
        <CorpoDaPaleta aoFechar={aoFechar} podeGerirPessoas={podeGerirPessoas} vinculo={vinculo} />
      </div>
    </div>
  );
}

/**
 * O conteúdo de verdade — input, lista (ações fixas + resultados de busca) e
 * o rodapé de atalhos. Só existe enquanto a paleta está aberta (ver o
 * cabeçalho de `PaletaComandos` acima): monta com a busca zerada, some com
 * ela ao fechar.
 */
function CorpoDaPaleta({
  aoFechar,
  podeGerirPessoas,
  vinculo,
}: {
  aoFechar: () => void;
  podeGerirPessoas: boolean;
  vinculo: VinculoParaModulo;
}) {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busca, setBusca] = useState('');
  const [selecionado, setSelecionado] = useState(0);

  // Busca nos lançamentos do espaço ativo — dispara UMA vez ao montar (ao
  // abrir a paleta); a digitação depois disso só filtra em memória, sem nova
  // consulta a cada tecla.
  // Important #6 da revisão final (Fase Empresa 3): a busca só precisa achar
  // algo entre os lançamentos recentes, não o histórico inteiro — `limite`
  // bounda o fetch (opt-in, ver `FiltroTransacoes.limite`).
  const { data: transacoes } = useTransacoes({ limite: 500 });

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  function ir(caminho: string) {
    aoFechar();
    navigate(caminho);
  }

  const acoes: ItemPaleta[] = useMemo(
    () => [
      // Os destinos vêm da MESMA função que a barra lateral usa
      // (`features/empresa/itensDeNavegacao.ts`). Antes de 26/08/2026 esta
      // lista era escrita à mão aqui, e divergiu: ficou sem Contas e sem
      // Análises, e oferecia Hierarquia a quem não pode gerir pessoas.
      ...itensParaNav(podeGerirPessoas, vinculo).map((item) => ({
        chave: `nav-${item.para}`,
        rotulo: `Ir para ${item.rotulo}`,
        Icone: item.Icone,
        emDesenvolvimento: item.emDesenvolvimento,
        executar: () => ir(item.para),
      })),
      {
        chave: 'novo-lancamento',
        rotulo: 'Novo lançamento',
        Icone: Plus,
        // `?novo=1` — contrato de interface com `LancamentosPage`, que foca o
        // primeiro campo da linha rápida ao ler o parâmetro.
        executar: () => ir(`${paths.empresaLancamentos}?novo=1`),
      },
      {
        chave: 'alternar-tema',
        rotulo: 'Alternar tema',
        Icone: MoonStar,
        // Sem coordenada de clique aqui (a ação vem do teclado/da paleta, não
        // de um ponto na tela) — a origem da transição circular é o CENTRO
        // da tela, como o brief pede.
        executar: () => {
          aoFechar();
          alternarTemaCircular(window.innerWidth / 2, window.innerHeight / 2);
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ir`/`aoFechar` fecham sobre `navigate`/`aoFechar` estáveis; `podeGerirPessoas` e `vinculo` são as entradas que mudam a lista.
    [podeGerirPessoas, vinculo],
  );

  const q = busca.trim().toLowerCase();
  const resultados: ItemPaleta[] = useMemo(() => {
    if (q === '' || !transacoes) return [];
    return transacoes
      .filter((t) => t.descricao.toLowerCase().includes(q))
      .slice(0, MAXIMO_RESULTADOS_BUSCA)
      .map((t) => ({
        chave: `transacao-${t.id}`,
        rotulo: t.descricao,
        Icone: Receipt,
        valor: `${t.tipo === 'entrada' ? '+' : '−'} ${formatBRL(t.valor)}`,
        // Selecionar um resultado leva para Lançamentos, onde ele vive — a
        // paleta não abre edição direta (fora do escopo desta task).
        executar: () => ir(paths.empresaLancamentos),
      }));
  }, [q, transacoes]); // eslint-disable-line react-hooks/exhaustive-deps -- `ir` fecha sobre `navigate`/`aoFechar` estáveis.

  // 🔴 OS ATALHOS PASSAM PELO MESMO PORTÃO DA BARRA (onda de conserto, 24/09).
  // Os dois levam a `/empresa/contas`: montados sem olhar o vínculo, quem não
  // tem `ver_contas` digitava "pendências", via a opção, clicava e era jogado de
  // volta ao Painel pela rota — a D1 valendo no banco e violada na interface.
  // `podeVerModulo` é o MESMO espelho que `itensParaNav` usa acima, e o vínculo
  // é o que a casca já leu: as duas superfícies não podem discordar.
  const atalhos: ItemPaleta[] = useMemo(
    () =>
      podeVerModulo(vinculo, 'contas')
        ? ATALHOS_DE_BUSCA.map((a) => ({
            chave: a.chave,
            rotulo: a.rotulo,
            Icone: a.Icone,
            termos: a.termos,
            executar: () => ir(destinoDeTitulo(a.aba)),
          }))
        : [],
    [vinculo], // eslint-disable-line react-hooks/exhaustive-deps -- `ir` fecha sobre `navigate`/`aoFechar` estáveis.
  );

  const itens: ItemPaleta[] = useMemo(() => {
    if (q === '') return [...acoes, ...resultados];
    return [...acoes.filter((a) => casaComBusca(a, q)), ...atalhos.filter((a) => casaComBusca(a, q)), ...resultados];
  }, [acoes, atalhos, resultados, q]);

  const selecionadoClamp = Math.min(selecionado, Math.max(0, itens.length - 1));

  function aoTeclarLista(evento: React.KeyboardEvent<HTMLInputElement>) {
    if (evento.key === 'ArrowDown') {
      evento.preventDefault();
      setSelecionado((atual) => Math.min(atual + 1, Math.max(0, itens.length - 1)));
    } else if (evento.key === 'ArrowUp') {
      evento.preventDefault();
      setSelecionado((atual) => Math.max(atual - 1, 0));
    } else if (evento.key === 'Enter') {
      evento.preventDefault();
      itens[selecionadoClamp]?.executar();
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        value={busca}
        onChange={(evento) => {
          setBusca(evento.target.value);
          setSelecionado(0);
        }}
        onKeyDown={aoTeclarLista}
        placeholder="Digite um comando ou busque um lançamento…"
        aria-label="Digite um comando ou busque um lançamento"
        autoComplete="off"
        role="combobox"
        aria-expanded
        aria-controls="paleta-lista"
        className="w-full border-b border-border-glass bg-transparent px-5 py-4 text-[15px] font-medium text-text-primary outline-none placeholder:text-text-muted"
      />
      <div id="paleta-lista" role="listbox" aria-label="Comandos e lançamentos" className="max-h-80 overflow-y-auto p-2">
        {itens.length === 0 ? (
          <p className="p-4 text-sm text-text-muted">Nada encontrado.</p>
        ) : (
          itens.map((item, indice) => (
            <button
              key={item.chave}
              type="button"
              role="option"
              aria-selected={indice === selecionadoClamp}
              onMouseEnter={() => setSelecionado(indice)}
              onClick={() => item.executar()}
              className={cn(
                'flex w-full items-center gap-3 rounded-glass-sm px-3 py-2.5 text-left text-[13.5px] text-text-primary',
                indice === selecionadoClamp ? 'bg-accent-soft text-accent-strong' : 'hover:bg-surface-hover',
              )}
            >
              <item.Icone size={16} aria-hidden className={indice === selecionadoClamp ? 'text-accent-strong' : 'text-text-secondary'} />
              {item.rotulo}
              {item.emDesenvolvimento && (
                <>
                  <span
                    aria-hidden
                    className="led-wip size-[5px] shrink-0 rounded-full bg-warning"
                    title="Em desenvolvimento"
                  />
                  <span className="sr-only"> (em desenvolvimento)</span>
                </>
              )}
              {item.valor ? (
                <span className="ml-auto font-dado text-[11.5px] text-text-secondary">{item.valor}</span>
              ) : null}
            </button>
          ))
        )}
      </div>
      <div className="flex gap-3.5 border-t border-border-glass px-4 py-2.5 font-dado text-[10px] text-text-muted">
        <span>↑↓ navegar</span>
        <span>⏎ abrir</span>
        <span>esc fechar</span>
      </div>
    </>
  );
}
