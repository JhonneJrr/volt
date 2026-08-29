/**
 * As PEÇAS de um formulário de cargo — grau, "o que ela vê" e "o que ela pode
 * fazer" — num lugar só.
 *
 * ── Por que elas saíram de `EditorDeCargo` ─────────────────────────────────
 * O redesign B ("criar cargo em UMA etapa", canvas `CriarCargo.dc.html`) põe os
 * MESMOS três blocos num diálogo de CRIAÇÃO. Duas cópias do desenho de escopo e
 * permissão divergem em silêncio — e a divergência aqui não é só estética: é a
 * `desabilitado` de `LinhaEscopo`/`LinhaPermissao` que espelha a outorga das
 * policies (0045 permissões, 0047 escopo). Um lado consertado e o outro não vira
 * uma tela que OFERECE o que o servidor recusa, que foi um Critical da Fase 6.
 *
 * A extração é VERBATIM: nenhuma classe, nenhum `aria-label` e nenhuma régua
 * mudou de valor ao mudar de arquivo. `EditorDeCargo` continua desenhando
 * exatamente o que o canvas `PainelCargo.dc.html` aprovou; ele só deixou de ser
 * o dono exclusivo das peças.
 *
 * ── O que NÃO mora aqui ────────────────────────────────────────────────────
 * Autoridade. Estas peças recebem `desabilitado`/`podeUsar` já resolvidos por
 * quem sabe — `HierarquiaPage` calcula `permissoesPermitidas`/`escoposPermitidos`
 * uma vez, e `podeCriarCargoNoGrau` vive em `autoridadeDeCriacao.ts`. Nenhum
 * predicado de segurança é recopiado aqui dentro.
 */
import type { ReactNode } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import { cn } from '../../../components/ui';
import { ESCOPOS, PERMISSOES, ROTULO_ESCOPO, ROTULO_PERMISSAO } from '../../../lib/permissoes';
import type { Escopo, Permissao } from '../../../lib/permissoes';

/**
 * Divergência 4 do plano (brief da Task 7, seção 5): `anexar_nota` é o único
 * dos 9 verbos SEM ponto de aplicação real — a Edge Function `ler-nota` é
 * chamada por qualquer pessoa logada, sem checar cargo nenhum. Desmarcar este
 * checkbox NÃO impede ninguém de fotografar nota hoje. Isso precisa estar
 * escrito NA TELA, não só no código.
 *
 * ⚠️ É a ÚNICA linha de ajuda que sobrou no meio da matriz. O canvas tirou os
 * textos de apoio de lá de propósito ("sem textos de ajuda espalhados no
 * meio"), e todos os outros saíram — este fica porque não é ajuda: é a
 * correção de uma promessa falsa, e `hierarquia.spec.ts` a cobra.
 */
const AVISO_ANEXAR_NOTA =
  'Ainda sem controle no banco: qualquer pessoa logada consegue anexar nota hoje, mesmo com este item desmarcado.';

/**
 * "O que ela pode fazer", em DOIS GRUPOS (canvas `PainelCargo.dc.html:84,108`
 * e `CriarCargo.dc.html:83`). Nove caixas numa coluna só era uma parede — o
 * dono chamou o painel de "todo mal feito". Os grupos são de LEITURA: a ordem
 * que vai para o banco continua sendo a de `PERMISSOES`, que é a mesma do enum
 * `public.permissao_cargo` e que `permissoes.spec.ts` cobra.
 *
 * A checagem de completude está na própria construção: um verbo novo no enum
 * que ninguém agrupar aparece no grupo "Gestão e equipe" por descarte, nunca
 * some da tela.
 */
const PERMISSOES_DE_LANCAMENTO: readonly Permissao[] = [
  'lancar',
  'anexar_nota',
  'editar_proprio',
  'editar_alheio',
  'apagar_lancamento',
];

const GRUPOS_DE_PERMISSAO: { titulo: string; verbos: Permissao[] }[] = [
  { titulo: 'Lançamentos', verbos: PERMISSOES.filter((p) => PERMISSOES_DE_LANCAMENTO.includes(p)) },
  { titulo: 'Gestão e equipe', verbos: PERMISSOES.filter((p) => !PERMISSOES_DE_LANCAMENTO.includes(p)) },
];

/** A linha de escolha do canvas: 44px de alvo, sem caixa, e a opção ATIVA
 *  destacada pelo fundo de acento — não por uma borda em toda linha, que era
 *  o que fazia a lista parecer uma grade de botões. */
const CLASSE_LINHA = cn(
  'flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[10px] px-3 py-1.5',
  'transition-colors duration-[var(--duration-fast)] ease-glass',
  'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent has-[:focus-visible]:outline-offset-2',
  // ⚠️ `scroll-mb-32` NÃO é enfeite: o rodapé de Salvar/Duplicar/Apagar é
  // `sticky bottom-0` (o canvas pede), e um rodapé fixo COBRE o que estiver na
  // borda de baixo da área de rolagem. Sem margem de rolagem, quem chega numa
  // linha por Tab a vê aparecer ATRÁS do rodapé — e o teste de contraste, que
  // usa `scrollIntoViewIfNeeded` e amostra o pixel do centro, media o rodapé
  // branco em vez da linha (1:1, medido). A margem manda o navegador parar a
  // rolagem 128px antes, que é a altura do rodapé com folga.
  'scroll-mb-32',
);

/** O rótulo de seção do painel — o mesmo eyebrow do canvas (`:63,82`). */
const CLASSE_EYEBROW = 'text-[10.5px] font-bold tracking-[0.12em] text-text-muted uppercase';

function LinhaEscopo({
  valor,
  marcado,
  desabilitado,
  aoEscolher,
}: {
  valor: Escopo;
  marcado: boolean;
  /** Mais largo que o escopo de quem edita — a 0047 recusaria no Salvar.
   *  `disabled` no `<input>` nativo já impede a escolha; a opacidade é só o
   *  sinal visual. */
  desabilitado?: boolean;
  aoEscolher: () => void;
}) {
  return (
    <label
      title={desabilitado ? 'Fora do seu alcance: você mesmo não vê tudo isso.' : undefined}
      className={cn(
        CLASSE_LINHA,
        // Só `opacity-50`: `cn()` deste projeto não faz merge, e uma classe de
        // cursor por fora não venceria o `cursor-pointer` da base.
        desabilitado && 'opacity-50',
        // ⚠️ A COR DO TEXTO MORA NO `<label>`, não no `<span>` de dentro.
        // `corDeFundoDe`/`corDoTextoPintadoDe` (`tests/visual/helpers/
        // contraste.ts`) medem pondo `color: transparent` NO ELEMENTO DO
        // SELETOR e amostrando o pixel do centro — com a cor declarada num
        // filho, o glifo continua pintado e a "cor de fundo" medida vira a
        // cor do próprio texto. Medido: 1,77:1 num par que de fato dá 16:1.
        'text-text-primary',
        marcado ? 'bg-accent-soft' : 'hover:bg-surface-hover',
      )}
    >
      <input type="radio" checked={marcado} disabled={desabilitado} onChange={aoEscolher} className="sr-only" />
      <span
        aria-hidden
        className={cn(
          'size-[18px] shrink-0 rounded-pill bg-surface',
          marcado ? 'border-[5px] border-accent' : 'border-[1.5px] border-border-glass-strong',
        )}
      />
      <span className={cn('text-[13px]', marcado && 'font-semibold')}>{ROTULO_ESCOPO[valor]}</span>
    </label>
  );
}

function LinhaPermissao({
  valor,
  marcado,
  desabilitado,
  aoAlternar,
}: {
  valor: Permissao;
  marcado: boolean;
  /** Verbo que ULTRAPASSA os de quem edita (achado Critical da revisão da
   *  Task 7). `disabled` no `<input>` nativo já impede o toggle. */
  desabilitado?: boolean;
  aoAlternar: (marcado: boolean) => void;
}) {
  return (
    <div className="flex flex-col">
      <label
        title={desabilitado ? 'Fora do seu alcance: você não tem este verbo.' : undefined}
        className={cn(
          CLASSE_LINHA,
          'hover:bg-surface-hover',
          desabilitado && 'opacity-50',
          // A cor no `<label>`, não no `<span>` — ver o comentário em
          // `LinhaEscopo`. O verbo MARCADO fica em `text-primary` e o
          // desmarcado em `text-secondary`, como o canvas desenha.
          marcado ? 'text-text-primary' : 'text-text-secondary',
        )}
      >
        <input
          type="checkbox"
          checked={marcado}
          disabled={desabilitado}
          onChange={(e) => aoAlternar(e.target.checked)}
          className="sr-only"
        />
        <span
          aria-hidden
          className={cn(
            'grid size-[18px] shrink-0 place-items-center rounded-[5px]',
            marcado ? 'bg-accent text-white' : 'border-[1.5px] border-border-glass-strong bg-surface',
          )}
        >
          {marcado && <Check size={11} strokeWidth={2.4} />}
        </span>
        <span className="text-[13px]">{ROTULO_PERMISSAO[valor]}</span>
      </label>
      {valor === 'anexar_nota' && (
        <p className="px-3 pb-1 text-[11px] leading-snug text-text-muted">{AVISO_ANEXAR_NOTA}</p>
      )}
    </div>
  );
}

/**
 * "O que ela vê" inteiro — o `<fieldset>` com as três opções de escopo.
 * Compartilhado para que a `desabilitado` (mirror da 0047) nunca tenha duas
 * escritas.
 */
export function CampoDeEscopo({
  escopo,
  escoposPermitidos,
  aoEscolher,
}: {
  escopo: Escopo;
  /** `null` = dono, sem restrição. Ver `escoposAoAlcance` em `lib/permissoes.ts`. */
  escoposPermitidos: Escopo[] | null;
  aoEscolher: (valor: Escopo) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className={cn('mb-2', CLASSE_EYEBROW)}>O que ela vê</legend>
      {ESCOPOS.map((valor) => (
        <LinhaEscopo
          key={valor}
          valor={valor}
          marcado={escopo === valor}
          // `null` (dono) nunca desabilita nada. Para quem edita por
          // delegação, um escopo mais largo que o dele fica desabilitado —
          // mirror da perna de escopo da 0047.
          desabilitado={escoposPermitidos !== null && !escoposPermitidos.includes(valor)}
          aoEscolher={() => aoEscolher(valor)}
        />
      ))}
    </fieldset>
  );
}

/**
 * "O que ela pode fazer" inteiro — os dois grupos de verbos. Mesma razão de
 * `CampoDeEscopo`: a `desabilitado` é mirror da 0045 e não pode ter duas
 * escritas.
 */
export function CampoDePermissoes({
  permissoes,
  permissoesPermitidas,
  aoAlternar,
  className,
}: {
  permissoes: ReadonlySet<Permissao>;
  /** `null` = dono, sem restrição. Para um delegado, os PRÓPRIOS verbos. */
  permissoesPermitidas: Permissao[] | null;
  aoAlternar: (valor: Permissao, marcado: boolean) => void;
  /** O canvas da CRIAÇÃO põe os dois grupos lado a lado (`:83`); o do painel
   *  os empilha, porque ele tem 384px de largura. A diferença é só esta
   *  classe — o conteúdo é o mesmo. */
  className?: string;
}) {
  return (
    <fieldset className="flex flex-col">
      <legend className={cn('mb-2', CLASSE_EYEBROW)}>O que ela pode fazer</legend>
      <div className={className}>
        {GRUPOS_DE_PERMISSAO.map((grupo) => (
          <div key={grupo.titulo} className="flex flex-col">
            <p className="mt-2 px-3 pb-0.5 text-[11.5px] font-semibold text-text-secondary first:mt-0">
              {grupo.titulo}
            </p>
            {grupo.verbos.map((valor) => (
              <LinhaPermissao
                key={valor}
                valor={valor}
                marcado={permissoes.has(valor)}
                // `null` (dono) nunca desabilita nada. Para quem edita por
                // delegação, um verbo fora dos MEUS próprios verbos fica
                // desabilitado — mirror completo da 0045 (achado Critical).
                desabilitado={permissoesPermitidas !== null && !permissoesPermitidas.includes(valor)}
                aoAlternar={(marcado) => aoAlternar(valor, marcado)}
              />
            ))}
          </div>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * O stepper de GRAU — dois alvos de 44px em volta de um `<input type="number">`
 * de verdade (canvas `PainelCargo.dc.html` e `CriarCargo.dc.html:47-58`).
 *
 * ── `podeUsar` é o que impede uma segunda régua ────────────────────────────
 * O botão "mais forte" e o "mais fraco" NÃO decidem nada por conta própria:
 * eles perguntam ao predicado que o chamador entrega se o valor que o clique
 * PRODUZIRIA é permitido. No painel de edição isso é o `min` da 0045
 * (`nivelMinimo`); no diálogo de criação é `criacao.podeCriarCargoNoGrau`, o
 * MESMO objeto que decide se cada faixa da grade oferece gatilho. Sem esse
 * parâmetro, cada chamador escreveria a sua própria comparação — e é assim que
 * a UI passa a oferecer o que o servidor nega.
 *
 * O campo continua digitável de propósito (quem prefere digitar não faz N
 * cliques para ir do grau 9 ao 2), e por isso o chamador SEMPRE tem de repetir
 * a pergunta ao predicado no envio: `min` é dica visual, nunca defesa.
 */
export function StepperDeGrau({
  id,
  nivel,
  min,
  podeUsar,
  aoMudar,
  ladoDireito,
}: {
  id: string;
  nivel: number;
  /** Espelho VISUAL da 0045 no atributo `min` — `hierarquia.spec.ts` o cobra. */
  min: number;
  /** `true` se o grau `n` pode ser atribuído por quem olha. Padrão: `n >= min`. */
  podeUsar?: (n: number) => boolean;
  aoMudar: (n: number) => void;
  /** O texto de apoio à direita do stepper (difere entre editar e criar). */
  ladoDireito: ReactNode;
}) {
  const permitido = podeUsar ?? ((n: number) => n >= min);
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <div className="inline-flex items-center overflow-hidden rounded-[10px] border border-border-glass-strong">
        <button
          type="button"
          // Sem a palavra "Grau" no nome acessível, de propósito: o campo
          // ao lado É rotulado "Grau", e três alvos contendo a palavra
          // tornariam `getByLabel('Grau')` ambíguo para quem navega por
          // voz (e para os testes). "Cargo mais forte" descreve o efeito
          // real — grau menor é cargo mais forte.
          aria-label="Cargo mais forte"
          disabled={!permitido(nivel - 1)}
          onClick={() => aoMudar(nivel - 1)}
          className={cn(
            'grid size-11 shrink-0 place-items-center text-text-secondary transition-colors',
            'duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
            'disabled:pointer-events-none disabled:opacity-40',
            'focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2',
          )}
        >
          <Minus size={12} strokeWidth={2.2} aria-hidden />
        </button>
        {/* Continua um `<input type="number">` de verdade, e não um
            `<div>` com o número: o `min` é o espelho VISUAL da 0045
            (`hierarquia.spec.ts` cobra o atributo), teclado e leitor de
            tela ganham o controle nativo, e quem prefere digitar não
            precisa de N cliques para ir do grau 9 ao 2. */}
        <input
          id={id}
          type="number"
          min={min}
          value={String(nivel)}
          onChange={(e) => aoMudar(Number(e.target.value))}
          className={cn(
            'h-11 w-[52px] border-x border-border-glass bg-transparent text-center',
            'font-numero text-[19px] font-bold text-text-primary outline-none',
            'focus:bg-accent-soft [appearance:textfield]',
            '[&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none',
          )}
        />
        <button
          type="button"
          aria-label="Cargo mais fraco"
          disabled={!permitido(nivel + 1)}
          onClick={() => aoMudar(nivel + 1)}
          className={cn(
            'grid size-11 shrink-0 place-items-center text-text-secondary transition-colors',
            'duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
            'disabled:pointer-events-none disabled:opacity-40',
            'focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2',
          )}
        >
          <Plus size={12} strokeWidth={2.2} aria-hidden />
        </button>
      </div>
      {ladoDireito}
    </div>
  );
}
