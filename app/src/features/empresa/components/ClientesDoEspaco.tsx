import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, GlassCard } from '../../../components/ui';
import { RotuloDeMicroprocesso } from './RotuloDeMicroprocesso';
import { AddClienteDialog } from './AddClienteDialog';
import { ConfirmDialog } from '../../gastos/components/ConfirmDialog';
import {
  useApagarCliente,
  useAtualizarCliente,
  useClientes,
  useCriarCliente,
  useMeuVinculo,
  useOportunidades,
} from '../../../lib/hooks';
import { oportunidadeAberta } from '../../../lib/comercial';
import { ehTabelaAusente } from '../../../lib/tabelaAusente';
import { mensagemDoBanco } from '../../../lib/onboarding';
import { cadastroEstaCompleto } from '../../../lib/vendas';
import type { Cliente, EntradaDeCliente } from '../../../lib/services/clientes';
import type { MeuVinculo } from '../../../lib/hooks/useMeuVinculo';
import type { Permissao } from '../../../lib/permissoes';
import type { UUID } from '../../../types';

/** "Este vinculo tem o verbo `verbo`?" -- dono, ou o verbo no cargo. Conveniencia de EXIBICAO, nunca seguranca: quem decide e o banco (molde de `temVerbo`, `FichaDoContrato.tsx`). */
function temVerbo(vinculo: MeuVinculo | null, verbo: Permissao): boolean {
  if (vinculo === null) return false;
  if (vinculo.papel === 'dono') return true;
  return (vinculo.permissoes ?? []).includes(verbo);
}

/**
 * A carteira de clientes da empresa (fase 1 de Comercial, 03/09/2026 --
 * microprocesso `4.1` captacao de leads, com `4.3` diagnostico absorvido em
 * `observacoes`; ver `docs/MAPA-DE-PROCESSOS.md`). Abre o setor 4 do mapa, que
 * nao tinha cobertura nenhuma.
 *
 * ATE ESTA FASE O BANCO NAO TINHA NOCAO DE CONTRAPARTE: `transacoes` diz
 * quanto e de que categoria, nunca COM QUEM. Foi por essa falta que a regua de
 * cobranca (`12.2`) e a inadimplencia (`12.6`) ficaram adiadas.
 *
 * LISTA SIMPLES DE PROPOSITO: sem busca, sem paginacao, sem ordenacao
 * alternativa. A empresa alvo tem uma a duas dezenas de clientes. Quando passar
 * disso, entram busca por nome e paginacao -- nao antes.
 *
 * A COLUNA "Em aberto" nao faz consulta nova: ela deriva de `useOportunidades`,
 * a MESMA chave que o painel do funil usa (o React Query serve do cache). Se
 * essa query ainda nao respondeu ou falhou, a celula mostra "—", NUNCA "0" --
 * zero ali seria afirmacao falsa.
 *
 * DEGRADACAO ENQUANTO A 0052 NAO ESTIVER EM PRODUCAO: o select volta PGRST205 e
 * o painel mostra a frase de "ainda nao publicada", diferente da de rede caida
 * -- e ESCONDE "Novo cliente", porque nao se oferece um insert que vai falhar.
 *
 * ── A FICHA ABRE PARA TODO MEMBRO, em leitura (fase 2 de Vendas, `5.5`) ─────
 * O nome do cliente e botao para QUALQUER membro (nao so o dono) -- sem isso
 * o cadastro definitivo (endereco + documento) fica letra morta para quem nao
 * e dono.
 *
 * ── 🔴 QUEM ESCREVE NAO E MAIS "O DONO" (fase Fiscal, `0062`) ───────────────
 * A `0062` republicou `clientes_insert`/`clientes_update` e
 * `cliente_documentos_insert`/`_update` abrindo as QUATRO a quem tem o verbo
 * `gerir_clientes`. Manter a tela perguntando `papel === 'dono'` deixaria o
 * verbo INALCANCAVEL PELA INTERFACE -- o defeito do `editar_alheio`, de novo.
 * Por isso a regua de escrita e `podeEditarCliente`.
 * 🔴 E OS DOIS PONTOS DE APAGAR CONTINUAM EM `ehDono` PURO: `clientes_delete`
 * e `cliente_documentos_delete` NAO foram republicadas. A RLS de `delete`
 * FILTRA e nao levanta -- oferecer o botao a quem a policy recusa devolveria
 * ZERO LINHAS E SUCESSO, e a tela comemoraria um apagamento que nao
 * aconteceu. Sao DOIS PODERES, e colapsa-los num so e como o botao de apagar
 * volta a mentir.
 *
 * A COLUNA "Cadastro" e discreta de proposito (sem cor por status, doutrina
 * da fase): usa `cadastroEstaCompleto` (T3), o MESMO criterio que o dialogo
 * usa para os tres estados do documento -- a regra nao se duplica entre lista
 * e dialogo.
 */
export function ClientesDoEspaco({ espacoId }: { espacoId: UUID | null }) {
  const clientes = useClientes(espacoId);
  const oportunidades = useOportunidades(espacoId);
  const { vinculo, isPending: vinculoPending } = useMeuVinculo();
  // Enquanto o vinculo nao resolveu, NINGUEM recebe a acao -- nunca oferecer o
  // que a policy pode recusar (mesma disciplina de `ProjetosDoEspaco.tsx:46-49`).
  const ehDono = !vinculoPending && vinculo?.papel === 'dono';
  // 🔴 A regua de ESCRITA (`insert`/`update` em `clientes` e em
  // `cliente_documentos`) -- dono OU o verbo `gerir_clientes`, que a `0062`
  // abriu. `temVerbo` ja devolve `true` para o dono, entao esta e UMA
  // expressao so, nao `ehDono || ...`.
  const podeEditarCliente = !vinculoPending && temVerbo(vinculo, 'gerir_clientes');

  const criar = useCriarCliente(espacoId);
  const atualizar = useAtualizarCliente(espacoId);
  const apagar = useApagarCliente(espacoId);

  const [aberto, setAberto] = useState(false);
  const [emEdicao, setEmEdicao] = useState<Cliente | null>(null);
  const [erroForm, setErroForm] = useState<string | null>(null);
  // Excluir NUNCA e direto no clique -- so ABRE o ConfirmDialog.
  const [paraExcluir, setParaExcluir] = useState<Cliente | null>(null);

  const lista = clientes.data ?? [];
  const tabelaAusente = clientes.isError && ehTabelaAusente(clientes.error);
  // `insert` em `clientes` -- a `0062` abriu a quem tem `gerir_clientes`.
  const podeCadastrar = podeEditarCliente && !clientes.isError;
  // "Em aberto" so e um numero confiavel quando o funil carregou.
  const funilConfiavel = oportunidades.isSuccess;

  function abrirNovo() {
    setEmEdicao(null);
    setErroForm(null);
    setAberto(true);
  }

  function abrirEdicao(c: Cliente) {
    setEmEdicao(c);
    setErroForm(null);
    setAberto(true);
  }

  function salvar(entrada: EntradaDeCliente) {
    setErroForm(null);
    const aoErrar = (e: unknown) => setErroForm(mensagemDoBanco(e));
    const aoConcluir = () => setAberto(false);
    if (emEdicao) {
      atualizar.mutate(
        { id: emEdicao.id, alteracoes: entrada },
        { onSuccess: aoConcluir, onError: aoErrar },
      );
    } else {
      criar.mutate(entrada, { onSuccess: aoConcluir, onError: aoErrar });
    }
  }

  /**
   * 🔴 A linha VIVA do cliente em edicao, relida da lista a cada render --
   * `emEdicao` e uma FOTOGRAFIA tirada no clique, e ela nao acompanha as
   * invalidacoes. E por `tem_documento` desta linha que o operador CEGO sabe
   * que gravou (§8.7): depois do salvar, o gatilho da `0055` acende a marca,
   * `CHAVE_CLIENTES` e invalidada e o aviso do dialogo vira o de "tem
   * documento cadastrado". Com a fotografia, o aviso ficaria congelado em
   * "ainda nao tem documento" e o unico sinal de sucesso do modo cego
   * desapareceria.
   */
  const clienteEmEdicao = emEdicao ? (lista.find((c) => c.id === emEdicao.id) ?? emEdicao) : null;

  function abertasDoCliente(clienteId: UUID): number {
    return (oportunidades.data ?? []).filter((o) => o.cliente_id === clienteId && oportunidadeAberta(o.estagio))
      .length;
  }

  return (
    <GlassCard padding="none" data-testid="clientes" className="overflow-x-auto">
      <div className="flex flex-col gap-1 px-5 pt-5 sm:px-6 sm:pt-6">
        <RotuloDeMicroprocesso codigo="4.1" texto="carteira de clientes" />
        <div className="flex flex-wrap items-start justify-between gap-3 pt-2">
          <h2 className="text-lg font-semibold text-text-primary">Clientes</h2>
          {podeCadastrar ? (
            <Button type="button" onClick={abrirNovo}>
              <Plus size={16} aria-hidden /> Novo cliente
            </Button>
          ) : null}
        </div>
      </div>

      {espacoId === null || clientes.isLoading ? (
        <div className="p-5 sm:p-6" role="status" aria-live="polite">
          <span className="sr-only">Carregando os clientes…</span>
          <div className="h-24 animate-pulse rounded-glass-sm bg-surface-sunken" />
        </div>
      ) : clientes.isError && lista.length === 0 ? (
        // So substitui a tabela pelo alerta quando NAO ha dado bom para
        // mostrar -- um refetch que falha nao pode apagar uma lista que ja
        // carregou. Nunca uma tabela pela metade com "—" que se le como fato.
        <p role="alert" className="p-5 text-sm text-negative sm:p-6">
          {tabelaAusente
            ? 'A carteira de clientes ainda não foi publicada nesta empresa. Fale com quem cuida do sistema.'
            : 'Não consegui carregar os clientes agora.'}
        </p>
      ) : lista.length === 0 ? (
        <div className="p-5 sm:p-6">
          <p className="text-sm text-text-secondary">Nenhum cliente cadastrado ainda.</p>
          {podeEditarCliente ? (
            <p className="pt-1 text-sm text-text-muted">
              Cadastre quem a empresa atende — é o cliente que amarra as oportunidades do funil.
            </p>
          ) : null}
        </div>
      ) : (
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <caption className="sr-only">
            Clientes da empresa, com e-mail, telefone, quantas oportunidades em aberto cada um tem e se o
            cadastro (documento e município) está completo.
          </caption>
          <thead>
            <tr className="num border-b border-border-glass text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">
              <th scope="col" className="px-5 py-3 text-left sm:px-6">Cliente</th>
              <th scope="col" className="px-3 py-3 text-left">E-mail</th>
              <th scope="col" className="px-3 py-3 text-left">Telefone</th>
              <th scope="col" className="px-3 py-3 text-right">Em aberto</th>
              <th scope="col" className="px-5 py-3 text-right sm:px-6">Cadastro</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((c) => (
              <tr key={c.id} className="border-b border-border-glass/60 last:border-0">
                <th scope="row" className="px-5 py-3 text-left font-medium text-text-primary sm:px-6">
                  <button
                    type="button"
                    onClick={() => abrirEdicao(c)}
                    className="rounded-control text-left underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
                  >
                    {c.nome}
                  </button>
                </th>
                <td className="px-3 py-3 text-left text-text-secondary">{c.email ?? '—'}</td>
                <td className="px-3 py-3 text-left text-text-secondary">{c.telefone ?? '—'}</td>
                <td className="num font-dado px-3 py-3 text-right text-text-secondary">
                  {funilConfiavel ? abertasDoCliente(c.id) : '—'}
                </td>
                <td className="px-5 py-3 text-right text-text-muted sm:px-6">
                  {cadastroEstaCompleto(c) ? 'completo' : '—'}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr data-testid="clientes-total" className="border-t border-border-glass bg-surface-sunken/40">
              <th
                scope="row"
                className="num font-dado px-5 py-3 text-left text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase sm:px-6"
              >
                {lista.length === 1 ? '1 cliente' : `${lista.length} clientes`}
              </th>
              <td aria-hidden="true" className="px-3 py-3" />
              <td aria-hidden="true" className="px-3 py-3" />
              <td aria-hidden="true" className="px-3 py-3" />
              <td aria-hidden="true" className="px-5 py-3 sm:px-6" />
            </tr>
          </tfoot>
        </table>
      )}

      {podeCadastrar || emEdicao ? (
        <AddClienteDialog
          open={aberto}
          onClose={() => setAberto(false)}
          onSalvar={salvar}
          // 🔴 `delete` em `clientes`: `clientes_delete` NAO foi republicada
          // pela `0062` e continua exigindo `espacos_meus_como_dono()`. FICA
          // EM `ehDono`, INTOCADO.
          onExcluir={
            ehDono && emEdicao
              ? () => {
                  setAberto(false);
                  setParaExcluir(emEdicao);
                }
              : undefined
          }
          registroEmEdicao={clienteEmEdicao}
          clientes={lista}
          erro={erroForm}
          ehDono={ehDono}
          podeEditarCliente={podeEditarCliente}
          espacoId={espacoId}
        />
      ) : null}

      <ConfirmDialog
        open={paraExcluir !== null}
        onClose={() => setParaExcluir(null)}
        titulo="Excluir cliente"
        descricao={`"${paraExcluir?.nome ?? ''}" sai da carteira. Se ele tiver oportunidades registradas, o banco recusa — encerre-as antes.`}
        confirmLabel="Excluir cliente"
        onConfirm={() => {
          const alvo = paraExcluir;
          setParaExcluir(null);
          if (alvo) apagar.mutate(alvo.id);
        }}
      />
    </GlassCard>
  );
}
