/** @jsxImportSource react */
// Ver o comentário em `movimento.tsx` (D-P6): sem esta anotação, o `.tsx`
// renderiza com o JSX-runtime FALSO do próprio Playwright.
import { useEffect, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { m } from 'motion/react';
import { DURACAO, MOLA_FIRME } from '../../lib/movimento';
import type { ResumoDeBloco } from './recolhivelEstado';
import { faseDoRecolher, painelEscondido, partesDoResumo, recolhidoEfetivo } from './recolhivelEstado';
import type { FaseDoRecolher } from './recolhivelEstado';
import { useBlocoRecolhido } from './useBlocosRecolhidos';
import { useMenosMovimento } from './useMenosMovimento';
import { cn } from './utils';

export interface RecolhivelProps {
  /** A tela — a primeira metade da chave de memória. Ex.: 'contas'. */
  tela: string;
  /** O bloco — a segunda metade. Ex.: 'posicao'. É também o sufixo do `id` da
   *  região (`regiao-contas-posicao`), então tem de ser único na tela. */
  bloco: string;
  /** O `id` do <h2> que JÁ nomeia a seção (`t-posicao`, `t-titulos`, …). O
   *  botão o usa em `aria-labelledby` para se anunciar com o nome do bloco. */
  idDoCabecalho: string;
  /** O cabeçalho pronto — normalmente um <CabecalhoDeBloco>. Fica SEMPRE
   *  visível, recolhido ou não. */
  cabecalho: ReactNode | ((c: CabecalhoDoRecolhivel) => ReactNode);
  /** O resumo de uma linha, mostrado SÓ quando recolhido. */
  resumo: ResumoDeBloco;
  /** O corpo do bloco. Continua montado quando recolhido. */
  children: ReactNode;
  /** MODO CONTROLADO (Painel, §5.6): com esta prop o `localStorage` nem é lido. */
  recolhido?: boolean;
  /** Obrigatória junto de `recolhido`: quem guarda o estado (o banco, no Painel). */
  aoAlternar?: () => void;
  /** A variante ANIMADA: o corpo esmaece e só depois some; exige `ProvedorDeMovimento` acima. */
  animado?: boolean;
  /** O número-chave que viaja entre o corpo e o resumo (`layoutId`). */
  chaveDoResumo?: { texto: string; layoutId: string } | null;
  /**
   * A classe do painel do corpo, no lugar de `flex flex-col gap-3` (o cabeçalho do
   * Painel B2 é dono do próprio espaçamento: `.b-corpo`, `margin-top:14px`).
   */
  classeDoCorpo?: string;
}

/**
 * Cabeçalho por função (o do Painel B2): quem chama desenha o cabeçalho INTEIRO --
 * o botão de disclosure vai no lugar que ele escolher (`propsDoBotao`, com os
 * MESMOS atributos do botão padrão) e o resumo (`null` aberto; a linha do resumo
 * recolhido, com a chave que viaja) entra onde ele quiser.
 */
export interface CabecalhoDoRecolhivel {
  propsDoBotao: {
    type: 'button';
    'data-recolher': string;
    'aria-expanded': boolean;
    'aria-controls': string;
    'aria-labelledby': string;
    onClick: () => void;
  };
  resumo: ReactNode;
  recolhido: boolean;
}

/**
 * Recolher e expandir um bloco (spec 2026-09-21 §6; evoluído em
 * 2026-09-26-painel-novo §5.6). Padrão Disclosure: um botão nativo com
 * `aria-expanded` / `aria-controls`, e um painel.
 *
 * ── Por que devolve um FRAGMENTO ────────────────────────────────────────────
 * A `<section data-bloco="…" className="flex flex-col gap-3">` de cada bloco
 * continua sendo o PAI DIRETO, com o mesmo `gap`, e nenhum teste de largura ou
 * de posição vê uma caixa nova. `[data-bloco="posicao"] h2` continua casando.
 *
 * ── Por que `[&[hidden]]:hidden` ────────────────────────────────────────────
 * O atributo `hidden` vale, no navegador, por `[hidden] { display: none }`, uma
 * regra de agente de usuário com especificidade de ELEMENTO: qualquer classe de
 * `display` no mesmo elemento (`flex`, `block`, `grid`) GANHA dela. E `cn()`
 * não usa tailwind-merge, então a classe da base vence a que se passa — a
 * família do `hidden sm:inline-flex` da Fase 22.
 * ⚠️ MEDIDO (Tailwind 4.3.2): o preflight que o app carrega JÁ reescreve a
 * regra como `[hidden]:where(:not([hidden='until-found'])) { display: none
 * !important }`, e por isso, HOJE, o painel some mesmo sem a variante (a sonda
 * que a remove segue verde). A variante de atributo fica como cinto e
 * suspensório: ela é o que sustenta o comportamento se o preflight mudar ou se
 * este componente for usado fora dele. A asserção do teste mede o `display`
 * COMPUTADO, nunca a presença do atributo — é o que fica vermelho quando o
 * painel deixa de esconder.
 *
 * ── Por que o corpo NÃO desmonta ────────────────────────────────────────────
 * As consultas do React Query seguem vivas (é de onde o resumo tira o número),
 * o filtro digitado no extrato continua lá e a sub-aba `?aba=` não se perde.
 * E `display: none` tira o conteúdo da ordem do Tab e da árvore de
 * acessibilidade — ao contrário de altura zero com `overflow: hidden`, onde o
 * foco entra num conteúdo que ninguém vê.
 *
 * ── Por que NÃO é `<details>` ───────────────────────────────────────────────
 * `<summary>` não aceita botão dentro, e três dos sete cabeçalhos carregam
 * `acoes` (`Transferir entre contas`, `Nova conta`). Também não é
 * `<div role="button">`: o botão nativo dá Enter e Espaço de graça.
 *
 * O painel NÃO leva `role="region"` nem `aria-labelledby`: a `<section
 * aria-labelledby="t-…">` que já existe é a região rotulada, e duplicar faria
 * o leitor de tela anunciar o mesmo nome aninhado (spec §6.2).
 *
 * ── Modo controlado e variante animada (Painel novo, §5.6, D6) ──────────────
 * Sem `recolhido`/`aoAlternar`, o comportamento é EXATAMENTE o de sempre: o
 * hook do `localStorage` é assinado sempre (hook não se chama por condição),
 * e `recolhidoEfetivo` simplesmente devolve o valor dele. Com as props, o
 * armazenamento nem é lido — é assim que Contas (não controlado) e o Painel
 * (controlado) compartilham o mesmo componente sem um pisar no outro (R6).
 * `animado` troca a região estática por `CorpoAnimado`, que esmaece por
 * `opacity` e só DEPOIS da transição vai para `hidden` — a mesma trava, só que
 * adiada até `onAnimationComplete`.
 *
 * ── Decisão visual (skill `impeccable`, modo Operate) ───────────────────────
 * Familiaridade vence invenção num painel de trabalho: a seta é a de
 * disclosure de sempre — `ChevronRight`, que gira 90° quando aberto —, em
 * botão ghost de 44px (só `hover:bg-surface-hover`, sem borda: a borda é do
 * índice de blocos, e dois vocabulários de botão na mesma tela seriam ruído).
 * O único movimento é essa rotação, com o vocabulário do `IndiceDeBlocos`.
 * O resumo é dado, não título: `font-dado`, 12px, caixa normal, sem tracking
 * — a caixa alta espaçada da legenda é ilegível para uma frase com valores.
 */
export function Recolhivel({
  tela, bloco, idDoCabecalho, cabecalho, resumo, children,
  recolhido: controlado, aoAlternar, animado = false, chaveDoResumo = null, classeDoCorpo,
}: RecolhivelProps): ReactElement {
  //  O store de sempre é assinado SEMPRE (hook não se chama por condição); com
  //  o modo controlado, o valor dele simplesmente não é usado.
  const doArmazenamento = useBlocoRecolhido(tela, bloco);
  const recolhido = recolhidoEfetivo(controlado, () => doArmazenamento.recolhido);
  const alternar = aoAlternar ?? doArmazenamento.alternar;
  const idDaRegiao = `regiao-${tela}-${bloco}`;
  const corpo = classeDoCorpo ?? 'flex flex-col gap-3';

  if (typeof cabecalho === 'function') {
    return (
      <>
        {cabecalho({
          propsDoBotao: {
            type: 'button',
            'data-recolher': bloco,
            'aria-expanded': !recolhido,
            'aria-controls': idDaRegiao,
            'aria-labelledby': idDoCabecalho,
            onClick: alternar,
          },
          resumo: recolhido ? <LinhaDeResumo bloco={bloco} resumo={resumo} chave={animado ? chaveDoResumo : null} classe="b-res" /> : null,
          recolhido,
        })}
        {animado ? (
          <CorpoAnimado idDaRegiao={idDaRegiao} recolhido={recolhido} classe={corpo}>
            {children}
          </CorpoAnimado>
        ) : (
          <div id={idDaRegiao} hidden={recolhido} className={cn(corpo, '[&[hidden]]:hidden')}>
            {children}
          </div>
        )}
      </>
    );
  }

  return (
    <>
      {/* `-ml-3` põe o TRAÇO da seta no alinhamento da tela; o alvo de 44px
          avança sobre a margem da página, que é folga. */}
      <div className="flex items-start gap-1">
        <button
          type="button"
          data-recolher={bloco}
          aria-expanded={!recolhido}
          aria-controls={idDaRegiao}
          aria-labelledby={idDoCabecalho}
          onClick={alternar}
          className={cn(
            '-ml-3 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-glass-sm',
            'text-text-secondary transition-colors duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none',
            'hover:bg-surface-hover hover:text-text-primary',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          )}
        >
          <ChevronRight
            size={18}
            aria-hidden
            className={cn(
              'transition-transform duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none',
              !recolhido && 'rotate-90',
            )}
          />
        </button>
        <div className="min-w-0 flex-1">
          {cabecalho}
          {recolhido ? <LinhaDeResumo bloco={bloco} resumo={resumo} chave={animado ? chaveDoResumo : null} /> : null}
        </div>
      </div>
      {animado ? (
        <CorpoAnimado idDaRegiao={idDaRegiao} recolhido={recolhido} classe={corpo}>
          {children}
        </CorpoAnimado>
      ) : (
        <div id={idDaRegiao} hidden={recolhido} className={cn(corpo, '[&[hidden]]:hidden')}>
          {children}
        </div>
      )}
    </>
  );
}

/** A variante animada: esmaece (`opacity`) e SÓ DEPOIS vai para `display: none`. */
function CorpoAnimado({ idDaRegiao, recolhido, classe, children }: { idDaRegiao: string; recolhido: boolean; classe: string; children: ReactNode }) {
  const menos = useMenosMovimento();
  const [fase, setFase] = useState<FaseDoRecolher>(recolhido ? 'fechado' : 'aberto');
  useEffect(() => {
    setFase((f) => faseDoRecolher(f, recolhido ? 'recolher' : 'expandir'));
  }, [recolhido]);
  return (
    <m.div
      id={idDaRegiao}
      hidden={painelEscondido(fase)}
      className={cn(classe, '[&[hidden]]:hidden')}
      initial={false}
      animate={{ opacity: fase === 'fechando' || fase === 'fechado' ? 0 : 1 }}
      transition={{ duration: (menos ? DURACAO.rapida : DURACAO.base) / 1000 }}
      onAnimationComplete={() => setFase((f) => faseDoRecolher(f, 'terminou'))}
    >
      {children}
    </m.div>
  );
}

/** As duas frases fixas moram AQUI, e não nas sete funções de resumo: são a
 *  mesma promessa em sete lugares.
 *
 *  🔴 O papel ARIA acompanha o estado. Recolhido, o corpo do bloco fica em
 *  `display: none` e o `role="alert"` dele sai da árvore de acessibilidade:
 *  sem papel aqui, um erro ficaria MUDO para o leitor de tela justamente
 *  quando o bloco está fechado. Erro é `alert`; "apurando…" é `status`
 *  (educado, sem interromper); o resumo pronto é dado, sem papel.
 *
 *  ── A chave que viaja (§5.6, §9.6) ──────────────────────────────────────
 *  `chave` só chega diferente de `null` na variante animada (o Painel — ver
 *  `animado ? chaveDoResumo : null` acima). A tela de Contas nunca desenha
 *  `m.strong`: nenhum `m.*` roda fora do `ProvedorDeMovimento`. */
function LinhaDeResumo({
  bloco,
  resumo,
  chave,
  classe,
}: {
  bloco: string;
  resumo: ResumoDeBloco;
  chave: { texto: string; layoutId: string } | null;
  /** `b-res`: o resumo do cabeçalho B2 (mono 11,5, na célula do subtítulo). */
  classe?: string;
}) {
  const texto =
    resumo.estado === 'pronto' ? resumo.texto : resumo.estado === 'erro' ? 'não consegui apurar agora' : 'apurando…';
  const partes = resumo.estado === 'pronto' ? partesDoResumo(texto, chave?.texto ?? null) : null;
  const conteudo =
    partes !== null && chave !== null ? (
      <>
        {partes.antes}
        <m.strong layoutId={chave.layoutId} transition={MOLA_FIRME} className="font-semibold text-text-primary">
          {partes.chave}
        </m.strong>
        {partes.depois}
      </>
    ) : (
      texto
    );
  return (
    <p
      data-resumo={bloco}
      role={resumo.estado === 'erro' ? 'alert' : resumo.estado === 'carregando' ? 'status' : undefined}
      className={
        classe ??
        cn(
          'num font-dado mt-2 text-xs leading-snug',
          resumo.estado === 'erro' ? 'text-negative' : resumo.estado === 'carregando' ? 'text-text-muted' : 'text-text-secondary',
        )
      }
    >
      {classe !== undefined ? <span className="desl">{conteudo}</span> : conteudo}
    </p>
  );
}
