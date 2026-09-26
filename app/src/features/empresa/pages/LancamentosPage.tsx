import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { GlassCard } from '../../../components/ui';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { useEscritaGuardada, useMeuVinculo, useSaldosDeTitulos, useSetores } from '../../../lib/hooks';
import { podeEditarTransacao } from '../../../lib/permissoes';
import { avisar } from '../../../lib/avisos';
import { queryKeys } from '../../../lib/query-keys';
import { useMesAtivo } from '../mesAtivoContexto';
import { useGastosData } from '../../gastos/useGastosData';
import type { NovoGastoInput } from '../../gastos/useGastosData';
import { FiltrosGastos } from '../../gastos/components/FiltrosGastos';
import type { Periodo } from '../../gastos/components/FiltrosGastos';
import { ListaDeLancamentos } from '../components/ListaDeLancamentos';
import { ID_LINHA_RAPIDA_DESCRICAO, LinhaRapidaLancamento } from '../components/LinhaRapidaLancamento';
import { DrawerDetalhes } from '../components/DrawerDetalhes';
import { removerNota, subirNota } from '../../../lib/services/anexos';
import { RotuloDeMicroprocesso } from '../components/RotuloDeMicroprocesso';
import type { TipoTransacao, Transacao } from '../../../types';

/**
 * Divide o mês em quinzenas pelo DIA (1–15 / 16–fim) — o mesmo corte que
 * `FiltrosGastos` oferece na aba Gastos pessoal. Copiado (não importado) de
 * `GastosPage.tsx`: é uma função pura de 4 linhas, privada àquela página, e
 * `GastosPage` é território do app pessoal ao vivo — extrair um `lib/`
 * compartilhado dela não foi pedido por esta task, e mexer nela para isso
 * seria risco sem necessidade real. Ver o `ADENDO DO CONTROLADOR` da Task 7.
 */
function noPeriodo(data: string, periodo: Periodo): boolean {
  if (periodo === 'mes') return true;
  const dia = Number(data.slice(8, 10));
  return periodo === 'primeira' ? dia <= 15 : dia >= 16;
}

/**
 * Lançamentos (Task 7, microprocesso `13.1` — lançamentos contábeis,
 * escrituração): a máquina que alimenta A pagar, A receber, Conferência, DRE
 * e Painel — todas leem `transacoes`, esta tela é quem cria e edita.
 *
 * **Task 17 (o eixo saída × entrada):** até aqui, `useGastosData` era
 * hard-wired em `useTransacoes({ tipo: 'saida' })` — só criava e listava
 * SAÍDAS, e "A receber" ficava sem produtor (achado da revisão da Task 7).
 * Fechado nesta task: `useGastosData({ todosOsTipos: true })` lê os dois
 * tipos (a leitura precisava ser condicional — sem isso, esta aba não
 * listaria as entradas que ela mesma cria), e `AddGastoDialog` ganhou
 * `permitirEscolherTipo`, o seletor "+ Entrada / − Saída" (default saída).
 *
 * **Não é a `GastosPage` reaproveitada inteira** (aquela é acoplada ao
 * conceito FLUXO do app pessoal — `Eclusa`, `GotaCriacao`, `LequeMagnetico`,
 * `Reservatorio`, `DonutGastosPorCategoria`, `AddOrcamentoDialog`). O que se
 * reaproveita é o hook `useGastosData` — não depende de orçamento, então não
 * precisou ser extraído nem ter a assinatura mudada. `useGastosData` já
 * resolve o espaço ativo por `useEspacoAtivo()`: no espaço de empresa ela
 * lista (e grava) os lançamentos da EMPRESA, sem código extra aqui — mesmo
 * hook, espaço diferente.
 *
 * **Task 2 (spec §5, decisão e — "planilha viva"): a lista deixou de ser
 * `ListaGastos` (do app pessoal) e virou `ListaDeLancamentos`** — o MESMO
 * componente que `PendenciasPage.tsx` já usa, e o alvo das Tasks 3/4/8 desta
 * fase (edição inline, anexos, chip de setor). Ruling do controlador: essa
 * troca era o certo a fazer, não um acaso do brief — sem ela, esta tela
 * continuaria sendo a única de Lançamentos ainda presa a um componente
 * COMPARTILHADO com o app pessoal, e as próximas tasks teriam de reabrir
 * esta decisão sozinhas.
 *
 * `ListaDeLancamentos` busca sozinha via `useTransacoes(filtro)` — mas o
 * `filtro` (`lib/filtroTransacoes.ts`) não expressa a quinzena
 * (`noPeriodo`, "dia 1–15 / 16–fim", uma regra por DIA do mês, não uma
 * coluna do banco). Por isso esta página continua sendo dona da leitura
 * (`useGastosData` + o recorte de mês/quinzena/categoria abaixo, em
 * `listaFiltrada`) e passa o resultado já pronto via a prop
 * `itensPreCarregados` (Task 2, aditiva em `ListaDeLancamentos.tsx`) — a
 * lista para de buscar por conta própria (`useTransacoes(filtro, { enabled:
 * false })`) e só desenha o que já veio filtrado. `PendenciasPage` não passa
 * essa prop e continua buscando sozinha, comportamento inalterado.
 *
 * A CRIAÇÃO mudou na Task 2: o botão "Novo lançamento" e o `AddGastoDialog`
 * em modo criação saíram — `LinhaRapidaLancamento.tsx` (a linha "de
 * digitação corrida" acima da lista) é quem cria agora, direto por
 * `adicionarGasto`.
 *
 * **Task 3 (spec §5): a EDIÇÃO também deixou de ser modal.** `AddGastoDialog`
 * saiu de vez desta página — `ListaDeLancamentos` ganhou `edicaoInline`
 * (opt-in, `PendenciasPage` não passa e continua sem edição nesta fase) e
 * cada linha edita descrição/valor/data/categoria direto na tela via
 * `CelulaEditavel`. `aoEditar` abaixo recebe só o campo que o usuário tocou
 * (`Partial<NovoGastoInput>`) — mas `editarGasto` (`useGastosData.ts:205`)
 * é uma função COMPARTILHADA com o app pessoal que manda os 5 campos-base
 * (conta/categoria/valor/descrição/data) juntos, sem jeito de omitir um só.
 * Reenviar os outros 4 com o valor ATUAL da transação (idempotente — mesmo
 * valor volta pelo fio) é o mesmo padrão já usado por `tipo`/`efetivada`
 * (Fase 3 Task 10) e aprovado pelo controlador para esta task: não é uma
 * omissão de PATCH parcial (o hook não suporta isso hoje para estes 5
 * campos), é um resend idempotente do que não mudou.
 *
 * Escopo de dados: SAÍDAS e ENTRADAS (Task 17; era só saídas antes) do MÊS
 * CORRENTE (`periodoDoMesCorrente`, `lib/format.ts`, extraído na Task 6 e já
 * usado por `DrePage`/`PainelPage`: mesma janela de tempo que as outras
 * vistas de empresa assumem por padrão).
 *
 * `erro` (achado da revisão da Task 7): `useGastosData` antes coagia falha
 * para array vazio, indistinguível de "mês genuinamente sem lançamento" —
 * pior aqui do que na DRE, porque esta é a tela de CRIAÇÃO: quem vê "nenhum
 * lançamento" depois de uma falha de rede tende a relançar um registro que
 * já existe. Gateado como `CartaoTotal` (`DrePage.tsx`) e os tiles de
 * `PainelPage.tsx`: mensagem de erro, nunca contagem fabricada.
 *
 * **Task 8 (Onda C, spec §6, dor 4 do dono):** `useSetores(espacoId)` — o
 * MESMO hook que `GastoPorSetor.tsx` (Task 6) já usa, não um `listarSetores`
 * novo — alimenta a prop opt-in `setores` de `ListaDeLancamentos`, que passa
 * a desenhar um chip com o nome do setor em cada linha que tem `setor_id`.
 *
 * Gramática visual: a mesma dos irmãos de mesa (`TitulosPage`,
 * `ConferenciaPage`, `DrePage`) — `h1` + subtítulo, `p-6 lg:p-8`, `GlassCard`
 * como boia. **Não** herda o Reservatório/a metáfora de água — essa é FLUXO,
 * e "a metáfora da água não sobrevive inteira no desktop"
 * (`.claude/identidade-visual.md`). `ListaDeLancamentos` já é a gramática
 * "crua" de empresa (Fio/bolhas do app pessoal ficaram com `ListaGastos`,
 * que esta página não usa mais).
 */
export function LancamentosPage() {
  // Task 17: `todosOsTipos` — sem ela, esta aba não listaria as entradas que
  // ela mesma cria (a leitura ficaria presa em `tipo: 'saida'`, ver o
  // cabeçalho de `useGastosData.ts`).
  const { loading, erro, categorias, contas, transacoes, adicionarGasto, editarGasto } = useGastosData({
    todosOsTipos: true,
    // Fase Hierarquia (22/09): a lista de contas vem da view, e nao da tabela.
    // Um cargo com `lancar` e sem `ver_contas` nao alcanca `public.contas` --
    // sem isto, o seletor da linha rapida ficaria vazio e lancar pararia de
    // funcionar para o cargo mais comum do produto.
    contas: 'para-escolha',
  });

  // Task 8: mesmo hook que `GastoPorSetor.tsx` já usa — `data` some enquanto
  // pendente/erro, e `ListaDeLancamentos` já trata `setores` ausente como "não
  // desenhe chip nenhum" (a MESMA regra que já vale pro `undefined` inicial).
  const { espacoId, usuarioId } = useEspacoAtivo();
  const { data: setores } = useSetores(espacoId);

  // Ajustes pós-teste (02/09): mesma regra de `PendenciasPage` — a linha só
  // oferece edição inline/clipe de anexo a quem a policy `transacoes_update`
  // deixaria alterar (fail-closed enquanto o vínculo não resolveu).
  const { vinculo, isPending: vinculoPending } = useMeuVinculo();
  const podeEditar = (t: Transacao) => !vinculoPending && podeEditarTransacao(t, vinculo, usuarioId);

  const [categoriaSelecionada, setCategoriaSelecionada] = useState<string | null>(null);
  const [periodo, setPeriodo] = useState<Periodo>('mes');

  // Task 1 (dívida 26, resquício da degradação da Task 4): `DrawerDetalhes`
  // chama `aoAnexar`/`aoRemoverAnexo` de verdade agora — o gate do Storage
  // caiu em 25/08 (bucket `notas`/policies aplicados em produção). Este
  // componente é quem MONTA as chamadas reais a `subirNota`/`removerNota`
  // (`lib/services/anexos.ts`), mesmo padrão de `ClipeDeAnexo`
  // (`ListaDeLancamentos.tsx`): valida antes da rede (dentro de `subirNota`),
  // erro vira mensagem inline (`erroAnexo`, nunca `alert()`), nunca
  // silenciosa. `erroAnexo` reseta a cada abertura/fechamento do drawer — um
  // erro de UM lançamento não deve sobreviver para o próximo que o usuário
  // abrir. `espacoId` é o MESMO de `useEspacoAtivo()` já lido acima (Task 8).
  const [transacaoDetalhe, setTransacaoDetalhe] = useState<Transacao | null>(null);
  const [erroAnexo, setErroAnexo] = useState<string | null>(null);
  // I4 da revisão final: `subirNota`/`removerNota` chamam `atualizarTransacao`
  // (`lib/services/transacoes.ts`) fora de qualquer mutation do TanStack
  // Query -- sem invalidar aqui, a lista por trás do drawer (`useGastosData`
  // → `useTransacoes`) continuava com o `boleto_url` VELHO em cache. O
  // `setTransacaoDetalhe` local já resolvia o drawer aberto; faltava a lista.
  const queryClient = useQueryClient();

  function abrirDetalhes(t: Transacao) {
    setErroAnexo(null);
    setTransacaoDetalhe(t);
  }

  function fecharDetalhes() {
    setErroAnexo(null);
    setTransacaoDetalhe(null);
  }

  const MENSAGEM_ERRO_ANEXO_PADRAO = 'Não consegui enviar o anexo agora. Tente de novo.';
  const MENSAGEM_ERRO_REMOCAO_PADRAO = 'Não consegui remover o anexo agora. Tente de novo.';

  async function aoAnexarNota(arquivo: File) {
    if (!espacoId || !transacaoDetalhe) return;
    setErroAnexo(null);
    try {
      const caminho = await subirNota(espacoId, transacaoDetalhe.id, arquivo);
      // Atualiza o registro local do drawer (sem isso, "Remover" só apareceria
      // depois de fechar e reabrir — o drawer não escuta `useGastosData`).
      setTransacaoDetalhe((atual) => (atual ? { ...atual, boleto_url: caminho } : atual));
      // I4: invalida a lista por trás do drawer -- sem isto, fechar e reabrir
      // o drawer (ou olhar a lista) mostrava o `boleto_url` velho até um
      // reload inteiro da página.
      await queryClient.invalidateQueries({ queryKey: queryKeys.transacoes.porEspaco(espacoId) });
    } catch (erro) {
      setErroAnexo(erro instanceof Error ? erro.message : MENSAGEM_ERRO_ANEXO_PADRAO);
    }
  }

  async function aoRemoverAnexoDaNota() {
    if (!espacoId || !transacaoDetalhe?.boleto_url) return;
    setErroAnexo(null);
    try {
      await removerNota(espacoId, transacaoDetalhe.id, transacaoDetalhe.boleto_url);
      setTransacaoDetalhe((atual) => (atual ? { ...atual, boleto_url: null } : atual));
      await queryClient.invalidateQueries({ queryKey: queryKeys.transacoes.porEspaco(espacoId) });
    } catch (erro) {
      setErroAnexo(erro instanceof Error ? erro.message : MENSAGEM_ERRO_REMOCAO_PADRAO);
    }
  }

  // `?novo=1` — contrato de interface com a paleta de comandos (Task 11,
  // `PaletaComandos.tsx`): "Novo lançamento" navega para cá com o parâmetro.
  // Antes da Task 2, era esta página quem abria o `AddGastoDialog` ao ler o
  // parâmetro; a criação virou `LinhaRapidaLancamento` (a linha acima da
  // lista), então o contrato agora é FOCAR o primeiro campo dela, não abrir
  // diálogo nenhum — `PaletaComandos.tsx` não muda (continua só navegando),
  // só o que acontece aqui na chegada. `LinhaRapidaLancamento` só MONTA
  // depois de `loading` virar `false` (é o `else` do `loading ? … : erro ? …
  // : <>…</>` abaixo) — por isso o parâmetro só é removido quando o `focus()`
  // de fato encontrou o campo; enquanto `loading` for `true`, o efeito
  // reroda a cada mudança dele (está nas deps) até o elemento existir.
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    if (searchParams.get('novo') !== '1') return;
    const campo = document.getElementById(ID_LINHA_RAPIDA_DESCRICAO);
    if (!campo) return; // ainda carregando — tenta de novo quando `loading` mudar.
    campo.focus();
    setSearchParams(
      (atual) => {
        const proximo = new URLSearchParams(atual);
        proximo.delete('novo');
        return proximo;
      },
      { replace: true },
    );
  }, [searchParams, setSearchParams, loading]);

  // `?item=<id>` — fase FitaCaixa (02/09): quem clica num lançamento na fita
  // do Painel chega aqui e precisa VER aquela linha. Mesmo mecanismo do
  // `?novo=1` acima: espera a lista montar (`loading` nas deps), rola a linha
  // (`data-id`, em `ListaDeLancamentos`) até o centro, acende o destaque por
  // ~2 s e limpa o parâmetro. Item que não está na lista (apagado, ou fora
  // do recorte de quinzena/categoria): só limpa o parâmetro — nunca erro. A
  // fita é do MÊS ATIVO, então o mês já é o certo; se um dia ela cruzar
  // meses, `useMesAtivo` precisa de um `irPara(ano, mes)` (dívida no ROADMAP).
  const [itemDestacado, setItemDestacado] = useState<string | null>(null);
  useEffect(() => {
    const item = searchParams.get('item');
    if (!item || loading) return;
    const linha = document.querySelector<HTMLElement>(`[data-lancamentos-lista] [data-id="${CSS.escape(item)}"]`);
    if (linha) {
      linha.scrollIntoView({ block: 'center', behavior: 'auto' });
      setItemDestacado(item);
    }
    setSearchParams(
      (atual) => {
        const proximo = new URLSearchParams(atual);
        proximo.delete('item');
        return proximo;
      },
      { replace: true },
    );
  }, [searchParams, setSearchParams, loading]);
  useEffect(() => {
    if (itemDestacado === null) return;
    const timer = setTimeout(() => setItemDestacado(null), 2000);
    return () => clearTimeout(timer);
  }, [itemDestacado]);

  const { dataInicio, dataFim, rotulo } = useMesAtivo().periodo;

  const doMes = useMemo(
    () => transacoes.filter((t) => t.data >= dataInicio && t.data <= dataFim),
    [transacoes, dataInicio, dataFim],
  );

  const listaFiltrada = useMemo(() => {
    const filtrada = doMes
      .filter((t) => noPeriodo(t.data, periodo))
      .filter((t) => categoriaSelecionada === null || t.categoria_id === categoriaSelecionada);
    return [...filtrada].sort((a, b) => {
      if (a.data !== b.data) return a.data < b.data ? 1 : -1;
      return a.criado_em < b.criado_em ? 1 : -1;
    });
  }, [doMes, periodo, categoriaSelecionada]);

  /**
   * Task 3: monta o `NovoGastoInput` completo a partir do estado ATUAL da
   * transação (`listaFiltrada`, os mesmos itens desenhados na tela),
   * sobrescrevendo só o(s) campo(s) que o usuário editou nesta célula — ver
   * o docblock do arquivo para o porquê (reenvio idempotente, não omissão,
   * dos 5 campos-base). `tipo`/`pendente` de propósito NÃO entram aqui: a
   * edição inline não oferece controle para eles (só descrição/valor/data/
   * categoria), e `editarGasto` só os manda no PATCH quando o input os
   * inclui — omiti-los preserva o `tipo`/`efetivada` atuais no servidor sem
   * tocar no mecanismo condicional da Fase 3 Task 10.
   */
  //  🔴 C DA RODADA 2 — A PORTA DO VALOR DE FACE, TAMBÉM AQUI.
  //  A rodada 1 fechou a edição inline do face só no bloco 2 de Contas. Esta
  //  lista desenha a MESMA célula sobre `transacoes`, e um título COM baixa
  //  aparece nela (é `transacoes` com `efetivada = false`): o face dele se
  //  corrigia sem regra de domínio e sem a guarda de período conciliado — o
  //  mesmo saldo negativo que o C1 fecha.
  //
  //  O SALDO DE CADA LINHA VISÍVEL vem da view (`useSaldosDeTitulos`), pronto
  //  do banco. Linha que a view não devolveu não tem saldo conhecido, e aí a
  //  célula fecha (fail-closed) em vez de deixar corrigir no escuro.
  const idsVisiveis = useMemo(() => listaFiltrada.map((t) => t.id), [listaFiltrada]);
  const saldos = useSaldosDeTitulos(idsVisiveis);
  const guardaDoFace = { saldoDe: (t: Transacao) => saldos.data?.get(t.id)?.saldo };
  //  A porta de escrita guardada, sobre as contas desta tela — a MESMA que
  //  Contas usa. `features/` não importa hook de mutação de dinheiro.
  const escrita = useEscritaGuardada(contas.map((c) => c.id));

  async function corrigirFace(atual: Transacao, novoValor: number) {
    //  🔴 O SALDO É RELIDO NA HORA DE GRAVAR, não no desenho — a mesma lição do
    //  I3 da rodada 1: cache serve para DESENHAR, nunca para decidir uma
    //  escrita. A célula pode ter sido aberta minutos atrás e uma baixa de
    //  outro membro ter entrado no meio; quem decide é o que o banco diz agora.
    const frescos = await saldos.refetch();
    const doBanco = frescos.data?.get(atual.id);
    const desfecho = await escrita.corrigirFace({
      transacaoId: atual.id,
      contaId: atual.conta_id,
      data: atual.data,
      //  O face também é o do BANCO quando ele chegou: a linha da lista pode
      //  estar velha, e "quanto já foi baixado" é `face − saldo`.
      valorAtual: doBanco?.valor ?? atual.valor,
      //  Sem saldo conhecido a porta recusa (`NaN` nunca passa por
      //  `avaliarCorrecaoDeFace`) — fail-closed. Na prática a célula nem foi
      //  oferecida, mas a porta não depende disso.
      saldoAtual: doBanco?.saldo ?? Number.NaN,
      novoValor,
    });
    if ('motivo' in desfecho) avisar.erro(desfecho.motivo);
  }

  //  🔴 A3 (revisão externa): trocar entrada/saída também é escrita de dinheiro —
  //  o banco deriva o sinal de TODAS as baixas do `tipo` atual do título. Sai pela
  //  porta guardada, que RELÊ o saldo dentro dela (o desenho aqui só esconde o
  //  botão): nada de `tipo` por `editarGasto`.
  async function corrigirTipo(atual: Transacao, novoTipo: TipoTransacao) {
    const desfecho = await escrita.corrigirTipo({
      transacaoId: atual.id,
      contaId: atual.conta_id,
      data: atual.data,
      novoTipo,
    });
    if ('motivo' in desfecho) avisar.erro(desfecho.motivo);
  }

  function editarCampo(id: string, campos: Partial<NovoGastoInput>) {
    const atual = listaFiltrada.find((t) => t.id === id);
    if (!atual) return;
    //  O FACE e o TIPO saem por outras portas; o resto segue por `editarGasto`.
    const { valor, tipo, ...resto } = campos;
    if (valor !== undefined) void corrigirFace(atual, valor);
    if (tipo !== undefined) {
      void corrigirTipo(atual, tipo);
      //  A categoria que acompanha a troca de tipo (o botão limpa as duas no
      //  mesmo gesto) vai no PATCH da própria porta; um segundo PATCH por
      //  `editarGasto` reenviaria o face do cache, fora de qualquer guarda.
      delete resto.categoria_id;
    }
    if (Object.keys(resto).length === 0) return;
    editarGasto(id, {
      conta_id: atual.conta_id,
      // `Transacao.categoria_id` é `UUID | null`, NUNCA `''` (achado #2 da
      // revisão final): `atual.categoria_id ?? ''` mandava `categoria_id: ''`
      // no PATCH de QUALQUER edição de um lançamento sem categoria (mesmo só
      // trocar a descrição) -- Postgres rejeita `''` para uma coluna `uuid`
      // (22P02, `invalid input syntax for type uuid`), e o `onError` de
      // `lib/hooks/crud.ts` desfazia a edição otimista em silêncio, sem
      // aviso nenhum ao usuário. `null` é o valor correto do "sem categoria".
      categoria_id: atual.categoria_id ?? null,
      valor: atual.valor,
      descricao: atual.descricao,
      data: atual.data,
      ...resto,
    });
  }

  return (
    <div data-lancamentos className="flex flex-col gap-6 p-6 lg:p-8">
      {/* `data-lancamentos-acoes` (Task 7) perdeu o único controle que tinha
          (o botão "Novo lançamento" — Task 2 o substituiu pela linha rápida,
          que mora dentro de `data-lancamentos-lista`). Fica só cabeçalho de
          texto agora; ver `helpers/piso.ts` e o ajuste do teste de piso desta
          suíte.

          O <h1> saiu (Tarefa 3 — título vem da Topbar), mas o elemento em si
          FICA: `[data-lancamentos-acoes]` ainda é a raiz que
          `empresa-lancamentos.spec.ts` mede para provar "zero alvo tocável
          aqui" — remover o wrapper faria esse `querySelector` devolver `null`
          e o teste de piso lançar, não passar. */}
      <header data-lancamentos-acoes className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-dado text-[10px] font-semibold tracking-[0.14em] text-text-muted uppercase">registrar</p>
        </div>
      </header>

      {loading ? (
        <div className="h-72 animate-pulse rounded-glass bg-surface" role="status" aria-live="polite">
          <span className="sr-only">Carregando lançamentos…</span>
        </div>
      ) : erro ? (
        // Nunca "0 lançamentos"/"nenhum lançamento" durante uma falha real — essa
        // frase é indistinguível de mês vazio, e esta é a tela de CRIAÇÃO (ver o
        // docblock acima). Mesma frase de erro que `ListaDeLancamentos.tsx` já usa
        // nas outras vistas de empresa, para o vocabulário de falha ser um só.
        <GlassCard padding="none">
          <p role="alert" className="p-5 text-sm text-negative">
            Não consegui carregar agora. Recarregue a página.
          </p>
        </GlassCard>
      ) : (
        <>
          <FiltrosGastos
            categorias={categorias}
            categoriaSelecionada={categoriaSelecionada}
            onCategoria={setCategoriaSelecionada}
            periodo={periodo}
            onPeriodo={setPeriodo}
          />

          {/* `data-lancamentos-lista` isolado (não `data-lancamentos-acoes` acima
              nem o `FiltrosGastos` entre os dois): o piso de 44px desta task
              cobre os controles que ELA introduz — a linha rápida de
              lançamento e cada linha de `ListaDeLancamentos` — não o corpo do
              `FiltrosGastos` reaproveitado, cujos chips (`py-1.5` ≈ 32px) vêm
              inalterados do app pessoal. Ver o achado no relatório da Task 7:
              mudar aquele padding mexeria num componente AO VIVO do app
              pessoal por uma exigência que só esta seção tem — decisão que a
              task pediu para não tomar sozinho. */}
          <div data-lancamentos-lista className="flex flex-col gap-4">
            <LinhaRapidaLancamento categorias={categorias} contas={contas} aoCriar={adicionarGasto} />

            <GlassCard className="flex flex-col gap-3">
              <RotuloDeMicroprocesso codigo="13.1" texto="lançamentos" />
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold text-text-primary">{rotulo}</h2>
                <span className="text-sm text-text-secondary">
                  {listaFiltrada.length} {listaFiltrada.length === 1 ? 'lançamento' : 'lançamentos'}
                </span>
              </div>
            </GlassCard>

            <ListaDeLancamentos
              filtro={{}}
              vazio='Nenhum lançamento neste período. Use a linha acima para registrar o primeiro.'
              idDoTotal="total-lancamentos"
              itensPreCarregados={listaFiltrada}
              edicaoInline={{ aoEditar: editarCampo }}
              guardaDoFace={guardaDoFace}
              anexos={{ aoAbrirDetalhes: abrirDetalhes }}
              setores={setores}
              podeEditar={podeEditar}
              destacarId={itemDestacado}
            />
          </div>
        </>
      )}

      <DrawerDetalhes
        transacao={transacaoDetalhe}
        aoFechar={fecharDetalhes}
        aoAnexar={aoAnexarNota}
        aoRemoverAnexo={aoRemoverAnexoDaNota}
        erroAnexo={erroAnexo}
      />
    </div>
  );
}
