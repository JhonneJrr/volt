import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChartColumn, ChevronRight } from 'lucide-react';
import { GlassCard, Icone } from '../../../components/ui';
import { StatTile } from '../../../components/charts';
import { formatBRL } from '../../../lib/format';
import { useTransacoes } from '../../../lib/hooks';
import { resultado } from '../../../lib/agregacao';
import { paths } from '../../../routes/paths';

/** Primeiro e último dia do mês corrente, em `YYYY-MM-DD` local (nunca UTC — a
 * mesma armadilha que `hojeLocalISO`, em `lib/format.ts`, existe para evitar).
 * Mesma lógica de `DrePage.tsx` (Task 5): duplicada aqui, não extraída para
 * `lib/`, porque nenhuma das duas telas exportava o helper — é um cálculo
 * pequeno, local à tela, e a T5 já deixou esse precedente. */
function periodoDoMesCorrente(): { dataInicio: string; dataFim: string; rotulo: string } {
  const hoje = new Date();
  const ano = hoje.getFullYear();
  const mes = hoje.getMonth();
  const pad = (n: number) => String(n).padStart(2, '0');
  const ultimoDia = new Date(ano, mes + 1, 0).getDate();
  const nomeMes = hoje.toLocaleDateString('pt-BR', { month: 'long' });
  return {
    dataInicio: `${ano}-${pad(mes + 1)}-01`,
    dataFim: `${ano}-${pad(mes + 1)}-${pad(ultimoDia)}`,
    rotulo: `${nomeMes.charAt(0).toUpperCase()}${nomeMes.slice(1)} de ${ano}`,
  };
}

/**
 * Um atalho para outra aba. O `<Link>` — não um `<button>` dentro do cartão —
 * é o alvo tocável inteiro: mesmo padrão de `CardInvestimentos.tsx`
 * (Carteira), alcançável por teclado (Tab + Enter), com foco visível, e sem
 * um controle filho menor que o `medirAlvosTocaveis` pudesse medir errado.
 * `cn()` não usa tailwind-merge neste projeto — por isso nenhum tamanho é
 * "consertado" por className aqui: o próprio cartão, com seu padding, já
 * garante a caixa.
 */
function AtalhoAba({
  href,
  titulo,
  descricao,
  icone,
}: {
  href: string;
  titulo: string;
  descricao: string;
  icone: ReactNode;
}) {
  return (
    <Link
      to={href}
      aria-label={`${titulo}: ${descricao}`}
      className="block h-full rounded-glass focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
    >
      <GlassCard interactive className="flex h-full items-center gap-3">
        <span
          aria-hidden
          className="flex size-11 shrink-0 items-center justify-center rounded-glass-sm bg-accent-soft text-accent-strong"
        >
          {icone}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-text-primary">{titulo}</h2>
          <p className="line-clamp-2 text-xs text-text-secondary">{descricao}</p>
        </div>
        <ChevronRight size={20} strokeWidth={2} aria-hidden className="shrink-0 text-text-muted" />
      </GlassCard>
    </Link>
  );
}

/**
 * Painel (microprocesso `12.5`, fluxo de caixa — ver
 * `docs/MAPA-DE-PROCESSOS.md`): a primeira tela que o cliente vê ao entrar no
 * Volt Empresa. Resume o que as outras abas detalham em tabela — resultado do
 * mês, o que está a pagar, o que está a receber — e dá o atalho para cada
 * uma. Os três `StatTile` flutuam juntos (`balanco={0,1,2}`, o mesmo teto de
 * 3 por tela que `GastosPage` já usa): é a chegada nas águas da Maré, o
 * primeiro instante da sessão — sem inventar animação nova, só usando o
 * vocabulário que o design system já tem para exatamente este momento.
 *
 * Cada número vem de uma query PRÓPRIA — saldo do mês por período, a pagar/a
 * receber por pendência (mesmo filtro `{ efetivada: false }` que `TitulosPage`
 * usa) —, então cada `StatTile` é gateado no `isPending`/`isError` da SUA
 * própria query, não de uma query só. Mesma disciplina do `CartaoTotal`
 * (`DrePage.tsx`, achado da revisão da T5): nunca "R$ 0,00" fabricado
 * enquanto o dado ainda está em voo ou falhou — um traço no lugar do número.
 */
export function PainelPage() {
  const { dataInicio, dataFim, rotulo } = useMemo(periodoDoMesCorrente, []);

  const mes = useTransacoes({ dataInicio, dataFim });
  const aPagar = useTransacoes({ tipo: 'saida', efetivada: false });
  const aReceber = useTransacoes({ tipo: 'entrada', efetivada: false });

  const saldo = useMemo(() => resultado(mes.data ?? []).saldo, [mes.data]);
  const totalAPagar = useMemo(() => resultado(aPagar.data ?? []).despesa, [aPagar.data]);
  const totalAReceber = useMemo(() => resultado(aReceber.data ?? []).receita, [aReceber.data]);

  const saldoResolvido = !mes.isPending && !mes.isError;
  const saldoPositivo = saldo >= 0;
  const aPagarResolvido = !aPagar.isPending && !aPagar.isError;
  const aReceberResolvido = !aReceber.isPending && !aReceber.isError;

  const algumErro = mes.isError || aPagar.isError || aReceber.isError;

  return (
    <div data-painel className="flex flex-col gap-6 p-6 lg:p-8">
      <header>
        <h1 className="text-xl font-bold text-text-primary">Painel</h1>
        <p className="text-sm text-text-secondary">Fluxo de caixa de {rotulo}: o que fechou, o que está por vir.</p>
      </header>

      {algumErro ? (
        <p role="alert" className="text-sm text-negative">
          Não consegui carregar tudo agora. Recarregue a página.
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile
          balanco={0}
          label="Saldo do mês"
          valor={saldoResolvido ? formatBRL(saldo) : '—'}
          cor={saldoResolvido ? (saldoPositivo ? 'var(--color-positive)' : 'var(--color-negative)') : undefined}
          delta={
            saldoResolvido
              ? {
                  valor: saldoPositivo ? 'Positivo' : 'Negativo',
                  direcao: saldoPositivo ? 'subiu' : 'desceu',
                  tom: saldoPositivo ? 'positive' : 'negative',
                  descricao: rotulo,
                }
              : undefined
          }
        />
        <StatTile
          balanco={1}
          label="A pagar"
          valor={aPagarResolvido ? formatBRL(totalAPagar) : '—'}
          cor="var(--color-negative)"
          icone={<Icone nome="receipt" size={18} />}
        />
        <StatTile
          balanco={2}
          label="A receber"
          valor={aReceberResolvido ? formatBRL(totalAReceber) : '—'}
          cor="var(--color-positive)"
          icone={<Icone nome="hand-coins" size={18} />}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <AtalhoAba
          href={paths.empresaPagar}
          titulo="A pagar"
          descricao="Contas em aberto, das mais próximas de vencer."
          icone={<Icone nome="receipt" size={22} />}
        />
        <AtalhoAba
          href={paths.empresaReceber}
          titulo="A receber"
          descricao="Entradas previstas que ainda não caíram."
          icone={<Icone nome="hand-coins" size={22} />}
        />
        <AtalhoAba
          href={paths.empresaDre}
          titulo="DRE"
          descricao="Resultado do mês, por categoria."
          icone={<ChartColumn size={22} strokeWidth={2} aria-hidden />}
        />
      </div>
    </div>
  );
}
