import { NavLink, Outlet } from 'react-router-dom';
import {
  ArrowDownCircle, ArrowUpCircle, ArrowLeftRight, BarChart3,
  MessageSquare, PieChart, Users,
} from 'lucide-react';
import { paths } from '../../routes/paths';

/**
 * Casca do Volt Empresa — desktop primeiro (spec D10).
 *
 * Por que não reaproveita o `AppShell` do app pessoal: aquele é a MARÉ, com
 * barra INFERIOR de 5 abas e metáfora de reservatório, desenhada no celular.
 * Aqui é trabalho de mesa — navegação LATERAL (sem o teto de 6 abas que a barra
 * inferior impõe), tabela em vez de cartão, densidade em vez de gesto.
 *
 * Abaixo de 900px a lateral vira faixa horizontal rolável: o celular continua
 * servindo para lançar, que é onde o Volt ganha dos concorrentes.
 */
const ITENS = [
  { para: paths.empresaPainel,      rotulo: 'Painel',      Icone: PieChart },
  { para: paths.empresaPagar,       rotulo: 'A pagar',     Icone: ArrowDownCircle },
  { para: paths.empresaReceber,     rotulo: 'A receber',   Icone: ArrowUpCircle },
  { para: paths.empresaConciliacao, rotulo: 'Conciliação', Icone: ArrowLeftRight },
  { para: paths.empresaDre,         rotulo: 'DRE',         Icone: BarChart3 },
  { para: paths.empresaConsultor,   rotulo: 'Consultor',   Icone: MessageSquare },
  { para: paths.empresaPessoas,     rotulo: 'Hierarquia',  Icone: Users },
] as const;

export function AppShellEmpresa() {
  return (
    <div className="flex min-h-svh flex-col lg:flex-row">
      <nav
        data-nav-empresa
        aria-label="Navegação principal"
        className="flex shrink-0 gap-1 overflow-x-auto bg-[#151230] p-2 text-[#cfd2e6] lg:w-[196px] lg:flex-col lg:overflow-visible lg:p-4"
      >
        <div className="hidden px-2 pb-4 text-[15px] font-extrabold tracking-[0.13em] text-white lg:block">
          VOLT
        </div>
        {ITENS.map(({ para, rotulo, Icone }) => (
          <NavLink
            key={para}
            to={para}
            className={({ isActive }) =>
              [
                'flex min-h-11 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-[13px]',
                'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a79cff]',
                isActive ? 'bg-[#a79cff]/16 font-semibold text-white' : 'hover:bg-white/5',
              ].join(' ')
            }
          >
            <Icone size={16} aria-hidden />
            {rotulo}
          </NavLink>
        ))}
      </nav>
      <main className="min-w-0 flex-1 bg-canvas">
        <Outlet />
      </main>
    </div>
  );
}
