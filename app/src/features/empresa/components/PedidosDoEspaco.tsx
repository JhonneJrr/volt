import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AvisoDeListaParcial, Button, GlassCard, cn } from '../../../components/ui';
import { RotuloDeMicroprocesso } from './RotuloDeMicroprocesso';
import { AddPedidoDialog } from './AddPedidoDialog';
import { ConfirmDialog } from '../../gastos/components/ConfirmDialog';
import {
  useAbrirProjetoDoPedido,
  useApagarPedido,
  useAprovarPedido,
  useAtualizarPedido,
  useCancelarPedido,
  useCargos,
  useClientesParaEscolha,
  useNomesDeClientes,
  useContasParaEscolha,
  useContratosPorPedido,
  useCriarContratoDoPedido,
  useCriarPedido,
  useDuplicarPedido,
  useMembros,
  useMeuVinculo,
  usePedidos,
  useResumoDeVendas,
  useSetores,
  useVinculos,
} from '../../../lib/hooks';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { avisar } from '../../../lib/avisos';
import { podeGerirContrato } from '../../../lib/contratos';
import { ehTabelaAusente, type AlteracaoDePedido, type EntradaDeItem, type EntradaDePedido, type Pedido } from '../../../lib/services/pedidos';
import { pedidoEditavel, podeAbrirProjeto, rotuloDoStatus, subtotalCent, totalCent } from '../../../lib/vendas';
import { formatBRL, formatData } from '../../../lib/format';
import { mensagemDoBanco } from '../../../lib/onboarding';
import { paths } from '../../../routes/paths';
import type { UUID } from '../../../types';
import { useMesAtivo } from '../mesAtivoContexto';
import { combinarEstados, contagemDoHoje, esperaAprovacaoDeDesconto, estadoDaConsulta, estadoDoRecorte } from './painel/filtrosDeDestino';

/**
 * A lista de pedidos e a ficha de recebíveis (fase 1 de Vendas, 04/09/2026 --
 * microprocessos `5.1` emissão, `5.3` desconto sob alçada, `5.4` prazo
 * comercial). Casco reusado de `OportunidadesDoEspaco.tsx`.
 *
 * ── NÃO HÁ "Novo pedido" AVULSO AQUI ─────────────────────────────────────────
 * Todo pedido nasce de uma oportunidade `ganho` do Comercial (`oportunidade_id`
 * é `NOT NULL`, D2). O único ponto de criação é `oportunidadeParaNovoPedido`
 * (o botão "Gerar pedido" da T9, via `?novo=` na URL que a `VendasPage` lê) e
 * o botão "Duplicar em novo rascunho" abaixo -- os dois entregam cliente E
 * oportunidade já resolvidos para `AddPedidoDialog`.
 *
 * ── Quem aprovou não tem join (spec §7.3) ────────────────────────────────────
 * `aprovado_por` é UUID e a RLS de `perfis` não deixa ler a linha do colega. O
 * nome vem de `membros_do_espaco` (`useMembros`), casando em memória. Sem
 * cair para o UUID cru quando a pessoa saiu da empresa -- o rótulo vira
 * "membro removido".
 *
 * ── Os seis estados do recebível, na ordem que a spec fixa (§10.6) ──────────
 * `recebível cancelado` (o PEDIDO está cancelado -- pergunta feita ANTES de
 * olhar `transacao_id`, porque cancelar zera o `transacao_id` de toda
 * parcela) · `substituído pela fatura #N` (`substituida_por_fatura_id` não é
 * nula -- a D3 apagou a transação da parcela E gravou a fatura que a
 * substituiu no MESMO passo; pergunta feita ANTES de olhar `transacao_id`
 * nulo, senão o recebível substituído seria lido como "alguém apagou o
 * lançamento à mão") · `pendente` (`efetivada === false`) · `recebido`
 * (`efetivada === true`) · `recebível removido` (`transacao_id is null` num
 * pedido APROVADO, sem fatura substituta -- a FK de
 * `pedido_parcelas.transacao_id` é `on delete set null`: alguém apagou o
 * lançamento pela tela de Lançamentos) · `lançamento fora do seu alcance`
 * (`transacao_id` não é nulo e o embed veio `null` -- a RLS de
 * `transacoes_select` recortou por escopo). Os dois últimos NÃO se colapsam:
 * colapsar inventaria um incidente para quem só não tem alcance -- mesma
 * regra que separa "substituído" de "removido".
 *
 * ── Gating por verbo é conveniência, não segurança ───────────────────────────
 * Quem decide é o banco (`aprovar_pedido`/`cancelar_pedido`, migration 0054).
 * `podeAgirSobrePedido` daqui só evita OFERECER um botão que a policy vai
 * recusar -- a prova de verdade é o teste PGlite da T2. As duas guardas do
 * banco (alçada -- dono, OU `aprovar_desconto`, OU desconto zero + autoria --
 * E alcance de setor -- escopo `tudo` OU mesmo setor do vínculo) são o MESMO
 * predicado nas duas funções (o comentário de `cancelar_pedido` na 0054 chama
 * isso de "predicado idêntico, palavra por palavra"), então uma função só
 * decide as duas ações.
 *
 * ── Cancelar um pedido aprovado é reversão real, não decoração ──────────────
 * `cancelar_pedido` (0054, provada em PGlite) apaga as transações pendentes
 * que a aprovação gerou e libera a oportunidade (`uq_pedidos_oportunidade_viva`
 * é parcial em `status <> cancelado`) para um pedido novo. Sem o botão aqui a
 * RPC ficava inacessível da tela -- achado C1 da revisão do branch.
 */
export function PedidosDoEspaco({
  espacoId,
  oportunidadeParaNovoPedido = null,
  limparNovo,
}: {
  espacoId: UUID | null;
  /**
   * Contexto de criação vindo de FORA -- o botão "Gerar pedido" na
   * oportunidade `ganho` (T9), lido da URL `?novo=` pela `VendasPage`. Quando
   * muda para um valor não-nulo, abre `AddPedidoDialog` já em criação, com
   * cliente e oportunidade travados. `null` fora desse fluxo.
   */
  oportunidadeParaNovoPedido?: { oportunidadeId: UUID; clienteId: UUID; clienteNome: string } | null;
  /**
   * Tira `?novo=` da URL (`VendasPage`) quando o diálogo de criação fecha --
   * sem isto um F5 depois de fechar reabre o diálogo sozinho, porque o
   * parâmetro continua lá e o efeito abaixo dispara de novo na remontagem.
   * Opcional só para não quebrar quem monta este componente sem `VendasPage`.
   */
  limparNovo?: () => void;
}) {
  const pedidos = usePedidos(espacoId);
  //  Fase Hierarquia (22/09): Vendas so APONTA cliente e conta -- os dois
  //  cadastros inteiros estao atras de `ver_comercial`/`ver_contas`, e as duas
  //  views sao liberadas tambem por `ver_vendas`.
  const clientes = useClientesParaEscolha(espacoId);
  //  ANEXO 2 da Task 11: o nome do cliente NAO vem mais por embed do
  //  PostgREST (`cliente:clientes(nome)`) -- ele sairia `null` para um cargo
  //  com `ver_vendas` e sem `ver_comercial`. Vem da MESMA lista de escolha
  //  acima, sem requisicao nova (mesma chave de cache).
  const nomesDeClientes = useNomesDeClientes(espacoId);
  //  Task 11b (23/09): o contrato do pedido NAO vem mais por embed
  //  (`contrato:contratos(id, numero, status)`) -- ele sairia vazio para um
  //  cargo com `ver_vendas` e sem `ver_contratos`, e a tela perderia o vinculo.
  //  Vem da view `contratos_para_escolha`, ja resolvida para o contrato VIVO de
  //  cada pedido.
  //   `isPending`/`isError` viajam junto porque mapa VAZIO e mapa AINDA NAO
  //  CARREGADO tem a mesma cara: sem eles, a tela ofereceria "Gerar contrato"
  //  na janela de carregamento num pedido que ja tem contrato.
  const {
    mapa: contratosPorPedido,
    isPending: contratosPendentes,
    isError: contratosComErro,
  } = useContratosPorPedido(espacoId);
  const contas = useContasParaEscolha(espacoId);
  const setores = useSetores(espacoId);
  const membros = useMembros(espacoId);
  const { vinculo, isPending: vinculoPending } = useMeuVinculo();
  const { usuarioId } = useEspacoAtivo();

  const criar = useCriarPedido(espacoId);
  const atualizar = useAtualizarPedido(espacoId);
  const apagar = useApagarPedido(espacoId);
  const duplicar = useDuplicarPedido(espacoId);
  const aprovarMut = useAprovarPedido(espacoId);
  const cancelarMut = useCancelarPedido(espacoId);
  const abrirProjetoMut = useAbrirProjetoDoPedido(espacoId);
  const criarContratoMut = useCriarContratoDoPedido(espacoId);

  const [aberto, setAberto] = useState(false);
  const [emEdicao, setEmEdicao] = useState<Pedido | null>(null);
  const [origem, setOrigem] = useState<{ oportunidadeId: UUID; clienteId: UUID; clienteNome: string } | null>(null);
  const [erroForm, setErroForm] = useState<string | null>(null);
  const [paraExcluir, setParaExcluir] = useState<Pedido | null>(null);
  const [paraAprovar, setParaAprovar] = useState<Pedido | null>(null);
  const [paraCancelar, setParaCancelar] = useState<Pedido | null>(null);
  const [paraAbrirProjeto, setParaAbrirProjeto] = useState<Pedido | null>(null);
  const [paraGerarContrato, setParaGerarContrato] = useState<Pedido | null>(null);
  const [selecionadoId, setSelecionadoId] = useState<string | null>(null);

  // Chegou um `?novo=` novo (T9): abre a criação já travada nesse cliente/oportunidade.
  useEffect(() => {
    if (oportunidadeParaNovoPedido === null) return;
    setEmEdicao(null);
    setOrigem(oportunidadeParaNovoPedido);
    setErroForm(null);
    setAberto(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [oportunidadeParaNovoPedido?.oportunidadeId]);

  const lista = pedidos.data ?? [];
  //  Destino do Hoje (§8.9, D24): `?filtro=desconto_a_aprovar` — rascunho com
  //  desconto cujo autor NÃO pode aprovar sozinho. O autor sem alçada sai de
  //  `espaco_membros` e `cargos`, que todo membro lê.
  const [parametros, setParametros] = useSearchParams();
  const filtroDesconto = parametros.get('filtro') === 'desconto_a_aprovar';
  const vinculosDoEspaco = useVinculos(espacoId);
  const cargosDoEspaco = useCargos(espacoId);
  const { competencia } = useMesAtivo();
  const resumoDeVendas = useResumoDeVendas(competencia, filtroDesconto);
  //  Fix round 1 (achado Codex): a alçada é a COMBINAÇÃO das duas consultas --
  //  erro de QUALQUER uma (não só pendência) tira o recorte do estado
  //  "pronto", senão o autor não encontrado por ERRO de rede conta como
  //  "aguardando aprovação" (`esperaAprovacaoDeDesconto` trata ausência de
  //  vínculo como alçada zero, e um array vazio por ERRO parece exatamente isso).
  const estadoDaAlcada = combinarEstados(estadoDaConsulta(vinculosDoEspaco), estadoDaConsulta(cargosDoEspaco));
  const estadoRecorteDePedidos = estadoDoRecorte(filtroDesconto, estadoDaAlcada);
  const listaVisivel =
    estadoRecorteDePedidos === 'pronto'
      ? lista.filter((p) => esperaAprovacaoDeDesconto(p, vinculosDoEspaco.data ?? [], cargosDoEspaco.data ?? []))
      : estadoRecorteDePedidos === 'sem_filtro'
        ? lista
        : [];
  function limparFiltro() {
    setParametros(
      (antes) => {
        const proximo = new URLSearchParams(antes);
        proximo.delete('filtro');
        return proximo;
      },
      { replace: true },
    );
  }
  const tabelaAusente = pedidos.isError && ehTabelaAusente(pedidos.error);
  const aprovados = lista.filter((p) => p.status === 'aprovado');
  const totalAprovadoCent = aprovados.reduce(
    (soma, p) => soma + totalCent(subtotalCent(p.itens), p.desconto_pct),
    0,
  );

  //  Fix round 1 (achado Codex, item 1): a ficha resolve na lista VISÍVEL --
  //  com filtro ativo, um pedido fora do recorte não pode aparecer na ficha
  //  mesmo que a tabela (que já usa `listaVisivel`) não o mostre.
  const selecionado = listaVisivel.find((p) => p.id === selecionadoId) ?? listaVisivel[0] ?? null;

  function nomeDoMembro(id: UUID | null): string | null {
    if (id === null) return null;
    return (membros.data ?? []).find((m) => m.usuario_id === id)?.nome ?? 'membro removido';
  }

  /**
   * O predicado das guardas 6/3a de `aprovar_pedido`/`cancelar_pedido`
   * (0054), palavra por palavra: PERNA 1 alçada (dono, OU `aprovar_desconto`,
   * OU desconto zero + autoria) E PERNA 2 alcance de setor (escopo `tudo` OU
   * o MESMO setor do vínculo -- `null === null` cobre "sem setor" dos dois
   * lados, o par null-safe de `is not distinct from` no banco). Faltava a
   * perna 2 aqui (achado C4 da revisão do branch): o botão aparecia para quem
   * o banco ia recusar por setor, e a recusa só vinha depois do clique.
   */
  function podeAgirSobrePedido(p: Pedido): boolean {
    if (vinculoPending || vinculo === null) return false;
    const temAlcada =
      vinculo.papel === 'dono' ||
      vinculo.permissoes?.includes('aprovar_desconto') === true ||
      (p.desconto_pct === 0 && p.criado_por === usuarioId);
    if (!temAlcada) return false;
    return vinculo.escopo === 'tudo' || p.setor_id === vinculo.setorId;
  }

  const podeAprovar = podeAgirSobrePedido;
  const podeCancelar = podeAgirSobrePedido;

  /**
   * Predicado IRMAO de `podeAgirSobrePedido`, nao o mesmo -- de proposito.
   * `podeAbrirProjeto` (`lib/vendas.ts`) tem DUAS pernas de alcada (dono ou
   * `aprovar_desconto`), sem a terceira (desconto zero + autoria propria) que
   * `podeAgirSobrePedido` tem: a RPC do handoff nao concede essa terceira
   * perna (spec §7.4/§9.4), e reusar o predicado de aprovar/cancelar mostraria
   * o botao ao vendedor comum no proprio pedido com 0% de desconto, so para o
   * clique voltar `42501`. Nao "simplifique" os dois de volta num so.
   */
  function podeAbrirProjetoDoPedido(p: Pedido): boolean {
    if (vinculo === null) return false;
    return podeAbrirProjeto(
      { papel: vinculo.papel ?? '', permissoes: vinculo.permissoes, escopo: vinculo.escopo ?? '', setorId: vinculo.setorId },
      p,
    );
  }

  /**
   * Predicado IRMAO de `podeAgirSobrePedido` e de `podeAbrirProjetoDoPedido`,
   * NAO o mesmo -- de proposito (T11). Os dois olham `aprovar_desconto`, que
   * decide PRECO; `podeGerirContrato` (T1) olha `gerir_contratos`, que decide
   * COMPROMISSO. Reusar o errado mostraria o botao a quem o banco recusaria
   * com `42501`. O setor de referencia e o do PEDIDO (D5), nao o do vinculo,
   * espelhando `setor_id` que `criar_contrato_do_pedido` herda do pedido.
   */
  function podeGerarContrato(p: Pedido): boolean {
    if (vinculo === null) return false;
    return podeGerirContrato(
      { papel: vinculo.papel ?? '', permissoes: vinculo.permissoes, escopo: vinculo.escopo ?? '', setorId: vinculo.setorId },
      { setor_id: p.setor_id },
    );
  }

  function podeEditar(p: Pedido): boolean {
    if (!pedidoEditavel(p.status) || vinculoPending || vinculo === null) return false;
    return vinculo.papel === 'dono' || p.criado_por === usuarioId;
  }

  function abrirEdicao(p: Pedido) {
    setEmEdicao(p);
    setOrigem(null);
    setErroForm(null);
    setAberto(true);
  }

  function fecharDialogo() {
    setAberto(false);
    setOrigem(null);
    limparNovo?.();
  }

  function salvar(entrada: EntradaDePedido, itens: EntradaDeItem[]) {
    setErroForm(null);
    const aoErrar = (e: unknown) => setErroForm(mensagemDoBanco(e));
    const aoConcluir = () => {
      setAberto(false);
      setOrigem(null);
      limparNovo?.();
    };
    if (emEdicao) {
      const alteracao: AlteracaoDePedido = {
        cliente_id: entrada.cliente_id,
        conta_id: entrada.conta_id,
        setor_id: entrada.setor_id,
        desconto_pct: entrada.desconto_pct,
        condicao_dias: entrada.condicao_dias,
        observacoes: entrada.observacoes,
      };
      atualizar.mutate({ id: emEdicao.id, alteracoes: { alteracao, itens } }, { onSuccess: aoConcluir, onError: aoErrar });
    } else {
      criar.mutate({ entrada, itens }, { onSuccess: aoConcluir, onError: aoErrar });
    }
  }

  function duplicarECorrigir(p: Pedido) {
    duplicar.mutate(p, {
      onSuccess: (novo) => {
        avisar.sucesso('Pedido criado');
        setEmEdicao(novo);
        setOrigem(null);
        setErroForm(null);
        setAberto(true);
      },
      onError: (e) => avisar.erro(mensagemDoBanco(e)),
    });
  }

  function confirmarAprovacao() {
    if (!paraAprovar) return;
    const alvo = paraAprovar;
    setParaAprovar(null);
    aprovarMut.mutate(alvo.id, {
      onSuccess: () => avisar.sucesso('Pedido aprovado'),
      onError: (e) => avisar.erro(mensagemDoBanco(e)),
    });
  }

  function confirmarCancelamento() {
    if (!paraCancelar) return;
    const alvo = paraCancelar;
    setParaCancelar(null);
    cancelarMut.mutate(alvo.id, {
      onSuccess: () => avisar.sucesso('Pedido cancelado'),
      onError: (e) => avisar.erro(mensagemDoBanco(e)),
    });
  }

  function confirmarAberturaDeProjeto() {
    if (!paraAbrirProjeto) return;
    const alvo = paraAbrirProjeto;
    setParaAbrirProjeto(null);
    abrirProjetoMut.mutate(alvo.id, {
      onSuccess: () => avisar.sucesso('Projeto aberto'),
      onError: (e) => avisar.erro(mensagemDoBanco(e)),
    });
  }

  function confirmarGeracaoDeContrato() {
    if (!paraGerarContrato) return;
    const alvo = paraGerarContrato;
    setParaGerarContrato(null);
    criarContratoMut.mutate(alvo.id);
  }

  function confirmarExclusao() {
    if (!paraExcluir) return;
    const id = paraExcluir.id;
    setParaExcluir(null);
    apagar.mutate(id);
  }

  return (
    <GlassCard padding="none" data-testid="pedidos" className="overflow-x-auto">
      <div className="flex flex-col gap-1 px-5 pt-5 sm:px-6 sm:pt-6">
        <RotuloDeMicroprocesso codigo="5.1 · 5.3 · 5.4" texto="pedido de venda" />
        <h2 className="text-lg font-semibold text-text-primary">Pedidos</h2>
      </div>

      {filtroDesconto ? (
        <p data-recorte-de-pedidos className="font-dado px-5 pt-2 text-xs text-text-secondary sm:px-6">
          filtrado: desconto a aprovar ·{' '}
          <button type="button" onClick={limparFiltro} className="min-h-11 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-accent">
            limpar
          </button>
        </p>
      ) : null}

      {espacoId === null || pedidos.isLoading || estadoRecorteDePedidos === 'carregando' ? (
        <div className="p-5 sm:p-6" role="status" aria-live="polite">
          <span className="sr-only">Carregando os pedidos…</span>
          <div className="h-24 animate-pulse rounded-glass-sm bg-surface-sunken" />
        </div>
      ) : (pedidos.isError && lista.length === 0) || estadoRecorteDePedidos === 'erro' ? (
        <p role="alert" className="p-5 text-sm text-negative sm:p-6">
          {estadoRecorteDePedidos === 'erro'
            ? 'Não consegui conferir quem pode aprovar desconto agora. Recarregue a página.'
            : tabelaAusente
              ? 'A tela de pedidos ainda não foi publicada nesta empresa. Fale com quem cuida do sistema.'
              : 'Não consegui carregar os pedidos agora.'}
        </p>
      ) : lista.length === 0 ? (
        <div className="p-5 sm:p-6">
          <p className="text-sm text-text-secondary">Nenhum pedido registrado ainda.</p>
          <p className="pt-1 text-sm text-text-muted">
            Um pedido nasce de uma oportunidade ganha, na sub-aba Oportunidades do Comercial.
          </p>
        </div>
      ) : (
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <caption className="sr-only">
            Pedidos de venda da empresa, com número, cliente, total líquido, desconto e quem
            aprovou, condição comercial e status.
          </caption>
          <thead>
            <tr className="num border-b border-border-glass text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">
              <th scope="col" className="px-5 py-3 text-left sm:px-6">Nº</th>
              <th scope="col" className="px-3 py-3 text-left">Cliente</th>
              <th scope="col" className="px-3 py-3 text-right">Itens</th>
              <th scope="col" className="px-3 py-3 text-right">Total</th>
              <th scope="col" className="px-3 py-3 text-left">Desconto</th>
              <th scope="col" className="px-3 py-3 text-left">Condição</th>
              <th scope="col" className="px-3 py-3 text-left">Status</th>
              <th scope="col" className="px-5 py-3 text-right sm:px-6">Ação</th>
            </tr>
          </thead>
          <tbody>
            {listaVisivel.map((p) => {
              const total = totalCent(subtotalCent(p.itens), p.desconto_pct);
              const aprovadorNome = nomeDoMembro(p.aprovado_por);
              const selecionadaLinha = selecionado?.id === p.id;
              return (
                <tr
                  key={p.id}
                  data-testid={`pedido-${p.numero ?? 'rascunho'}`}
                  onClick={() => setSelecionadoId(p.id)}
                  className={cn(
                    'cursor-pointer border-b border-border-glass/60 last:border-0',
                    selecionadaLinha ? 'bg-accent-soft/40' : 'hover:bg-surface-hover',
                  )}
                >
                  <th scope="row" className="num px-5 py-3 text-left font-medium text-text-primary sm:px-6">
                    {p.numero === null ? (
                      <span className="text-text-muted italic">rascunho</span>
                    ) : (
                      `#${p.numero}`
                    )}
                  </th>
                  <td className="px-3 py-3 text-left text-text-secondary">{nomesDeClientes.get(p.cliente_id) ?? '—'}</td>
                  <td className="num px-3 py-3 text-right text-text-secondary">{p.itens.length}</td>
                  <td className="num font-dado px-3 py-3 text-right font-semibold text-text-primary">
                    {formatBRL(total / 100)}
                  </td>
                  <td className="px-3 py-3 text-left text-text-secondary">
                    <span className="num">{p.desconto_pct}%</span>
                    {aprovadorNome !== null ? (
                      <span className="text-text-muted"> · {aprovadorNome}</span>
                    ) : p.status === 'rascunho' && p.desconto_pct > 0 ? (
                      <span className="text-text-muted"> · aguarda alçada</span>
                    ) : null}
                  </td>
                  <td className="num px-3 py-3 text-left text-text-secondary">{p.condicao_dias.join('/')}</td>
                  <td className="px-3 py-3 text-left">
                    <StatusPedido status={p.status} />
                  </td>
                  <td className="px-5 py-3 text-right sm:px-6" onClick={(e) => e.stopPropagation()}>
                    <div className="flex justify-end gap-2">
                      {podeEditar(p) ? (
                        <Button type="button" variant="secondary" size="sm" onClick={() => abrirEdicao(p)}>
                          Editar
                        </Button>
                      ) : null}
                      {p.status === 'rascunho' && podeAprovar(p) ? (
                        <Button type="button" size="sm" onClick={() => setParaAprovar(p)}>
                          Aprovar
                        </Button>
                      ) : null}
                      {p.status === 'aprovado' && podeCancelar(p) ? (
                        <Button type="button" variant="secondary" size="sm" onClick={() => setParaCancelar(p)}>
                          Cancelar pedido
                        </Button>
                      ) : null}
                      {p.status === 'aprovado' && p.projeto?.[0] ? (
                        <Link
                          to={`${paths.empresaOrcamento}?aba=projetos`}
                          className="inline-flex h-9 items-center text-sm font-medium text-accent-strong underline underline-offset-2 hover:no-underline"
                        >
                          Projeto aberto: {p.projeto[0].projeto.nome}
                        </Link>
                      ) : p.status === 'aprovado' && podeAbrirProjetoDoPedido(p) ? (
                        <Button type="button" variant="secondary" size="sm" onClick={() => setParaAbrirProjeto(p)}>
                          Abrir projeto
                        </Button>
                      ) : null}
                      {p.status === 'aprovado' ? (() => {
                        //  FECHADO ENQUANTO NAO SE SABE. Enquanto a view nao
                        // respondeu, um traco no lugar do link e do botao: o
                        // mapa vazio ainda nao quer dizer "sem contrato".
                        if (contratosPendentes) {
                          return (
                            <span
                              data-testid={`contrato-do-pedido-carregando-${p.numero ?? 'rascunho'}`}
                              className="inline-flex h-9 items-center text-sm text-text-muted"
                            >
                              —
                            </span>
                          );
                        }
                        //  E SE A CONSULTA FALHOU, nada de botao: oferecer
                        // "Gerar contrato" sem saber levaria a uma duplicata que
                        // o banco recusa (`uq_contrato_por_pedido_vivo`).
                        if (contratosComErro) return null;
                        const contratoVivo = contratosPorPedido.get(p.id);
                        if (contratoVivo) {
                          return (
                            <Link
                              to={paths.empresaContratos}
                              data-testid={`contrato-do-pedido-${p.numero ?? 'rascunho'}`}
                              className="inline-flex h-9 items-center text-sm font-medium text-accent-strong underline underline-offset-2 hover:no-underline"
                            >
                              {contratoVivo.numero === null ? 'Contrato sem número' : `Contrato #${contratoVivo.numero}`}
                            </Link>
                          );
                        }
                        return podeGerarContrato(p) ? (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            data-testid={`gerar-contrato-${p.numero ?? 'rascunho'}`}
                            onClick={() => setParaGerarContrato(p)}
                          >
                            Gerar contrato
                          </Button>
                        ) : null;
                      })() : null}
                      {p.status === 'cancelado' ? (
                        <Button type="button" variant="secondary" size="sm" onClick={() => duplicarECorrigir(p)}>
                          Duplicar em novo rascunho
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr data-testid="pedidos-total" className="border-t border-border-glass bg-surface-sunken/40">
              <th scope="row" colSpan={8} className="num font-dado px-5 py-3 text-left text-text-secondary sm:px-6">
                {aprovados.length === 1 ? '1 pedido aprovado' : `${aprovados.length} pedidos aprovados`}, {formatBRL(totalAprovadoCent / 100)}
              </th>
            </tr>
          </tfoot>
        </table>
      )}

      {selecionado ? (
        <FichaDoPedido pedido={selecionado} clienteNome={nomesDeClientes.get(selecionado.cliente_id) ?? '—'} />
      ) : null}

      <AddPedidoDialog
        open={aberto}
        onClose={fecharDialogo}
        onSalvar={salvar}
        onExcluir={
          emEdicao
            ? () => {
                const alvo = emEdicao;
                setAberto(false);
                setEmEdicao(null);
                setParaExcluir(alvo);
              }
            : undefined
        }
        registroEmEdicao={emEdicao}
        origemOportunidade={origem}
        clientes={clientes.data ?? []}
        contas={contas.data ?? []}
        setores={setores.data ?? []}
        vinculo={vinculo}
        espacoId={espacoId}
        erro={erroForm}
      />

      <ConfirmDialog
        open={paraExcluir !== null}
        onClose={() => setParaExcluir(null)}
        onConfirm={confirmarExclusao}
        titulo="Excluir pedido"
        descricao="Este rascunho é apagado — o que já foi aprovado nunca chega aqui. Isso não pode ser desfeito."
        confirmLabel="Excluir pedido"
      />

      {/* Aprovar merece a confirmação mais que apagar: gera dinheiro. */}
      <ConfirmDialog
        open={paraAprovar !== null}
        onClose={() => setParaAprovar(null)}
        onConfirm={confirmarAprovacao}
        titulo="Aprovar pedido"
        descricao="Isso carimba o número, materializa as parcelas e lança uma conta a receber por parcela. Dá para cancelar depois, por esta mesma tela, enquanto nenhuma parcela tiver sido recebida ou alterada a mão."
        confirmLabel="Aprovar pedido"
      />

      {/* Cancelar apaga dinheiro (as parcelas ainda pendentes) -- mesmo peso da aprovação. */}
      <ConfirmDialog
        open={paraCancelar !== null}
        onClose={() => setParaCancelar(null)}
        onConfirm={confirmarCancelamento}
        titulo="Cancelar pedido"
        descricao="Isso apaga as parcelas ainda pendentes deste pedido e libera a oportunidade para um pedido novo. Uma parcela já recebida, ou alterada a mão no caixa, trava o cancelamento até ser ajustada."
        confirmLabel="Cancelar pedido"
      />

      {/* Handoff (5.7): cria uma linha em `projetos` e o vinculo em `pedido_projetos` -- sem update otimista, quem decide e o banco. */}
      <ConfirmDialog
        open={paraAbrirProjeto !== null}
        onClose={() => setParaAbrirProjeto(null)}
        onConfirm={confirmarAberturaDeProjeto}
        titulo="Abrir projeto"
        descricao="Isso cria um projeto em Orçamento com a receita prevista deste pedido, para a operação acompanhar a execução."
        confirmLabel="Abrir projeto"
      />

      {/* `6.1` caminho A (`criar_contrato_do_pedido`): sem update otimista, quem decide e o banco. */}
      <ConfirmDialog
        open={paraGerarContrato !== null}
        onClose={() => setParaGerarContrato(null)}
        onConfirm={confirmarGeracaoDeContrato}
        titulo="Gerar contrato"
        descricao="Isso cria um contrato em rascunho para este pedido, com cliente, objeto e valor herdados dele. A análise e a aprovação do contrato acontecem depois, na aba Contratos."
        confirmLabel="Gerar contrato"
      />

      <AvisoDeListaParcial
        linhas={listaVisivel.length}
        contagem={estadoRecorteDePedidos === 'pronto' ? contagemDoHoje(resumoDeVendas.data, 'vendas.desconto_a_aprovar') : null}
      />
    </GlassCard>
  );
}

/** Peso tipográfico e ordem, NUNCA cor -- a paleta categórica de setor já colide com dinheiro (spec §7.3, dívida 53). */
function StatusPedido({ status }: { status: Pedido['status'] }) {
  return (
    <span
      className={cn(
        'num text-xs tracking-wide uppercase',
        status === 'aprovado' && 'font-bold text-text-primary',
        status === 'rascunho' && 'font-medium text-text-muted italic',
        status === 'cancelado' && 'font-normal text-text-muted line-through',
      )}
    >
      {rotuloDoStatus(status)}
    </span>
  );
}

/**
 * A ficha do pedido selecionado: itens, totais e uma linha por parcela com os
 * SEIS estados de recebível, avaliados nesta ordem (spec §7.3, §10.6).
 */
function FichaDoPedido({ pedido, clienteNome }: { pedido: Pedido; clienteNome: string }) {
  const subtotal = subtotalCent(pedido.itens);
  const total = totalCent(subtotal, pedido.desconto_pct);

  return (
    <div className="border-t border-border-glass p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold text-text-primary">
          {pedido.numero === null ? 'Rascunho' : `Pedido #${pedido.numero}`} · {clienteNome}
        </h3>
        <span className="num font-dado text-sm text-text-secondary">Total líquido: {formatBRL(total / 100)}</span>
      </div>

      {pedido.itens.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-1 text-sm text-text-secondary">
          {[...pedido.itens]
            .sort((a, b) => a.ordem - b.ordem)
            .map((item) => (
              <li key={item.id} className="flex justify-between gap-3">
                <span>
                  {item.descricao} <span className="text-text-muted">· {item.quantidade}×</span>
                </span>
                <span className="num font-dado">{formatBRL(item.quantidade * item.valor_unitario)}</span>
              </li>
            ))}
        </ul>
      ) : null}

      <div className="mt-4">
        <span className="text-xs font-semibold tracking-wide text-text-muted uppercase">Parcelas</span>
        <div data-testid="parcelas" className="mt-2 flex flex-col gap-2">
          {pedido.parcelas.length === 0 ? (
            <p className="text-sm text-text-muted">
              {pedido.status === 'rascunho'
                ? 'Ainda não há parcelas — elas nascem na aprovação.'
                : 'Nenhuma parcela registrada.'}
            </p>
          ) : (
            [...pedido.parcelas]
              .sort((a, b) => a.numero - b.numero)
              .map((parcela) => (
                <div
                  key={parcela.id}
                  className="flex items-center justify-between gap-3 rounded-control border border-border-glass bg-surface px-3 py-2 text-sm"
                >
                  <span className="text-text-secondary">
                    Parcela {parcela.numero} · {formatData(parcela.vencimento)}
                  </span>
                  <span className="num font-dado font-semibold text-text-primary">
                    {formatBRL(parcela.valor)}
                  </span>
                  <EstadoDoRecebivel pedido={pedido} parcela={parcela} />
                </div>
              ))
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Os SEIS estados, na ordem de avaliação que a spec fixa (§10.6): primeiro
 * pergunta se o PEDIDO foi cancelado (senão uma parcela órfã de um
 * cancelamento normal seria lida como incidente); 🔴 SÓ DEPOIS pergunta se a
 * fatura substituiu a parcela (`substituida_por_fatura_id` não nula) --
 * ANTES de olhar `transacao_id`, porque uma parcela substituída também tem
 * `transacao_id` nulo, e o `if` de "removido" venceria primeiro; só então
 * olha `efetivada`, e só por fim distingue "removido" (o embed é null porque
 * a FK apagou, sem fatura substituta) de "fora do seu alcance" (o embed é
 * null porque a RLS recortou por escopo) -- os dois NUNCA se colapsam.
 */
function EstadoDoRecebivel({
  pedido,
  parcela,
}: {
  pedido: Pedido;
  parcela: Pedido['parcelas'][number];
}) {
  const estado = (() => {
    if (pedido.status === 'cancelado') return 'recebível cancelado' as const;
    if (parcela.substituida_por_fatura_id !== null) return 'substituído pela fatura' as const;
    if (parcela.transacao !== null) return parcela.transacao.efetivada ? ('recebido' as const) : ('pendente' as const);
    if (parcela.transacao_id === null) return 'recebível removido' as const;
    return 'lançamento fora do seu alcance' as const;
  })();

  // A coluna guarda um UUID; o rótulo promete o número da fatura, que só o
  // embed `fatura_substituta:faturas(numero)` entrega. Sem número não se
  // imprime `#`: o fallback é "substituído por uma fatura", nunca `#undefined`
  // -- a coluna preenchida já prova o fato, o número só o nomeia (spec §10.6).
  const numeroDaFaturaSubstituta = parcela.fatura_substituta?.numero;
  const rotulo =
    estado === 'substituído pela fatura'
      ? numeroDaFaturaSubstituta !== undefined
        ? `substituído pela fatura #${numeroDaFaturaSubstituta}`
        : 'substituído por uma fatura'
      : estado;

  const classe: Record<typeof estado, string> = {
    pendente: 'border-accent/40 bg-accent-soft text-accent-strong',
    recebido: 'border-positive/40 bg-positive-soft text-positive',
    'recebível removido': 'border-warning/40 border-dashed bg-warning-soft text-warning',
    'lançamento fora do seu alcance': 'border-border-glass border-dashed bg-surface-sunken text-text-muted',
    'recebível cancelado': 'border-border-glass bg-surface-sunken text-text-muted line-through',
    // Neutra, no molde de "recebível cancelado" (sem o line-through, que é
    // específico do cancelamento): substituição é operação regular, não
    // anomalia -- nunca a classe de aviso (spec §10.6).
    'substituído pela fatura': 'border-border-glass bg-surface-sunken text-text-muted',
  };

  return (
    <span
      className={cn(
        'num rounded-control border px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase',
        classe[estado],
      )}
    >
      {rotulo}
    </span>
  );
}
