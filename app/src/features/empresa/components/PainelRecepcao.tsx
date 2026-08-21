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

/** A frase de rodapé de cada variante — a mesma no painel e na faixa do celular. */
function frasePainel(variante: PainelRecepcaoProps['variante']): string {
  return variante === 'login'
    ? 'Precisa de acesso? Fale com o administrador da sua empresa.'
    : 'Quem cadastra a empresa vira o administrador master — é quem cria as contas dos funcionários.';
}

/**
 * A MARCA NO CELULAR (achado D-I2 da revisão da T9b).
 *
 * O painel abaixo é `hidden … lg:flex`, e ele é o ÚNICO nó que carrega o ⚡, o
 * "VOLT", o "EMPRESA" e a frase de acesso. Abaixo de `lg` a porta de empresa
 * ficava um cartão branco escrito "Entrar" — indistinguível de qualquer login,
 * e **menos** marcada que a porta PESSOAL, que mantém o raio e o nome no mesmo
 * aparelho (`LoginPage.tsx`). É justamente onde o funcionário abre o app.
 *
 * ── A decisão, e por que não é um header novo ───────────────────────────────
 * Esta faixa é o PAINEL COMPRIMIDO, não um componente diferente: mesmo
 * gradiente (só o ângulo muda, porque `165deg` numa caixa baixa e larga
 * bandeia), mesmo raio sangrando pela borda, mesmo `tracking` da marca. Ela
 * tem de ler como o mesmo material visto de outro ângulo — inventar uma
 * segunda identidade para o celular é como um app vira genérico dos dois lados.
 * A única compressão real: "VOLT" e "EMPRESA" dividem uma linha, em vez de
 * empilhados, para a faixa não comer a tela do formulário.
 *
 * O desktop NÃO muda: esta faixa é `lg:hidden`, o painel é `hidden lg:flex`, e
 * os dois são irmãos dentro do cartão (que é `flex-col` no celular e
 * `lg:flex-row`), então cada um aparece exatamente onde deve.
 */
export function FaixaRecepcaoCompacta(props: PainelRecepcaoProps) {
  return (
    <div
      data-recepcao-faixa
      className="relative overflow-hidden bg-[linear-gradient(100deg,#1a1636_0%,#2a2260_55%,#3f33a0_100%)] px-6 py-5 text-white lg:hidden"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-[18px] -right-[10px] leading-none text-[92px] opacity-10 select-none"
      >
        ⚡
      </span>

      <div className="relative flex items-baseline gap-2">
        <span className="text-xl font-extrabold tracking-[0.15em]">VOLT</span>
        <span className="text-[9px] tracking-[0.22em] opacity-60">EMPRESA</span>
      </div>

      {/* `.62` e não o `.42` do painel: em 11px não há isenção de "texto
          grande", e a régua desta casa é o contraste (ver o painel abaixo). */}
      <p className="relative mt-1.5 text-[11px] leading-[1.5] opacity-[.62]">{frasePainel(props.variante)}</p>
    </div>
  );
}

export function PainelRecepcao(props: PainelRecepcaoProps) {
  return (
    // `<div>`, não `<aside>`: dentro de `<main>` o `aside` vira um landmark
    // `complementary` ANÔNIMO na lista de regiões de quem usa leitor de tela,
    // e este painel não é conteúdo complementar — é a marca e, na variante de
    // cadastro, a trilha de passos.
    <div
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

      {/* Contraste (achado D-I3): o mockup manda `.42`, e a `.42` esta linha
          mede 3,28:1 sobre o ponto real do gradiente — reprovado, e em 10px
          não há isenção de "texto grande". A `.62` mede 5,33:1 e continua
          sendo um sussurro. A régua desta casa é o contraste, não o pixel do
          mockup: `index.css` documenta DUAS vezes ter escurecido token pelo
          mesmo motivo. ("EMPRESA" a `.60` dá 6,9:1 e o passo inativo a `.50`
          dá 4,6:1 — só esta linha reprovava.) */}
      <p className="relative text-[10px] leading-[1.55] opacity-[.62]">{frasePainel(props.variante)}</p>
    </div>
  );
}
