import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, GlassCard, cn } from '../../../components/ui';
import { RotuloDeMicroprocesso } from './RotuloDeMicroprocesso';
import { AddProjetoDialog } from './AddProjetoDialog';
import { ConfirmDialog } from '../../gastos/components/ConfirmDialog';
import {
  useApagarProjeto,
  useAtualizarProjeto,
  useCriarProjeto,
  useMeuVinculo,
  useProjetos,
} from '../../../lib/hooks';
import { ehTabelaAusente, projetoEncerrado, resultadoDaCarteira, resultadoDoProjeto } from '../../../lib/projetos';
import { formatBRL, formatData, formatPercent, hojeBrasilISO } from '../../../lib/format';
import { mensagemDoBanco } from '../../../lib/onboarding';
import type { Projeto } from '../../../lib/services/projetos';
import type { UUID } from '../../../types';

/**
 * A ficha de investimento x retorno da empresa (fase 1 de Projetos, 03/09/2026
 * -- microprocessos `1.6` decisao de investimento e `7.7` encerramento e
 * margem, `docs/MAPA-DE-PROCESSOS.md`). Abre o setor 7 do mapa, que nao tinha
 * cobertura nenhuma.
 *
 * SIMULACAO, e o subtitulo diz isso na cara: os dois numeros sao DIGITADOS,
 * nao apurados de `transacoes`. Sem essa linha, "lucro" nesta tela seria lido
 * como lucro apurado -- que e exatamente o que a fase 2 vai fazer e esta nao
 * faz.
 *
 * LISTA SIMPLES DE PROPOSITO: sem busca, sem paginacao, sem ordenacao
 * alternativa. A empresa alvo tem uma a duas dezenas de projetos. Quando passar
 * disso, entram busca por nome e paginacao -- nao antes.
 *
 * O ENCERRADO NAO SAI DA LISTA e nao muda de ordem: ele e justamente o
 * historico que responde "esse projeto deu lucro?". So ganha um selo discreto.
 *
 * DEGRADACAO ENQUANTO A 0051 NAO ESTIVER EM PRODUCAO: o select volta PGRST205 e
 * o painel mostra a mensagem de "ainda nao publicada", diferente da de rede
 * caida -- e ESCONDE "Novo projeto", porque nao se oferece um insert que vai
 * falhar. As sub-abas Gasto e Receita nao sao afetadas: so o painel ativo e
 * montado (`OrcamentoPage`).
 */
export function ProjetosDoEspaco({ espacoId }: { espacoId: UUID | null }) {
  const projetos = useProjetos(espacoId);
  const { vinculo, isPending: vinculoPending } = useMeuVinculo();
  // Enquanto o vinculo nao resolveu, NINGUEM recebe a acao -- nunca oferecer o
  // que a policy pode recusar (mesma disciplina de `PendenciasPage.tsx:126-127`).
  const ehDono = !vinculoPending && vinculo?.papel === 'dono';

  const criar = useCriarProjeto(espacoId as UUID);
  const atualizar = useAtualizarProjeto(espacoId as UUID);
  const apagar = useApagarProjeto(espacoId as UUID);

  const [aberto, setAberto] = useState(false);
  const [emEdicao, setEmEdicao] = useState<Projeto | null>(null);
  const [erroForm, setErroForm] = useState<string | null>(null);
  // Excluir NUNCA e direto no clique -- so ABRE o ConfirmDialog. Mesmo padrao
  // de `CategoriasDoSetor.tsx`/`GastosPage.tsx`: fecha o dialogo de edicao
  // primeiro, guarda o alvo, e so no "Excluir projeto" do ConfirmDialog a
  // mutation dispara de verdade.
  const [projetoParaExcluir, setProjetoParaExcluir] = useState<Projeto | null>(null);

  const lista = projetos.data ?? [];
  const hoje = hojeBrasilISO();
  const carteira = resultadoDaCarteira(lista);
  const tabelaAusente = projetos.isError && ehTabelaAusente(projetos.error);
  const podeCadastrar = ehDono && !projetos.isError;

  function abrirNovo() {
    setEmEdicao(null);
    setErroForm(null);
    setAberto(true);
  }

  function abrirEdicao(p: Projeto) {
    setEmEdicao(p);
    setErroForm(null);
    setAberto(true);
  }

  function salvar(entrada: Parameters<typeof criar.mutate>[0]) {
    setErroForm(null);
    const aoErrar = (e: unknown) => setErroForm(mensagemDoBanco(e));
    const aoConcluir = () => setAberto(false);
    if (emEdicao) {
      atualizar.mutate(
        { projetoId: emEdicao.id, entrada },
        { onSuccess: aoConcluir, onError: aoErrar },
      );
    } else {
      criar.mutate(entrada, { onSuccess: aoConcluir, onError: aoErrar });
    }
  }

  function confirmarExclusao() {
    if (!projetoParaExcluir) return;
    const id = projetoParaExcluir.id;
    setProjetoParaExcluir(null);
    apagar.mutate(id);
  }

  return (
    <GlassCard padding="none" data-testid="projetos" className="overflow-x-auto">
      <div className="flex flex-col gap-1 px-5 pt-5 sm:px-6 sm:pt-6">
        <RotuloDeMicroprocesso codigo="1.6 · 7.7" texto="investimento × retorno" />
        <div className="flex flex-wrap items-start justify-between gap-3 pt-2">
          <div>
            <h2 className="text-lg font-semibold text-text-primary">Projetos</h2>
            {/* Obrigatorio, nao decorativo -- ver o docblock. */}
            <p className="text-sm text-text-muted">simulação — números digitados, não apurados</p>
          </div>
          {podeCadastrar ? (
            <Button type="button" onClick={abrirNovo}>
              <Plus size={16} aria-hidden /> Novo projeto
            </Button>
          ) : null}
        </div>
      </div>

      {projetos.isLoading ? (
        <div className="p-5 sm:p-6" role="status" aria-live="polite">
          <span className="sr-only">Carregando os projetos…</span>
          <div className="h-24 animate-pulse rounded-glass-sm bg-surface-sunken" />
        </div>
      ) : projetos.isError && lista.length === 0 ? (
        // So substitui a tabela pelo alerta quando NAO ha dado bom para
        // mostrar -- um refetch que falha nao pode apagar uma lista que ja
        // carregou com sucesso (a mesma `lista` de baixo, via `?? []`).
        // Nunca uma tabela pela metade com "—" que se le como fato.
        <p role="alert" className="p-5 text-sm text-negative sm:p-6">
          {tabelaAusente
            ? 'A ficha de projetos ainda não foi publicada nesta empresa. Fale com quem cuida do sistema.'
            : 'Não consegui carregar os projetos agora.'}
        </p>
      ) : lista.length === 0 ? (
        <div className="p-5 sm:p-6">
          <p className="text-sm text-text-secondary">Nenhum projeto cadastrado ainda.</p>
          {ehDono ? (
            <p className="pt-1 text-sm text-text-muted">
              Cadastre um projeto com o quanto você investiu e o quanto espera receber — a ficha
              calcula o saldo e a margem.
            </p>
          ) : null}
        </div>
      ) : (
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <caption className="sr-only">
            Projetos da empresa, com valor investido, receita prevista, saldo previsto e margem.
          </caption>
          <thead>
            <tr className="num border-b border-border-glass text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">
              <th scope="col" className="px-5 py-3 text-left sm:px-6">Projeto</th>
              <th scope="col" className="px-3 py-3 text-right">Investido</th>
              <th scope="col" className="px-3 py-3 text-right">Receita prevista</th>
              <th scope="col" className="px-3 py-3 text-right">Saldo previsto</th>
              <th scope="col" className="px-3 py-3 text-right">Margem</th>
              <th scope="col" className="px-5 py-3 text-right sm:px-6">Período</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((p) => {
              const r = resultadoDoProjeto(p.valor_investido, p.receita_prevista);
              const encerrado = projetoEncerrado(p.data_fim, hoje);
              const periodo = [p.data_inicio, p.data_fim]
                .filter((d): d is string => d !== null)
                .map(formatData)
                .join(' – ');
              return (
                <tr key={p.id} className="border-b border-border-glass/60 last:border-b-0">
                  <th scope="row" className="px-5 py-3 text-left font-medium text-text-primary sm:px-6">
                    <span className="flex flex-wrap items-center gap-2">
                      {ehDono ? (
                        <button
                          type="button"
                          onClick={() => abrirEdicao(p)}
                          className="rounded-control text-left underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
                        >
                          {p.nome}
                        </button>
                      ) : (
                        p.nome
                      )}
                      {encerrado ? (
                        <span className="num rounded-pill bg-surface px-2 py-0.5 text-[10px] tracking-[0.1em] text-text-muted uppercase">
                          encerrado
                        </span>
                      ) : null}
                    </span>
                  </th>
                  <td className="num px-3 py-3 text-right text-text-secondary">
                    {formatBRL(p.valor_investido)}
                  </td>
                  <td className="num px-3 py-3 text-right text-text-secondary">
                    {formatBRL(p.receita_prevista)}
                  </td>
                  <td
                    className={cn(
                      'num px-3 py-3 text-right font-semibold',
                      r.saldoCent >= 0 ? 'text-positive' : 'text-negative',
                    )}
                  >
                    {formatBRL(r.saldoCent / 100)}
                  </td>
                  <td
                    className={cn(
                      'num px-3 py-3 text-right',
                      r.margem === null
                        ? 'text-text-muted'
                        : r.margem >= 0
                          ? 'text-positive'
                          : 'text-negative',
                    )}
                  >
                    {/* "—", nunca "0%": margem zero e margem indefinida sao
                        fatos diferentes. */}
                    {r.margem === null ? '—' : formatPercent(r.margem)}
                  </td>
                  <td className="num px-5 py-3 text-right text-text-muted sm:px-6">
                    {periodo}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr
              data-testid="projetos-carteira"
              className="border-t border-border-glass bg-surface-sunken/40"
            >
              <th scope="row" className="num px-5 py-3 text-left text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase sm:px-6">
                carteira
              </th>
              <td className="num px-3 py-3 text-right text-text-secondary">
                {formatBRL(carteira.investidoCent / 100)}
              </td>
              <td className="num px-3 py-3 text-right text-text-secondary">
                {formatBRL(carteira.previstoCent / 100)}
              </td>
              <td
                className={cn(
                  'num px-3 py-3 text-right font-semibold',
                  carteira.saldoCent >= 0 ? 'text-positive' : 'text-negative',
                )}
              >
                {formatBRL(carteira.saldoCent / 100)}
              </td>
              <td
                className={cn(
                  'num px-3 py-3 text-right',
                  carteira.margem === null
                    ? 'text-text-muted'
                    : carteira.margem >= 0
                      ? 'text-positive'
                      : 'text-negative',
                )}
              >
                {carteira.margem === null ? '—' : formatPercent(carteira.margem)}
              </td>
              <td aria-hidden="true" className="px-5 py-3 sm:px-6" />
            </tr>
          </tfoot>
        </table>
      )}

      {podeCadastrar || emEdicao ? (
        <AddProjetoDialog
          open={aberto}
          onClose={() => setAberto(false)}
          onSalvar={salvar}
          onExcluir={
            emEdicao
              ? () => {
                  const alvo = emEdicao;
                  setAberto(false);
                  setEmEdicao(null);
                  setProjetoParaExcluir(alvo);
                }
              : undefined
          }
          registroEmEdicao={emEdicao}
          erro={erroForm}
        />
      ) : null}

      <ConfirmDialog
        open={projetoParaExcluir !== null}
        onClose={() => setProjetoParaExcluir(null)}
        onConfirm={confirmarExclusao}
        titulo={`Excluir "${projetoParaExcluir?.nome ?? ''}"?`}
        descricao="Esta ação não pode ser desfeita."
        confirmLabel="Excluir projeto"
      />
    </GlassCard>
  );
}
