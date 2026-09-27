import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { ChevronsDownUp, ChevronsUpDown } from 'lucide-react';
import {
  useAtualizarConta,
  useContas,
  useCriarConta,
  useFaturasDeCartao,
  useEscritaGuardada,
  useMeuVinculo,
  usePosicaoDeCaixa,
  useRemoverConta,
  useResumoDeContas,
  useTituloEmAberto,
  useTitulosEmAberto,
  useTitulosPorFaixa,
} from '../../../lib/hooks';
import { podeBaixarTitulo, podeMoverEntreContas } from '../../../lib/permissoes';
import { motivoDeTituloDeCartao } from '../../../lib/regrasDeTitulo';
import { avisar } from '../../../lib/avisos';
import { AddContaDialog } from '../../ajustes/components/AddContaDialog';
import { ExcluirDialog } from '../../ajustes/components/ExcluirDialog';
import { RotuloDeMicroprocesso } from '../components/RotuloDeMicroprocesso';
import { PosicaoDeCaixa } from '../components/financeiro/PosicaoDeCaixa';
import { CadastroDeContas } from '../components/financeiro/CadastroDeContas';
import { TitulosPorFaixa } from '../components/financeiro/TitulosPorFaixa';
import { ExtratoDaConta } from '../components/financeiro/ExtratoDaConta';
import { PainelDeConciliacao } from '../components/financeiro/PainelDeConciliacao';
import { FluxoDeCaixa } from '../components/financeiro/FluxoDeCaixa';
import { CartaoDeCredito } from '../components/financeiro/CartaoDeCredito';
import { DialogoDeBaixa } from '../components/financeiro/DialogoDeBaixa';
import { DialogoDeTransferencia } from '../components/financeiro/DialogoDeTransferencia';
import { DialogoDePagamentoDeFatura } from '../components/financeiro/DialogoDePagamentoDeFatura';
import { ANCORA_DOS_TITULOS, ehAbaDeTitulos } from '../destinoDeTitulo';
import type { AbaDeTitulos } from '../destinoDeTitulo';
import { Button } from '../../../components/ui/Button';
import { expandirBloco, useControleDeBlocos } from '../../../components/ui/useBlocosRecolhidos';
import { BLOCOS_DE_CONTAS, RECOLHIVEIS_POR_ANCORA, TELA_CONTAS } from '../blocosDeContas';
import type { NovoGastoInput } from '../../gastos/useGastosData';
import type { Conta, ContaInput, TipoTransacao } from '../../../types';

/**
 * O índice de blocos do mockup aprovado
 * (`docs/superpowers/mockups/2026-09-16-contas-fusao-aprovado.html:318-327`),
 * na ORDEM em que os blocos aparecem. Âncora de ROLAGEM (`#bloco-*`), nunca
 * estado de URL: `?aba=`, `?baixa=`, `?transferencia=` e `?pagarFatura=` são
 * sub-visões; o `#` é só "onde a tela está".
 */
const BLOCOS = [
  { id: 'bloco-posicao', rotulo: 'Posição' },
  { id: 'bloco-contas', rotulo: 'Contas e cartão' },
  { id: ANCORA_DOS_TITULOS, rotulo: 'A pagar e a receber' },
  { id: 'bloco-conciliacao', rotulo: 'Conciliação' },
  { id: 'bloco-extrato', rotulo: 'Extrato' },
  { id: 'bloco-fluxo', rotulo: 'Fluxo' },
] as const;

type IdDoBloco = (typeof BLOCOS)[number]['id'];

/**
 * Contas — a tela ÚNICA do Financeiro do Volt Empresa (`12.1`, `12.3`,
 * `12.4`, `12.5`). Absorve Pendências em 16/09 (spec §6, decisão do dono):
 * uma tela só, blocos empilhados, na linguagem do mockup aprovado
 * (`docs/superpowers/mockups/2026-09-16-contas-fusao-aprovado.html`).
 *
 * Ordem dos blocos — a do MOCKUP, que a ruling da T23 põe acima da lista do
 * brief: Posição de caixa (a) · Contas e cartão (b: o cadastro e o bloco do
 * cartão) · A pagar e a receber (o que era Pendências; o mockup precede a
 * absorção e não o desenha, então ele entra logo depois das contas, onde o
 * brief o põe) · Conciliação (c) · Extrato (e) · Fluxo de caixa (f).
 * Transferência (d) é DIÁLOGO, não bloco: o `File Structure` do plano a fixa
 * como `DialogoDeTransferencia`, aberto pelo botão do bloco (a).
 *
 * Quem rola é a `window` (`AppShell` usa `min-h-svh`): os blocos empilham,
 * nenhum tem `overflow-y` próprio.
 *
 * Estado de sub-visão na URL: `?aba=pagar|receber|conferir` (o mesmo contrato
 * que Pendências mantinha), `?baixa=<id>`, `?transferencia=1` e
 * `?pagarFatura=<id>`. Sobrevive a reload, e é o que faz os QUATRO deep links
 * antigos aterrissarem certo (`/empresa/pendencias` repassa a busca inteira,
 * ver `RedirecionarPreservandoAba`).
 *
 * Esta página ORQUESTRA e não calcula: as somas vêm de `posicao_de_caixa`,
 * `titulos_por_faixa` e `projecao_de_caixa` (spec §6.7). O `useTransacoes()`
 * sem filtro — que somava TODAS as transações do espaço no navegador para o
 * saldo de cada conta e caía calado no teto de 1.000 linhas do PostgREST —
 * saiu com a absorção (ruling R1): o saldo por conta tem UMA fonte, o bloco 1.
 *
 * O cadastro de contas (criar, editar, remover) segue com `AddContaDialog` e
 * `ExcluirDialog` do Pessoal, INTOCADOS. Remover é gated a `souDono` na tela
 * (a policy `contas_delete`, 0032, é dono-only), fail-closed enquanto o
 * vínculo não resolve.
 */
export function ContasPage() {
  // A sub-aba do bloco 2 mora em `?aba=` e sobrevive a um reload.
  const [searchParams, setSearchParams] = useSearchParams();
  const abaParam = searchParams.get('aba');
  const aba: AbaDeTitulos = ehAbaDeTitulos(abaParam) ? abaParam : 'pagar';
  function mudarParametro(nome: string, valor: string | null) {
    setSearchParams(
      (prev) => {
        const proximo = new URLSearchParams(prev);
        if (valor === null) proximo.delete(nome);
        else proximo.set(nome, valor);
        return proximo;
      },
      { replace: true },
    );
  }

  const contas = useContas();
  const { vinculo } = useMeuVinculo();
  const souDono = vinculo?.papel === 'dono';

  //  🔴 A PORTA DE ESCRITA GUARDADA (`lib/hooks/useEscritaGuardada`, T22
  //  rodadas 2 e 3). Todo dinheiro que esta página move — Conferir,
  //  interruptor de pendência (que chega por `aoBaixar`), baixa detalhada,
  //  transferência e pagamento de fatura — sai por ela: a guarda de período
  //  conciliado (fail-closed) confere ANTES da mutação, num ponto só, e a trava
  //  por chave segura o duplo clique. A página não importa os hooks de
  //  mutação: o tripwire de `tests/guarda-de-periodo-fechado.spec.ts` recusa
  //  esse import em `features/`.
  //
  //  🔴 M2 da revisão final: a lista é de TODAS as contas, arquivada inclusive.
  //  Arquivar tira a conta das listas, não do passado — um título lançado nela
  //  continua na view e continua ganhando "Conferir".
  //  ⚠️ MEDIDO: com a lista filtrada o "Conferir" NÃO travava — `conferir()` é
  //  assíncrono e busca as conciliações da conta do movimento, esteja ela
  //  pré-carregada ou não. O que faltava era a leitura SÍNCRONA `avaliar()` —
  //  a que DESENHA (esconde botão, mostra motivo) — conhecer a conta: sem a
  //  pré-carga ela responde "Ainda conferindo as conciliações…" para sempre.
  const escrita = useEscritaGuardada((contas.data ?? []).map((c) => c.id));

  // 🔴 spec §6.3: "Conferir" NÃO grava `efetivada: true`. É uma BAIXA TOTAL, e
  // continua sendo UM CLIQUE porque os três dados têm padrão honesto:
  //   valor = o SALDO da linha da view `titulos_em_aberto` (nunca o face);
  //   data  = `null`: `baixar_titulo` resolve o hoje DO ESPAÇO no banco (0067,
  //           bloco 3 — provado nos dois sentidos em `migration-0067-conferir`);
  //   conta = `conta_id` da mesma linha.
  // 🔴 C2 da revisão final: título cuja conta é CARTÃO NÃO SE BAIXA. Compra no
  // cartão se paga pela FATURA (o modelo de mercado) — a fatura da 0068 soma as
  // compras do ciclo, e baixar a compra contra o Banco faria o dinheiro sair
  // duas vezes: uma na baixa, outra no pagamento da fatura. O "Conferir" recusa
  // com a frase de domínio; antes desta correção ele abria o diálogo, que
  // oferecia justamente o caminho errado.
  // Título SEM conta conhecida (a conta sumiu da lista) não tem destino honesto
  // para o dinheiro: abre o `DialogoDeBaixa` para a pessoa escolher a conta.
  // Quem quiser juros, multa, desconto, outra conta ou outra data também abre
  // o diálogo (`?baixa=<id>`, "Registrar baixa" na linha).
  async function aoBaixar(t: { id: string; conta_id: string; saldo: number }) {
    const contaDoTitulo = (contas.data ?? []).find((c) => c.id === t.conta_id);
    if (contaDoTitulo?.tipo === 'cartao') {
      avisar.erro(motivoDeTituloDeCartao(contaDoTitulo.nome));
      return;
    }
    if (!contaDoTitulo) {
      mudarParametro('baixa', t.id);
      return;
    }
    const desfecho = await escrita.baixar({
      transacaoId: t.id,
      valor: t.saldo,
      data: null,
      contaId: t.conta_id,
      origem: 'manual',
    });
    if ('motivo' in desfecho) avisar.erro(desfecho.motivo);
  }

  // DESMARCAR é ESTORNO (§9), nunca `efetivada: false` na mão — isso deixaria
  // a linha "pendente" com dinheiro registrado embaixo. `estornar_baixa`
  // recebe o id da BAIXA e a tela só conhece o do TÍTULO: quem faz a ponte é
  // `estornarUltimaBaixa` (`lib/services/titulos.ts`), que recusa com frase de
  // gente quando há mais de uma baixa (adivinhar qual estornar seria apagar
  // dinheiro por sorteio).
  //
  // 🔴 M1 da revisão final: ele sai pela MESMA porta da baixa (`escrita.estornar`).
  // Estava fora dela — sem guarda de período e, pior, sem trava: dois cliques no
  // mesmo tique estornavam duas baixas. O tripwire agora conhece o hook também.
  async function aoDesconferir(t: { id: string; conta_id: string }) {
    const desfecho = await escrita.estornar({ transacaoId: t.id, contaId: t.conta_id });
    if ('motivo' in desfecho) avisar.erro(desfecho.motivo);
  }

  //  Só os campos do lançamento (descrição, data, tipo): a pendência já foi
  //  desviada para baixa/estorno dentro de `TitulosPorFaixa`, e nunca vira
  //  `efetivada` gravado direto. O VALOR DE FACE também sai daqui (C1): ele
  //  muda o saldo do título e vai pela porta guardada, logo abaixo.
  //  🔴 C da rodada 2: nem o CRUD genérico de transação mora mais aqui (o
  //  tripwire recusa esse import em `features/empresa`). Os campos que NÃO são
  //  dinheiro saem por `escrita.atualizarCampos`, cujo tipo
  //  (`CamposDoLancamento`) não tem `valor` — é o compilador, e não a
  //  disciplina de quem edita, que impede o face de voltar por esta fresta.
  //  🔴 A3: o TIPO também saiu daqui (o banco deriva o sinal das baixas do `tipo`
  //  do título) — vai por `aoCorrigirTipo`. `TitulosPorFaixa` já não o manda, e
  //  `CamposDoLancamento` não o aceita: se voltar, o `tsc` não compila.
  function aoEditarInline(id: string, campos: Omit<Partial<NovoGastoInput>, 'valor' | 'tipo' | 'pendente'>) {
    if (Object.keys(campos).length > 0) escrita.atualizarCampos(id, campos);
  }

  //  🔴 C1: corrigir o valor de FACE é escrita de dinheiro. Passa pela porta
  //  única, que recusa face abaixo do já baixado e confere o período conciliado
  //  da conta do título NA DATA DELE.
  async function aoCorrigirFace(t: { id: string; conta_id: string; data: string; valor: number; saldo: number }, novoValor: number) {
    const desfecho = await escrita.corrigirFace({
      transacaoId: t.id,
      contaId: t.conta_id,
      data: t.data,
      valorAtual: t.valor,
      saldoAtual: t.saldo,
      novoValor,
    });
    if ('motivo' in desfecho) avisar.erro(desfecho.motivo);
  }

  //  🔴 A3: trocar entrada/saída é escrita de dinheiro. A porta RELÊ o saldo na
  //  hora de gravar (nunca o da tela), recusa título com baixa e confere o período
  //  conciliado da conta do título na DATA DELE.
  async function aoCorrigirTipo(t: { id: string; conta_id: string; data: string }, novoTipo: TipoTransacao) {
    const desfecho = await escrita.corrigirTipo({
      transacaoId: t.id,
      contaId: t.conta_id,
      data: t.data,
      novoTipo,
    });
    if ('motivo' in desfecho) avisar.erro(desfecho.motivo);
  }

  // ── Os três diálogos, com o estado de sub-visão na URL ────────────────────
  const baixaId = searchParams.get('baixa');
  const transferenciaAberta = searchParams.get('transferencia') === '1';
  const pagarFaturaId = searchParams.get('pagarFatura');

  //  Destino do Hoje (§8.9): `?conciliacao=abertas` passa a conta da conciliação
  //  aberta MAIS ANTIGA e restringe o seletor às contas com conciliação aberta —
  //  as de `resumo_de_contas.conciliacoes_abertas`, a mesma resposta da contagem.
  const conciliacaoFiltrada = searchParams.get('conciliacao') === 'abertas';
  const resumoDeContas = useResumoDeContas(conciliacaoFiltrada);
  const conciliacoesAbertas = resumoDeContas.data?.conciliacoes_abertas ?? [];

  //  O título do diálogo de baixa é a LINHA DA VIEW: `saldo` e `conta_id`
  //  prontos do banco. Busca o título ESPECÍFICO (`buscarTituloEmAberto`),
  //  nunca procura numa lista que pode ter parado no teto de 1.000 linhas.
  //  "Em aberto" = não efetivado e com saldo — a view devolve também o liquidado.
  const tituloBuscado = useTituloEmAberto(baixaId);
  const tituloDaBaixa =
    tituloBuscado.data && !tituloBuscado.data.efetivada && tituloBuscado.data.saldo > 0 ? tituloBuscado.data : null;
  const faturasDeCartao = useFaturasDeCartao();
  const faturaAPagar =
    pagarFaturaId === null ? null : (faturasDeCartao.data ?? []).find((f) => f.id === pagarFaturaId) ?? null;

  //  FAIL-CLOSED: sem vínculo resolvido, nenhum diálogo que escreve abre — nem
  //  pelo deep link. As RPCs recusariam do mesmo jeito.
  const podeMover = podeMoverEntreContas(vinculo);
  const podeDarBaixa = tituloDaBaixa !== null && podeBaixarTitulo(vinculo, tituloDaBaixa);
  //  Deep link para título que NÃO está em aberto (liquidado, apagado, id
  //  errado): o diálogo abre com a frase de domínio, nunca em silêncio.
  const baixaDeTituloFechado = baixaId !== null && tituloBuscado.isSuccess && tituloDaBaixa === null;

  // ── Deep link com âncora (rodada 1 da T23) ─────────────────────────────────
  //  `destinoDeTitulo` e os redirects levam `#bloco-titulos`. Os blocos ACIMA
  //  dele (posição, cadastro, cartão) mudam de altura quando os dados chegam —
  //  rolar antes disso deixaria a lista fora da tela de novo. Então a rolagem
  //  espera o que muda a geometria e a própria lista (as consultas são as
  //  MESMAS dos blocos, mesma chave de cache: nenhum pedido a mais).
  const posicao = usePosicaoDeCaixa();
  const baldesAPagar = useTitulosPorFaixa('saida');
  const baldesAReceber = useTitulosPorFaixa('entrada');
  const linhasAPagar = useTitulosEmAberto('saida');
  const linhasAReceber = useTitulosEmAberto('entrada');
  const geometriaPronta = ![
    contas,
    posicao,
    faturasDeCartao,
    baldesAPagar,
    baldesAReceber,
    linhasAPagar,
    linhasAReceber,
  ].some((c) => c.isPending);
  useRolarAteAncora(geometriaPronta);

  // ── O cadastro de contas (bloco b) ─────────────────────────────────────────
  const criarConta = useCriarConta();
  const atualizarConta = useAtualizarConta();
  const removerConta = useRemoverConta();
  const [dialogAberto, setDialogAberto] = useState(false);
  const [contaEmEdicao, setContaEmEdicao] = useState<Conta | null>(null);
  const [contaParaRemover, setContaParaRemover] = useState<Conta | null>(null);
  const contasAtivas = (contas.data ?? []).filter((c) => !c.arquivada).length;

  function abrirNovaConta() {
    setContaEmEdicao(null);
    setDialogAberto(true);
  }
  function abrirEdicao(conta: Conta) {
    setContaEmEdicao(conta);
    setDialogAberto(true);
  }
  function fecharDialog() {
    setDialogAberto(false);
  }
  function salvar(input: ContaInput) {
    if (contaEmEdicao) {
      atualizarConta.mutate({ id: contaEmEdicao.id, alteracoes: input });
    } else {
      // Mesmo seam de `useAjustesData.ts`: uma conta nasce sempre não-arquivada.
      criarConta.mutate({ ...input, arquivada: false });
    }
    fecharDialog();
  }
  function solicitarRemocao(conta: Conta) {
    setContaParaRemover(conta);
    fecharDialog();
  }
  function confirmarRemocao() {
    if (contaParaRemover) removerConta.mutate(contaParaRemover.id);
    setContaParaRemover(null);
  }

  //  🔴 spec 2026-09-21 §10: um controle SÓ, cujo rótulo é o estado — nunca
  //  dois botões, onde um deles fica sempre sem efeito.
  const { todosRecolhidos, alternarTudo } = useControleDeBlocos(TELA_CONTAS, BLOCOS_DE_CONTAS);

  return (
    <div className="flex flex-col gap-8 p-6 lg:p-8">
      {/* h1 vem da Topbar (AppShellEmpresa), com o LED de "em desenvolvimento"
          de `itensDeNavegacao.ts`. Aqui fica o rótulo da tela inteira, o
          índice dos blocos e o controle "Recolher tudo / Expandir tudo".
          🔴 Decisão `impeccable` (Operate): o controle fica FORA do <nav> do
          índice, como IRMÃO dele — variante `ghost` (a borda já é do índice;
          dois vocabulários de botão bordado na mesma linha seriam ruído, a
          mesma razão documentada em `Recolhivel.tsx` para a seta de cada
          bloco), tamanho `md` (44px de alvo, sem ajuste). O ícone
          (`ChevronsDownUp`/`ChevronsUpDown`) ecoa o `ChevronRight` de cada
          seta sem repeti-lo, e marca "isto afeta os SETE". Em 360px o índice
          já quase enche a linha: `flex-wrap` deixa o controle cair para a
          linha de baixo sozinho, sem media query — é o que mantém a caixa do
          `<nav>` dentro dos 361px que `contas-tela-unica.spec.ts` mede. */}
      <div className="flex flex-col gap-3">
        <RotuloDeMicroprocesso codigo="12.1–12.5" texto="contas" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <IndiceDeBlocos />
          <Button type="button" variant="ghost" size="md" onClick={alternarTudo}>
            {todosRecolhidos ? (
              <ChevronsUpDown size={16} aria-hidden />
            ) : (
              <ChevronsDownUp size={16} aria-hidden />
            )}
            {todosRecolhidos ? 'Expandir tudo' : 'Recolher tudo'}
          </Button>
        </div>
      </div>

      <Bloco id="bloco-posicao">
        {/* `aoTransferir` só chega a quem pode transferir: sem ele o bloco
            não desenha o botão (nunca um botão que o banco vai recusar). */}
        <PosicaoDeCaixa aoTransferir={podeMover ? () => mudarParametro('transferencia', '1') : undefined} />
      </Bloco>

      <Bloco id="bloco-contas">
        <CadastroDeContas
          contas={contas.data}
          carregando={contas.isPending}
          erro={contas.isError}
          souDono={souDono}
          removendo={removerConta.isPending}
          aoCriar={abrirNovaConta}
          aoEditar={abrirEdicao}
          aoRemover={solicitarRemocao}
        />
        <CartaoDeCredito aoPagar={(id) => mudarParametro('pagarFatura', id)} />
      </Bloco>

      <Bloco id="bloco-titulos">
        <TitulosPorFaixa
          aba={aba}
          aoTrocarAba={(nova) => mudarParametro('aba', nova)}
          aoBaixar={aoBaixar}
          aoDesconferir={aoDesconferir}
          aoEditarInline={aoEditarInline}
          aoCorrigirFace={aoCorrigirFace}
          aoCorrigirTipo={aoCorrigirTipo}
          aoRegistrarBaixa={(id) => mudarParametro('baixa', id)}
          //  As QUATRO chaves que esta linha pode ocupar: baixa, estorno,
          //  correção de face e troca de tipo. Uma só desabilita a linha inteira.
          tituloOcupado={(id) =>
            escrita.ocupado(`baixa:${id}`) ||
            escrita.ocupado(`estorno:${id}`) ||
            escrita.ocupado(`face:${id}`) ||
            escrita.ocupado(`tipo:${id}`)
          }
        />
      </Bloco>

      <Bloco id="bloco-conciliacao">
        {conciliacaoFiltrada ? (
          <p data-recorte-de-conciliacao className="font-dado text-xs text-text-secondary">
            filtrado: conciliações abertas ·{' '}
            <button type="button" onClick={() => mudarParametro('conciliacao', null)} className="min-h-11 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-accent">
              limpar
            </button>
          </p>
        ) : null}
        <PainelDeConciliacao
          key={conciliacaoFiltrada ? `abertas-${conciliacoesAbertas[0]?.conta_id ?? 'nenhuma'}` : 'todas'}
          contaId={conciliacaoFiltrada ? (conciliacoesAbertas[0]?.conta_id ?? null) : null}
          somenteContas={conciliacaoFiltrada ? conciliacoesAbertas.map((c) => c.conta_id) : null}
        />
      </Bloco>

      <Bloco id="bloco-extrato">
        <ExtratoDaConta contaId={null} />
      </Bloco>

      <Bloco id="bloco-fluxo">
        <FluxoDeCaixa />
      </Bloco>

      {podeDarBaixa || baixaDeTituloFechado ? (
        <DialogoDeBaixa
          key={tituloDaBaixa?.id}
          aberto
          titulo={tituloDaBaixa}
          enviando={tituloDaBaixa !== null && escrita.ocupado(`baixa:${tituloDaBaixa.id}`)}
          onFechar={() => mudarParametro('baixa', null)}
          onConfirmar={async (input) => {
            const desfecho = await escrita.baixar(input);
            if (desfecho.ok) mudarParametro('baixa', null);
            return 'motivo' in desfecho ? desfecho.motivo : null;
          }}
        />
      ) : null}
      {transferenciaAberta && podeMover ? (
        <DialogoDeTransferencia
          aberto
          enviando={escrita.ocupado('transferencia')}
          onFechar={() => mudarParametro('transferencia', null)}
          onConfirmar={async (i) => {
            const desfecho = await escrita.transferir({
              origemId: i.origem,
              destinoId: i.destino,
              valor: i.valor,
              data: i.data,
              descricao: i.descricao,
            });
            if (desfecho.ok) mudarParametro('transferencia', null);
            return 'motivo' in desfecho ? desfecho.motivo : null;
          }}
        />
      ) : null}
      {pagarFaturaId !== null && podeMover ? (
        <DialogoDePagamentoDeFatura
          key={pagarFaturaId}
          aberto
          fatura={faturaAPagar}
          nomeDoCartao={(contas.data ?? []).find((c) => c.id === faturaAPagar?.conta_id)?.nome ?? ''}
          enviando={escrita.ocupado(`fatura:${pagarFaturaId}`)}
          onFechar={() => mudarParametro('pagarFatura', null)}
          onConfirmar={async (i) => {
            if (!faturaAPagar) return null;
            const desfecho = await escrita.pagarFatura({
              faturaId: faturaAPagar.id,
              contaCartaoId: faturaAPagar.conta_id,
              contaOrigemId: i.contaOrigemId,
              data: i.data,
            });
            if (desfecho.ok) mudarParametro('pagarFatura', null);
            return 'motivo' in desfecho ? desfecho.motivo : null;
          }}
        />
      ) : null}

      <AddContaDialog
        open={dialogAberto}
        onClose={fecharDialog}
        onSalvar={salvar}
        registroEmEdicao={contaEmEdicao}
        onExcluir={contaEmEdicao && souDono ? () => solicitarRemocao(contaEmEdicao) : undefined}
      />

      <ExcluirDialog
        open={contaParaRemover !== null}
        onClose={() => setContaParaRemover(null)}
        titulo={`Excluir "${contaParaRemover?.nome ?? 'conta'}"?`}
        confirmLabel="Excluir tudo"
        jaArquivada={contaParaRemover?.arquivada ?? false}
        descricao={
          <div className="flex flex-col gap-3">
            <p
              role="alert"
              className="rounded-glass-sm border border-negative/40 bg-negative-soft p-3 font-medium text-negative"
            >
              Isso também apaga TODAS as transações desta conta — e, quando alguma delas
              for uma transferência, a outra ponta some da outra conta junto. Esta ação
              não pode ser desfeita.
            </p>
            <p>
              Se você só quer tirar a conta das listas sem perder o histórico,{' '}
              <strong className="text-text-primary">arquive</strong> em vez de excluir.
              {contasAtivas <= 1 && !contaParaRemover?.arquivada ? (
                <> Sem nenhuma conta ativa você não conseguirá lançar novas transações.</>
              ) : null}
            </p>
          </div>
        }
        onArquivar={() => {
          if (contaParaRemover) atualizarConta.mutate({ id: contaParaRemover.id, alteracoes: { arquivada: true } });
          setContaParaRemover(null);
        }}
        onConfirm={confirmarRemocao}
      />
    </div>
  );
}

/**
 * Rola até o bloco do `#hash` quando a geometria da página está pronta, UMA
 * vez por chegada (a chave da `location` muda a cada navegação; um refetch não
 * rola de novo), e leva o FOCO ao cabeçalho do bloco (`<h2 tabIndex={-1}>`,
 * `CabecalhoDeBloco`) — leitor de tela anuncia onde a pessoa caiu.
 * `prefers-reduced-motion`: salto seco, sem animação.
 *
 * 🔴 spec 2026-09-21 §9: antes de rolar, a chegada ABRE todos os recolhíveis
 * daquela âncora (`RECOLHIVEIS_POR_ANCORA`) — sem isso o `scrollIntoView`
 * levaria a pessoa a um cabeçalho com o corpo escondido.
 *
 * 🔴 Rodada de conserto (T7, achado de revisão — StrictMode + cache quente):
 * `chegadaTratada` só é marcado DEPOIS que a rolagem e o foco de fato
 * aconteceram, nunca antes de agendar o quadro. `<StrictMode>` (`main.tsx`)
 * roda todo efeito de MONTAGEM duas vezes (monta → limpa → remonta), e a
 * limpeza da 1ª passada é SÍNCRONA — corre antes de o primeiro
 * `requestAnimationFrame` sequer disparar. Se `pronto` já vem `true` no
 * PRIMEIRO commit (React Query com o cache aquecido por uma navegação
 * anterior — ex.: clicar num link dentro do app em vez de um `page.goto()`
 * fresco), marcar cedo faria: 1ª passada marca `chegadaTratada` e agenda o
 * quadro duplo; a limpeza da 1ª passada cancela esse quadro ANTES de ele
 * rodar; a 2ª passada vê o guard já setado e sai cedo. Resultado medido
 * (`recolhivel-contas.spec.ts`, teste T7): o bloco ABRIA (o `expandirBloco`
 * da 1ª passada já rodara, e é idempotente), mas NENHUMA rolagem, NENHUM
 * foco — a 2ª passada, que teria feito o trabalho de verdade, desistia.
 * Marcando só quando o `scrollIntoView`/`focus` de fato executam, a 2ª
 * passada (cuja limpeza nunca roda — StrictMode só dobra a 1ª) completa o
 * quadro duplo sozinha. Continua UMA vez por chegada em operação normal: o
 * efeito só roda de novo quando `pronto`/`hash`/`key` mudam de verdade, e o
 * guard, marcado ao final, barra qualquer repetição para a MESMA chegada.
 */
function useRolarAteAncora(pronto: boolean) {
  const { hash, key } = useLocation();
  const chegadaTratada = useRef<string | null>(null);
  useEffect(() => {
    if (!pronto || hash.length < 2) return;
    const chegada = `${key}${hash}`;
    if (chegadaTratada.current === chegada) return;
    const alvo = document.getElementById(decodeURIComponent(hash.slice(1)));
    if (!alvo || !alvo.hasAttribute('data-ancora-de-bloco')) return;

    //  Expandir é idempotente e silencioso em bloco já aberto
    //  (`expandirBloco`) — rodar de novo numa eventual 2ª passada do
    //  StrictMode não tem efeito colateral.
    for (const bloco of RECOLHIVEIS_POR_ANCORA[alvo.id] ?? []) {
      expandirBloco(TELA_CONTAS, bloco);
    }

    //  Quadro DUPLO: o primeiro deixa o commit da expansão assentar, o
    //  segundo espera o paint que muda a altura de verdade.
    //  ⚠️ Guarda o id do quadro PENDENTE (troca de outer para inner) e
    //  cancela na limpeza — navegar para fora antes do quadro não pode
    //  rolar a tela seguinte.
    let quadro = requestAnimationFrame(() => {
      quadro = requestAnimationFrame(() => {
        //  🔴 Marca SÓ AQUI — depois que o trabalho de verdade aconteceu.
        //  Ver o docblock desta função para o porquê.
        chegadaTratada.current = chegada;
        const semMovimento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        alvo.scrollIntoView({ block: 'start', behavior: semMovimento ? 'auto' : 'smooth' });
        alvo.querySelector<HTMLElement>('h2[tabindex="-1"]')?.focus({ preventScroll: true });
      });
    });
    return () => cancelAnimationFrame(quadro);
  }, [pronto, hash, key]);
}

/** Um bloco da tela: o alvo da âncora do índice. `scroll-mt` deixa respiro
 *  acima do cabeçalho quando o índice leva a rolagem até ele. */
function Bloco({ id, children }: { id: IdDoBloco; children: ReactNode }) {
  return (
    <div id={id} data-ancora-de-bloco className="flex scroll-mt-6 flex-col gap-6">
      {children}
    </div>
  );
}

/**
 * O índice do mockup: uma linha de âncoras, na ordem dos blocos. Em tela
 * estreita a linha ROLA na horizontal dentro do próprio `nav` (a página não),
 * como no mockup (`overflow-x-auto`). Cada link tem 44px de alvo.
 */
function IndiceDeBlocos() {
  return (
    <nav aria-label="Blocos desta página" className="-mx-1 overflow-x-auto">
      <ul className="flex w-max items-center gap-1 px-1">
        {BLOCOS.map((b) => (
          <li key={b.id}>
            <a
              href={`#${b.id}`}
              className={[
                'inline-flex min-h-11 items-center rounded-glass-sm border border-border-glass px-3',
                'font-dado text-[11px] font-semibold tracking-[0.12em] whitespace-nowrap text-text-secondary uppercase',
                'transition-colors duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none',
                'hover:bg-surface-hover hover:text-text-primary',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
              ].join(' ')}
            >
              {b.rotulo}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
