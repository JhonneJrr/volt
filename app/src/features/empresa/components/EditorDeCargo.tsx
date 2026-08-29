import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { Check, Copy, Minus, Plus } from 'lucide-react';
import { Button, Input, cn } from '../../../components/ui';
import { mensagemDoBanco } from '../../../lib/onboarding';
import { ESCOPOS, PERMISSOES, ROTULO_ESCOPO, ROTULO_PERMISSAO } from '../../../lib/permissoes';
import type { Escopo, Permissao } from '../../../lib/permissoes';
import type { Cargo, EntradaDeCargo } from '../../../lib/services/hierarquia';

export interface EditorDeCargoProps {
  /** O cargo sendo editado. Trocar de cargo troca a `key` no chamador — este
   *  componente não precisa reagir a `cargo` mudando embaixo dele. */
  cargo: Cargo;
  /** Assíncrona de propósito (achado Importante 6 da revisão da Task 7): o
   *  editor precisa saber se a mutação FALHOU para mostrar erro, não só
   *  disparar e esquecer. Rejeitar propaga para o `catch` deste componente. */
  aoSalvar: (entrada: EntradaDeCargo) => Promise<void>;
  salvando: boolean;
  /** "Duplicar" — cria um cargo novo com o MESMO escopo/permissões deste, para
   *  o admin ajustar a partir dali em vez de montar a matriz do zero. Também
   *  assíncrona, mesmo motivo de `aoSalvar`. */
  aoDuplicar: () => Promise<void>;
  duplicando: boolean;
  /**
   * Menor nível que ESTE usuário pode atribuir. 1 para o dono; `meuNivel + 1`
   * para quem gere cargos por delegação — a policy `cargos_insert`/`_update`
   * (0045) exige `nivel > meu_nivel`, e oferecer o que o RLS recusaria é o
   * mesmo defeito de "+ Novo oferecido a quem o RLS recusa" que esta tela já
   * evita no recorte de leitura.
   *
   * ⚠️ Ele governa DUAS coisas agora: o `min` do campo (que continua um
   * `<input type="number">` de verdade, ver o docblock do `Stepper`) e o
   * `disabled` do botão "mais forte" do stepper. Um stepper sem esse
   * `disabled` seria um caminho novo para pedir ao servidor o que ele nega.
   */
  nivelMinimo: number;
  /**
   * Os verbos que ESTE usuário pode atribuir a outro cargo. `null` para o
   * dono (sem restrição). Para quem gere cargos por delegação, os PRÓPRIOS
   * verbos: a policy `cargos_insert`/`_update` (0045) exige `permissoes <@
   * verbos_do_meu_cargo`, e um checkbox que marca um verbo fora do alcance de
   * quem edita seria recusado pelo RLS no Salvar seguinte.
   */
  permissoesPermitidas: Permissao[] | null;
  /**
   * Os escopos que ESTE usuário pode atribuir a outro cargo. `null` para o
   * dono (sem restrição). Para quem gere cargos por delegação, os que não são
   * mais largos que o dele (`escoposAoAlcance`, em `lib/permissoes.ts`) — a
   * policy `cargos_insert`/`_update` (0047) exige
   * `rank_escopo(escopo) <= rank_escopo(meu_escopo_de_cargo(espaco_id))`.
   */
  escoposPermitidos: Escopo[] | null;
  /**
   * O que mais entra no RODAPÉ FIXO, abaixo de Salvar/Duplicar — hoje só o
   * "Apagar cargo" de `PainelDeCargo`, com a consequência escrita ao lado.
   *
   * Existe porque o canvas (`PainelCargo.dc.html:130-146`) desenha UM rodapé
   * com as três ações, e apagar é do PAINEL (autoridade e diálogo de
   * confirmação vivem lá), não do editor. Sem o slot seriam dois rodapés
   * empilhados, ou a régua de apagar mudaria de casa — e ela não pode: o
   * espelho de `cargos_delete` é calculado uma vez em `HierarquiaPage`.
   */
  rodapeExtra?: ReactNode;
}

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
 * "O que ela pode fazer", em DOIS GRUPOS (canvas `PainelCargo.dc.html:84,108`).
 * Nove caixas numa coluna só era uma parede — o dono chamou o painel de "todo
 * mal feito". Os grupos são de LEITURA: a ordem que vai para o banco continua
 * sendo a de `PERMISSOES` (ver `salvar()`), que é a mesma do enum
 * `public.permissao_cargo` e que `permissoes.spec.ts` cobra.
 *
 * A checagem de completude está logo abaixo, em `GRUPOS_DE_PERMISSAO`: um
 * verbo novo no enum que ninguém agrupar aparece no grupo "Gestão e equipe"
 * por descarte, nunca some da tela.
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
 * O editor de UM cargo — nome, grau, o que ele vê (escopo, escolha única) e o
 * que ele pode fazer (permissões, em dois grupos). `aoSalvar` recebe os quatro
 * campos sempre preenchidos (nunca omitidos): diferente da criação inline de
 * `DialogoCriarFuncionario` (que deixa o banco aplicar o default), aqui o admin
 * está editando um cargo que já existe — omitir um campo em `atualizarCargo`
 * significaria "não mexe nele", que não é a intenção de quem preencheu o
 * formulário inteiro.
 *
 * ── A FORMA VEM DO CANVAS APROVADO (`PainelCargo.dc.html`, 29/08) ──────────
 * O dono reprovou o painel anterior ("sem sentido e todo mal feito"). O que
 * mudou, na ordem do quadro:
 *
 *  1. **Nome em largura inteira** — era um campo de `max-w-xs` dividindo a
 *     linha com o Grau e com "Duplicar", os três brigando por espaço num
 *     painel de 384px.
 *  2. **Grau na MESMA grade, como stepper de 44px** — o número era um
 *     `<input type="number">` de 128px com os spinners minúsculos do
 *     navegador. Continua sendo um input de verdade (ver `min` abaixo), agora
 *     ladeado por dois alvos de dedo.
 *  3. **"O que ela vê" com a opção ATIVA destacada** — as três eram caixas
 *     bordadas idênticas, e a marcada só se distinguia de perto.
 *  4. **"O que ela pode fazer" em DOIS GRUPOS**, sem textos de ajuda
 *     espalhados no meio (só sobrou o de `anexar_nota`, que é correção de
 *     promessa falsa, não ajuda).
 *  5. **Salvar/Duplicar num rodapé FIXO**, com "Apagar" pequeno ao lado da
 *     consequência escrita (via `rodapeExtra`).
 */
export function EditorDeCargo({
  cargo,
  aoSalvar,
  salvando,
  aoDuplicar,
  duplicando,
  nivelMinimo,
  permissoesPermitidas,
  escoposPermitidos,
  rodapeExtra,
}: EditorDeCargoProps) {
  const idNome = useId();
  const idNivel = useId();
  const [nome, setNome] = useState(cargo.nome);
  const [escopo, setEscopo] = useState<Escopo>(cargo.escopo);
  const [nivel, setNivel] = useState(cargo.nivel);
  const [permissoes, setPermissoes] = useState<ReadonlySet<Permissao>>(() => new Set(cargo.permissoes));
  // Falha em silêncio é a assinatura desta fase — achado Importante 6 da
  // revisão: `aoSalvar`/`aoDuplicar` eram disparadas com `void` no chamador e
  // uma rejeição virava unhandled rejection, sem texto nenhum na tela.
  // `erro`/`salvo` vivem AQUI (não no chamador) para reiniciar sozinhos ao
  // trocar de cargo — o `key={cargo.id}` do chamador remonta este componente.
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);

  function limparFeedback() {
    if (erro) setErro(null);
    if (salvo) setSalvo(false);
  }

  function alternarPermissao(valor: Permissao, marcado: boolean) {
    limparFeedback();
    setPermissoes((atual) => {
      const proximo = new Set(atual);
      if (marcado) proximo.add(valor);
      else proximo.delete(valor);
      return proximo;
    });
  }

  /**
   * O stepper. `passo` negativo é "mais forte" (grau menor). O piso é
   * `nivelMinimo` — o MESMO espelho da 0045 que o `min` do input carrega;
   * sem ele, o botão "−" seria um caminho novo para pedir ao servidor um
   * grau que ele recusa. Não há teto: `cargos.nivel` é um inteiro livre.
   */
  function ajustarNivel(passo: number) {
    limparFeedback();
    setNivel((atual) => Math.max(nivelMinimo, atual + passo));
  }

  async function salvar() {
    setErro(null);
    setSalvo(false);
    try {
      await aoSalvar({ nome, escopo, nivel, permissoes: PERMISSOES.filter((p) => permissoes.has(p)) });
      setSalvo(true);
    } catch (e) {
      setErro(mensagemDoBanco(e));
    }
  }

  async function duplicar() {
    setErro(null);
    setSalvo(false);
    try {
      await aoDuplicar();
    } catch (e) {
      setErro(mensagemDoBanco(e));
    }
  }

  const nomeMudou = nome.trim() !== cargo.nome;
  const escopoMudou = escopo !== cargo.escopo;
  const permissoesMudaram =
    permissoes.size !== cargo.permissoes.length || cargo.permissoes.some((p) => !permissoes.has(p));
  const nivelMudou = nivel !== cargo.nivel;
  const hasMudanca = nomeMudou || escopoMudou || permissoesMudaram || nivelMudou;

  return (
    <div className="flex flex-col gap-[18px]">
      {/* 1. Nome — largura inteira. */}
      <Input
        id={idNome}
        label="Nome do cargo"
        value={nome}
        onChange={(e) => {
          limparFeedback();
          setNome(e.target.value);
        }}
      />

      {/* 2. Grau — na mesma grade, stepper de 44px. */}
      <div>
        <div className="mb-1.5 flex flex-wrap items-baseline gap-2">
          <label htmlFor={idNivel} className="text-sm font-medium text-text-secondary">
            Grau
          </label>
          <span className="text-[11px] text-text-muted">1 é o mais forte</span>
        </div>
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
              disabled={nivel <= nivelMinimo}
              onClick={() => ajustarNivel(-1)}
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
              id={idNivel}
              type="number"
              min={nivelMinimo}
              value={String(nivel)}
              onChange={(e) => {
                limparFeedback();
                setNivel(Number(e.target.value));
              }}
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
              onClick={() => ajustarNivel(1)}
              className={cn(
                'grid size-11 shrink-0 place-items-center text-text-secondary transition-colors',
                'duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
                'focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2',
              )}
            >
              <Plus size={12} strokeWidth={2.2} aria-hidden />
            </button>
          </div>
          <p className="min-w-[10rem] flex-1 text-[11px] leading-relaxed text-text-muted">
            Este cargo só mexe em quem tem grau maior que {nivel}.
          </p>
        </div>
      </div>

      {/* 3. O que ela vê. */}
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
            aoEscolher={() => {
              limparFeedback();
              setEscopo(valor);
            }}
          />
        ))}
      </fieldset>

      {/* 4. O que ela pode fazer — dois grupos. */}
      <fieldset className="flex flex-col">
        <legend className={cn('mb-2', CLASSE_EYEBROW)}>O que ela pode fazer</legend>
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
                aoAlternar={(marcado) => alternarPermissao(valor, marcado)}
              />
            ))}
          </div>
        ))}
      </fieldset>

      {/* 5. O rodapé FIXO. `sticky bottom-0` dentro do painel (que é o
          container de rolagem) — a ação principal não fica a uma rolagem de
          distância depois de nove caixas de permissão. `bg-surface-strong` é o
          mesmo fundo do painel: sem ele o conteúdo passaria visível por baixo. */}
      <div className="sticky bottom-0 -mb-1 flex flex-col gap-2.5 border-t border-border-glass bg-surface-strong pt-3.5 pb-1">
        <div className="flex gap-2">
          <Button type="button" className="flex-1" onClick={() => void salvar()} disabled={salvando || !hasMudanca}>
            {salvando ? 'Salvando…' : 'Salvar alterações'}
          </Button>
          <Button type="button" variant="secondary" onClick={() => void duplicar()} disabled={duplicando}>
            <Copy size={13} aria-hidden />
            {duplicando ? 'Duplicando…' : 'Duplicar'}
          </Button>
        </div>

        {erro && (
          <p role="alert" className="text-sm text-negative">
            {erro}
          </p>
        )}
        {salvo && !erro && (
          <p className="text-sm text-positive" role="status">
            Cargo salvo.
          </p>
        )}

        {rodapeExtra}
      </div>
    </div>
  );
}
