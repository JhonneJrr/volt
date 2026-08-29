/**
 * O estado de PRIMEIRO USO da Hierarquia (spec B7.1) — e só ele.
 *
 * ── Por que este arquivo existe, e por que só tem um estado ─────────────────
 * Os outros três estados do B7 já têm dono: `EstadoCarregando`, `EstadoErro` e
 * `EstadoVazio` moram em `../components/EstadosDaTela.tsx` (extraídos pelo
 * plano A2) e são o idioma de estado do Volt Empresa inteiro. O plano A3a
 * proíbe explicitamente criar um QUARTO idioma, então nada aqui reimplementa
 * "carregando" ou "erro" — `HierarquiaPage` já usa os de lá nos dois branches
 * (grade e lista), e o `EstadoVazio` de lá é reusado logo abaixo para o caso
 * de quem não pode criar nada.
 *
 * O que faltava era o PRIMEIRO USO: uma empresa recém-criada não tem cargo
 * nenhum, então a matriz não tem eixo vertical — a grade desenha colunas com
 * uma única faixa "Sem cargo definido" e a tela parece quebrada, que foi
 * exatamente a reclamação do dono ("vazia e espalhada", "faixas vazias"). Um
 * estado vazio de uma linha não resolve isso: o que falta ali não é dado para
 * exibir, é a estrutura que ninguém montou ainda.
 *
 * ── DECISÃO DO DONO (28/08), vendo o desenho: a tela de convite HOSPEDA a
 *    criação ───────────────────────────────────────────────────────────────
 * Os gatilhos da grade e da lista abrem o popover do `CriacaoInline`. Numa
 * grade de 2-3 faixas — que é exatamente a empresa recém-criada — a tabela
 * inteira é MAIS CURTA que o painel (~155px + margens), então ele não cabe nem
 * para baixo nem para cima e qualquer regra estática só escolhe onde estourar
 * (medido na Tarefa 2, ver `criacao-na-grade.spec.ts`). Levado ao dono, ele
 * escolheu: no primeiro uso os campos ficam DIRETO na tela de convite, sem
 * popover ancorado em célula nenhuma. É o que os dois formulários abaixo são.
 *
 * Ressalva que ele aceitou explicitamente: isto resolve a grade curta VAZIA,
 * não toda grade curta — uma empresa pequena já povoada segue com o painel
 * passando um pouco da borda de baixo. Dívida aceita; o portal em
 * `CriacaoInline` foi oferecido e RECUSADO nesta fase (o componente é
 * compartilhado por outras três telas).
 *
 * ── As travas são as MESMAS da grade e da lista ─────────────────────────────
 * Nada de autoridade é decidido aqui: tudo vem de `CriacaoNaHierarquia`
 * (`autoridadeDeCriacao.ts`), o MESMO objeto que `HierarquiaPage` monta uma vez
 * e passa para `GradeHierarquia` e `ListaHierarquia`. Uma segunda cópia da
 * regra divergiria em silêncio, e "a UI não pode oferecer o que o servidor vai
 * negar" foi um Critical da Fase 6.
 *
 * ── O mockup NÃO cobre este estado ──────────────────────────────────────────
 * `matriz-v2.html` desenha só a matriz povoada — não há tela de primeiro uso,
 * de erro nem de carregamento nele. A linguagem visual daqui é derivada do que
 * está ao redor: `GlassCard` (a superfície que `AbaCargos`/`AbaSetores` já
 * usam), `Input`/`Button` do design system e `CLASSE_SELECT_VIDRO` (o mesmo
 * `<select>` nativo de `AddMetaDialog`/`DialogoCriarFuncionario`). Nenhum
 * vocabulário visual novo foi inventado.
 */
import { useId, useState } from 'react';
import { Button, GlassCard, Input, cn } from '../../../components/ui';
import { CLASSE_SELECT_VIDRO } from '../../../components/ui/utils';
import { mensagemDoBanco } from '../../../lib/onboarding';
import type { UUID } from '../../../types';
import { EstadoVazio } from '../components/EstadosDaTela';
import type { CriacaoNaHierarquia } from './autoridadeDeCriacao';
import { corDoSetor } from './corDoSetor';
import type { MatrizDaHierarquia } from './montarMatriz';

/**
 * A escada de graus oferecida no primeiro cargo — a MESMA do mockup aprovado
 * (`matriz-v2.html` desenha as faixas 1, 3, 5, 7 e 9). Não é um limite do
 * banco: `cargos.nivel` aceita qualquer inteiro, e o editor de cargo continua
 * sendo um campo numérico livre. É uma escada com folga entre os degraus, para
 * a primeira estrutura da empresa nascer com espaço para encaixar níveis
 * intermediários depois sem renumerar nada.
 */
const ESCADA_DE_GRAUS = [1, 3, 5, 7, 9] as const;

function rotuloDoGrau(nivel: number): string {
  if (nivel === ESCADA_DE_GRAUS[0]) return `Grau ${nivel} — o mais forte`;
  if (nivel === ESCADA_DE_GRAUS[ESCADA_DE_GRAUS.length - 1]) return `Grau ${nivel} — o mais simples`;
  return `Grau ${nivel}`;
}

/** Nenhum setor de verdade — só a coluna fantasma "Sem setor" (`setorId` nulo). */
// oxlint-disable-next-line react/only-export-components -- predicado puro exportado de propósito (mesmo padrão de `lerVisaoLembrada` em ListaHierarquia.tsx): `HierarquiaPage` e o teste dos estados precisam dele sem passar pelo React.
export function hierarquiaSemSetores(matriz: MatrizDaHierarquia): boolean {
  return !matriz.colunas.some((coluna) => coluna.setorId !== null);
}

/**
 * Nenhum GRAU — ou seja, nenhum cargo. `montarMatriz` deriva as faixas dos
 * cargos, então sem cargo a única faixa possível é a "Sem cargo definido"
 * (`nivel === null`), que não é um grau: é o canto de quem não foi posicionado.
 */
// oxlint-disable-next-line react/only-export-components -- mesmo par de `hierarquiaSemSetores` acima.
export function hierarquiaSemGraus(matriz: MatrizDaHierarquia): boolean {
  return !matriz.faixas.some((faixa) => faixa.nivel !== null);
}

/**
 * ── A RÉGUA DO PRIMEIRO USO: o eixo VERTICAL não existe ─────────────────────
 * É `hierarquiaSemGraus`, e só ela. Sem nenhum grau a matriz não tem o eixo que
 * dá nome à tela — sobra a casca: colunas de setor cruzando uma única faixa
 * "Sem cargo definido". É o estado de toda empresa recém-criada (o trigger
 * `handle_new_user`/o onboarding criam espaço e pessoas, nunca cargos).
 *
 * "Sem setor" NÃO entra na régua de propósito. Uma empresa com zero setores mas
 * com graus reais desenha uma matriz de UMA coluna que continua verdadeira e
 * útil (as pessoas aparecem, ordenadas por autoridade), e o gatilho de criar
 * setor está bem ali — substituí-la por um convite ESCONDERIA gente que já
 * existe. Já sem grau nenhum não há o que esconder: ninguém está posicionado.
 *
 * O convite, esse sim, olha os dois eixos: ele só oferece "primeiro setor"
 * quando não há setor nenhum (`hierarquiaSemSetores`), senão convidaria a criar
 * o que já existe.
 */
// oxlint-disable-next-line react/only-export-components -- é ESTA que `HierarquiaPage` chama para decidir o branch; mesmo par das duas acima.
export function hierarquiaEmPrimeiroUso(matriz: MatrizDaHierarquia): boolean {
  return hierarquiaSemGraus(matriz);
}

/** Quantas pessoas a matriz já conhece — a soma das colunas. */
function totalDePessoas(matriz: MatrizDaHierarquia): number {
  return matriz.colunas.reduce((soma, coluna) => soma + coluna.quantidade, 0);
}

function FormularioDeSetor({ aoCriar }: { aoCriar: (nome: string) => Promise<void> }) {
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [criando, setCriando] = useState(false);
  const idCampo = useId();

  async function salvar() {
    if (criando) return; // trava de voo — mesmo padrão de `CriacaoInline`.
    const limpo = nome.trim();
    if (limpo === '') {
      setErro('Informe o nome do setor.');
      return;
    }
    setCriando(true);
    try {
      await aoCriar(limpo);
      setNome('');
      setErro(null);
    } catch (e) {
      setErro(mensagemDoBanco(e));
    } finally {
      setCriando(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void salvar();
      }}
    >
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-[12rem] flex-1">
          <Input
            id={idCampo}
            label="Nome do setor"
            value={nome}
            autoComplete="off"
            disabled={criando}
            placeholder="Comercial"
            onChange={(e) => {
              setNome(e.target.value);
              if (erro) setErro(null);
            }}
            error={erro ?? undefined}
          />
        </div>
        {/* `self-end` alinha o botão à base do campo, que tem rótulo acima. */}
        {/* `data-criacao` pela MESMA convenção dos gatilhos da grade e da
            lista — é um ponto de criação como os outros. Não há colisão com as
            varreduras `[data-hierarquia] [data-criacao]` daqueles dois: as três
            superfícies são mutuamente exclusivas por construção (o convite só
            existe quando não há grau, e aí nem grade nem lista são montadas). */}
        <Button type="submit" className="self-end" disabled={criando} data-criacao="setor">
          {criando ? 'Criando…' : 'Criar setor'}
        </Button>
      </div>
    </form>
  );
}

function FormularioDeCargo({
  graus,
  aoCriar,
}: {
  graus: number[];
  aoCriar: (nivel: number, nome: string) => Promise<void>;
}) {
  const [nome, setNome] = useState('');
  // `?? ESCADA_DE_GRAUS[0]` só existe para o TypeScript: o componente só é
  // montado com `graus.length > 0` (ver `ofereceCargo` no chamador).
  const [nivel, setNivel] = useState<number>(graus[0] ?? ESCADA_DE_GRAUS[0]);
  const [erro, setErro] = useState<string | null>(null);
  const [criando, setCriando] = useState(false);
  const idNome = useId();
  const idGrau = useId();

  async function salvar() {
    if (criando) return;
    const limpo = nome.trim();
    if (limpo === '') {
      setErro('Informe o nome do cargo.');
      return;
    }
    setCriando(true);
    try {
      await aoCriar(nivel, limpo);
      setNome('');
      setErro(null);
    } catch (e) {
      setErro(mensagemDoBanco(e));
    } finally {
      setCriando(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void salvar();
      }}
    >
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-[12rem] flex-1">
          <Input
            id={idNome}
            label="Nome do cargo"
            value={nome}
            autoComplete="off"
            disabled={criando}
            placeholder="Diretora"
            onChange={(e) => {
              setNome(e.target.value);
              if (erro) setErro(null);
            }}
            error={erro ?? undefined}
          />
        </div>
        <div className="flex min-w-[11rem] flex-col gap-1.5">
          <label htmlFor={idGrau} className="text-sm font-medium text-text-secondary">
            Grau
          </label>
          <select
            id={idGrau}
            className={CLASSE_SELECT_VIDRO}
            value={String(nivel)}
            disabled={criando}
            onChange={(e) => setNivel(Number(e.target.value))}
          >
            {graus.map((g) => (
              <option key={g} value={g}>
                {rotuloDoGrau(g)}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" className="self-end" disabled={criando} data-criacao="cargo">
          {criando ? 'Criando…' : 'Criar cargo'}
        </Button>
      </div>
    </form>
  );
}

/**
 * O convite de primeiro uso. Substitui a matriz (grade OU lista) enquanto
 * `hierarquiaEmPrimeiroUso` for verdade — ver a régua no docblock dela.
 *
 * ⚠️ Enquanto este estado está na tela, as PESSOAS que já existem não aparecem
 * uma a uma (elas estariam todas na faixa "Sem cargo definido", que é
 * justamente a casca que este estado substitui). Por isso a contagem delas é
 * dita em texto, com todas as letras: esconder gente em silêncio seria pior
 * que mostrar a casca. Criar o primeiro cargo desfaz o estado e traz todo
 * mundo de volta. Os SETORES, esses, continuam na tela e clicáveis — ver o
 * bloco "Setores já criados" abaixo e o porquê dele.
 */
export function PrimeiroUsoDaHierarquia({
  matriz,
  criacao,
  aoAbrirSetor,
}: {
  matriz: MatrizDaHierarquia;
  criacao: CriacaoNaHierarquia;
  /** O MESMO handler que a grade e a lista usam — abre o painel de Setor. */
  aoAbrirSetor: (setorId: UUID) => void;
}) {
  const semSetores = hierarquiaSemSetores(matriz);
  // `flatMap` com objeto novo, e não `filter`: é o que estreita `setorId` de
  // `UUID | null` para `UUID` sem `as` — `filter` não muda o tipo do elemento,
  // e um cast num `| null` é exatamente onde um nulo passa calado (achado da
  // auto-revisão da Tarefa 2, mesma armadilha).
  const setoresJaCriados = matriz.colunas.flatMap((coluna) =>
    coluna.setorId !== null
      ? [{ setorId: coluna.setorId, nome: coluna.nome, cor: coluna.cor, quantidade: coluna.quantidade }]
      : [],
  );
  const pessoas = totalDePessoas(matriz);
  const ofereceSetor = semSetores && criacao.podeCriarSetor;
  const grausOfertados = ESCADA_DE_GRAUS.filter((g) => criacao.podeCriarCargoNoGrau(g));
  const ofereceCargo = grausOfertados.length > 0;

  return (
    <GlassCard padding="lg" data-primeiro-uso className="flex max-w-2xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h2 className="font-display text-lg font-semibold text-text-primary">
          Sua empresa está começando.
        </h2>
        <p className="text-sm text-text-secondary">
          A Hierarquia cruza dois eixos: o <strong className="font-semibold">setor</strong>, que diz
          onde a pessoa trabalha, e o <strong className="font-semibold">grau</strong>, que diz quanta
          autoridade o cargo dela tem. Nenhum cargo foi criado ainda, então não há o que cruzar.
        </p>
        {pessoas > 0 && (
          <p className="text-sm text-text-secondary">
            {pessoas === 1
              ? '1 pessoa já está na empresa, ainda sem cargo.'
              : `${pessoas} pessoas já estão na empresa, ainda sem cargo.`}{' '}
            Elas voltam a aparecer aqui assim que existir um grau.
          </p>
        )}
      </div>

      {ofereceSetor && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-text-primary">Crie o primeiro setor</h3>
          <FormularioDeSetor aoCriar={criacao.aoCriarSetor} />
        </div>
      )}

      {/* ── O QUE JÁ EXISTE CONTINUA NA TELA, E CONTINUA ALCANÇÁVEL ──────────
          Sem isto o convite tem dois defeitos reais, os dois medidos:
          (1) criar o primeiro setor pelo formulário acima não deixa RASTRO
              nenhum na tela — o campo esvazia e nada aparece, então a ação
              principal desta tela não dá retorno;
          (2) um setor que já existe fica sem caminho para o painel dele
              enquanto o convite estiver de pé (a grade, que era o caminho,
              foi substituída).
          O chip usa o MESMO vocabulário do cabeçalho de grupo da lista —
          ponto na cor do setor, nome, contagem — e o MESMO `aoAbrirSetor` da
          grade e da lista. Assim que houver um cargo, o convite sai de cena e
          o caminho normal volta. */}
      {setoresJaCriados.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-text-primary">Setores já criados</h3>
          <ul className="flex flex-wrap gap-1.5">
            {setoresJaCriados.map((setor) => {
              const rotuloQuantidade = setor.quantidade === 1 ? '1 pessoa' : `${setor.quantidade} pessoas`;
              return (
                <li key={setor.setorId}>
                  <button
                    type="button"
                    onClick={() => aoAbrirSetor(setor.setorId)}
                    aria-label={`Setor ${setor.nome}, ${rotuloQuantidade}`}
                    className={cn(
                      'flex min-h-11 items-center gap-2 rounded-glass-sm border border-border-glass',
                      'bg-surface px-3 py-2 text-left shadow-glass-sm transition-colors',
                      'duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
                      'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                    )}
                  >
                    <span
                      aria-hidden
                      className="h-2.5 w-2.5 shrink-0 rounded-pill"
                      style={{ backgroundColor: corDoSetor({ id: setor.setorId, cor: setor.cor }) }}
                    />
                    <span className="text-sm font-semibold text-text-primary">{setor.nome}</span>
                    <span className="text-xs text-text-muted">{rotuloQuantidade}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {ofereceCargo && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-text-primary">
            {ofereceSetor ? 'E o primeiro cargo' : 'Crie o primeiro cargo'}
          </h3>
          <FormularioDeCargo graus={[...grausOfertados]} aoCriar={criacao.aoCriarCargo} />
        </div>
      )}

      {/* Quem não alcança nenhum dos dois não recebe formulário nenhum — a
          MESMA regra dos gatilhos da grade e da lista ("se o servidor vai
          negar, não aparece"). Sobra a frase honesta, no idioma de estado
          vazio que o A2 extraiu, sem inventar um quarto. */}
      {!ofereceSetor && !ofereceCargo ? (
        <EstadoVazio>
          A hierarquia da empresa ainda não foi montada. Peça a quem é dono para criar o primeiro
          setor e o primeiro cargo.
        </EstadoVazio>
      ) : (
        <p className="text-sm text-text-muted">A hierarquia aparece assim que houver o que mostrar.</p>
      )}
    </GlassCard>
  );
}
