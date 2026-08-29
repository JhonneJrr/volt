/**
 * A FAIXA de primeiro uso da Hierarquia (spec B7.1) — e só ela.
 *
 * ── Por que este arquivo existe, e por que só tem um estado ─────────────────
 * Os outros três estados do B7 já têm dono: `EstadoCarregando`, `EstadoErro` e
 * `EstadoVazio` moram em `../components/EstadosDaTela.tsx` (extraídos pelo
 * plano A2) e são o idioma de estado do Volt Empresa inteiro. O plano A3a
 * proíbe explicitamente criar um QUARTO idioma, então nada aqui reimplementa
 * "carregando" ou "erro" — `HierarquiaPage` já usa os de lá nos dois branches
 * (grade e lista), e o `EstadoVazio` de lá é reusado logo abaixo para o caso
 * de quem não pode criar cargo.
 *
 * O que faltava era o PRIMEIRO USO: uma empresa recém-criada não tem cargo
 * nenhum, então a matriz não tem eixo vertical — a grade desenha colunas
 * cruzando uma única faixa "Sem cargo definido" e a tela parece quebrada, que
 * foi exatamente a reclamação do dono ("vazia e espalhada", "faixas vazias").
 * Um estado vazio de uma linha não resolve isso: o que falta ali não é dado
 * para exibir, é a estrutura que ninguém montou ainda.
 *
 * ── ⚠️ ISTO É UMA FAIXA, NÃO UMA TELA. A decisão do dono, e por quê ─────────
 * A primeira versão SUBSTITUÍA a matriz inteira por um convite. A revisão
 * mediu o buraco: a régua de entrada é "nenhum GRAU", não "empresa vazia" —
 * e uma empresa pode ter 40 pessoas e zero cargos (a Edge Function
 * `criar-funcionario` aceita cargo nulo, e a própria lista cria pessoa assim).
 * Substituir a tela transformava as 40 numa frase de contagem; somado à Tarefa
 * 4, que corta as abas, a empresa ficaria SEM CAMINHO NENHUM para ver ou
 * admitir pessoa.
 *
 * O dono decidiu, vendo o desenho: **a orientação vira uma faixa no topo, e a
 * LISTA de pessoas fica logo abaixo** (é `HierarquiaPage` que monta o par).
 * Nada é escondido. Empresa recém-criada vê a faixa com pouca coisa embaixo;
 * empresa de 40 pessoas sem cargo vê a faixa E as 40.
 *
 * Isso muda o que a faixa precisa hospedar. Antes ela carregava os DOIS
 * formulários, porque era a tela inteira. Agora ela carrega só o do CARGO:
 *
 * - **Cargo** não tem outro caminho neste estado. O gatilho de cargo da lista
 *   vive no bloco "Graus e cargos", que itera as faixas de `montarMatriz` — e
 *   sem cargo nenhum não há faixa nenhuma. Sem este formulário, criar o
 *   primeiro cargo seria impossível pela Hierarquia. Ele fica aqui, com um
 *   `<select>` de grau, que é a única peça deste arquivo que não deriva a
 *   posição da tela.
 * - **Setor e pessoa** têm caminho: são os gatilhos que a lista logo abaixo já
 *   desenha ("Novo setor" no fim dos grupos, "Nova pessoa" em cada grupo).
 *   Repeti-los aqui seria a mesma ação duas vezes na mesma tela.
 *
 * E os campos ficam DIRETO na faixa, sem o popover do `CriacaoInline`: numa
 * grade de 2-3 faixas o painel (~155px + margens) é mais alto que a tabela
 * inteira e não cabe de lado nenhum (medido na Tarefa 2). O portal em
 * `CriacaoInline` foi oferecido ao dono e RECUSADO nesta fase.
 *
 * ── As travas são as MESMAS da grade e da lista ─────────────────────────────
 * Nada de autoridade é decidido aqui: tudo vem de `CriacaoNaHierarquia`
 * (`autoridadeDeCriacao.ts`), o MESMO objeto que `HierarquiaPage` monta uma vez
 * e passa para `GradeHierarquia` e `ListaHierarquia`. Uma segunda cópia da
 * regra divergiria em silêncio, e "a UI não pode oferecer o que o servidor vai
 * negar" foi um Critical da Fase 6.
 *
 * ── O mockup NÃO cobre este estado ──────────────────────────────────────────
 * `matriz-v2.html` desenha só a matriz povoada — não há primeiro uso, erro nem
 * carregamento nele. A linguagem visual daqui é derivada do que está ao redor:
 * `GlassCard` (a superfície que `AbaCargos`/`AbaSetores` já usam), `Input`/
 * `Button` do design system e `CLASSE_SELECT_VIDRO` (o mesmo `<select>` nativo
 * de `AddMetaDialog`/`DialogoCriarFuncionario`). Nenhum vocabulário visual novo
 * foi inventado.
 *
 * ── Prazo de validade, registrado de propósito ──────────────────────────────
 * O dono decidiu que toda empresa vai passar a nascer com um cargo "Admin"
 * (renomeável), com preenchimento retroativo — migration, fase própria, ANTES
 * da Tarefa 4. Quando aquilo estiver em produção este estado fica quase
 * inalcançável e some com evidência. Até lá ele protege as empresas que já
 * existem hoje com zero cargos.
 */
import { useId, useState } from 'react';
import { Button, GlassCard, Input, cn } from '../../../components/ui';
import { CLASSE_SELECT_VIDRO } from '../../../components/ui/utils';
import { mensagemDoBanco } from '../../../lib/onboarding';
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

/**
 * Nenhum GRAU — ou seja, nenhum cargo. `montarMatriz` deriva as faixas dos
 * cargos, então sem cargo a única faixa possível é a "Sem cargo definido"
 * (`nivel === null`), que não é um grau: é o canto de quem não foi posicionado.
 */
// oxlint-disable-next-line react/only-export-components -- predicado puro exportado de propósito (mesmo padrão de `lerVisaoLembrada` em ListaHierarquia.tsx): `HierarquiaPage` decide o branch com ele, sem passar pelo React.
export function hierarquiaSemGraus(matriz: MatrizDaHierarquia): boolean {
  return !matriz.faixas.some((faixa) => faixa.nivel !== null);
}

/**
 * ── A RÉGUA: o eixo VERTICAL não existe ─────────────────────────────────────
 * É `hierarquiaSemGraus`, e só ela. Sem nenhum grau a matriz não tem o eixo que
 * dá nome à tela — a grade sairia como colunas de setor cruzando uma única
 * faixa "Sem cargo definido". É o estado de toda empresa recém-criada (o
 * onboarding cria espaço e pessoas, nunca cargos).
 *
 * "Sem setor" NÃO entra na régua, de propósito: uma empresa com zero setores
 * mas com graus reais desenha uma matriz de UMA coluna que continua verdadeira
 * e útil, e o gatilho de criar setor está bem ali.
 *
 * ⚠️ Esta régua **não** diz nada sobre quantas pessoas existem, e é por isso
 * que o estado é uma FAIXA e não uma tela — ver o docblock do topo.
 */
// oxlint-disable-next-line react/only-export-components -- é ESTA que `HierarquiaPage` chama para decidir o branch; mesmo par de `hierarquiaSemGraus` acima.
export function hierarquiaEmPrimeiroUso(matriz: MatrizDaHierarquia): boolean {
  return hierarquiaSemGraus(matriz);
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
    if (criando) return; // trava de voo — mesmo padrão de `CriacaoInline`.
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
      className="flex flex-wrap items-start gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void salvar();
      }}
    >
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
      {/* `data-criacao` pela MESMA convenção dos gatilhos da grade e da lista —
          é um ponto de criação como os outros. Não há colisão com as varreduras
          `[data-hierarquia] [data-criacao]`: a da grade só roda em modo grade
          (onde esta faixa não existe, porque grade e faixa são exclusivas), e a
          da lista ancora numa contagem que inclui esta. */}
      <Button type="submit" className="self-end" disabled={criando} data-criacao="cargo">
        {criando ? 'Criando…' : 'Criar cargo'}
      </Button>
    </form>
  );
}

/**
 * A faixa de primeiro uso. Fica no TOPO, com a lista de pessoas logo abaixo —
 * `HierarquiaPage` monta o par. Ver o docblock do arquivo para o porquê de ela
 * não substituir mais a tela.
 */
export function FaixaDePrimeiroUso({
  matriz,
  criacao,
}: {
  matriz: MatrizDaHierarquia;
  criacao: CriacaoNaHierarquia;
}) {
  // `flatMap` com objeto novo, e não `filter`: é o que estreita `setorId` de
  // `UUID | null` para `UUID` sem `as` — `filter` não muda o tipo do elemento,
  // e um cast num `| null` é exatamente onde um nulo passa calado (achado da
  // auto-revisão da Tarefa 2, mesma armadilha).
  const setoresJaCriados = matriz.colunas.flatMap((coluna) =>
    coluna.setorId !== null ? [{ setorId: coluna.setorId, nome: coluna.nome, cor: coluna.cor }] : [],
  );
  const grausOfertados = ESCADA_DE_GRAUS.filter((g) => criacao.podeCriarCargoNoGrau(g));
  const ofereceCargo = grausOfertados.length > 0;

  return (
    <GlassCard padding="md" data-primeiro-uso className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-base font-semibold text-text-primary">
          Sua empresa ainda não tem cargos.
        </h2>
        <p className="text-sm text-text-secondary">
          O grau do cargo é o que diz quanta autoridade cada pessoa tem. Sem nenhum, a Hierarquia
          não tem como ordenar quem está onde — todo mundo aparece abaixo, sem cargo. Crie o
          primeiro e a matriz de graus aparece.
        </p>
      </div>

      {/* Quem não alcança `cargos_insert` não recebe formulário — a MESMA regra
          dos gatilhos da grade e da lista ("se o servidor vai negar, não
          aparece"). Sobra a frase honesta, no idioma de estado vazio que o A2
          extraiu, sem inventar um quarto. */}
      {ofereceCargo ? (
        <FormularioDeCargo graus={[...grausOfertados]} aoCriar={criacao.aoCriarCargo} />
      ) : (
        <EstadoVazio>
          Peça a quem é dono da empresa para criar o primeiro cargo.
        </EstadoVazio>
      )}

      {/* ── "Setores já criados" ────────────────────────────────────────────
          Orientação, não navegação: são `<span>`, não botões. O caminho para o
          painel de um setor é o cabeçalho do grupo na lista logo abaixo, que é
          um `<button>` com o MESMO nome acessível — dois botões com o mesmo
          nome na mesma tela seriam ambíguos para leitor de tela e para busca
          por papel. O que este bloco entrega é o retorno da criação: criar um
          setor pela lista faz ele aparecer aqui em cima na mesma hora, sem
          recarregar, e a faixa deixa de dizer só o que falta. */}
      {setoresJaCriados.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm text-text-muted">
          <span>Setores já criados:</span>
          {setoresJaCriados.map((setor) => (
            <span
              key={setor.setorId}
              data-setor-criado={setor.setorId}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-glass-sm border border-border-glass',
                'bg-surface px-2.5 py-1 text-sm font-semibold text-text-primary',
              )}
            >
              <span
                aria-hidden
                className="h-2 w-2 shrink-0 rounded-pill"
                style={{ backgroundColor: corDoSetor({ id: setor.setorId, cor: setor.cor }) }}
              />
              {setor.nome}
            </span>
          ))}
        </p>
      )}
    </GlassCard>
  );
}
