import { AlertCircle, BarChart3, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '../../../components/ui';
import { cn } from '../../../components/ui/utils';
import { paths } from '../../../routes/paths';

/**
 * Os quatro estados da DRE (microprocesso `2.3`, Fase B Task 8) — carregando,
 * vazio e erro moram aqui; o quarto ("todos os setores", nada some) não
 * precisa de componente próprio porque já É o comportamento normal da tela
 * (ver o docblock de `MedidoresDaDre`/`BarrasDeCategoria`).
 *
 * Os três daqui são DEDICADOS à DRE, não os genéricos de
 * `EstadosDaTela.tsx` (`EstadoCarregando`/`EstadoErro`/`EstadoVazio`): o
 * canvas aprovado ("Os quatro estados") desenha um esqueleto que reserva a
 * altura de CADA peça da DRE especificamente, e um vazio/erro ilustrados com
 * ícone + CTA — o genérico é um `<p>` cinza sem forma nenhuma, que não
 * cobre isso. Cartões-de-estado com ícone (`EstadoDaSecao` em
 * `AppShellEmpresa.tsx`, `EstadoVazioRecorte.tsx`) já são um padrão
 * estabelecido no app; este arquivo é a MESMA gramática aplicada à DRE.
 */

/**
 * O esqueleto de carregamento — reserva a altura FINAL de cada peça da DRE
 * (a faixa de 4 medidores, a dupla série+anel, a dupla demonstrativo+barras),
 * não um traço genérico de 24px. É o conserto do deslocamento vertical: a
 * página não "pula" quando os dados chegam, porque o espaço já estava lá.
 *
 * `role="status"`/`aria-live="polite"` com texto `sr-only` — o leitor de
 * tela ouve "Carregando a DRE…" uma vez, sem precisar descrever 8 blocos
 * cinza piscando.
 */
export function EsqueletoDaDre() {
  const osso = 'animate-pulse rounded-glass bg-surface-sunken motion-reduce:animate-none';
  // Quatro alturas, cada uma copiada da peça REAL que ela substitui — não
  // valor solto:
  // - 98px = a altura FIXA de cada cartão de `MedidoresDaDre.tsx`
  //   (`Medidor`: `className="flex h-[98px] ..."`, geometria do canvas).
  // - 236px = série (SVG de 176px + rótulos de mês + o `Eyebrow` do card) e
  //   anel (144px de círculo + legenda) dentro do `p-5` do `GlassCard` —
  //   as duas peças da MESMA fileira, medidas com folga generosa para não
  //   estourar por baixo em nenhum dos dois lados.
  // - 280px = Demonstrativo (3 linhas contábeis + cabeçalho) e as barras
  //   (até 6 linhas: 5 categorias + "Outras"), mesma folga.
  return (
    // `aria-label` (não só o `<span class="sr-only">` de conteúdo) porque o
    // nome acessível do papel `status` NÃO vem do conteúdo da subárvore por
    // padrão (`namefrom: author` na ARIA in HTML AAM) — sem o `aria-label`
    // explícito, `getByRole('status', { name: … })` nunca encontra este
    // elemento, mesmo com o texto certo dentro. Achado rodando
    // `dre-estados.spec.ts`: sem o `aria-label`, o teste "carregando"
    // acabava casando por acidente com OUTRO `role="status"` da página
    // (`AguardandoPorta`, `routes/ProtectedRoute.tsx`) — um verde que não
    // provava nada sobre este componente.
    <div className="flex flex-col gap-4" role="status" aria-live="polite" aria-label="Carregando a DRE…">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <span aria-hidden className={cn(osso, 'h-[98px]')} />
        <span aria-hidden className={cn(osso, 'h-[98px]')} />
        <span aria-hidden className={cn(osso, 'h-[98px]')} />
        <span aria-hidden className={cn(osso, 'h-[98px]')} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_400px]">
        <span aria-hidden className={cn(osso, 'h-[236px]')} />
        <span aria-hidden className={cn(osso, 'h-[236px]')} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_400px]">
        <span aria-hidden className={cn(osso, 'h-[280px]')} />
        <span aria-hidden className={cn(osso, 'h-[280px]')} />
      </div>
    </div>
  );
}

/**
 * O vazio: "nenhum lançamento em {rotuloPeriodo}" — nunca uma tabela de
 * zeros, que afirmaria um resultado que ninguém apurou. O CTA leva direto
 * para Lançamentos, o único caminho real de sair deste estado.
 */
export function EstadoVazioDaDre({ rotuloPeriodo }: { rotuloPeriodo: string }) {
  return (
    <div
      data-testid="dre-vazio"
      className="flex flex-col items-center gap-3 rounded-glass-lg border border-border-glass bg-surface px-8 py-14 text-center"
    >
      <span aria-hidden className="flex size-14 items-center justify-center rounded-glass-lg bg-accent-soft text-accent-strong">
        <BarChart3 size={26} strokeWidth={1.8} />
      </span>
      <div className="flex max-w-sm flex-col gap-1.5">
        <p className="text-base font-semibold text-text-primary">Nenhum lançamento em {rotuloPeriodo}</p>
        <p className="text-sm text-text-secondary">
          A DRE nasce dos lançamentos do mês. Registre o primeiro e o demonstrativo se monta sozinho.
        </p>
      </div>
      <Link
        to={paths.empresaLancamentos}
        className={cn(
          'inline-flex h-11 items-center justify-center gap-2 rounded-control px-5 text-sm font-medium',
          'bg-accent-strong text-accent-contrast shadow-accent-glow',
          'transition-[filter] duration-[var(--duration-fast)] ease-glass hover:brightness-110',
          'outline-none focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
        )}
      >
        Ir para Lançamentos
      </Link>
    </div>
  );
}

/**
 * O erro: o botão chama `refetch()` da query (`aoTentarNovamente`), NUNCA
 * `location.reload()` — mandar recarregar a página inteira por causa de uma
 * consulta que falhou é o defeito que esta tarefa conserta.
 */
export function EstadoErroDaDre({ aoTentarNovamente }: { aoTentarNovamente: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-glass-lg border border-border-glass bg-surface px-8 py-14 text-center">
      <span aria-hidden className="flex size-14 items-center justify-center rounded-glass-lg bg-negative-soft text-negative">
        <AlertCircle size={26} strokeWidth={1.8} />
      </span>
      <div className="flex max-w-sm flex-col gap-1.5">
        <p className="text-base font-semibold text-text-primary">Não consegui carregar a DRE</p>
        <p className="text-sm text-text-secondary">
          A consulta ao servidor falhou. Os lançamentos continuam salvos — é só a leitura que não chegou.
        </p>
      </div>
      <Button type="button" variant="secondary" onClick={aoTentarNovamente}>
        <RefreshCw aria-hidden size={13} />
        Tentar de novo
      </Button>
    </div>
  );
}
