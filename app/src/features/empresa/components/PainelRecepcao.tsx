/**
 * O painel índigo da Recepção (T9b, direção "Recepção" / spec D12) — o
 * elemento memorável que as duas telas (`LoginEmpresaPage`,
 * `CadastroEmpresaPage`) reúsam. Medidas literais do mockup
 * `docs/superpowers/mockups/2026-08-15-empresa/recepcao-clara-desktop.html`.
 *
 * ── Por que hex cru aqui, e não os tokens de `--accent`/`--positive` ────────
 * Este gradiente (`#1a1636 → #2a2260 → #3f33a0`) não é o violeta de acento do
 * app claro — é uma superfície de marca PRÓPRIA, fixa, que não reage ao tema
 * claro/escuro do visitante. Mesmo precedente já em produção:
 * `AppShellEmpresa.tsx` pinta a navegação lateral com `bg-[#151230]` e
 * `text-[#a79cff]` sempre, independente de tema — a "casa" da empresa tem sua
 * própria paleta. Os tokens dinâmicos (`--accent`, `--positive`) continuam
 * sendo usados no lado do FORMULÁRIO (botão, chip), que é onde o tema do
 * visitante deve valer.
 *
 * ── Por que não é `useMar`/`Reservatorio` ────────────────────────────────────
 * A metáfora da MARÉ não sobrevive inteira no desktop (spec D12): forçar água
 * numa tela de login seria enfeite sem sentido. O painel é o "gesto forte" —
 * cor, não metáfora.
 */
export type PainelRecepcaoProps =
  | { variante: 'login' }
  | { variante: 'cadastro'; passoAtivo: 1 | 2 };

function Passo({ numero, rotulo, ativo }: { numero: 1 | 2; rotulo: string; ativo: boolean }) {
  return (
    <div
      className={`flex items-center gap-[7px] text-[10.5px] font-semibold ${ativo ? '' : 'opacity-50'}`}
      aria-current={ativo ? 'step' : undefined}
    >
      <span
        className={
          ativo
            ? 'flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full bg-white text-[10px] text-[#2a2260]'
            : 'flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full border border-white/55 text-[10px]'
        }
      >
        {numero}
      </span>
      {rotulo}
    </div>
  );
}

export function PainelRecepcao(props: PainelRecepcaoProps) {
  return (
    <aside
      data-recepcao-painel
      className="relative hidden shrink-0 flex-col justify-between overflow-hidden bg-[linear-gradient(165deg,#1a1636_0%,#2a2260_55%,#3f33a0_100%)] px-[22px] py-[26px] text-white lg:flex lg:w-[38%]"
    >
      {/* Decoração: o raio sangra pela borda de propósito (mockup l.8). Não
          faz parte da mensagem — é `aria-hidden` e não come clique nenhum. */}
      <span
        data-recepcao-marca
        aria-hidden="true"
        className="pointer-events-none absolute -right-[38px] -bottom-[26px] leading-none text-[158px] opacity-10 select-none"
      >
        ⚡
      </span>

      <div className="relative">
        <div className="text-2xl font-extrabold tracking-[0.15em]">VOLT</div>
        <div className="mt-1 text-[10px] tracking-[0.22em] opacity-60">EMPRESA</div>
      </div>

      {props.variante === 'login' ? (
        <p className="relative text-[15px] leading-relaxed font-light">
          O caixa da empresa,
          <br />
          com <strong className="font-semibold">nome e dono</strong>
          <br />
          em cada lançamento.
        </p>
      ) : (
        <div className="relative flex flex-col gap-3.5">
          <Passo numero={1} rotulo="A empresa" ativo={props.passoAtivo === 1} />
          <div aria-hidden="true" className="ml-[9px] h-3.5 w-px bg-white/[.28]" />
          <Passo numero={2} rotulo="Você, o administrador" ativo={props.passoAtivo === 2} />
        </div>
      )}

      <p className="relative text-[10px] leading-[1.55] opacity-[.42]">
        {props.variante === 'login'
          ? 'Precisa de acesso? Fale com o administrador da sua empresa.'
          : 'Quem cadastra a empresa vira o administrador master — é quem cria as contas dos funcionários.'}
      </p>
    </aside>
  );
}
