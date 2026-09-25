/**
 * As PEÇAS de um formulário de cargo — o grau (`StepperDeGrau`) e a matriz
 * (`MatrizDoCargo`, proposta B de 24/09) — num lugar só.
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
 * ── A MATRIZ B (spec 2026-09-24-tela-de-cargo-folha §5.4) ──────────────────
 * A `<table>` saiu. Cada módulo é UMA linha (`role="group"`, nome = o módulo)
 * que começa só com o "Ver"; ligar o "Ver" faz as ações nascerem na própria
 * linha, desligar recolhe. O escopo ("O que ela vê") mora DENTRO da linha de
 * Lançamentos, que é o chão. As larguras vêm do CONTÊINER (`@container`), não
 * da janela: a mesma matriz vive na folha (1120px), na visão Abas e no
 * diálogo de criar cargo (512px).
 *
 * ── O que NÃO mora aqui ────────────────────────────────────────────────────
 * Autoridade. Estas peças recebem `desabilitado`/`podeUsar` já resolvidos por
 * quem sabe — `HierarquiaPage` calcula `permissoesPermitidas`/`escoposPermitidos`
 * uma vez, e `podeCriarCargoNoGrau` vive em `autoridadeDeCriacao.ts`. Nenhum
 * predicado de segurança é recopiado aqui dentro.
 */
import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import { cn } from '../../../components/ui';
import {
  ACOES_SEM_VER,
  ESCOPOS,
  MODULOS,
  ROTULO_ESCOPO,
  ROTULO_PERMISSAO,
  copiarPermissoesDe,
  desligarTodosOsVer,
  desmarcarModulo,
  estadoDaCaixaMae,
  fecharCoerencia,
  ligarTodosOsVer,
} from '../../../lib/permissoes';
import type { Escopo, Modulo, ModuloComVer, ModuloId, Permissao } from '../../../lib/permissoes';
import type { Cargo } from '../../../lib/services/hierarquia';
import { juntarComE } from '../../../lib/resumoDoCargo';
import { CopiarPermissoes } from './CopiarPermissoes';
import { FaixaDeResumo } from './FaixaDeResumo';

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
  nomeDoGrupo,
  marcado,
  desabilitado,
  aoEscolher,
}: {
  valor: Escopo;
  /** B5 (onda final): `name` compartilhado por instância de `LinhaDeLancamentos`
   *  (`useId`) -- sem ele, três `<input type="radio">` soltos dentro de um
   *  `role="radiogroup"` não formam um grupo nativo, e leitor de tela e
   *  navegação por setas não os tratam como um. */
  nomeDoGrupo: string;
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
      <input
        type="radio"
        name={nomeDoGrupo}
        checked={marcado}
        disabled={desabilitado}
        onChange={aoEscolher}
        className="sr-only"
      />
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

/** Os avisos que moram COLADOS na ação deles (spec folha §5.4) — nunca num rodapé. */
const AVISO_DA_ACAO: Partial<Record<Permissao, string>> = {
  anexar_nota: AVISO_ANEXAR_NOTA,
  faturar: AVISO_FATURAR_CONTRATOS,
};

const TITULO_FORA_DO_ALCANCE = 'Fora do seu alcance: você não tem este verbo.';

function foraDoAlcance(verbo: Permissao, permitidas: Permissao[] | null): boolean {
  return permitidas !== null && !permitidas.includes(verbo);
}

/** O número da linha, à esquerda — o ritmo de "terminal" da proposta B. */
function IndiceDaLinha({ indice }: { indice: number }) {
  return (
    <span aria-hidden className="w-7 shrink-0 pt-3 text-right font-numero text-[11px] text-text-secondary">
      {String(indice).padStart(2, '0')}
    </span>
  );
}

/**
 * Uma ação na linha do módulo, com o aviso dela colado embaixo. `animar` só é
 * verdadeiro quando a pessoa ACABOU de ligar o "Ver" — abrir o painel não
 * anima nada (`[data-acao-revelada]` em `index.css`).
 */
function ItemDeAcao({
  acao,
  permissoes,
  permissoesPermitidas,
  animar,
  aoAlternar,
}: {
  acao: Permissao;
  permissoes: ReadonlySet<Permissao>;
  permissoesPermitidas: Permissao[] | null;
  animar: boolean;
  aoAlternar: (marcado: boolean) => void;
}) {
  const aviso = AVISO_DA_ACAO[acao];
  const fora = foraDoAlcance(acao, permissoesPermitidas);
  return (
    <div className="flex flex-col" data-acao-revelada={animar ? '' : undefined}>
      <CaixaDeVerbo
        rotulo={ROTULO_PERMISSAO[acao]}
        marcado={permissoes.has(acao)}
        desabilitado={fora}
        titulo={fora ? TITULO_FORA_DO_ALCANCE : undefined}
        aoAlternar={aoAlternar}
      />
      {aviso !== undefined && (
        <p className="max-w-[26rem] px-3 pb-1 text-[11px] leading-snug text-text-muted">{aviso}</p>
      )}
    </div>
  );
}

/**
 * Lançamentos, o CHÃO (`ver: null`): todo cargo o vê, então não há caixa
 * "Ver" — uma caixa marcada e desabilitada seria um controle que mente. Esta
 * linha carrega o ESCOPO, o controle mais consequente da tela (brief B §5.3).
 * Os rádios e o espelho da 0047 (`escoposPermitidos`) vieram de
 * `CampoDeEscopo`, sem mudança de régua.
 */
function LinhaDeLancamentos({
  modulo,
  indice,
  escopo,
  escoposPermitidos,
  aoEscolherEscopo,
  permissoes,
  permissoesPermitidas,
  aoAlternarAcao,
}: {
  modulo: Modulo;
  indice: number;
  escopo: Escopo;
  escoposPermitidos: Escopo[] | null;
  aoEscolherEscopo: (valor: Escopo) => void;
  permissoes: ReadonlySet<Permissao>;
  permissoesPermitidas: Permissao[] | null;
  aoAlternarAcao: (acao: Permissao, marcado: boolean) => void;
}) {
  const idNome = useId();
  const idEscopo = useId();
  const idNomeDoRadio = useId();
  return (
    <div
      role="group"
      aria-labelledby={idNome}
      data-modulo={modulo.id}
      data-ligado="true"
      className="flex flex-col gap-1 rounded-[12px] border border-border-glass-strong bg-surface px-2 py-1.5"
    >
      <div className="flex flex-wrap items-baseline gap-x-2">
        <IndiceDaLinha indice={indice} />
        <span id={idNome} data-nome-do-modulo className="text-[13px] font-semibold text-text-primary">
          {modulo.rotulo}
        </span>
        <span className="text-[11px] text-text-secondary">Todo cargo vê este módulo</span>
      </div>
      <div
        role="radiogroup"
        aria-labelledby={idEscopo}
        className="flex flex-col gap-1 pl-9 @3xl:flex-row @3xl:flex-wrap @3xl:items-center"
      >
        <span id={idEscopo} data-rotulo-escopo className={cn('mb-1 @3xl:mr-1 @3xl:mb-0', CLASSE_EYEBROW)}>
          O que ela vê
        </span>
        {ESCOPOS.map((valor) => (
          <LinhaEscopo
            key={valor}
            valor={valor}
            nomeDoGrupo={idNomeDoRadio}
            marcado={escopo === valor}
            // `null` (dono) nunca desabilita nada. Para quem edita por
            // delegação, um escopo mais largo que o dele fica desabilitado —
            // mirror da perna de escopo da 0047.
            desabilitado={escoposPermitidos !== null && !escoposPermitidos.includes(valor)}
            aoEscolher={() => aoEscolherEscopo(valor)}
          />
        ))}
      </div>
      <div data-acoes-do-modulo className="flex flex-wrap gap-x-1 pl-9">
        {modulo.acoes.map((acao) => (
          <ItemDeAcao
            key={acao}
            acao={acao}
            permissoes={permissoes}
            permissoesPermitidas={permissoesPermitidas}
            animar={false}
            aoAlternar={(marcado) => aoAlternarAcao(acao, marcado)}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Um módulo com "Ver". Desligado, a linha é compacta: o nome, a caixa "Ver" e
 * uma dica de quantas ações nascem ao ligar. Ligado, as ações aparecem À
 * DIREITA na mesma linha (contêiner largo) ou embaixo do "Ver" (estreito).
 *
 * 🔴 Ação de módulo desligado NÃO é renderizada (nem `disabled`, nem escondida
 * por CSS) — o Tab não para em controle invisível. A única exceção é
 * `ACOES_SEM_VER` (`gerir_categorias`, no Equipe): ela nunca dependeu do
 * "Ver", e escondê-la sumiria com um verbo que o cargo pode ter.
 */
function LinhaDoModulo({
  modulo,
  indice,
  permissoes,
  permissoesPermitidas,
  esvaziado,
  aoAlternarVer,
  aoAlternarAcao,
}: {
  modulo: ModuloComVer;
  indice: number;
  permissoes: ReadonlySet<Permissao>;
  permissoesPermitidas: Permissao[] | null;
  esvaziado: boolean;
  aoAlternarVer: (marcado: boolean) => void;
  aoAlternarAcao: (acao: Permissao, marcado: boolean) => void;
}) {
  const idNome = useId();
  const [acabouDeLigar, setAcabouDeLigar] = useState(false);
  const verMarcado = permissoes.has(modulo.ver);
  const visiveis = modulo.acoes.filter((acao) => verMarcado || ACOES_SEM_VER.includes(acao));
  const escondidas = modulo.acoes.length - visiveis.length;
  const verFora = foraDoAlcance(modulo.ver, permissoesPermitidas);

  return (
    <div
      role="group"
      aria-labelledby={idNome}
      data-modulo={modulo.id}
      data-ligado={verMarcado ? 'true' : 'false'}
      className={cn(
        'grid grid-cols-[1.75rem_minmax(0,1fr)] items-start gap-x-2 rounded-[12px] border px-2 py-0.5',
        '@3xl:grid-cols-[1.75rem_minmax(0,9rem)_minmax(0,15rem)_minmax(0,1fr)]',
        verMarcado ? 'border-border-glass-strong bg-surface' : 'border-transparent',
      )}
    >
      <IndiceDaLinha indice={indice} />
      <span id={idNome} data-nome-do-modulo className="pt-3 text-[13px] font-semibold text-text-primary">
        {modulo.rotulo}
      </span>
      <div className="col-start-2 @3xl:col-start-3">
        <CaixaDeVerbo
          // 🔴 O RÓTULO é o de `ROTULO_PERMISSAO` ("Ver faturas", "Gerir
          // pessoas e cargos") — NUNCA `Ver ${modulo.rotulo}`.
          rotulo={ROTULO_PERMISSAO[modulo.ver]}
          marcado={verMarcado}
          desabilitado={verFora}
          titulo={verFora ? TITULO_FORA_DO_ALCANCE : undefined}
          aoAlternar={(marcado) => {
            setAcabouDeLigar(marcado);
            aoAlternarVer(marcado);
          }}
        />
      </div>
      <div data-acoes-do-modulo className="col-start-2 flex flex-wrap items-start gap-x-1 @3xl:col-start-4">
        {visiveis.map((acao) => (
          <ItemDeAcao
            key={acao}
            acao={acao}
            permissoes={permissoes}
            permissoesPermitidas={permissoesPermitidas}
            animar={acabouDeLigar && !ACOES_SEM_VER.includes(acao)}
            aoAlternar={(marcado) => aoAlternarAcao(acao, marcado)}
          />
        ))}
        {verMarcado && modulo.acoes.length === 0 && (
          <p data-dica-do-modulo className="px-3 py-3 text-[11px] text-text-secondary">
            Nada mais a marcar neste módulo
          </p>
        )}
        {escondidas > 0 && (
          // A dica NOMEIA a caixa que revela as ações (achado 2.2 da auditoria
          // externa de 24/09): no Equipe ela se chama "Gerir pessoas e
          // cargos", e "ao ligar o Ver" mandaria procurar uma caixa que não
          // existe naquela linha.
          <p data-dica-do-modulo className="px-3 py-3 text-[11px] text-text-secondary">
            {`${escondidas === 1 ? '1 ação aparece' : `${escondidas} ações aparecem`} ao marcar "${ROTULO_PERMISSAO[modulo.ver]}"`}
          </p>
        )}
        {esvaziado && (
          <p role="status" className="basis-full px-3 pb-1 text-[11px] leading-snug text-text-muted">
            As ações deste módulo foram desmarcadas junto.
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * A caixa-mãe "Ver todos os módulos" (proposta B; spec folha §5.3). Três
 * estados, com o terceiro (parcial) na propriedade NATIVA `indeterminate` do
 * checkbox — o leitor de tela anuncia "misto" sem `aria-checked` escrito à mão
 * (diretriz da NN/g para caixa pai/filho).
 */
function CaixaMae({
  estado,
  desabilitado,
  aoAlternar,
  idContador,
}: {
  estado: 'nenhum' | 'parcial' | 'todos';
  desabilitado: boolean;
  aoAlternar: () => void;
  /** B6 (onda final): o contador ("N de 8 …") mora FORA deste rótulo -- é um
   *  `<span>` irmão, na barra de massa. `aria-describedby` liga os dois: sem
   *  ele, quem usa leitor de tela ouve só "Ver todos os módulos", sem saber
   *  quantos estão ligados hoje. */
  idContador: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = estado === 'parcial';
  }, [estado]);
  return (
    <label className={cn(CLASSE_LINHA, 'hover:bg-surface-hover', desabilitado && 'opacity-50', 'text-text-primary')}>
      <input
        ref={ref}
        type="checkbox"
        checked={estado === 'todos'}
        disabled={desabilitado}
        onChange={aoAlternar}
        aria-describedby={idContador}
        className="sr-only"
      />
      <span
        aria-hidden
        className={cn(
          'grid size-[18px] shrink-0 place-items-center rounded-[5px]',
          estado === 'nenhum' ? 'border-[1.5px] border-border-glass-strong bg-surface' : 'bg-accent text-white',
        )}
      >
        {estado === 'todos' && <Check size={11} strokeWidth={2.4} />}
        {estado === 'parcial' && <Minus size={11} strokeWidth={2.4} />}
      </span>
      <span className="text-[13px] font-semibold">Ver todos os módulos</span>
    </label>
  );
}

export interface MatrizDoCargoProps {
  escopo: Escopo;
  /** `null` = dono, sem restrição. Mirror da 0047 (`escoposAoAlcance`). */
  escoposPermitidos: Escopo[] | null;
  aoEscolherEscopo: (valor: Escopo) => void;
  permissoes: ReadonlySet<Permissao>;
  /** `null` = dono, sem restrição. Para um delegado, os PRÓPRIOS verbos (0045). */
  permissoesPermitidas: Permissao[] | null;
  aoDefinirPermissoes: (proximo: ReadonlySet<Permissao>) => void;
  /** A lista de origem de "Copiar permissões de outro cargo" — o recorte de
   *  LEITURA de quem olha (`cargosVisiveis`), sem o próprio cargo. Vazia ou
   *  ausente, o botão não aparece. */
  cargosParaCopiar?: readonly Cargo[];
  /**
   * Achado A2 da onda final: um contador de salvamentos bem-sucedidos, que
   * sobe a cada "Salvar alterações" OK. O aviso da cópia guarda a geração em
   * que nasceu e só se mostra enquanto ela for a atual — sem isso, o aviso
   * "… ainda não gravadas." sobrevive ao salvamento, porque `EditorDeCargo`
   * não remonta ao salvar (`key={cargo.id}` não muda). `DialogoCriarCargo`
   * fecha ao criar, então nunca precisa mudar este valor — o default `0`
   * cobre esse caso sozinho.
   */
  geracaoSalva?: number;
}

/**
 * A matriz inteira do cargo (spec folha §5). A regra de coerência mora AQUI,
 * numa escrita só: marcar uma ação fecha a coerência (`fecharCoerencia`);
 * desligar o "Ver" desmarca as ações (`desmarcarModulo`). Por isso a saída é
 * `aoDefinirPermissoes(proximo)`, e não `aoAlternar(valor, marcado)` — com a
 * antiga, os DOIS chamadores (`EditorDeCargo` e `DialogoCriarCargo`)
 * escreveriam a própria versão da regra, e o banco recusaria com `22023` o
 * lado que ficasse para trás (gatilho da 0071 BLOCO F).
 *
 * ── Por que `alternarAcao` PODE fechar a coerência e a cópia NÃO ───────────
 * Para um delegado, a ação que ele consegue clicar está ao alcance dele (senão
 * ela nasce `disabled`), e o alcance — os verbos do próprio cargo — é
 * coerente (gatilho da 0071 para linha nova; concessão D5 da 0071 para linha
 * antiga). Logo o "Ver" que `fecharCoerencia` acende também está ao alcance.
 * O cargo editado também é ⊆ alcance (`possoMexerEm` exige
 * `cargoNaoMaiorQue`). A CÓPIA é outra conversa: a origem pode trazer verbos
 * fora do alcance, e fechar a coerência DEPOIS da interseção poderia acender
 * um "Ver" que a 0045 recusaria — por isso `copiarPermissoesDe` não fecha
 * (achado 4.1 da auditoria externa de 24/09, rejeitado com este raciocínio).
 */
export function MatrizDoCargo({
  escopo,
  escoposPermitidos,
  aoEscolherEscopo,
  permissoes,
  permissoesPermitidas,
  aoDefinirPermissoes,
  cargosParaCopiar = [],
  geracaoSalva = 0,
}: MatrizDoCargoProps) {
  const idGrupo = useId();
  const idContadorDaCaixaMae = useId();
  const [moduloEsvaziado, setModuloEsvaziado] = useState<ModuloId | null>(null);
  // O aviso guarda o TEXTO e a GERAÇÃO em que nasceu; o render decide se ele
  // aparece comparando com `geracaoSalva` -- nenhum `useEffect` de reset.
  const [avisoDaCopia, setAvisoDaCopia] = useState<{ texto: string; geracao: number } | null>(null);
  const textoDoAvisoDaCopia =
    avisoDaCopia !== null && avisoDaCopia.geracao === geracaoSalva ? avisoDaCopia.texto : '';

  function copiar(origem: Cargo) {
    const r = copiarPermissoesDe(
      origem,
      { permissoes: permissoesPermitidas, escopos: escoposPermitidos },
      escopo,
    );
    setModuloEsvaziado(null);
    aoEscolherEscopo(r.escopo);
    aoDefinirPermissoes(r.permissoes);
    const partes = [`Permissões de "${origem.nome}" copiadas — ainda não gravadas.`];
    if (r.deFora.length > 0) {
      const quantos = r.deFora.length === 1 ? '1 item' : `${r.deFora.length} itens`;
      partes.push(
        `Ficaram de fora ${quantos} fora do seu alcance: ${juntarComE(r.deFora.map((p) => ROTULO_PERMISSAO[p]))}.`,
      );
    }
    if (r.escopoMantido) {
      partes.push(`O escopo "${ROTULO_ESCOPO[origem.escopo]}" está fora do seu alcance; o atual foi mantido.`);
    }
    setAvisoDaCopia({ texto: partes.join(' '), geracao: geracaoSalva });
  }

  function alternarVer(modulo: ModuloComVer, marcado: boolean) {
    setAvisoDaCopia(null);
    if (marcado) {
      const proximo = new Set(permissoes);
      proximo.add(modulo.ver);
      setModuloEsvaziado(null);
      aoDefinirPermissoes(proximo);
      return;
    }
    const tinhaAcao = modulo.acoes.some((a) => permissoes.has(a) && !ACOES_SEM_VER.includes(a));
    setModuloEsvaziado(tinhaAcao ? modulo.id : null);
    aoDefinirPermissoes(desmarcarModulo(permissoes, modulo.id));
  }

  function alternarAcao(valor: Permissao, marcado: boolean) {
    setAvisoDaCopia(null);
    const proximo = new Set(permissoes);
    if (marcado) proximo.add(valor);
    else proximo.delete(valor);
    setModuloEsvaziado(null);
    aoDefinirPermissoes(fecharCoerencia(proximo));
  }

  const caixa = estadoDaCaixaMae(permissoes, permissoesPermitidas);

  function alternarTodos() {
    setAvisoDaCopia(null);
    setModuloEsvaziado(null);
    aoDefinirPermissoes(
      caixa.estado === 'todos'
        ? desligarTodosOsVer(permissoes, permissoesPermitidas)
        : ligarTodosOsVer(permissoes, permissoesPermitidas),
    );
  }

  return (
    <div data-matriz-do-cargo className="@container flex flex-col gap-3">
      <FaixaDeResumo escopo={escopo} permissoes={permissoes} />

      {/* A barra de massa (proposta B): FORA do grupo "O que ela pode fazer" —
          ela não é um verbo, e as contagens de caixas da matriz não a veem. */}
      <div
        data-barra-de-massa
        className="flex flex-col gap-1 rounded-[12px] border border-border-glass bg-surface-sunken px-2 py-1 @3xl:flex-row @3xl:flex-wrap @3xl:items-center @3xl:justify-between"
      >
        <div className="flex flex-wrap items-center gap-x-2">
          <CaixaMae
            estado={caixa.estado}
            desabilitado={caixa.total === 0}
            aoAlternar={alternarTodos}
            idContador={idContadorDaCaixaMae}
          />
          <span
            id={idContadorDaCaixaMae}
            data-contador-da-caixa-mae
            className="text-[12px] text-text-secondary"
          >
            {caixa.ligados} de {caixa.total} {permissoesPermitidas === null ? 'ligados' : 'ao seu alcance'}
          </span>
        </div>
        <p className="px-3 pb-1 text-[11px] leading-snug text-text-secondary @3xl:pb-0">
          Fiscal, Consultor e Equipe se marcam um a um: neles, ver já é agir.
        </p>
        <CopiarPermissoes cargos={cargosParaCopiar} aoEscolher={copiar} />
        {/* SEMPRE montado — um `role="status"` que nasce junto com o texto
            nem sempre é anunciado. Vazio, não ocupa altura. */}
        <p role="status" data-aviso-da-copia className="basis-full px-3 text-[12px] leading-snug text-text-secondary">
          {textoDoAvisoDaCopia}
        </p>
      </div>

      <div role="group" aria-labelledby={idGrupo} className="flex flex-col gap-1.5">
        <span id={idGrupo} className={cn('mb-0.5', CLASSE_EYEBROW)}>
          O que ela pode fazer
        </span>
        {MODULOS.map((modulo, i) => {
          if (modulo.ver === null) {
            return (
              <LinhaDeLancamentos
                key={modulo.id}
                modulo={modulo}
                indice={i + 1}
                escopo={escopo}
                escoposPermitidos={escoposPermitidos}
                aoEscolherEscopo={(valor) => {
                  setAvisoDaCopia(null);
                  aoEscolherEscopo(valor);
                }}
                permissoes={permissoes}
                permissoesPermitidas={permissoesPermitidas}
                aoAlternarAcao={alternarAcao}
              />
            );
          }
          const comVer: ModuloComVer = { ...modulo, ver: modulo.ver };
          return (
            <LinhaDoModulo
              key={modulo.id}
              modulo={comVer}
              indice={i + 1}
              permissoes={permissoes}
              permissoesPermitidas={permissoesPermitidas}
              esvaziado={moduloEsvaziado === modulo.id}
              aoAlternarVer={(marcado) => alternarVer(comVer, marcado)}
              aoAlternarAcao={alternarAcao}
            />
          );
        })}
      </div>
    </div>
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
