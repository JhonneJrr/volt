import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, Plus } from 'lucide-react';
import { Badge, Button, GlassCard, cn } from '../../../components/ui';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { gastoPorSetor } from '../../../lib/agregacao';
import {
  useApagarCargo,
  useCargos,
  useCriarCargo,
  useCriarSetor,
  useSetores,
  useTransacoes,
  useVinculos,
} from '../../../lib/hooks';
import {
  PERMISSOES,
  ROTULO_ESCOPO,
  ROTULO_PERMISSAO,
  cargoNaoMaiorQue,
  escoposAoAlcance,
} from '../../../lib/permissoes';
import type { Escopo, Permissao } from '../../../lib/permissoes';
import { useAtualizarCargo } from '../../../lib/hooks';
import { mensagemDoBanco } from '../../../lib/onboarding';
import type { Cargo, EntradaDeCargo, Setor } from '../../../lib/services/hierarquia';
import type { VinculoDoMembro } from '../../../lib/services/espacos';
import type { UUID } from '../../../types';
import { CategoriasDoSetor } from '../components/CategoriasDoSetor';
import { CriacaoInline } from '../components/CriacaoInline';
import { DialogoCriarFuncionario } from '../components/DialogoCriarFuncionario';
import { EditorDeCargo } from '../components/EditorDeCargo';
import { EstadoCarregando, EstadoErro, EstadoVazio } from '../components/EstadosDaTela';
import { FaixaDeResumo } from '../components/FaixaDeResumo';
import { ConfirmDialog } from '../../gastos/components/ConfirmDialog';
import {
  autoridadeDeCriacao,
  podeCriarCargoNoGrau,
  type CriacaoNaHierarquia,
  type OrigemDoCargoNovo,
} from '../hierarquia/autoridadeDeCriacao';
import { ArrastarNaHierarquia } from '../hierarquia/ArrastarNaHierarquia';
import { DialogoCriarCargo } from '../hierarquia/DialogoCriarCargo';
import type { QuemOlha } from '../hierarquia/destinosDoArrasto';
import { FaixaDePrimeiroUso, hierarquiaEmPrimeiroUso } from '../hierarquia/EstadosDaHierarquia';
import { RotuloDeMicroprocesso } from '../components/RotuloDeMicroprocesso';
import { GradeHierarquia } from '../hierarquia/GradeHierarquia';
import { ListaHierarquia } from '../hierarquia/ListaHierarquia';
import { useVisaoDaHierarquia } from '../hierarquia/visaoDaHierarquia';
import type { MatrizDaHierarquia } from '../hierarquia/montarMatriz';
import { PainelDeCargo } from '../hierarquia/PainelDeCargo';
import { PainelDePessoa } from '../hierarquia/PainelDePessoa';
import { PainelDeSetor } from '../hierarquia/PainelDeSetor';
import { PainelHierarquia, type SelecaoDoPainel } from '../hierarquia/PainelHierarquia';
import { cargosVisiveis, setoresVisiveis } from '../hierarquia/recortePorQuemOlha';
import { useMatrizDaHierarquia } from '../hierarquia/useMatrizDaHierarquia';
import { useMesAtivo } from '../mesAtivoContexto';
import { PessoasPage } from './PessoasPage';

/**
 * A aba Hierarquia (mockup `docs/superpowers/mockups/2026-08-15-empresa/
 * aba-hierarquia.html`) — três cadastros que se encaixam, numa tela só:
 * Pessoas (quem tem conta), Cargos (o que cada função pode) e Setores (o
 * recorte do que ela vê). `paths.empresaPessoas` assume esta página (decisão
 * de estrutura do brief da Task 7, achado G1) — a `PessoasPage` que já
 * existia vira a PRIMEIRA das três abas, sem rota nova nem item de navegação
 * novo (`AppShellEmpresa.tsx` seguia com os mesmos 7 itens neste ponto — a
 * fase "vistas e centro de custo" trouxe o 8º, "Lançamentos", depois).
 *
 * ── A HIERARQUIA É RECORTADA POR QUEM OLHA (brief da Task 7, seção 8) ──────
 * A ROTA É FECHADA (correção do achado Minor 10 da revisão final — o texto
 * anterior dizia que "QUALQUER membro ativo chega a esta aba" e que
 * `gerir_pessoas` "não é o único jeito de chegar aqui", e as duas afirmações
 * são falsas). Quem monta esta página é `RotaHierarquia`
 * (`routes/router.tsx:128-138`): ela lê `useEspacosOndeGerencio` e redireciona
 * para o Painel quem não estiver em `espacos_onde_posso` — ou seja, entra o
 * DONO ou quem tem `gerir_pessoas`, e mais ninguém. O "não-dono" desta tela é
 * sempre um GERENTE DELEGADO, nunca um analista qualquer, e é isso que
 * sustenta o raciocínio do recorte abaixo.
 *
 * O dono vê a empresa inteira, nas três abas. Quem não é dono vê uma versão
 * RECORTADA da MESMA aba — nunca uma rota separada, nunca uma "aba própria"
 * de verdade: é o pedido do dono ("separar a aba do dono e a do
 * funcionário/gerente"), e o brief é explícito que isso significa recorte,
 * não duas telas. O recorte espelha a regra que já vale no
 * SERVIDOR (Edge Function `criar-funcionario`, onda de correção das Tasks
 * 4+5): setor igual ao dele ou nulo, cargo com `permissoes` ⊆ as dele e
 * `escopo` ≤ o dele. Aqui ela serve só para não OFERECER o que o servidor
 * recusaria — quem decide de verdade continua sendo o RLS/a Edge Function,
 * nunca esta tela.
 *
 * `useVinculos` (não `useMembros`) é quem sabe isso: `membros_do_espaco`
 * devolve só nome/avatar/papel, de propósito (para nunca expor `perfis`) —
 * `cargo_id`/`setor_id` vêm da leitura direta de `espaco_membros`, que não
 * tem PII nenhuma e por isso não precisa da mesma proteção.
 */

export function HierarquiaPage() {
  const { espacoId, usuarioId } = useEspacoAtivo();
  // `?aba=` (mesmo padrão de `PendenciasPage.tsx`) em vez de `useState` local
  // — Task 14 precisa de deep link direto para `?aba=setores` (a categoria
  // vive dentro do setor, então o teste que prova o vínculo navega direto
  // para lá em vez de clicar na aba).
  const [searchParams, setSearchParams] = useSearchParams();
  const abaParam = searchParams.get('aba');
  const aba: AbaId = ehAbaId(abaParam) ? abaParam : 'pessoas';

  function setAba(nova: AbaId) {
    setSearchParams(
      (prev) => {
        const proximo = new URLSearchParams(prev);
        proximo.set('aba', nova);
        return proximo;
      },
      { replace: true },
    );
  }

  const vinculos = useVinculos(espacoId);
  const cargos = useCargos(espacoId);

  const meuVinculo = vinculos.data?.find((v) => v.usuario_id === usuarioId) ?? null;
  const souDono = meuVinculo?.papel === 'dono';
  const meuCargo = cargos.data?.find((c) => c.id === meuVinculo?.cargo_id) ?? null;
  const meuNivel = meuCargo?.nivel ?? null;
  const gerirCargos = meuCargo?.permissoes.includes('gerir_cargos') ?? false;
  /**
   * Espelho de EXIBIÇÃO das policies `cargos_insert`/`_update`/`_delete`
   * (0045 + 0047). NUNCA a defesa: quem decide é o RLS. Serve para não
   * oferecer o que o servidor recusaria — a mesma regra do recorte de leitura
   * abaixo.
   *
   * Os QUATRO eixos, nunca um subconjunto (achado Critical da revisão da Task
   * 7 no eixo dos verbos; achado Critical da revisão final no eixo do escopo):
   *   1. `gerir_cargos` (verbo);
   *   2. `nivel > meu_nivel` (estritamente abaixo — 0045);
   *   3. `permissoes <@ verbos_do_meu_cargo` (0045);
   *   4. `rank_escopo(escopo) <= rank_escopo(meu_escopo)` (0047).
   * Os eixos 3 e 4 são exatamente `cargoNaoMaiorQue` — por isso ele volta a
   * ser reusado aqui. Na Task 7 ele NÃO foi reusado de propósito, porque o
   * eixo de escopo dele não tinha correspondente na 0045; a 0047 acrescentou
   * esse correspondente, e a razão de não reusar caiu junto.
   *
   * ── SOBRE "VER" E "MEXER" SEREM RÉGUAS DIFERENTES (I2 da revisão final) ───
   * O recorte de LEITURA da lista (`visiveis`, abaixo) usa `cargoNaoMaiorQue`
   * puro; este mirror de ESCRITA usa `cargoNaoMaiorQue` MAIS o verbo e o
   * nível. Logo `possoMexerEm ⇒ cargoNaoMaiorQue`: **nada que o servidor
   * deixaria editar fica escondido da lista** — a direção que importa, e que
   * antes da 0047 não estava garantida (o eixo de escopo podia esconder um
   * cargo que a 0045 deixava editar).
   *
   * A recíproca é falsa DE PROPÓSITO: um cargo pode aparecer na lista e não
   * ser editável — o próprio cargo de quem olha é o caso mais comum (o
   * `nivel` estrito da 0045 é o que impede a auto-promoção). Ele então
   * aparece em `DetalheCargoSomenteLeitura`, que é o comportamento desejado:
   * "ver o cargo do colega" e "mexer no cargo do colega" são autoridades
   * diferentes, e esconder o próprio cargo de quem olha seria pior que
   * mostrá-lo sem controles.
   */
  function possoMexerEm(cargo: Cargo): boolean {
    if (souDono) return true;
    if (!gerirCargos || meuNivel === null) return false;
    if (cargo.nivel <= meuNivel) return false;
    return cargoNaoMaiorQue(cargo, meuCargo);
  }
  /**
   * As TRÊS travas de criação, num lugar só (`autoridadeDeCriacao.ts`, Tarefa
   * 2 do A3a). Antes desta tarefa a de cargo e o `nivelMinimo` viviam aqui
   * inline e a de pessoa vivia em `PessoasPage`; a Tarefa 3 repete as três na
   * gramática da LISTA, e duas cópias de regra de segurança divergem em
   * silêncio. As fórmulas não mudaram — só mudaram de casa.
   */
  const autoridade = autoridadeDeCriacao(souDono, meuCargo);
  const possoCriarCargo = autoridade.cargo;
  const nivelMinimo = autoridade.nivelMinimoDeCargo;
  /** `null` para o dono (sem restrição); para um delegado, os escopos que não
   *  são mais largos que o dele — mirror da perna de escopo da 0047. */
  const escoposPermitidos = souDono ? null : escoposAoAlcance(meuCargo?.escopo ?? null);
  /** `null` para o dono (sem restrição); para um delegado, os MEUS próprios
   *  verbos — mirror da 0045. Calculado UMA VEZ aqui (Tarefa 4 do plano A2)
   *  para `AbaCargos` E `PainelDeCargo` nunca divergirem nesse terceiro eixo
   *  — antes desta tarefa só `AbaCargos` existia, e calculava isto inline. */
  const permissoesPermitidas = souDono ? null : (meuCargo?.permissoes ?? []);
  /**
   * A lista de origem de "Copiar permissões de outro cargo" (spec
   * 2026-09-24-tela-de-cargo-folha §5.3): o MESMO recorte de leitura da lista
   * de cargos — nunca um cargo que quem olha não vê. Para um delegado,
   * `cargoNaoMaiorQue` já põe todo cargo daqui dentro do alcance dele
   * (divergência D-P3 do plano); a interseção de `copiarPermissoesDe` é defesa
   * em profundidade.
   */
  const cargosParaCopiar = cargosVisiveis(cargos.data ?? [], souDono, meuCargo);

  /**
   * Quem está olhando o ARRASTO (Tarefa 2 do plano A3b) — os MESMOS quatro
   * valores que os painéis já calculam acima, no formato que
   * `destinosDoArrasto.ts` consome. Uma leitura só, passada para
   * `ArrastarNaHierarquia` (decide) e para `GradeHierarquia` (Ruling 3 do
   * controlador — ela repassa para `CartaoDePessoa`/`CelulaDaGrade`, nunca
   * recalcula).
   */
  const quemOlha: QuemOlha = {
    souDono,
    meuUsuarioId: meuVinculo?.usuario_id ?? null,
    meuCargo,
    meuSetorId: meuVinculo?.setor_id ?? null,
  };

  // Alternador: Abas segue sendo o padrão NO DESKTOP quando nada foi
  // escolhido ainda — trocar esse padrão e cortar as abas é a Tarefa 4, não
  // esta. A Lista entra aqui (plano A3a, Tarefa 1) como a terceira opção, e
  // dona de uma regra própria de largura: `useVisaoDaHierarquia` (Step 5 do
  // brief, docblock em `ListaHierarquia.tsx`) força Lista abaixo do
  // breakpoint tablet mesmo se a escolha lembrada for outra — a grade não
  // cabe em 390px, e a escolha lembrada só faz sentido numa largura onde as
  // duas visões cabem.
  const [visao, escolherVisao] = useVisaoDaHierarquia();

  // O `useMemo` de ~50 linhas que montava a matriz (setores/membros/vínculos/
  // cargos + o recorte por quem olha) saiu para `useMatrizDaHierarquia`
  // (Tarefa 2 do plano A2) — a página fica só com o alternador e o branch de
  // render abaixo.
  const { matriz, carregando: carregandoGrade, erro: erroGrade } = useMatrizDaHierarquia(espacoId);

  // O gasto do período (B2, Tarefa 3 do plano A2) -- UMA busca de transações
  // do mês ativo, cujo resultado alimenta os DOIS lugares que precisam dele
  // (o cabeçalho da coluna em `GradeHierarquia` e o painel de Setor): nunca
  // dois números que podem divergir. `gastoPorSetor` (`lib/agregacao.ts`) é
  // a MESMA função pura que `GastoPorSetor.tsx` (Painel-hub) já usa -- soma
  // em centavos por dentro, devolve reais na saída (`total`).
  //
  // Dívida aceita da mesma família da que já vale para `useVinculos`/
  // `useCargos` acima (ver o docblock de `useMatrizDaHierarquia`): esta
  // busca dispara mesmo fora da `visao === 'grade'` -- as Regras dos Hooks
  // não deixam condicionar por `visao`, e o custo é o mesmo tipo de dívida
  // já registrada no ledger da campanha.
  const { dataInicio, dataFim, rotulo: mesRotulo } = useMesAtivo().periodo;
  const transacoesDoPeriodo = useTransacoes({ dataInicio, dataFim });
  const gastoPorSetorId = useMemo(() => {
    if (transacoesDoPeriodo.isPending || transacoesDoPeriodo.isError) return null;
    const linhas = gastoPorSetor(transacoesDoPeriodo.data ?? []);
    return new Map(linhas.map((l) => [l.setorId, l.total]));
  }, [transacoesDoPeriodo.data, transacoesDoPeriodo.isPending, transacoesDoPeriodo.isError]);

  // A região única do painel (spec A4): qual borda da grade foi clicada por
  // último. `null` = painel fechado. As três `aoAbrir*` abaixo, passadas para
  // `GradeHierarquia`, SUBSTITUEM os `() => {}` que só não quebravam nada —
  // este é o ponto do A2 que mata os ~15 botões mudos da grade.
  const [selecao, setSelecao] = useState<SelecaoDoPainel>(null);

  // ── Os três pontos de criação (Tarefa 2 do A3a, spec A3) ──────────────────
  // `espacoId as UUID`: os três gatilhos só são OFERECIDOS com `espacoId !==
  // null` (ver `podeCriar*` logo abaixo), então nenhuma mutação parte com o
  // espaço nulo. As Regras dos Hooks não deixam condicionar a CHAMADA do hook
  // por isso — é o mesmo `as UUID` que `PessoasPage` já usa ao passar o espaço
  // para cada linha da tabela.
  const criarSetorNaGrade = useCriarSetor(espacoId as UUID);
  const criarCargoNaGrade = useCriarCargo(espacoId as UUID);
  // A posição de onde o diálogo de conta foi aberto — `null` = fechado. É o
  // contexto que o spec A3 manda não perguntar de novo.
  const [criarPessoaEm, setCriarPessoaEm] = useState<{
    setorId: UUID | null;
    cargoId: UUID | null;
  } | null>(null);
  // A posição de onde o diálogo de CARGO foi aberto — `null` = fechado, mesmo
  // formato de `criarPessoaEm` acima. O redesign B trocou o popover de nome
  // por um diálogo de uma etapa; o estado subiu para cá porque é aqui que as
  // travas de outorga (`escoposPermitidos`/`permissoesPermitidas`) já estão
  // calculadas uma vez só.
  const [criarCargoEm, setCriarCargoEm] = useState<OrigemDoCargoNovo | null>(null);

  /**
   * O cargo da POSIÇÃO só vale se `DialogoCriarFuncionario` fosse mesmo
   * oferecê-lo a quem olha: `cargosOfertados` de lá filtra por
   * `cargoNaoMaiorQue` (mirror da Edge Function `criar-funcionario`), e um
   * `<select>` com `value` fora das suas `<option>` não seleciona NADA na tela
   * enquanto o estado segue apontando para o cargo — o envio mandaria ao
   * servidor exatamente o cargo que ele recusa com 400. Filtrar aqui (onde a
   * lista de cargos já está carregada) e não lá dentro é de propósito: com o
   * diálogo fechado as queries dele estão desabilitadas, e a lista chega
   * vazia no instante em que o valor inicial é aplicado.
   */
  function cargoOfertavel(cargoId: UUID | null): UUID | null {
    if (cargoId === null || souDono) return cargoId;
    const cargo = cargos.data?.find((c) => c.id === cargoId) ?? null;
    return cargo !== null && cargoNaoMaiorQue(cargo, meuCargo) ? cargoId : null;
  }

  const criacaoNaHierarquia: CriacaoNaHierarquia = {
    podeCriarSetor: espacoId !== null && autoridade.setor,
    podeCriarCargoNoGrau: (nivel) => espacoId !== null && podeCriarCargoNoGrau(autoridade, nivel),
    podeCriarPessoa: espacoId !== null && autoridade.pessoa,
    aoCriarSetor: (nome) => criarSetorNaGrade.mutateAsync({ nome }).then(() => {}),
    // ABRE o diálogo de uma etapa com o grau da POSIÇÃO já preenchido — quem
    // grava é `DialogoCriarCargo`, abaixo. Antes do redesign B esta linha
    // criava o cargo direto, com só o nome, e ele nascia com os defaults do
    // banco; ver o docblock de `aoCriarCargo` em `autoridadeDeCriacao.ts`.
    aoCriarCargo: (origem) => setCriarCargoEm(origem),
    aoCriarPessoa: (setorId, cargoId) =>
      setCriarPessoaEm({ setorId, cargoId: cargoOfertavel(cargoId) }),
  };

  const aoAbrirSetor = (setorId: UUID) => setSelecao({ tipo: 'setor', id: setorId });
  const aoAbrirCargo = (cargoId: UUID) => setSelecao({ tipo: 'cargo', id: cargoId });
  const aoAbrirPessoa = (usuarioId: UUID) => setSelecao({ tipo: 'pessoa', id: usuarioId });

  /**
   * ── B7.1: A FAIXA, E A LISTA LOGO ABAIXO ────────────────────────────────
   * Sem nenhum grau a matriz não tem eixo vertical, e a GRADE sairia como
   * colunas cruzando uma única faixa "Sem cargo definido" — a casca que fazia
   * a empresa recém-criada parecer quebrada.
   *
   * A faixa NÃO substitui a tela (decisão do dono, depois de a revisão medir o
   * buraco): a régua de entrada é "nenhum grau", não "empresa vazia", e uma
   * empresa pode ter 40 pessoas e zero cargos. Substituir a tela transformaria
   * as 40 numa frase de contagem — e, com a Tarefa 4 cortando as abas, a
   * empresa ficaria sem caminho nenhum para ver ou admitir pessoa.
   *
   * O que fica embaixo é a LISTA, nas duas visões: ela mostra as pessoas
   * agrupadas por setor e já carrega os gatilhos de "Nova pessoa" e "Novo
   * setor". A grade só volta quando existir um grau para ela desenhar — que é
   * a linha que o dono aprovou no desenho ("a grade aparece assim que houver o
   * que mostrar").
   */
  const faixaMaisLista = (
    <div className="flex flex-col gap-5">
      <FaixaDePrimeiroUso matriz={matriz} criacao={criacaoNaHierarquia} />
      <ListaHierarquia
        matriz={matriz}
        criacao={criacaoNaHierarquia}
        aoAbrirSetor={aoAbrirSetor}
        aoAbrirCargo={aoAbrirCargo}
        aoAbrirPessoa={aoAbrirPessoa}
        // O cartão "Categorias" (a casa das categorias SEM setor, que o corte
        // das abas deixou órfãs) — os MESMOS três valores que o painel de
        // Setor já passa para `CategoriasDoSetor` logo abaixo.
        espacoId={espacoId}
        souDono={souDono}
        meuSetorId={meuVinculo?.setor_id ?? null}
        meuEscopo={meuCargo?.escopo ?? null}
        gastoPorSetorId={gastoPorSetorId}
        mesRotulo={mesRotulo}
      />
    </div>
  );

  /**
   * ── A TELA DE ALTURA FIXA (pedido do dono, 29/08) ─────────────────────────
   * "Cada região rola no seu espaço, nada empurra nada." Vale só num recorte
   * estreito, e cada exclusão foi medida:
   *
   * - **Só na visão LISTA.** A Grade é uma `<table>` de `min-w-[860px]` dentro
   *   de `overflow-x-auto`, e limitar a altura faz o eixo Y computar `auto`
   *   junto: a página passaria a ter DUAS rolagens sobrepostas na mesma caixa.
   *   Verificado antes de escrever isto; a Grade continua rolando a janela.
   * - **Só com a hierarquia já formada.** No primeiro uso o que aparece é
   *   `faixaMaisLista` — a faixa de boas-vindas MAIS a lista —, e a faixa não
   *   tem rolagem própria: com teto e sem ela, ela seria cortada.
   * - **Só de `lg:` para cima**, e isso vive nas classes (abaixo de 1024px a
   *   coluna empilha e a página volta a rolar inteira, sem teto nenhum).
   *
   * A origem da altura é o `<main>` da casca, que virou coluna flex nesta
   * mesma leva (ver o comentário grande em `AppShellEmpresa.tsx`): `lg:flex-1`
   * aqui pega o que sobra DEPOIS da topbar, sem `calc()` nem número mágico, e
   * por isso o documento não ganha a barra vestigial que fez a tentativa
   * anterior ser revertida.
   */
  const alturaFixa =
    visao === 'lista' && !carregandoGrade && !erroGrade && !hierarquiaEmPrimeiroUso(matriz);

  return (
    <div
      data-hierarquia
      // Atributo de MARCAÇÃO para o teste medir o estado, em vez de inferir
      // pela classe — mesma escolha do `data-por-setor`/`data-graus-hierarquia`.
      data-altura-fixa={alturaFixa ? 'lg' : undefined}
      // ⚠️ `lg:h-0 lg:grow`, e NÃO `lg:flex-1`. Medido em 29/08: `flex-1` é
      // `flex: 1 1 0%`, e uma base em PORCENTAGEM contra um container de
      // altura automática (o `<main>`, que só tem `min-h-svh` do wrapper) volta
      // a se comportar como `auto` — a altura da página virava a do conteúdo,
      // o `<main>` crescia junto e nada limitava nada (a coluna lateral
      // terminava em 1937px numa janela de 800). Com `height: 0` a base é
      // ABSOLUTA: o `<main>` passa a medir a janela, e `grow` devolve para a
      // página tudo o que sobra da topbar.
      className={cn('flex flex-col gap-5', alturaFixa && 'lg:h-0 lg:min-h-0 lg:grow lg:overflow-hidden')}
    >
      <div className="flex flex-col gap-4 px-6 pt-6 lg:px-8 lg:pt-8">
        {/* h1 removido -- título vem da Topbar (AppShellEmpresa) */}
        <RotuloDeMicroprocesso codigo="3.1" texto="matriz de alçadas" />

        {/* ── O ALTERNADOR TEM DUAS OPÇÕES (canvas `Main.dc.html:44-47`) ─────
            Grade e Lista. "Abas" saiu: o dono aposentou as abas antigas no
            redesign de 29/08, e o desenho reflete a decisão.

            ⚠️ **O código das abas NÃO foi apagado** — `BarraDeAbas`,
            `AbaCargos`, `AbaSetores` e o estado `aba` continuam aqui, no
            branch `else` abaixo, apenas inalcançáveis pelo alternador. O
            inventário estrutural que provaria que grade+lista+painéis cobrem
            tudo o que as abas faziam não rodou nesta passada; enquanto isso,
            restaurar é reverter estas linhas em vez de recuperar 400 linhas
            de um commit. Código morto alcançável só por engano é barato;
            capacidade perdida em produção não é.

            O canvas dá 40px de altura ao segmento; aqui ele mede 44px, o piso
            de dedo que `hierarquia.spec.ts` cobra de todo focável desta tela.
            Onde o quadro e o piso discordam, o piso vence. */}
        <div className="flex items-center gap-1 self-start rounded-[11px] border border-border-glass-strong p-0.5">
          {(['grade', 'lista'] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => escolherVisao(v)}
              aria-pressed={visao === v}
              className={cn(
                'min-h-11 rounded-[9px] px-[18px] text-[12.5px] font-semibold transition-colors',
                'duration-[var(--duration-fast)] ease-glass',
                'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                visao === v
                  ? 'bg-accent-soft text-accent-strong'
                  : 'text-text-secondary hover:bg-surface-hover',
              )}
            >
              {v === 'grade' ? 'Grade' : 'Lista'}
            </button>
          ))}
        </div>
      </div>

      {/* O `DndContext` do arrasto (Tarefa 2 do plano A3b) envolve as DUAS
          visões, acima do alternador que já decidiu qual desenhar -- uma só
          instância, para o cartão em voo não sumir se alguém trocar de visão
          no meio do gesto (docblock de `ArrastarNaHierarquia.tsx`). O ramo
          `abas` (legado, inalcançável pelo alternador) fica dentro por
          simplicidade: sem `[data-alca]` nele, o contexto é inerte lá.

          `visao` (Tarefa 4 do plano A3b, "Desfazer"): como o `DndContext`
          fica montado o tempo todo, ele não sabe sozinho quando a visão
          trocou por baixo dele -- é este componente quem decide `grade` vs
          `lista`. A única linha nova aqui é essa prop; `ArrastarNaHierarquia`
          só a usa para fechar a faixa "Desfazer" numa troca de visão. */}
      <ArrastarNaHierarquia espacoId={espacoId as UUID} quem={quemOlha} visao={visao} matriz={matriz}>
      {visao === 'grade' ? (
        <div className="px-6 pb-8 lg:px-8">
          {/* Achado da revisão: a tablist das abas NÃO pode ficar viva em modo
              grade — "Pessoas" continuava `aria-selected`, `aria-controls`
              apontava para um painel que não existe mais no DOM, e clicar
              numa aba não mudava nada visível. `BarraDeAbas` só existe dentro
              do branch `visao === 'abas'`, abaixo. */}
          {carregandoGrade ? (
            <EstadoCarregando texto="Carregando a grade…" />
          ) : erroGrade ? (
            <EstadoErro erro={erroGrade} />
          ) : hierarquiaEmPrimeiroUso(matriz) ? (
            faixaMaisLista
          ) : (
            <GradeHierarquia
              matriz={matriz}
              // Os três handlers de verdade (Tarefa 2 do plano A2) — até aqui
              // eram `() => {}`: a grade renderizava ~15 `<button>` reais
              // (hover, foco, cursor de clique) que não faziam nada ao
              // clicar. O conteúdo completo dos painéis é das Tarefas 3-5;
              // esta tarefa entrega a região e um conteúdo mínimo.
              aoAbrirSetor={(setorId) => setSelecao({ tipo: 'setor', id: setorId })}
              aoAbrirCargo={(cargoId) => setSelecao({ tipo: 'cargo', id: cargoId })}
              aoAbrirPessoa={(usuarioId) => setSelecao({ tipo: 'pessoa', id: usuarioId })}
              gastoPorSetorId={gastoPorSetorId}
              criacao={criacaoNaHierarquia}
              quem={quemOlha}
            />
          )}
        </div>
      ) : visao === 'lista' ? (
        <div className={cn('px-6 pb-8 lg:px-8', alturaFixa && 'lg:flex lg:min-h-0 lg:flex-1 lg:flex-col')}>
          {/* Mesma dupla de estados que o branch da grade acima -- a Lista
              consome a MESMA `matriz`/`carregandoGrade`/`erroGrade`, sem
              busca própria (docblock de `ListaHierarquia.tsx`). */}
          {carregandoGrade ? (
            <EstadoCarregando texto="Carregando a lista…" />
          ) : erroGrade ? (
            <EstadoErro erro={erroGrade} />
          ) : hierarquiaEmPrimeiroUso(matriz) ? (
            // O MESMO par da grade -- a casca é da matriz, não do desenho dela,
            // e o que fica embaixo da faixa já era a lista nos dois casos.
            faixaMaisLista
          ) : (
            <ListaHierarquia
              matriz={matriz}
              // O MESMO objeto que a grade recebe -- nunca uma segunda cópia
              // das travas (`autoridadeDeCriacao.ts`, Tarefa 2 do A3a).
              criacao={criacaoNaHierarquia}
              aoAbrirSetor={aoAbrirSetor}
              aoAbrirCargo={aoAbrirCargo}
              aoAbrirPessoa={aoAbrirPessoa}
              // O cartão "Categorias" — mesmos valores de `faixaMaisLista`
              // acima, e os mesmos que o painel de Setor passa adiante.
              espacoId={espacoId}
              souDono={souDono}
              meuSetorId={meuVinculo?.setor_id ?? null}
              meuEscopo={meuCargo?.escopo ?? null}
              // A MESMA fonte de gasto que a grade usa no cabeçalho de coluna
              // — uma busca só, dois desenhos, nunca dois números que podem
              // divergir.
              gastoPorSetorId={gastoPorSetorId}
              mesRotulo={mesRotulo}
              // A tela de altura fixa — ver o docblock de `alturaFixa` acima.
              // Nunca ligada no ramo do primeiro uso (`faixaMaisLista`), que
              // usa o MESMO componente sem esta prop.
              alturaFixa
              // O gesto de arrastar entre cartões de setor (Tarefa 6 do plano
              // A3b) — o MESMO `quemOlha` que a Grade já recebe. Nunca ligado
              // no ramo do primeiro uso (`faixaMaisLista`): sem cargo nenhum
              // formado ali, a Tarefa 6 optou por não estender o gesto para
              // esse recorte (ver o relatório da tarefa).
              quem={quemOlha}
            />
          )}
        </div>
      ) : (
        <>
          <div className="px-6 lg:px-8">
            <BarraDeAbas ativa={aba} aoTrocar={setAba} />
          </div>

          {/* Cada `tabpanel` só é MONTADO enquanto a aba dele está ativa — não
              basta `hidden`, porque um painel `hidden` continua no DOM e o
              `aria-labelledby` dele (que aponta pro texto "Setores"/"Cargos" da
              aba) vira um elemento "rotulado" que `getByLabel('Setor')`/
              `getByLabel('Cargo')` casam por SUBSTRING — colidindo com o
              `<select>` de mesmo nome em `DialogoCriarFuncionario`, que abre por
              cima desta mesma tela (achado medido rodando
              `criar-funcionario-cargo.spec.ts` contra esta task). Desmontar o
              painel inativo resolve os dois problemas — a11y e a colisão — de
              uma vez. */}
          {aba === 'pessoas' && (
            <div id="painel-pessoas" role="tabpanel" aria-labelledby="aba-pessoas">
              <PessoasPage />
            </div>
          )}

          {aba === 'cargos' && (
            <div id="painel-cargos" role="tabpanel" aria-labelledby="aba-cargos" className="px-6 pb-8 lg:px-8">
              {espacoId === null || vinculos.isLoading ? (
                <EstadoCarregando texto="Carregando cargos…" />
              ) : vinculos.error ? (
                <EstadoErro erro={vinculos.error} />
              ) : (
                <AbaCargos
                  espacoId={espacoId}
                  souDono={souDono}
                  meuCargo={meuCargo}
                  possoMexerEm={possoMexerEm}
                  possoCriarCargo={possoCriarCargo}
                  nivelMinimo={nivelMinimo}
                  permissoesPermitidas={permissoesPermitidas}
                  escoposPermitidos={escoposPermitidos}
                  vinculos={vinculos.data ?? []}
                />
              )}
            </div>
          )}

          {aba === 'setores' && (
            <div id="painel-setores" role="tabpanel" aria-labelledby="aba-setores" className="px-6 pb-8 lg:px-8">
              {espacoId === null || vinculos.isLoading ? (
                <EstadoCarregando texto="Carregando setores…" />
              ) : vinculos.error ? (
                <EstadoErro erro={vinculos.error} />
              ) : (
                <AbaSetores
                  espacoId={espacoId}
                  souDono={souDono}
                  meuSetorId={meuVinculo?.setor_id ?? null}
                  meuEscopo={meuCargo?.escopo ?? null}
                />
              )}
            </div>
          )}
        </>
      )}
      </ArrastarNaHierarquia>

      {/* A região única do painel (spec A4) — sempre no mesmo lugar,
          independente de `visao`/`aba`. As três seleções (`setor`, Tarefa 3;
          `cargo`, Tarefa 4; `pessoa`, Tarefa 5) já têm conteúdo REAL — o
          ramo `else` abaixo só sobra para `espacoId === null` (carregando). */}
      <PainelHierarquia selecao={selecao} aoFechar={() => setSelecao(null)}>
        {selecao?.tipo === 'setor' && espacoId !== null ? (
          <PainelDeSetor
            espacoId={espacoId}
            setorId={selecao.id}
            aoFechar={() => setSelecao(null)}
            souDono={souDono}
            meuSetorId={meuVinculo?.setor_id ?? null}
            meuEscopo={meuCargo?.escopo ?? null}
            gasto={gastoPorSetorId === null ? null : (gastoPorSetorId.get(selecao.id) ?? 0)}
            mesRotulo={mesRotulo}
          />
        ) : selecao?.tipo === 'cargo' && espacoId !== null ? (
          <PainelDeCargo
            espacoId={espacoId}
            cargoId={selecao.id}
            aoFechar={() => setSelecao(null)}
            souDono={souDono}
            possoMexerEm={possoMexerEm}
            nivelMinimo={nivelMinimo}
            permissoesPermitidas={permissoesPermitidas}
            escoposPermitidos={escoposPermitidos}
            vinculos={vinculos.data ?? []}
            // Os nomes saem da MESMA `matriz` que a grade e a lista desenham
            // — nunca de uma consulta nova, que mostraria no painel gente que
            // o recorte por quem olha esconde na tela de trás.
            nomesQueUsam={nomesComCargo(matriz, selecao.id)}
            aoCargoDuplicado={(novoCargoId) => setSelecao({ tipo: 'cargo', id: novoCargoId })}
            cargosParaCopiar={cargosParaCopiar}
          />
        ) : selecao?.tipo === 'pessoa' && espacoId !== null ? (
          <PainelDePessoa
            espacoId={espacoId}
            usuarioId={selecao.id}
            aoFechar={() => setSelecao(null)}
            souDono={souDono}
            meuUsuarioId={usuarioId}
            meuCargo={meuCargo}
            meuSetorId={meuVinculo?.setor_id ?? null}
          />
        ) : (
          <>
            <p className="text-base font-semibold text-text-primary">
              {nomeDaSelecao(matriz, selecao) ?? 'Não encontrado'}
            </p>
            <p className="text-sm text-text-secondary">
              O conteúdo completo deste painel chega na próxima tarefa do plano A2.
            </p>
          </>
        )}
      </PainelHierarquia>

      {/* O diálogo de conta de funcionário, aberto pela CÉLULA da grade
          (Tarefa 2) — o mesmo componente que a aba Pessoas já usa, agora com o
          setor e o cargo da posição pré-preenchidos. Vive na página, e não
          dentro do branch da grade, porque a Tarefa 3 abre o mesmo diálogo
          pela lista.

          Duas instâncias coexistem enquanto as abas existirem (esta e a de
          `PessoasPage`), e isso é inócuo: `Dialog` devolve `null` fechado, e
          esta só abre por `criarPessoaEm`, que só a grade escreve. */}
      {espacoId !== null && (
        <DialogoCriarFuncionario
          open={criarPessoaEm !== null}
          onClose={() => setCriarPessoaEm(null)}
          espacoId={espacoId}
          setorInicialId={criarPessoaEm?.setorId ?? null}
          cargoInicialId={criarPessoaEm?.cargoId ?? null}
        />
      )}

      {/* Criar cargo em UMA ETAPA (redesign B, canvas `CriarCargo.dc.html`) —
          o diálogo que substituiu o popover de só-o-nome nos QUATRO gatilhos
          de cargo (faixa da grade, linha da lista, "novo grau" e a faixa de
          primeiro uso). Vive aqui, e não dentro de cada visão, pelo mesmo
          motivo do diálogo de funcionário logo acima: os quatro abrem o MESMO
          diálogo, e as travas de outorga já estão calculadas nesta página.

          ⚠️ `escopo` e `permissoes` vão EXPLÍCITOS no corpo — é o que faz o
          cargo nascer com o que a pessoa escolheu em vez do default do banco
          (0030:80-87). Omiti-los era o que deixava o default valer. */}
      <DialogoCriarCargo
        origem={criarCargoEm}
        criacao={criacaoNaHierarquia}
        escoposPermitidos={escoposPermitidos}
        permissoesPermitidas={permissoesPermitidas}
        aoFechar={() => setCriarCargoEm(null)}
        aoCriar={(cargo) => criarCargoNaGrade.mutateAsync(cargo).then(() => {})}
        cargosParaCopiar={cargosParaCopiar}
      />
    </div>
  );
}

/** Resolve o nome de exibição de uma `SelecaoDoPainel` a partir da MESMA
 *  `matriz` que a grade já desenhou — nenhuma consulta nova. Desde a Tarefa 5
 *  (pessoa), as três seleções têm painel real e não passam mais por aqui em
 *  operação normal — só sobra para o `espacoId === null` do ramo `else`
 *  acima (carregando). Mantida como rótulo do fallback, não removida. */
/** Quem ATIVAMENTE ocupa um cargo, na visão de quem olha — para o subtítulo do
 *  painel de Cargo. Lê a `matriz` que já está na tela (nenhuma consulta nova),
 *  então herda o recorte por quem olha de graça: o painel nunca nomeia gente
 *  que a grade atrás dele esconde. */
function nomesComCargo(matriz: MatrizDaHierarquia, cargoId: UUID): string[] {
  const nomes: string[] = [];
  for (const coluna of matriz.colunas) {
    for (const faixa of matriz.faixas) {
      for (const pessoa of matriz.pessoasEm(coluna.setorId, faixa.nivel)) {
        if (pessoa.cargoId === cargoId && pessoa.ativo) nomes.push(pessoa.nome);
      }
    }
  }
  return nomes;
}

function nomeDaSelecao(matriz: MatrizDaHierarquia, selecao: SelecaoDoPainel): string | null {
  if (!selecao) return null;
  if (selecao.tipo === 'setor') {
    return matriz.colunas.find((c) => c.setorId === selecao.id)?.nome ?? null;
  }
  if (selecao.tipo === 'cargo') {
    for (const faixa of matriz.faixas) {
      const achado = faixa.cargos.find((c) => c.id === selecao.id);
      if (achado) return achado.nome;
    }
    return null;
  }
  // 'pessoa': não há índice pronto por `usuarioId` -- percorre as células.
  for (const coluna of matriz.colunas) {
    for (const faixa of matriz.faixas) {
      const achado = matriz.pessoasEm(coluna.setorId, faixa.nivel).find((p) => p.usuarioId === selecao.id);
      if (achado) return achado.nome;
    }
  }
  return null;
}

// ── A barra de abas ──────────────────────────────────────────────────────────

const ABAS = [
  { id: 'pessoas', rotulo: 'Pessoas' },
  { id: 'cargos', rotulo: 'Cargos' },
  { id: 'setores', rotulo: 'Setores' },
] as const;

type AbaId = (typeof ABAS)[number]['id'];

function ehAbaId(valor: string | null): valor is AbaId {
  return valor === 'pessoas' || valor === 'cargos' || valor === 'setores';
}

/** Mesma régua do mockup (`.hq-tabs .on`, `box-shadow: inset 0 -2px 0 #6d5efc`)
 *  — sublinhado violeta na aba ativa, sem preenchimento: o dono do acento
 *  desta tela continua sendo a régua vertical da navegação lateral. */
function BarraDeAbas({ ativa, aoTrocar }: { ativa: AbaId; aoTrocar: (a: AbaId) => void }) {
  return (
    <div role="tablist" aria-label="Hierarquia" className="flex gap-6 border-b border-border-glass text-sm">
      {ABAS.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          id={`aba-${item.id}`}
          aria-selected={ativa === item.id}
          aria-controls={`painel-${item.id}`}
          onClick={() => aoTrocar(item.id)}
          className={cn(
            'flex min-h-11 items-center border-b-2 px-0.5 font-medium transition-colors',
            'duration-[var(--duration-fast)] ease-glass',
            'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
            ativa === item.id
              ? 'border-accent-strong text-text-primary'
              : 'border-transparent text-text-secondary hover:text-text-primary',
          )}
        >
          {item.rotulo}
        </button>
      ))}
    </div>
  );
}

// ── Aba Cargos ────────────────────────────────────────────────────────────────

function AbaCargos({
  espacoId,
  souDono,
  meuCargo,
  possoMexerEm,
  possoCriarCargo,
  nivelMinimo,
  permissoesPermitidas,
  escoposPermitidos,
  vinculos,
}: {
  espacoId: UUID;
  souDono: boolean;
  meuCargo: Cargo | null;
  /** Espelho de EXIBIÇÃO das policies `cargos_update`/`_delete` (0045+0047) —
   *  ver o docblock em `HierarquiaPage`, onde a função é calculada. */
  possoMexerEm: (cargo: Cargo) => boolean;
  possoCriarCargo: boolean;
  nivelMinimo: number;
  /** Verbos ao alcance de quem olha (`null` = dono, sem restrição) — 0045.
   *  Calculado em `HierarquiaPage` (Tarefa 4 do plano A2) — antes desta
   *  tarefa era uma expressão inline aqui embaixo; agora é a MESMA constante
   *  que `PainelDeCargo` recebe, para os dois nunca divergirem. */
  permissoesPermitidas: Permissao[] | null;
  /** Escopos ao alcance de quem olha (`null` = dono, sem restrição) — 0047. */
  escoposPermitidos: Escopo[] | null;
  /** Vínculos do espaço, já carregados pela página-mãe — usado só para contar
   *  quantas pessoas ficariam sem cargo ao apagar o selecionado (Step 3). */
  vinculos: VinculoDoMembro[];
}) {
  const cargos = useCargos(espacoId);
  const criarCargo = useCriarCargo(espacoId);
  const atualizarCargo = useAtualizarCargo(espacoId);
  const apagarCargo = useApagarCargo(espacoId);
  const [selecionadoId, setSelecionadoId] = useState<UUID | null>(null);
  const [paraApagar, setParaApagar] = useState<Cargo | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  if (cargos.isLoading) return <EstadoCarregando texto="Carregando cargos…" />;
  if (cargos.error) return <EstadoErro erro={cargos.error} />;

  const todos = cargos.data ?? [];
  // Recorte de LEITURA (item 8, ponto 2): quem não é dono não enxerga, nem
  // seleciona, um cargo maior que o dele — oferecer e responder 400 depois é
  // o mesmo defeito que "+ Novo oferecido a quem o RLS recusa" já registrado
  // nesta fase, e esta tela não repete.
  //
  // `cargosVisiveis` usa a MESMA `cargoNaoMaiorQue` que `possoMexerEm` usa por
  // dentro, e é isso que garante que nada editável fique escondido daqui — a
  // relação entre as duas réguas está escrita no docblock de `possoMexerEm`
  // (I2 da revisão final). Extraído para `recortePorQuemOlha.ts` na correção
  // da Tarefa 6: a Grade precisa do MESMO critério, e duas cópias da mesma
  // regra em dois arquivos é como uma delas apodrece sem o outro lado saber.
  const visiveis = cargosVisiveis(todos, souDono, meuCargo);
  const selecionado = visiveis.find((c) => c.id === selecionadoId) ?? visiveis[0] ?? null;

  async function salvar(entrada: EntradaDeCargo) {
    if (!selecionado) return;
    await atualizarCargo.mutateAsync({ cargoId: selecionado.id, entrada });
  }

  async function duplicar() {
    if (!selecionado) return;
    const criado = await criarCargo.mutateAsync({
      nome: `${selecionado.nome} (cópia)`,
      escopo: selecionado.escopo,
      permissoes: selecionado.permissoes,
      nivel: selecionado.nivel,
    });
    setSelecionadoId(criado.id);
  }

  async function apagar() {
    if (!paraApagar) return;
    const id = paraApagar.id;
    // Mesmo raciocínio de `CategoriasDoSetor.confirmarExclusao`: fecha o
    // diálogo ANTES de saber o resultado, para o `role="alert"` de erro não
    // ficar escondido atrás dele.
    setErro(null);
    setParaApagar(null);
    try {
      await apagarCargo.mutateAsync(id);
      if (selecionadoId === id) setSelecionadoId(null);
    } catch (e) {
      setErro(mensagemDoBanco(e));
    }
  }

  // Quantas pessoas ficariam sem cargo ao apagar `paraApagar` — vem da lista
  // de vínculos que a página-mãe já carregou (Task 7): não vale abrir uma
  // requisição nova só para este número (brief, Step 3). `v.ativo` filtra
  // quem já foi desligado (Important da revisão): a 0036 preserva o
  // `cargo_id` de quem foi desligado, então sem este filtro o número
  // contaria gente que já não usa cargo nenhum há tempo.
  const afetados = paraApagar
    ? vinculos.filter((v) => v.cargo_id === paraApagar.id && v.ativo).length
    : 0;

  // Achado 1 da rodada 2 de revisão: `todos.length === 0` (produção tem ZERO
  // cargos hoje) NÃO pode ser um `return` precoce que substitui a tela
  // inteira — isso escondia o gatilho "+ Novo cargo" (que vive em
  // `ListaCargos`, renderizada abaixo) bem no primeiro passo do roteiro de
  // demonstração ("criar setor → criar cargo → cadastrar pessoa"). Mesmo
  // padrão que `AbaSetores` já usava: o estado vazio é CONTEÚDO do painel da
  // direita, nunca substitui a coluna da esquerda (a lista + o gatilho, que
  // continuam de pé mesmo com zero itens). O segundo vazio (`visiveis`, o do
  // não-dono sem cargo ao alcance) continua SEM gatilho — `cargos_insert`
  // (0030) é privilégio do dono, e esse não-dono não pode criar cargo de
  // qualquer forma.
  return (
    <div className="flex flex-col gap-4 lg:flex-row">
      <ListaCargos
        cargos={visiveis}
        selecionadoId={selecionado?.id ?? null}
        aoSelecionar={setSelecionadoId}
        podeCriar={possoCriarCargo}
        aoCriar={async (nome) => {
          // O DONO deixa os defaults do banco valerem (0030: escopo
          // `proprios`, verbos `{lancar,anexar_nota,editar_proprio}`; 0044:
          // nível 5) — a perna do dono nas policies passa incondicionalmente.
          //
          // Um DELEGADO, não (Important 1 da revisão final): TODO cargo em
          // produção foi para o nível 5 no backfill conservador da 0044, e o
          // default de um cargo novo é 5 também — `nivel > meu_nivel` viraria
          // `5 > 5` e recusaria 100% das criações por delegação. Daí o `nivel`
          // explícito (`nivelMinimo` = o mais forte que ELE pode atribuir).
          // `permissoes: []` pela mesma razão do outro lado: o default do
          // banco traz três verbos, e um gerente sem algum deles (digamos
          // `anexar_nota`) seria recusado pela contenção `permissoes <@` sem
          // ter pedido verbo nenhum. Nasce mudo e ele marca os verbos no
          // editor, que já só oferece os que estão ao alcance dele. `escopo`
          // não precisa ir: o default do banco é `proprios`, o mais estreito
          // que existe — nunca mais largo que o de quem cria (0047).
          const criado = await criarCargo.mutateAsync(
            souDono ? { nome } : { nome, nivel: nivelMinimo, permissoes: [] },
          );
          setSelecionadoId(criado.id);
        }}
      />

      {selecionado ? (
        <GlassCard padding="lg" className="min-w-0 flex-1">
          {possoMexerEm(selecionado) ? (
            <div className="flex flex-col gap-4">
              <EditorDeCargo
                key={selecionado.id}
                cargo={selecionado}
                aoSalvar={salvar}
                salvando={atualizarCargo.isPending}
                aoDuplicar={duplicar}
                duplicando={criarCargo.isPending}
                nivelMinimo={nivelMinimo}
                // `null` para o dono (sem restrição — ele já vê tudo, sempre
                // pôde marcar qualquer verbo). Para um gerente delegado, os
                // MEUS verbos: o mirror completo da 0045 (achado Critical da
                // revisão) exige que o editor nunca ofereça marcar um verbo
                // que eu mesmo não tenho — senão o Salvar seria recusado
                // pelo RLS depois de o formulário já ter deixado marcar.
                permissoesPermitidas={permissoesPermitidas}
                // Mesmo mirror, no eixo de VISIBILIDADE (0047): um delegado
                // nunca marca um escopo mais largo que o dele. Sem isto, um
                // gerente que só vê o próprio setor alargava um cargo
                // subordinado até "toda a empresa" e dava a quem o ocupa
                // acesso a transação que ele mesmo nunca viu.
                escoposPermitidos={escoposPermitidos}
                cargosParaCopiar={visiveis}
              />

              {erro && (
                <p role="alert" className="text-sm text-negative">
                  {erro}
                </p>
              )}

              {/* Apagar não existia em lugar nenhum do sistema antes desta
                  fase (brief, Step 3) — vive junto do editor, atrás do mesmo
                  espelho de autoridade (`possoMexerEm`). */}
              <div className="border-t border-border-glass pt-4">
                {/* Sem cor negativa aqui de propósito: `Button` `ghost` já fixa
                    `text-text-secondary`/hover `text-text-primary`, e `cn()`
                    deste projeto não faz merge — uma classe `text-negative`
                    passada por fora não teria garantia de vencer a da base
                    (armadilha registrada no CLAUDE.md). O vermelho de
                    "destrutivo" fica no `ConfirmDialog` abaixo, que já resolve
                    isso com `BotaoDestrutivo` (classes próprias, sem Button). */}
                <Button type="button" variant="ghost" onClick={() => setParaApagar(selecionado)}>
                  Apagar cargo
                </Button>
              </div>
            </div>
          ) : (
            <DetalheCargoSomenteLeitura cargo={selecionado} />
          )}
        </GlassCard>
      ) : (
        <div className="min-w-0 flex-1">
          <EstadoVazio>
            {todos.length === 0
              ? 'Nenhum cargo cadastrado ainda. Use "Novo cargo" para criar o primeiro.'
              : 'Você não tem nenhum cargo ao seu alcance para ver aqui.'}
          </EstadoVazio>
        </div>
      )}

      <ConfirmDialog
        open={paraApagar !== null}
        onClose={() => setParaApagar(null)}
        onConfirm={() => void apagar()}
        titulo={`Apagar "${paraApagar?.nome ?? ''}"?`}
        descricao={
          afetados > 0
            ? `${afetados} ${afetados === 1 ? 'pessoa ficará' : 'pessoas ficarão'} sem cargo nenhum e ` +
              'perderão todas as permissões até você dar outro cargo a elas. Ninguém é removido da empresa.'
            : 'As pessoas que têm este cargo ficarão sem cargo nenhum e perderão todas as permissões até ' +
              'você dar outro a elas. Ninguém é removido da empresa.'
        }
        confirmLabel="Apagar cargo"
      />
    </div>
  );
}
function ListaCargos({
  cargos,
  selecionadoId,
  aoSelecionar,
  podeCriar,
  aoCriar,
}: {
  cargos: Cargo[];
  selecionadoId: UUID | null;
  aoSelecionar: (id: UUID) => void;
  /** Espelho de EXIBIÇÃO de `cargos_insert` (0045) — dono OU quem tem
   *  `gerir_cargos` com nível. Ver `HierarquiaPage`, onde é calculado. */
  podeCriar: boolean;
  aoCriar: (nome: string) => Promise<void>;
}) {
  return (
    <GlassCard padding="sm" className="flex shrink-0 flex-col gap-1 lg:w-56">
      <span className="px-3.5 pb-1 text-xs font-semibold tracking-wide text-text-muted uppercase">Cargos</span>
      {cargos.map((c) => (
        <button
          key={c.id}
          type="button"
          onClick={() => aoSelecionar(c.id)}
          className={cn(
            'flex min-h-11 items-center rounded-glass-sm px-3.5 text-left text-sm transition-colors',
            'duration-[var(--duration-fast)] ease-glass',
            'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
            c.id === selecionadoId
              ? 'bg-accent-soft font-semibold text-accent-strong shadow-[inset_3px_0_0_var(--color-accent-strong)]'
              : 'text-text-secondary hover:bg-surface-hover',
          )}
        >
          {c.nome}
        </button>
      ))}

      {/* Criar cargo é do DONO OU de quem tem `gerir_cargos` com nível
          (policy `cargos_insert`, 0045 — reabriu o que a 0030 restringia só
          ao dono). Escondido de quem não alcança nenhum dos dois, para não
          oferecer o que o RLS recusaria (a mesma regra do recorte de leitura
          acima). */}
      {podeCriar && (
        <CriacaoInline
          rotulo="cargo"
          aoCriar={aoCriar}
          renderGatilho={(abrir) => (
            <button
              type="button"
              onClick={abrir}
              className="mt-1 flex min-h-11 items-center gap-1.5 rounded-glass-sm px-3.5 text-left text-sm font-semibold text-accent-strong hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
            >
              <Plus size={14} aria-hidden />
              Novo cargo
            </button>
          )}
        />
      )}
    </GlassCard>
  );
}

/** O que alguém sem autoridade sobre ESTE cargo vê ao selecioná-lo — mesma
 *  informação do editor, sem os controles: `cargos_update`/`_delete` (0045) é
 *  do dono ou de quem tem `gerir_cargos` e nível estritamente acima do alvo, e
 *  oferecer Salvar/Duplicar/Apagar para quem o servidor vai recusar é o
 *  defeito que o recorte desta aba (`possoMexerEm`) existe para não repetir. */
function DetalheCargoSomenteLeitura({ cargo }: { cargo: Cargo }) {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-base font-semibold text-text-primary">{cargo.nome}</h2>

      {/* B9 (onda final): a spec §5.2 dá o resumo à só-leitura ("é
          exatamente o que quem não pode editar precisa") -- esta cópia da
          leitura do cargo (visão Abas) não o tinha, ao contrário de
          `DetalheCargoSomenteLeitura` em `PainelDeCargo.tsx`. */}
      <FaixaDeResumo escopo={cargo.escopo} permissoes={cargo.permissoes} />

      <div>
        <p className="mb-1 text-xs font-semibold tracking-wide text-text-muted uppercase">O que ela vê</p>
        <p className="text-sm text-text-secondary">{ROTULO_ESCOPO[cargo.escopo]}</p>
      </div>

      <div>
        <p className="mb-1 text-xs font-semibold tracking-wide text-text-muted uppercase">O que ela pode fazer</p>
        <ul className="flex flex-col gap-1">
          {PERMISSOES.filter((p) => cargo.permissoes.includes(p)).map((p) => (
            <li key={p} className="flex items-center gap-2 text-sm text-text-secondary">
              <Check size={14} className="shrink-0 text-accent-strong" aria-hidden />
              {ROTULO_PERMISSAO[p]}
            </li>
          ))}
          {cargo.permissoes.length === 0 && <li className="text-sm text-text-muted">Nenhuma permissão.</li>}
        </ul>
      </div>
    </div>
  );
}

// ── Aba Setores ───────────────────────────────────────────────────────────────

function AbaSetores({
  espacoId,
  souDono,
  meuSetorId,
  meuEscopo,
}: {
  espacoId: UUID;
  souDono: boolean;
  meuSetorId: UUID | null;
  /** Escopo do cargo do chamador (I2 da revisão final): `CategoriasDoSetor`
   * só oferece escrita a quem tem escopo `setor`/`tudo` -- ver o comentário
   * lá. */
  meuEscopo: Escopo | null;
}) {
  const setores = useSetores(espacoId);
  const criarSetor = useCriarSetor(espacoId);

  if (setores.isLoading) return <EstadoCarregando texto="Carregando setores…" />;
  if (setores.error) return <EstadoErro erro={setores.error} />;

  const todos = setores.data ?? [];
  // Recorte de leitura (item 8, ponto 1): quem não é dono vê só o próprio
  // setor — a listagem vem recortada, não a empresa inteira com linhas
  // desabilitadas. Extraído para `recortePorQuemOlha.ts` na correção da
  // Tarefa 6 — a Grade usa a MESMA `setoresVisiveis`.
  const visiveis = setoresVisiveis(todos, souDono, meuSetorId);

  return (
    <div className="flex flex-col gap-4">
      {/* Bloco fixo no topo (Task 14): categoria de setor nulo é "básica da
          empresa" — vocabulário aberto a todo membro, escrita dono-só. Fica
          FORA da lista de setores porque não pertence a nenhum. */}
      <div className="sm:max-w-2xl">
        <CategoriasDoSetor
          espacoId={espacoId}
          setorId={null}
          nomeSetor={null}
          souDono={souDono}
          meuSetorId={meuSetorId}
          meuEscopo={meuEscopo}
        />
      </div>

      {todos.length === 0 ? (
        <EstadoVazio>Nenhum setor cadastrado ainda.</EstadoVazio>
      ) : visiveis.length === 0 ? (
        <EstadoVazio>Você ainda não está em nenhum setor.</EstadoVazio>
      ) : (
        <ul className="flex flex-col gap-3 sm:max-w-2xl">
          {visiveis.map((s: Setor) => (
            <li key={s.id}>
              {/* O card do setor "cresce" para caber a lista de categorias
                  dele (Task 14) — o vínculo categoria↔setor lê pela própria
                  disposição, sem precisar de uma aba nova. */}
              <GlassCard padding="sm" className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-text-primary">{s.nome}</span>
                  {s.id === meuSetorId && !souDono && <Badge variant="accent">Seu setor</Badge>}
                </div>
                <CategoriasDoSetor
                  espacoId={espacoId}
                  setorId={s.id}
                  nomeSetor={s.nome}
                  souDono={souDono}
                  meuSetorId={meuSetorId}
                  meuEscopo={meuEscopo}
                />
              </GlassCard>
            </li>
          ))}
        </ul>
      )}

      {/* Criar setor é privilégio do DONO (policy `setores_insert`, 0030) —
          escondido para quem não é dono, mesma razão do "Novo cargo" acima. */}
      {souDono && (
        <CriacaoInline
          rotulo="setor"
          aoCriar={(nome) => criarSetor.mutateAsync({ nome }).then(() => {})}
          renderGatilho={(abrir) => (
            <Button type="button" variant="secondary" className="self-start" onClick={abrir}>
              <Plus size={14} aria-hidden />
              Novo setor
            </Button>
          )}
        />
      )}
    </div>
  );
}
