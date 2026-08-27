import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Menu, MoonStar, Search, Sun, Sunrise } from 'lucide-react';
import { useMesAtivo } from '../mesAtivoContexto';
import { MenuAvatar } from './MenuAvatar';
import { cn } from '../../../components/ui';

/**
 * A topbar da casca de Empresa — porta de `.topbar` do protótipo v4
 * (`prototipo-funcional/index.html:331-345`): saudação por horário à
 * esquerda, seletor de mês ativo ao centro, busca (quando ligada) e o menu
 * do avatar à direita.
 *
 * `aoBuscar` é opcional e o botão de busca só renderiza quando ele vem — a
 * Task 11 (paleta de comandos) é quem passa a função de verdade. Sem isto,
 * esta task colocaria um botão que não faz nada, e "clique aqui" sem efeito
 * é o defeito reincidente que este projeto já registrou (texto que promete o
 * que não existe).
 */

function saudacaoPorHorario(hora: number): { texto: string; Icone: typeof Sunrise } {
  if (hora < 12) return { texto: 'Bom dia', Icone: Sunrise };
  if (hora < 18) return { texto: 'Boa tarde', Icone: Sun };
  return { texto: 'Boa noite', Icone: MoonStar };
}

export interface TopbarEmpresaProps {
  nomeEmpresa: string;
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
}

export function TopbarEmpresa({ nomeEmpresa, aoBuscar, aoAbrirNavegacao }: TopbarEmpresaProps) {
  const { periodo, ehMesCorrente, anterior, proximo } = useMesAtivo();
  // A saudação muda de "Bom dia" para "Boa tarde"/"Boa noite" sozinha se a
  // pessoa deixar a aba aberta atravessando a virada — mesmo raciocínio do
  // relógio do protótipo (`setInterval` de 1s), só que aqui de minuto em
  // minuto: o rótulo depende só da HORA, não do segundo.
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setAgora(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  const { texto: saudacao, Icone: IconeSaudacao } = saudacaoPorHorario(agora.getHours());

  return (
    <div className="mb-6 flex items-center gap-4">
      {aoAbrirNavegacao && (
        <button
          type="button"
          onClick={aoAbrirNavegacao}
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
        <span
          aria-hidden
          className="flex size-11 shrink-0 items-center justify-center rounded-glass-sm bg-accent-soft text-accent-strong"
        >
          <IconeSaudacao size={21} />
        </span>
        <div>
          <h1 className="m-0 text-lg font-extrabold tracking-tight text-text-primary sm:text-xl">
            {saudacao}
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
          disabled={ehMesCorrente}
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
