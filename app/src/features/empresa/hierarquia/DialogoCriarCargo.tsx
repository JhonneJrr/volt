/**
 * Criar cargo em UMA ETAPA — nome, grau, escopo e permissões num diálogo só.
 *
 * ── O problema, nas palavras do dono ───────────────────────────────────────
 * > "o fluxo de clicar em criar um cargo para depois de criar ele ter que
 * > clicar nele dnv para definir as coisas é estranho"
 *
 * Até aqui, criar cargo era digitar um nome num popover minúsculo
 * (`CriacaoInline`): o cargo nascia com os DEFAULTS DO BANCO (`escopo:
 * 'proprios'` + três verbos, 0030:80-87) e configurá-lo exigia reabrir o
 * Painel de Cargo. Duas visitas para uma intenção. Agora o cargo nasce
 * configurado — e por isso `escopo` e `permissoes` vão EXPLÍCITOS no corpo do
 * insert: omiti-los é justamente o que deixa o default do banco valer (ver o
 * docblock de `EntradaDeCargo`).
 *
 * ── ⚠️ O BURACO QUE O FLUXO DE UMA ETAPA ABRE, E COMO ELE É FECHADO ────────
 * O grau é EDITÁVEL aqui — é assim que se cria cargo num grau que ainda não
 * existe, a outra queixa do dono ("só tem 2 graus, não tem onde criar mais").
 * Só que a policy `cargos_insert` (0045) exige `nivel > meu_nivel`, e até
 * então a trava era avaliada uma vez só, contra o grau DA FAIXA de onde o
 * clique partiu. Com o grau editável isso não basta: um delegado do grau 3
 * abriria pela faixa 7 (que ele alcança) e mudaria o campo para 1.
 *
 * A trava passa a valer para o valor ESCOLHIDO, em três momentos, e nos três
 * quem responde é `criacao.podeCriarCargoNoGrau` — o MESMO predicado que
 * decide se cada faixa da grade oferece gatilho, nunca uma cópia escrita aqui:
 *
 *   1. **O stepper** (`StepperDeGrau`, via `podeUsar`): o botão "mais forte"
 *      fica `disabled` no piso, porque o valor que ele PRODUZIRIA é recusado.
 *      Preferência do brief: "de preferência sem conseguir escolher".
 *   2. **O campo digitado**: `min` é o espelho visual, e um aviso `role="alert"`
 *      aparece assim que o valor sai do alcance — o botão de criar fica
 *      `disabled` junto, então não há caminho para pedir ao servidor o que ele
 *      nega.
 *   3. **O envio** (`criar()`): a mesma pergunta de novo, antes da mutação.
 *      Redundante de propósito — o `disabled` é ergonomia, esta é a garantia.
 *
 * O que continua NÃO RENDERIZADO (nem `disabled`, nem escondido por CSS) é o
 * GATILHO: uma faixa que a trava reprova não desenha "+ Cargo" nenhum, e sem
 * nenhum grau ao alcance este diálogo nem abre. É a regra do Critical da Fase
 * 6, intacta.
 *
 * ── A outorga de escopo e verbos ───────────────────────────────────────────
 * Antes deste diálogo a criação por delegação mandava `permissoes: []` — não
 * havia como outorgar demais porque não havia o que escolher. Agora há, então
 * a trava de outorga passa a valer também na CRIAÇÃO, e é exatamente a mesma
 * que `EditorDeCargo` já aplica na edição: `escoposPermitidos` (mirror da
 * 0047) e `permissoesPermitidas` (mirror da 0045), calculados uma vez em
 * `HierarquiaPage` e desenhados pelas peças compartilhadas de
 * `CamposDeCargo.tsx`. Nenhuma régua nova foi inventada.
 *
 * ── A FORMA VEM DO CANVAS APROVADO (`CriarCargo.dc.html`, 29/08) ───────────
 * Frame de 512px, pill dizendo a origem, stepper de 44px, "O que ela vê" com
 * a opção ativa destacada, "O que ela pode fazer" em DUAS COLUNAS e o botão
 * nomeando o contexto ("Criar cargo no grau 3"). Três divergências
 * deliberadas, registradas:
 *
 *  1. **O eyebrow "NOVO CARGO" do cabeçalho saiu.** Ele repetia o título
 *     "Criar cargo" logo abaixo; a pill da origem, que é a informação de
 *     verdade daquela linha, ficou.
 *  2. **A casca é o `Dialog` compartilhado**, não uma moldura própria — foco
 *     preso, Esc, rolagem do body travada e foco restaurado ao fechar já
 *     estão resolvidos lá. Consequência: a pill nasce logo ABAIXO do título,
 *     não ao lado dele.
 *  3. **O escopo inicial é `proprios`, não `setor`.** O quadro desenha "setor"
 *     marcado, mas isso é conteúdo ilustrativo; `proprios` é o default do
 *     banco e o mais estreito que existe. Um formulário de permissão nunca
 *     abre pré-marcando mais acesso do que o mínimo.
 */
import { useId, useState } from 'react';
import { Button, Input, cn } from '../../../components/ui';
import { mensagemDoBanco } from '../../../lib/onboarding';
import { PERMISSOES } from '../../../lib/permissoes';
import type { Escopo, Permissao } from '../../../lib/permissoes';
import { Dialog } from '../../gastos/components/Dialog';
import { CampoDeEscopo, CampoDePermissoes, StepperDeGrau } from '../components/CamposDeCargo';
import type { CriacaoNaHierarquia, OrigemDoCargoNovo } from './autoridadeDeCriacao';
import { menorGrauAoAlcance } from './GatilhoDeGrauNovo';

/**
 * O que o cargo novo leva ao banco. `escopo` e `permissoes` SEMPRE preenchidos
 * — é o que separa este fluxo do antigo (ver o docblock do arquivo).
 */
export interface CargoNovo {
  nome: string;
  nivel: number;
  escopo: Escopo;
  permissoes: Permissao[];
}

/**
 * Os três verbos do default da 0030 (`{lancar,anexar_nota,editar_proprio}`),
 * que continuam sendo a marcação de partida — um cargo novo que nasce mudo
 * obrigaria todo mundo a marcar três caixas antes de qualquer coisa útil.
 * Agora eles vão explícitos no insert em vez de vir do banco, e por isso
 * passam pelo mesmo filtro de outorga de qualquer outro verbo: um delegado
 * que não tenha `anexar_nota` abre o diálogo sem ele marcado, senão a
 * contenção `permissoes <@` da 0045 recusaria a criação inteira.
 */
export const VERBOS_DE_PARTIDA: readonly Permissao[] = ['lancar', 'anexar_nota', 'editar_proprio'];

export function DialogoCriarCargo({
  origem,
  criacao,
  escoposPermitidos,
  permissoesPermitidas,
  aoFechar,
  aoCriar,
}: {
  /** `null` = fechado. Ver `OrigemDoCargoNovo`. */
  origem: OrigemDoCargoNovo | null;
  /** As travas já resolvidas — o MESMO objeto da Grade e da Lista. */
  criacao: CriacaoNaHierarquia;
  /** `null` = dono, sem restrição — mirror da 0047 (`escoposAoAlcance`). */
  escoposPermitidos: Escopo[] | null;
  /** `null` = dono, sem restrição — mirror da 0045 (os MEUS próprios verbos). */
  permissoesPermitidas: Permissao[] | null;
  aoFechar: () => void;
  aoCriar: (cargo: CargoNovo) => Promise<void>;
}) {
  // O grau mais forte ao alcance de quem olha, perguntado ao PRÓPRIO predicado
  // (`GatilhoDeGrauNovo.menorGrauAoAlcance`) — nunca a `nivelMinimoDeCargo`
  // recopiada aqui. `null` = quem olha não alcança grau nenhum, e aí não há
  // diálogo: os gatilhos que o abrem também não existem.
  const minimo = menorGrauAoAlcance(criacao);
  const aberto = origem !== null && minimo !== null;

  return (
    <Dialog
      open={aberto}
      onClose={aoFechar}
      titulo="Criar cargo"
      descricao="Nome, grau e permissões numa etapa só — nada de reabrir depois."
      largura="lg"
    >
      {origem !== null && minimo !== null && (
        // `key`: cada abertura é um formulário NOVO. Sem isso, abrir pela
        // faixa 7 depois de ter aberto pela 3 manteria o grau 3 digitado — o
        // contexto da posição, que é o ponto do spec A3, se perderia em
        // silêncio.
        <FormularioDeCargoNovo
          key={`${origem.nivel}|${origem.de}`}
          origem={origem}
          minimo={minimo}
          criacao={criacao}
          escoposPermitidos={escoposPermitidos}
          permissoesPermitidas={permissoesPermitidas}
          aoFechar={aoFechar}
          aoCriar={aoCriar}
        />
      )}
    </Dialog>
  );
}

function FormularioDeCargoNovo({
  origem,
  minimo,
  criacao,
  escoposPermitidos,
  permissoesPermitidas,
  aoFechar,
  aoCriar,
}: {
  origem: OrigemDoCargoNovo;
  minimo: number;
  criacao: CriacaoNaHierarquia;
  escoposPermitidos: Escopo[] | null;
  permissoesPermitidas: Permissao[] | null;
  aoFechar: () => void;
  aoCriar: (cargo: CargoNovo) => Promise<void>;
}) {
  const idNome = useId();
  const idNivel = useId();
  const [nome, setNome] = useState('');
  // Se a origem já vier de um grau fora do alcance (não deveria — o gatilho
  // não existiria), o piso vale: o campo nunca ABRE mostrando o que o
  // servidor nega.
  const [nivel, setNivel] = useState(() =>
    criacao.podeCriarCargoNoGrau(origem.nivel) ? origem.nivel : minimo,
  );
  const [escopo, setEscopo] = useState<Escopo>('proprios');
  const [permissoes, setPermissoes] = useState<ReadonlySet<Permissao>>(
    () =>
      new Set(
        permissoesPermitidas === null
          ? VERBOS_DE_PARTIDA
          : VERBOS_DE_PARTIDA.filter((p) => permissoesPermitidas.includes(p)),
      ),
  );
  const [erro, setErro] = useState<string | null>(null);
  const [criando, setCriando] = useState(false);

  function limparErro() {
    if (erro) setErro(null);
  }

  // A trava do grau, avaliada contra o valor ESCOLHIDO — ver o docblock do
  // arquivo, item 2. `Number.isInteger` porque o campo é digitável e um campo
  // numérico vazio devolve `NaN`.
  const grauValido = Number.isInteger(nivel) && criacao.podeCriarCargoNoGrau(nivel);

  async function criar() {
    if (criando) return; // trava de voo — mesmo padrão de `CriacaoInline`.
    const limpo = nome.trim();
    if (limpo === '') {
      setErro('Informe o nome do cargo.');
      return;
    }
    // Item 3 do docblock: a MESMA pergunta ao MESMO predicado, agora antes da
    // mutação. O botão já está `disabled` quando isto é falso; esta linha é o
    // que garante que continue verdade se o botão mudar um dia.
    if (!grauValido) {
      setErro(`Escolha um grau a partir de ${minimo} — os mais fortes estão fora do seu alcance.`);
      return;
    }
    setCriando(true);
    try {
      await aoCriar({
        nome: limpo,
        nivel,
        escopo,
        // A ordem que vai para o banco é a de `PERMISSOES` (a mesma do enum
        // `public.permissao_cargo`), nunca a de marcação — igual a
        // `EditorDeCargo.salvar()`.
        permissoes: PERMISSOES.filter((p) => permissoes.has(p)),
      });
      aoFechar();
    } catch (e) {
      setErro(mensagemDoBanco(e));
    } finally {
      setCriando(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-[18px]"
      onSubmit={(e) => {
        e.preventDefault();
        void criar();
      }}
    >
      {/* A pill da origem (canvas `:25`). Diz de onde o clique veio, para o
          grau pré-preenchido não parecer um número tirado do nada. */}
      <p className="flex flex-wrap items-center gap-2 text-[11px] text-text-muted">
        <span
          className={cn(
            'inline-flex min-h-6 items-center rounded-pill bg-accent-soft px-2.5',
            'text-[10.5px] font-semibold text-accent-strong',
          )}
        >
          {origem.de}
        </span>
      </p>

      <Input
        id={idNome}
        data-foco-inicial
        label="Nome do cargo"
        value={nome}
        autoComplete="off"
        disabled={criando}
        placeholder="ex.: Coordenador de Operações"
        onChange={(e) => {
          limparErro();
          setNome(e.target.value);
        }}
      />

      <div>
        <div className="mb-1.5 flex flex-wrap items-baseline gap-2">
          <label htmlFor={idNivel} className="text-sm font-medium text-text-secondary">
            Grau
          </label>
          <span className="text-[11px] text-text-muted">1 é o mais forte</span>
        </div>
        <StepperDeGrau
          id={idNivel}
          nivel={nivel}
          min={minimo}
          // ⚠️ AQUI mora a trava editável. O stepper não compara nada por conta
          // própria: ele pergunta ao predicado se o valor que o clique
          // produziria é permitido. Trocar isto por `n >= minimo` seria
          // recopiar a 0045 num terceiro lugar.
          podeUsar={(n) => criacao.podeCriarCargoNoGrau(n)}
          aoMudar={(proximo) => {
            limparErro();
            setNivel(proximo);
          }}
          ladoDireito={
            <p className="min-w-[10rem] flex-1 text-[11px] leading-relaxed text-text-muted">
              Veio preenchido da posição onde você clicou — pode trocar, inclusive para um grau que
              ainda não existe (4, 6, 7…).
            </p>
          }
        />
        {!grauValido && (
          <p role="alert" className="mt-1.5 text-[11px] leading-snug text-negative">
            Grau fora do seu alcance: você só cria cargo a partir do grau {minimo}.
          </p>
        )}
      </div>

      <CampoDeEscopo
        escopo={escopo}
        escoposPermitidos={escoposPermitidos}
        aoEscolher={(valor) => {
          limparErro();
          setEscopo(valor);
        }}
      />

      {/* 🔴 A `className` mudou de sentido (matriz, Task 12): antes ela punha
          os DOIS GRUPOS lado a lado (`grid grid-cols-1 gap-x-4 sm:grid-cols-2`);
          agora ela é a largura mínima da TABELA dentro do `overflow-x-auto` —
          mantê-la como grade criaria uma grade dentro de uma tabela. */}
      <CampoDePermissoes
        permissoes={permissoes}
        permissoesPermitidas={permissoesPermitidas}
        className="min-w-[min(520px,100%)]"
        aoDefinir={(proximo) => {
          limparErro();
          setPermissoes(proximo);
        }}
      />

      {erro && (
        <p role="alert" className="text-sm text-negative">
          {erro}
        </p>
      )}

      {/* O rodapé vive DENTRO do formulário (e não no slot `footer` do
          `Dialog`) porque o botão principal é o `submit` dele — Enter no campo
          de nome tem de criar o cargo, e um botão fora do `<form>` não é
          submit de nada. */}
      <div className="flex flex-wrap gap-2">
        {/* O botão NOMEIA O CONTEXTO (canvas `:131`): "Criar cargo no grau 3",
            não "Salvar". Quem lê o botão sabe o que vai acontecer sem voltar
            ao campo. WCAG 2.5.3 de graça: o nome acessível É o texto visível,
            sem `aria-label` por cima. */}
        <Button type="submit" className="flex-1" disabled={criando || !grauValido}>
          {criando ? 'Criando…' : `Criar cargo no grau ${Number.isInteger(nivel) ? nivel : minimo}`}
        </Button>
        <Button type="button" variant="secondary" disabled={criando} onClick={aoFechar}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
