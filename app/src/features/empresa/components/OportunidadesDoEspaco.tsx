import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, GlassCard, cn } from '../../../components/ui';
import { RotuloDeMicroprocesso } from './RotuloDeMicroprocesso';
import { AddOportunidadeDialog } from './AddOportunidadeDialog';
import { ConfirmDialog } from '../../gastos/components/ConfirmDialog';
import {
  useApagarOportunidade,
  useAtualizarOportunidade,
  useClientes,
  useCriarOportunidade,
  useMembros,
  useMeuVinculo,
  useOportunidades,
} from '../../../lib/hooks';
import { agruparPorEstagio, rotuloDoEstagio, totalDoFunil } from '../../../lib/comercial';
import { ehTabelaAusente } from '../../../lib/tabelaAusente';
import { formatBRL, formatData } from '../../../lib/format';
import { mensagemDoBanco } from '../../../lib/onboarding';
import type { EntradaDeOportunidade, Oportunidade } from '../../../lib/services/oportunidades';
import type { UUID } from '../../../types';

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
 */
export function OportunidadesDoEspaco({ espacoId }: { espacoId: UUID | null }) {
  const oportunidades = useOportunidades(espacoId);
  const clientes = useClientes(espacoId);
  const membros = useMembros(espacoId);
  const { vinculo, isPending: vinculoPending } = useMeuVinculo();
  const ehDono = !vinculoPending && vinculo?.papel === 'dono';

  const criar = useCriarOportunidade(espacoId);
  const atualizar = useAtualizarOportunidade(espacoId);
  const apagar = useApagarOportunidade(espacoId);

  const [aberto, setAberto] = useState(false);
  const [emEdicao, setEmEdicao] = useState<Oportunidade | null>(null);
  const [erroForm, setErroForm] = useState<string | null>(null);
  const [paraExcluir, setParaExcluir] = useState<Oportunidade | null>(null);

  const lista = oportunidades.data ?? [];
  const grupos = agruparPorEstagio(lista);
  const funil = totalDoFunil(lista);
  const tabelaAusente = oportunidades.isError && ehTabelaAusente(oportunidades.error);
  // Sem cliente cadastrado nao ha o que cadastrar: `cliente_id` e NOT NULL.
  const temCliente = (clientes.data ?? []).length > 0;
  const podeCadastrar = ehDono && !oportunidades.isError && temCliente;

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

      {espacoId === null || oportunidades.isLoading ? (
        <div className="p-5 sm:p-6" role="status" aria-live="polite">
          <span className="sr-only">Carregando o funil…</span>
          <div className="h-24 animate-pulse rounded-glass-sm bg-surface-sunken" />
        </div>
      ) : oportunidades.isError && lista.length === 0 ? (
        <p role="alert" className="p-5 text-sm text-negative sm:p-6">
          {tabelaAusente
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
              <th scope="col" className="px-5 py-3 text-right sm:px-6">Prevista</th>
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
                <td aria-hidden="true" className="px-5 py-2 sm:px-6" />
              </tr>

              {grupo.itens.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-3 text-sm text-text-muted sm:px-6">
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
                    <td className="px-3 py-3 text-left text-text-secondary">{o.cliente?.nome ?? '—'}</td>
                    <td className="num font-dado px-3 py-3 text-right text-text-secondary">
                      {formatBRL(o.valor_estimado)}
                    </td>
                    <td className="px-3 py-3 text-left text-text-secondary">
                      {nomeDoResponsavel(o.responsavel_id)}
                    </td>
                    <td className="num font-dado px-5 py-3 text-right text-text-muted sm:px-6">
                      {o.data_prevista === null ? '—' : formatData(o.data_prevista)}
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
                colSpan={5}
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
    </GlassCard>
  );
}
