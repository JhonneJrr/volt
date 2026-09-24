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
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import { cn } from '../../../components/ui';
import { ACOES_SEM_VER, ESCOPOS, MODULOS, ROTULO_ESCOPO, ROTULO_PERMISSAO, desmarcarModulo, fecharCoerencia } from '../../../lib/permissoes';
import type { Escopo, ModuloId, Permissao } from '../../../lib/permissoes';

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

/**
 * O aviso da linha de Faturamento (decisão do dono, ANEXO 2 de 23/09): faturar
 * uma cobrança de CONTRATO depende de `contrato_cobrancas`, que delega a
 * `contratos` — sem `ver_contratos` a lista de cobranças faturáveis vem
 * vazia. Não é a correção de uma promessa falsa (como `AVISO_ANEXAR_NOTA`): é
 * um pré-requisito entre dois módulos que a matriz, por ser uma linha por
 * módulo, não mostraria sozinha.
 */
const AVISO_FATURAR_CONTRATOS =
  'Para faturar cobranças de contrato, o cargo também precisa de Ver contratos.';

/*
 * 🔴 A LINHA DE SUPORTE NÃO GANHOU AVISO, e a ausência é MEDIDA (onda de
 * conserto, 24/09). A onda pedia um aviso dizendo "quem atende chamado precisa
 * de Ver contratos" — e ele ficaria FALSO no mesmo commit em que nasceria:
 * `contratos_para_escolha` passou a ser liberada por `ver_suporte` /
 * `atender_chamados` e `DialogoAbrirChamado` passou a lê-la, então abrir chamado
 * amarrado ao contrato (e a hora consumindo o pacote) funciona sem
 * `ver_contratos`. O único lugar que lê as três tabelas de fechamento de horas é
 * `SecaoFechamentosDeHoras`, e ela só é renderizada por `FichaDoContrato` — que
 * já está atrás de `ver_contratos`. Aviso que não corresponde a nada na tela é
 * pior que aviso nenhum; o registro honesto está na spec e em PENDENTE-DO-DONO.
 */

function CaixaDeVerbo({
  rotulo,
  marcado,
  desabilitado,
  titulo,
  aoAlternar,
}: {
  rotulo: string;
  marcado: boolean;
  desabilitado?: boolean;
  titulo?: string;
  aoAlternar: (marcado: boolean) => void;
}) {
  return (
    <label
      title={titulo}
      className={cn(
        CLASSE_LINHA,
        'hover:bg-surface-hover',
        desabilitado && 'opacity-50',
        // A COR DO TEXTO MORA NO `<label>`, não no `<span>` de dentro — os
        // medidores de contraste põem `color: transparent` no elemento do
        // seletor e amostram o pixel do centro. Ver o comentário original em
        // `LinhaEscopo`.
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
      <span className="text-[13px]">{rotulo}</span>
    </label>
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
 * "O que ela pode fazer", em MATRIZ POR MÓDULO (spec §6.5 de 22/09).
 *
 * Substitui os dois grupos ("Lançamentos" e "Gestão e equipe") que existiam
 * desde a Fase 6. O catch-all daqueles grupos era uma parede de caixas sem
 * hierarquia; com vinte e sete verbos ele seria ilegível. A matriz devolve a
 * hierarquia real do domínio: **uma linha por módulo**, com o "Ver" que abre a
 * aba de um lado e as ações que ele habilita do outro.
 *
 * ── A regra de coerência mora AQUI, e numa só escrita ───────────────────────
 * Marcar uma ação marca o `ver` do módulo (`fecharCoerencia`); desmarcar o
 * `ver` desmarca as ações (`desmarcarModulo`). Por isso a prop é
 * `aoDefinir(proximo)` e não `aoAlternar(valor, marcado)`: com a antiga, os
 * DOIS chamadores (`EditorDeCargo` e `DialogoCriarCargo`) escreveriam a própria
 * versão da regra — e o banco recusaria com `22023` o lado que ficasse para
 * trás (gatilho `trg_cargos_coerencia_de_modulo`, 0071 BLOCO F).
 *
 * `<table>` de verdade, e não uma grade de `<div>`: o nome acessível de cada
 * caixa vem do PRÓPRIO `<label>` dela (`CaixaDeVerbo`, `rotulo` de
 * `ROTULO_PERMISSAO`), nunca da posição na coluna -- `rowheader` dá ao leitor
 * de tela o módulo de cada linha sem repetir o nome em todo `aria-label`.
 */
export function CampoDePermissoes({
  permissoes,
  permissoesPermitidas,
  aoDefinir,
  className,
}: {
  permissoes: ReadonlySet<Permissao>;
  /** `null` = dono, sem restrição. Para um delegado, os PRÓPRIOS verbos. */
  permissoesPermitidas: Permissao[] | null;
  aoDefinir: (proximo: ReadonlySet<Permissao>) => void;
  className?: string;
}) {
  const [moduloEsvaziado, setModuloEsvaziado] = useState<ModuloId | null>(null);

  function alternarVer(modulo: (typeof MODULOS)[number], marcado: boolean) {
    if (modulo.ver === null) return;
    if (marcado) {
      const proximo = new Set(permissoes);
      proximo.add(modulo.ver);
      setModuloEsvaziado(null);
      aoDefinir(proximo);
      return;
    }
    const tinhaAcao = modulo.acoes.some(
      (a) => permissoes.has(a) && !ACOES_SEM_VER.includes(a),
    );
    setModuloEsvaziado(tinhaAcao ? modulo.id : null);
    aoDefinir(desmarcarModulo(permissoes, modulo.id));
  }

  function alternarAcao(valor: Permissao, marcado: boolean) {
    const proximo = new Set(permissoes);
    if (marcado) proximo.add(valor);
    else proximo.delete(valor);
    setModuloEsvaziado(null);
    aoDefinir(fecharCoerencia(proximo));
  }

  return (
    <fieldset className="flex flex-col">
      <legend className={cn('mb-2', CLASSE_EYEBROW)}>O que ela pode fazer</legend>
      <div className={cn('overflow-x-auto', className)}>
        <table className="w-full border-collapse text-left">
          <thead>
            <tr>
              <th scope="col" className={cn('pb-1 pl-3', CLASSE_EYEBROW)}>Módulo</th>
              <th scope="col" className={cn('pb-1', CLASSE_EYEBROW)}>Ver</th>
              <th scope="col" className={cn('pb-1', CLASSE_EYEBROW)}>Pode</th>
            </tr>
          </thead>
          <tbody>
            {MODULOS.map((modulo) => {
              const marcado = modulo.ver === null || permissoes.has(modulo.ver);
              const foraDoAlcance =
                modulo.ver !== null
                && permissoesPermitidas !== null
                && !permissoesPermitidas.includes(modulo.ver);
              return (
                <tr key={modulo.id} className="align-top">
                  <th
                    scope="row"
                    className="py-1.5 pl-3 pr-2 text-[13px] font-semibold text-text-primary"
                  >
                    {modulo.rotulo}
                  </th>
                  <td className="py-1.5 pr-2">
                    {modulo.ver === null ? (
                      // 🔴 O MÓDULO BASE NÃO TEM CAIXA "Ver", e isso não é
                      // economia de pixel: uma caixa marcada e desabilitada é um
                      // controle que mente — ela parece ter estado, e não tem.
                      // Todo cargo vê Lançamentos, sempre, e o texto diz isso.
                      <span className="px-3 text-[13px] text-text-muted">sempre visível</span>
                    ) : (
                      <CaixaDeVerbo
                        // 🔴 O RÓTULO É O DA §4.1, lido de `ROTULO_PERMISSAO` —
                        // "Ver faturas", "Ver contas, saldos e títulos",
                        // "Gerir pessoas e cargos". NUNCA `Ver ${modulo.rotulo}`:
                        // isso produziria "Ver Faturamento" e "Ver Equipe", que
                        // não existem em lugar nenhum do produto, e a tela
                        // passaria a ter DUAS convenções de rótulo para o mesmo
                        // verbo — a da matriz e a de `ROTULO_PERMISSAO`.
                        rotulo={ROTULO_PERMISSAO[modulo.ver]}
                        marcado={marcado}
                        desabilitado={foraDoAlcance}
                        titulo={
                          foraDoAlcance
                            ? 'Fora do seu alcance: você não tem este verbo.'
                            : undefined
                        }
                        aoAlternar={(v) => alternarVer(modulo, v)}
                      />
                    )}
                  </td>
                  {/* ⚠️ O `<td>` NÃO é `flex flex-col`: trocar o `display` de uma
                      célula a tira do algoritmo de tabela, e as colunas param de
                      alinhar entre as linhas. O empilhamento vai num `<div>`
                      DENTRO dela. */}
                  <td className="py-1.5">
                    <div className="flex flex-col">
                    {modulo.acoes.map((acao) => (
                      <div key={acao} className="flex flex-col">
                        <CaixaDeVerbo
                          rotulo={ROTULO_PERMISSAO[acao]}
                          marcado={permissoes.has(acao)}
                          desabilitado={
                            permissoesPermitidas !== null && !permissoesPermitidas.includes(acao)
                          }
                          titulo={
                            permissoesPermitidas !== null && !permissoesPermitidas.includes(acao)
                              ? 'Fora do seu alcance: você não tem este verbo.'
                              : undefined
                          }
                          aoAlternar={(v) => alternarAcao(acao, v)}
                        />
                        {acao === 'anexar_nota' && (
                          <p className="px-3 pb-1 text-[11px] leading-snug text-text-muted">
                            {AVISO_ANEXAR_NOTA}
                          </p>
                        )}
                        {acao === 'faturar' && (
                          <p className="px-3 pb-1 text-[11px] leading-snug text-text-muted">
                            {AVISO_FATURAR_CONTRATOS}
                          </p>
                        )}
                      </div>
                    ))}
                    {moduloEsvaziado === modulo.id && (
                      <p role="status" className="px-3 pb-1 text-[11px] leading-snug text-text-muted">
                        As ações deste módulo foram desmarcadas junto.
                      </p>
                    )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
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
