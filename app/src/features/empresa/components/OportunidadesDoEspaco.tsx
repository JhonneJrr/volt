import { useState } from 'react';
import { Plus, ShoppingCart } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { AvisoDeListaParcial, Button, GlassCard, cn } from '../../../components/ui';
import { RotuloDeMicroprocesso } from './RotuloDeMicroprocesso';
import { AddOportunidadeDialog } from './AddOportunidadeDialog';
import { ConfirmDialog } from '../../gastos/components/ConfirmDialog';
import {
  useApagarOportunidade,
  useAtualizarOportunidade,
  useClientes,
  useCriarOportunidade,
  useHojeDoEspaco,
  useMembros,
  useMeuVinculo,
  useOportunidades,
  usePedidos,
  useResumoComercial,
} from '../../../lib/hooks';
import { agruparPorEstagio, rotuloDoEstagio, totalDoFunil } from '../../../lib/comercial';
import { ehTabelaAusente } from '../../../lib/tabelaAusente';
import { formatBRL, formatData } from '../../../lib/format';
import { mensagemDoBanco } from '../../../lib/onboarding';
import { paths } from '../../../routes/paths';
import type { EntradaDeOportunidade, Oportunidade } from '../../../lib/services/oportunidades';
import type { UUID } from '../../../types';
import { useMesAtivo } from '../mesAtivoContexto';
import { contagemDoHoje, estadoDaConsulta, estadoDoRecorte, oportunidadeComFechamentoVencido } from './painel/filtrosDeDestino';

/**
 * O funil comercial (fase 1 de Comercial, 03/09/2026 -- microprocessos `4.2`
 * qualificacao e `4.7` registro de ganho ou perda; `4.4` montagem da solucao,
 * `4.5` valor da proposta e `4.6` negociacao cobertos EM PARTE, por
 * `observacoes` e `valor_estimado`). Ver `docs/MAPA-DE-PROCESSOS.md:58`.
 *
 * ── UMA TABELA COM UM `<tbody>` POR ESTAGIO, nao um kanban ──────────────────
 * A ordem dos grupos vem de `ESTAGIOS` (`lib/comercial.ts`), que espelha o enum
 * da 0052. `agruparPorEstagio` devolve TAMBEM os grupos vazios, de proposito: um
 * funil sem nenhum "qualificado" e o fato que revela o gargalo.
 *
 * SEM COR CATEGORICA POR ESTAGIO (divida 53, o dono confirmou em 02/09 que
 * fica): a paleta categorica de setor ja colide com a semantica de dinheiro --
 * "Vendas", no indice 7, sai VERMELHO. Estagio ganha PESO TIPOGRAFICO e ORDEM.
 * A unica cor semantica aqui e `text-positive`/`text-negative`, e so sobre o
 * subtotal de ganho e de perdido, que e dinheiro de verdade.
 *
 * NAO E KANBAN, e isso e POLITICA, nao gosto: a politica de teste vigente e
 * "unit nas puras + UM smoke; nada de simular ponteiro, arrasto, hover". O repo
 * tem `dnd-kit`, mas arrastar e justamente o que nao se prova.
 *
 * LISTA SIMPLES DE PROPOSITO: sem busca, sem paginacao. Uma a duas dezenas de
 * negocios. Quando passar disso, entram busca e paginacao -- nao antes.
 *
 * O RESPONSAVEL vem da RPC `membros_do_espaco` (`useMembros`), unico caminho:
 * a RLS de `perfis` nao deixa ler a linha do colega.
 *
 * ── "Gerar pedido" -- a costura com Vendas (T9, 04/09/2026) ─────────────────
 * Na oportunidade `ganho`, a acao e um `<Link>` DE VERDADE para
 * `paths.empresaVendas?novo=<id>` (nao `onClick` + `navigate`) -- proposital:
 * um `<a href>` real e o que deixa a T11 provar o destino LENDO o atributo,
 * sem precisar clicar e atravessar o `ProtectedRoute` (que redireciona pra
 * `/login` sem sessao -- clicar de verdade nesta pagina de preview levaria o
 * smoke a correr atras de um redirecionamento, nao a provar a costura). A
 * `VendasPage` quem le esse parametro e abre `AddPedidoDialog` ja com cliente
 * e oportunidade travados (spec §7.2). LINK, nao gatilho de banco: automatico
 * levantaria "o que acontece se a oportunidade voltar de ganho para
 * proposta?", e aqui o automatico escreveria em `transacoes`.
 *
 * A acao SOME quando ja existe pedido nao-cancelado da oportunidade --
 * CONVENIENCIA, nao seguranca: quem decide de verdade e o indice parcial
 * `uq_pedidos_oportunidade_viva`, que devolve `23505` no segundo clique. Por
 * isso `usePedidos` entra aqui tambem, so para esconder o que a policy ja
 * recusaria.
 */
export function OportunidadesDoEspaco({ espacoId }: { espacoId: UUID | null }) {
  const oportunidades = useOportunidades(espacoId);
  const clientes = useClientes(espacoId);
  const membros = useMembros(espacoId);
  const pedidos = usePedidos(espacoId);
  const { vinculo, isPending: vinculoPending } = useMeuVinculo();
  const ehDono = !vinculoPending && vinculo?.papel === 'dono';

  const criar = useCriarOportunidade(espacoId);
  const atualizar = useAtualizarOportunidade(espacoId);
  const apagar = useApagarOportunidade(espacoId);

  const [aberto, setAberto] = useState(false);
  const [emEdicao, setEmEdicao] = useState<Oportunidade | null>(null);
  const [erroForm, setErroForm] = useState<string | null>(null);
  const [paraExcluir, setParaExcluir] = useState<Oportunidade | null>(null);

  //  ANEXO 2 da Task 11: o embed `cliente:clientes(nome)` saiu do servico de
  //  oportunidades porque `VendasPage` tambem o le (modulo Vendas). AQUI a
  //  tela e DONA do cadastro e ja carrega a carteira inteira -- o nome sai
  //  dela, sem consulta nova.
  const nomeDoCliente = (id: string): string =>
    (clientes.data ?? []).find((c) => c.id === id)?.nome ?? '—';

  const lista = oportunidades.data ?? [];
  //  Destino do Hoje (§8.9): `?filtro=fechamento_vencido` — as abertas com
  //  `data_prevista` antes de hoje, pela mesma regra do item.
  const [parametros, setParametros] = useSearchParams();
  const fechamentoVencido = parametros.get('filtro') === 'fechamento_vencido';
  const hojeDoEspaco = useHojeDoEspaco();
  const { hoje } = hojeDoEspaco;
  const { competencia } = useMesAtivo();
  const resumoComercial = useResumoComercial(competencia, fechamentoVencido);
  //  Fix round 1 (achado Codex, item 3): com o filtro ativo, `hoje === null`
  //  cobria TANTO carregando quanto erro com o mesmo "mostra tudo" -- agora o
  //  recorte só filtra quando a dependência está de fato PRONTA.
  const estadoRecorteDeOportunidades = estadoDoRecorte(fechamentoVencido, estadoDaConsulta(hojeDoEspaco));
  const listaVisivel =
    estadoRecorteDeOportunidades === 'pronto' && hoje !== null
      ? lista.filter((o) => oportunidadeComFechamentoVencido(o, hoje))
      : lista;
  const grupos = agruparPorEstagio(listaVisivel);
  const funil = totalDoFunil(lista);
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
  const tabelaAusente = oportunidades.isError && ehTabelaAusente(oportunidades.error);
  // Sem cliente cadastrado nao ha o que cadastrar: `cliente_id` e NOT NULL.
  const temCliente = (clientes.data ?? []).length > 0;
  const podeCadastrar = ehDono && !oportunidades.isError && temCliente;

  // `uq_pedidos_oportunidade_viva` (0054): so ha um pedido VIVO por
  // oportunidade. Cancelado nao conta -- e por isso que ele libera de novo.
  const oportunidadesComPedidoVivo = new Set(
    (pedidos.data ?? []).filter((p) => p.status !== 'cancelado').map((p) => p.oportunidade_id),
  );

  function abrirNovo() {
    setEmEdicao(null);
    setErroForm(null);
    setAberto(true);
  }

  function abrirEdicao(o: Oportunidade) {
    setEmEdicao(o);
    setErroForm(null);
    setAberto(true);
  }

  function salvar(entrada: EntradaDeOportunidade) {
    setErroForm(null);
    const aoErrar = (e: unknown) => setErroForm(mensagemDoBanco(e));
    const aoConcluir = () => setAberto(false);
    if (emEdicao) {
      atualizar.mutate({ id: emEdicao.id, alteracoes: entrada }, { onSuccess: aoConcluir, onError: aoErrar });
    } else {
      criar.mutate(entrada, { onSuccess: aoConcluir, onError: aoErrar });
    }
  }

  function nomeDoResponsavel(id: UUID | null): string {
    if (id === null) return '—';
    return (membros.data ?? []).find((m) => m.usuario_id === id)?.nome ?? '—';
  }

  return (
    <GlassCard padding="none" data-testid="oportunidades" className="overflow-x-auto">
      <div className="flex flex-col gap-1 px-5 pt-5 sm:px-6 sm:pt-6">
        <RotuloDeMicroprocesso codigo="4.2 · 4.7" texto="funil comercial" />
        <div className="flex flex-wrap items-start justify-between gap-3 pt-2">
          <h2 className="text-lg font-semibold text-text-primary">Oportunidades</h2>
          {podeCadastrar ? (
            <Button type="button" onClick={abrirNovo}>
              <Plus size={16} aria-hidden /> Nova oportunidade
            </Button>
          ) : null}
        </div>
      </div>

      {fechamentoVencido ? (
        <p data-recorte-de-oportunidades className="font-dado px-5 pt-2 text-xs text-text-secondary sm:px-6">
          filtrado: fechamento vencido ·{' '}
          <button type="button" onClick={limparFiltro} className="min-h-11 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-accent">
            limpar
          </button>
        </p>
      ) : null}

      {espacoId === null || oportunidades.isLoading || estadoRecorteDeOportunidades === 'carregando' ? (
        <div className="p-5 sm:p-6" role="status" aria-live="polite">
          <span className="sr-only">Carregando o funil…</span>
          <div className="h-24 animate-pulse rounded-glass-sm bg-surface-sunken" />
        </div>
      ) : (oportunidades.isError && lista.length === 0) || estadoRecorteDeOportunidades === 'erro' ? (
        <p role="alert" className="p-5 text-sm text-negative sm:p-6">
          {estadoRecorteDeOportunidades === 'erro'
            ? 'Não consegui apurar o hoje do espaço para aplicar o filtro. Recarregue a página.'
            : tabelaAusente
              ? 'O funil comercial ainda não foi publicado nesta empresa. Fale com quem cuida do sistema.'
              : 'Não consegui carregar as oportunidades agora.'}
        </p>
      ) : lista.length === 0 ? (
        <div className="p-5 sm:p-6">
          <p className="text-sm text-text-secondary">Nenhuma oportunidade no funil ainda.</p>
          {ehDono ? (
            <p className="pt-1 text-sm text-text-muted">
              {temCliente
                ? 'Cadastre um negócio em aberto com o valor estimado — o funil soma o que está em jogo.'
                : 'Cadastre um cliente primeiro, na sub-aba Clientes — toda oportunidade pertence a alguém.'}
            </p>
          ) : null}
        </div>
      ) : (
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <caption className="sr-only">
            Oportunidades da empresa agrupadas por estágio do funil, com cliente, valor estimado,
            responsável e data prevista.
          </caption>
          <thead>
            <tr className="num border-b border-border-glass text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">
              <th scope="col" className="px-5 py-3 text-left sm:px-6">Título</th>
              <th scope="col" className="px-3 py-3 text-left">Cliente</th>
              <th scope="col" className="px-3 py-3 text-right">Valor estimado</th>
              <th scope="col" className="px-3 py-3 text-left">Responsável</th>
              <th scope="col" className="px-3 py-3 text-right">Prevista</th>
              <th scope="col" className="px-5 py-3 text-right sm:px-6">Ação</th>
            </tr>
          </thead>

          {grupos.map((grupo) => (
            <tbody key={grupo.estagio} data-testid={`grupo-${grupo.estagio}`}>
              {/* Cabecalho do grupo: rotulo + subtotal. Peso e caixa alta
                  separam o grupo -- nao cor. */}
              <tr className="border-y border-border-glass bg-surface-sunken/40">
                <th
                  scope="colgroup"
                  colSpan={2}
                  className="px-5 py-2 text-left text-[9.5px] font-semibold tracking-[0.16em] text-text-primary uppercase sm:px-6"
                >
                  {rotuloDoEstagio(grupo.estagio)}
                  <span className="pl-2 font-normal text-text-muted normal-case">
                    {grupo.itens.length === 1 ? '1 negócio' : `${grupo.itens.length} negócios`}
                  </span>
                </th>
                <td
                  className={cn(
                    'num font-dado px-3 py-2 text-right font-semibold',
                    grupo.estagio === 'ganho'
                      ? 'text-positive'
                      : grupo.estagio === 'perdido'
                        ? 'text-negative'
                        : 'text-text-secondary',
                  )}
                >
                  {formatBRL(grupo.totalCent / 100)}
                </td>
                <td aria-hidden="true" className="px-3 py-2" />
                <td aria-hidden="true" className="px-3 py-2" />
                <td aria-hidden="true" className="px-5 py-2 sm:px-6" />
              </tr>

              {grupo.itens.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-3 text-sm text-text-muted sm:px-6">
                    {/* O grupo VAZIO fica na tela de proposito: e ele que
                        mostra o buraco do funil. */}
                    nenhum negócio nesta etapa
                  </td>
                </tr>
              ) : (
                grupo.itens.map((o) => (
                  <tr key={o.id} className="border-b border-border-glass/60 last:border-0">
                    <th scope="row" className="px-5 py-3 text-left font-medium text-text-primary sm:px-6">
                      {ehDono ? (
                        <button
                          type="button"
                          onClick={() => abrirEdicao(o)}
                          className="rounded-control text-left underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
                        >
                          {o.titulo}
                        </button>
                      ) : (
                        o.titulo
                      )}
                    </th>
                    <td className="px-3 py-3 text-left text-text-secondary">{nomeDoCliente(o.cliente_id)}</td>
                    <td className="num font-dado px-3 py-3 text-right text-text-secondary">
                      {formatBRL(o.valor_estimado)}
                    </td>
                    <td className="px-3 py-3 text-left text-text-secondary">
                      {nomeDoResponsavel(o.responsavel_id)}
                    </td>
                    <td className="num font-dado px-3 py-3 text-right text-text-muted">
                      {o.data_prevista === null ? '—' : formatData(o.data_prevista)}
                    </td>
                    <td className="px-5 py-3 text-right sm:px-6">
                      {o.estagio === 'ganho' && !oportunidadesComPedidoVivo.has(o.id) ? (
                        <Link
                          to={`${paths.empresaVendas}?novo=${o.id}`}
                          className={cn(
                            'inline-flex h-9 items-center justify-center gap-2 rounded-control px-3 text-sm font-medium',
                            'border border-border-glass bg-surface text-text-primary backdrop-blur-xl',
                            'transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover hover:border-border-glass-strong',
                            'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                          )}
                        >
                          <ShoppingCart size={14} aria-hidden /> Gerar pedido
                        </Link>
                      ) : null}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          ))}

          <tfoot>
            <tr data-testid="funil-total" className="border-t border-border-glass bg-surface-sunken/40">
              <th
                scope="row"
                colSpan={6}
                className="num font-dado px-5 py-3 text-left text-text-secondary sm:px-6"
              >
                {/* A resposta de uma linha a pergunta que um funil existe para
                    responder: quanto esta em jogo AGORA. Ganho e perdido nao
                    entram -- eles ja sairam do pipeline. */}
                pipeline: <strong className="text-text-primary">{formatBRL(funil.abertasCent / 100)}</strong>{' '}
                em{' '}
                {funil.quantidadeAbertas === 1
                  ? '1 oportunidade aberta'
                  : `${funil.quantidadeAbertas} oportunidades abertas`}
              </th>
            </tr>
          </tfoot>
        </table>
      )}

      {podeCadastrar || emEdicao ? (
        <AddOportunidadeDialog
          open={aberto}
          onClose={() => setAberto(false)}
          onSalvar={salvar}
          onExcluir={
            emEdicao
              ? () => {
                  setAberto(false);
                  setParaExcluir(emEdicao);
                }
              : undefined
          }
          registroEmEdicao={emEdicao}
          clientes={clientes.data ?? []}
          membros={membros.data ?? []}
          erro={erroForm}
        />
      ) : null}

      <ConfirmDialog
        open={paraExcluir !== null}
        onClose={() => setParaExcluir(null)}
        titulo="Excluir oportunidade"
        descricao={`"${paraExcluir?.titulo ?? ''}" sai do funil. Isso não pode ser desfeito.`}
        confirmLabel="Excluir oportunidade"
        onConfirm={() => {
          const alvo = paraExcluir;
          setParaExcluir(null);
          if (alvo) apagar.mutate(alvo.id);
        }}
      />

      <AvisoDeListaParcial
        linhas={listaVisivel.length}
        contagem={estadoRecorteDeOportunidades === 'pronto' ? contagemDoHoje(resumoComercial.data, 'comercial.fechamento_vencido') : null}
      />
    </GlassCard>
  );
}
