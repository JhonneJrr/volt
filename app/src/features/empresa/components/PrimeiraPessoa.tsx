import { useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/ui';

const FOCAVEIS = 'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])';

export interface PrimeiraPessoaProps {
  aberta: boolean;
  /** O apelido da empresa, como a pessoa o digitou. */
  nomeEmpresa: string;
  /** Nome de quem acabou de virar administrador — só a inicial é usada. */
  nomePessoa: string | null;
  aoAbrirCadastro: () => void;
  aoFechar: () => void;
}

/**
 * A camada de primeiro acesso do administrador master — "A primeira pessoa".
 *
 * Direção escolhida por um painel de três propostas independentes julgadas em
 * três lentes (identidade, honestidade, construtibilidade) em 2026-08-21;
 * **as três escolheram esta**, e o dono aprovou. O argumento que decidiu:
 * as outras duas IMITAVAM o painel índigo (copiavam gradiente, raio e
 * tracking) — esta CONTINUA ele. Ela preserva a composição que é o gesto de
 * verdade (painel escuro **ao lado** de um lado claro, num cartão de 860px) e
 * reusa a gramática própria do painel — círculo cheio, círculo contornado,
 * filete entre os dois, que hoje desenha a trilha "passo 1 → passo 2" — para
 * dizer outra coisa: **você → ninguém ainda**.
 *
 * ── Por que o título é um fato, e não uma saudação ──────────────────────────
 * "Sua empresa tem uma pessoa: você." O app **não sabe** se é a primeira vez
 * desta pessoa — sabe quantos membros a empresa tem. Afirmar o que se sabe é a
 * mesma disciplina que `PessoasPage` já pratica.
 *
 * ── Por que NÃO reusa `features/gastos/components/Dialog.tsx` ───────────────
 * A mecânica dele é a certa e está espelhada aqui de propósito (trap de foco,
 * Escape, trava de rolagem, devolução do foco). O que não serve é a moldura:
 * ele tem cabeçalho fixo com título e um ✕ de **36px** — abaixo do piso de
 * 44px desta fase — e `sm:max-w-md`, metade da largura do cartão da Recepção.
 * Reusá-lo obrigaria a desmontar as três coisas, e o `cn()` sem tailwind-merge
 * faria isso falhar em silêncio. Extrair a mecânica dele para um componente
 * comum é o conserto certo, e é refatoração no app PESSOAL (9 usuários reais):
 * fica registrada, não improvisada aqui.
 *
 * ── O véu NÃO fecha ao clique, e isso é deliberado ──────────────────────────
 * Esta camada aparece **uma vez na vida** da conta. Fechar por clique fora é o
 * gesto mais fácil de fazer sem querer, e aqui ele custaria a única explicação
 * que a pessoa vai receber sobre como funciona a criação de acesso. Sai por
 * Escape e pelos dois botões — os dois caminhos que exigem intenção.
 */
export function PrimeiraPessoa({
  aberta,
  nomeEmpresa,
  nomePessoa,
  aoAbrirCadastro,
  aoFechar,
}: PrimeiraPessoaProps) {
  const painelRef = useRef<HTMLDivElement>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const [montada, setMontada] = useState(false);

  // `aoFechar` muda de identidade a cada render do pai; num ref, o efeito
  // depende só de `aberta` — mesma razão documentada no `Dialog` do app
  // pessoal, onde a versão sem ref roubava o foco a cada tecla.
  const aoFecharRef = useRef(aoFechar);
  aoFecharRef.current = aoFechar;

  useEffect(() => {
    if (!aberta) return;

    const anteriormenteFocado = document.activeElement as HTMLElement | null;
    const body = document.body;
    const overflowAnterior = body.style.overflow;
    body.style.overflow = 'hidden';

    // O foco abre no TÍTULO, não no primeiro botão: o título é a frase que dá
    // sentido à camada, e mandar o leitor de tela direto para "Agora não"
    // ofereceria a saída antes de dizer do que se trata.
    tituloRef.current?.focus();

    // Só depois de montada a transição roda — senão o estado final já é o
    // inicial e não há gesto nenhum.
    const quadro = requestAnimationFrame(() => setMontada(true));

    function aoTeclar(evento: KeyboardEvent) {
      if (evento.key === 'Escape') {
        evento.preventDefault();
        aoFecharRef.current();
        return;
      }
      if (evento.key !== 'Tab') return;

      const painel = painelRef.current;
      if (painel === null) return;
      const focaveis = Array.from(painel.querySelectorAll<HTMLElement>(FOCAVEIS)).filter(
        (el) => el.offsetParent !== null,
      );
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
      cancelAnimationFrame(quadro);
      document.removeEventListener('keydown', aoTeclar);
      body.style.overflow = overflowAnterior;
      anteriormenteFocado?.focus?.();
    };
  }, [aberta]);

  if (!aberta) return null;

  const inicial = (nomePessoa ?? '').trim().charAt(0).toUpperCase();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="presentation">
      <div aria-hidden="true" className="absolute inset-0 bg-[rgb(8_10_20/0.45)] backdrop-blur-sm" />

      <div
        ref={painelRef}
        data-primeira-pessoa
        role="dialog"
        aria-modal="true"
        aria-labelledby="primeira-pessoa-titulo"
        className="relative z-10 flex max-h-[92svh] w-full max-w-[860px] flex-col overflow-y-auto rounded-[10px] border border-border-glass bg-surface-strong shadow-glass-lg lg:flex-row"
      >
        <TrilhaDePessoas inicial={inicial} montada={montada} />

        <div className="flex flex-1 flex-col gap-4 p-7 sm:p-9">
          {/* Sem nome não há sobrancelha — e não há texto substituto. Inventar
              "Sua empresa" aqui seria afirmar o que não se sabe. */}
          {nomeEmpresa.trim() !== '' && (
            <p className="text-[11px] font-semibold tracking-[0.14em] text-accent-strong uppercase">
              {nomeEmpresa}
            </p>
          )}

          <h2
            ref={tituloRef}
            id="primeira-pessoa-titulo"
            tabIndex={-1}
            className="text-[22px] leading-tight font-bold tracking-[-0.01em] text-text-primary outline-none"
          >
            Sua empresa tem uma pessoa: você.
          </h2>

          <p className="text-sm leading-relaxed text-text-secondary">
            Você é o administrador master. Toda conta de acesso desta empresa nasce aqui, criada
            por você — ninguém se cadastra sozinho.
          </p>

          {/* O que mais confunde quem nunca usou, dito ANTES do clique. */}
          <p className="rounded-control border border-border-glass bg-surface px-4 py-3 text-sm leading-relaxed text-text-secondary">
            Nenhum e-mail é enviado. Você preenche o nome, o e-mail, o CPF e a data de nascimento
            da pessoa, e o Volt devolve uma <strong className="font-semibold text-text-primary">senha
            provisória na tela</strong> — você entrega, e no primeiro acesso ela é obrigada a trocar.
          </p>

          <div className="mt-auto flex flex-col gap-2 pt-2 sm:flex-row">
            {/* `fullWidth`/`flex-1` no container, nunca classe de layout no
                `<Button>`: `cn()` não usa tailwind-merge e a base venceria. */}
            <Button type="button" size="lg" variant="ghost" onClick={aoFechar}>
              Agora não
            </Button>
            <div className="flex-1">
              <Button type="button" size="lg" fullWidth onClick={aoAbrirCadastro}>
                Abrir o cadastro de funcionário
              </Button>
            </div>
          </div>

          {/* "Agora não" só é honesto com esta linha: a camada não volta, então
              ela precisa dizer para onde a ação foi. */}
          <p className="text-xs text-text-muted">O botão fica sempre em Hierarquia.</p>
        </div>
      </div>
    </div>
  );
}

/**
 * O lado índigo: dois assentos e o filete entre eles.
 *
 * É a mesma gramática do `Passo` de `PainelRecepcao` (círculo cheio, círculo
 * contornado, filete de 1px), virada na horizontal e dizendo outra coisa.
 * Sem o lockup "VOLT EMPRESA" de propósito: a navegação da casca escreve VOLT
 * a poucos centímetros daqui, e repetir a marca por cima dela é ruído.
 */
function TrilhaDePessoas({ inicial, montada }: { inicial: string; montada: boolean }) {
  return (
    <div
      data-primeira-pessoa-trilha
      className="relative flex shrink-0 flex-col justify-between gap-8 overflow-hidden bg-[linear-gradient(165deg,#1a1636_0%,#2a2260_55%,#3f33a0_100%)] px-[22px] py-[26px] text-white lg:w-[38%]"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-[30px] -bottom-[22px] leading-none text-[128px] opacity-10 select-none"
      >
        ⚡
      </span>

      {/* `aria-hidden`: a mesma informação já está no título e no rótulo dos
          assentos abaixo — anunciar o desenho seria repetir. */}
      <div className="relative flex items-center" aria-hidden="true">
        <span className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-white text-[13px] font-bold text-[#2a2260]">
          {inicial === '' ? '·' : inicial}
        </span>
        <span
          className={`h-px flex-1 origin-left bg-white/[.28] transition-transform duration-[240ms] ease-glass motion-reduce:transition-none ${
            montada ? 'scale-x-100' : 'scale-x-0'
          }`}
        />
        <span
          className={`flex size-[34px] shrink-0 items-center justify-center rounded-full border border-dashed border-white/55 text-[13px] transition-opacity duration-[240ms] ease-glass motion-reduce:transition-none ${
            montada ? 'opacity-100' : 'opacity-0'
          }`}
        >
          ·
        </span>
      </div>

      <div className="relative flex items-start justify-between gap-3 text-[10.5px] font-semibold">
        <span>Você</span>
        <span className="opacity-[.62]">Ninguém ainda</span>
      </div>

      <p className="relative text-[10px] leading-[1.55] opacity-[.62]">
        A empresa começa com uma pessoa. A segunda é escolha sua.
      </p>
    </div>
  );
}
