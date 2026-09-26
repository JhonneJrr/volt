import { useEffect, useId, useState } from 'react';
import { Button, CLASSE_SELECT_VIDRO, Input } from '../../../../components/ui';
import { Dialog } from '../../../gastos/components/Dialog';
import {
  useAbrirChamado, useClientesParaEscolha, useConfiguracaoDoSuporte, useContatosDoCliente,
  useContratosVigentesDoCliente, usePreviaDeVencimentos, useSetores,
} from '../../../../lib/hooks';
import { traduzirErroDeSuporte } from '../../../../lib/services/suporte';
import { ROTULO_ORIGEM, ROTULO_PRIORIDADE, type OrigemChamado, type PrioridadeChamado } from '../../../../lib/suporte';
import { useEspacoAtivo } from '../../../../lib/espacoAtivoContexto';

const NOVO = '__novo__';

/**
 * "Abrir chamado" (§9.2, `8.1`, T10) — a ordem da spec, literal: Cliente →
 * Contato (+ "Novo contato" inline, gravado junto) → Contrato em vigor →
 * Setor → Origem → Prioridade → Título/Descrição → a prévia dos dois prazos
 * (`suporte-previa-prazos`) ANTES do botão "Abrir chamado". Direção
 * `impeccable`: sequência quieta, molde de `DialogoEmitirFatura.tsx`
 * (`Input`/`CLASSE_SELECT_VIDRO`, `Dialog` `largura="lg"`); a prévia é o
 * único painel com fundo `bg-surface-sunken` — reforço tipográfico, nenhuma
 * cor nova.
 *
 * 🔴 O relógio mora no banco: os dois prazos vêm de
 * `usePreviaDeVencimentos(politicaId)` (RPC `previa_de_vencimentos`) — nada
 * é calculado aqui.
 */
export function DialogoAbrirChamado({
  open,
  onClose,
  onAberto,
}: {
  open: boolean;
  onClose: () => void;
  onAberto: (id: string) => void;
}) {
  const formId = useId();
  const { espacoId } = useEspacoAtivo();
  //  Fase Hierarquia (22/09): quem abre chamado APONTA o cliente -- a carteira
  //  inteira (`clientes`) esta atras de `ver_comercial`, e a view
  //  `clientes_para_escolha` e liberada tambem por `ver_suporte`/`atender_chamados`.
  const clientes = useClientesParaEscolha(espacoId);
  const setores = useSetores(espacoId);
  const config = useConfiguracaoDoSuporte(espacoId);
  const abrir = useAbrirChamado();

  const [clienteId, setClienteId] = useState('');
  const contatos = useContatosDoCliente(clienteId || null);
  const [contatoId, setContatoId] = useState('');
  const [novo, setNovo] = useState({ nome: '', email: '', telefone: '' });
  const [contratoEscolhido, setContratoEscolhido] = useState<string | null>(null);
  const [setorEscolhido, setSetorEscolhido] = useState<string | null>(null);
  const [origem, setOrigem] = useState<OrigemChamado>('telefone');
  const [prioridade, setPrioridade] = useState<PrioridadeChamado>('normal');
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');

  useEffect(() => {
    if (!open) return;
    setClienteId('');
    setContatoId('');
    setNovo({ nome: '', email: '', telefone: '' });
    setContratoEscolhido(null);
    setSetorEscolhido(null);
    setOrigem('telefone');
    setPrioridade('normal');
    setTitulo('');
    setDescricao('');
  }, [open]);

  // Os contratos EM VIGOR deste cliente — §9.2 pré-seleciona quando há um só.
  //
  // 🔴 A LISTA VEM DA VIEW `contratos_para_escolha`, NUNCA DA TABELA (onda de
  // conserto, 24/09). Com `useContratos(espacoId, 'andamento')` o atendente sem
  // `ver_contratos` recebia lista VAZIA — e aí este `<select>` só oferecia "Sem
  // contrato (tempo e material)", todo chamado nascia avulso e a hora era
  // faturada por `valor_hora_avulsa` em vez de consumir o pacote do contrato.
  // Dado errado, efeito em dinheiro, nenhum sinal na tela.
  const doCliente = useContratosVigentesDoCliente(espacoId, clienteId || null);
  const contratoId = contratoEscolhido ?? (doCliente.length === 1 ? doCliente[0].id : null);
  const contrato = doCliente.find((c) => c.id === contratoId) ?? null;
  const setorId = setorEscolhido ?? contrato?.setor_id ?? null;
  const politicaId = contrato?.politica_sla_id ?? config.data?.politicas.find((p) => p.padrao)?.id ?? null;
  const previa = usePreviaDeVencimentos(politicaId);
  const quando = (iso: string) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));

  const contatoNovoValido = novo.nome.trim() !== '';
  const podeConfirmar =
    clienteId !== '' &&
    (contatoId !== NOVO ? contatoId !== '' : contatoNovoValido) &&
    titulo.trim() !== '' &&
    descricao.trim() !== '' &&
    !abrir.isPending;

  function confirmar() {
    abrir.mutate(
      {
        cliente_id: clienteId,
        contato_id: contatoId !== '' && contatoId !== NOVO ? contatoId : null,
        novo_contato:
          contatoId === NOVO
            ? { nome: novo.nome.trim(), email: novo.email.trim() || null, telefone: novo.telefone.trim() || null }
            : null,
        contrato_id: contratoId,
        setor_id: setorId,
        origem,
        prioridade,
        titulo: titulo.trim(),
        descricao: descricao.trim(),
        categoria: null,
        faturavel: true,
      },
      { onSuccess: (id) => onAberto(id) },
    );
  }

  const idCliente = `${formId}-cliente`;
  const idContato = `${formId}-contato`;
  const idContrato = `${formId}-contrato`;
  const idSetor = `${formId}-setor`;
  const idOrigem = `${formId}-origem`;
  const idPrioridade = `${formId}-prioridade`;
  const idDescricao = `${formId}-descricao`;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo="Abrir chamado"
      largura="lg"
      footer={
        <div className="flex flex-col gap-2">
          {abrir.isError ? (
            <p role="alert" className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative">
              {traduzirErroDeSuporte(abrir.error)}
            </p>
          ) : null}
          <Button data-testid="suporte-confirmar-abertura" fullWidth onClick={confirmar} disabled={!podeConfirmar}>
            {abrir.isPending ? 'Abrindo…' : 'Abrir chamado'}
          </Button>
        </div>
      }
    >
      <div data-testid="suporte-dialogo-abrir" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={idCliente} className="text-sm font-medium text-text-secondary">Cliente</label>
          <select
            id={idCliente}
            data-foco-inicial
            className={CLASSE_SELECT_VIDRO}
            value={clienteId}
            onChange={(e) => {
              setClienteId(e.target.value);
              setContatoId('');
              setContratoEscolhido(null);
            }}
          >
            <option value="">Escolha o cliente</option>
            {(clientes.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>{c.nome}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={idContato} className="text-sm font-medium text-text-secondary">Contato</label>
          <select
            id={idContato}
            className={CLASSE_SELECT_VIDRO}
            value={contatoId}
            disabled={clienteId === ''}
            onChange={(e) => setContatoId(e.target.value)}
          >
            <option value="">Escolha o contato</option>
            {(contatos.data ?? []).filter((c) => c.ativo).map((c) => (
              <option key={c.id} value={c.id}>{c.nome}</option>
            ))}
            <option value={NOVO}>Novo contato</option>
          </select>
        </div>

        {contatoId === NOVO ? (
          <fieldset className="flex flex-col gap-3 rounded-glass-sm border border-border-glass bg-surface-sunken p-3.5">
            <legend className="px-1 text-xs font-semibold tracking-wide text-text-muted uppercase">Novo contato</legend>
            <Input
              label="Nome do contato"
              value={novo.nome}
              onChange={(e) => setNovo({ ...novo, nome: e.target.value })}
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="E-mail"
                type="email"
                value={novo.email}
                onChange={(e) => setNovo({ ...novo, email: e.target.value })}
              />
              <Input
                label="Telefone"
                value={novo.telefone}
                onChange={(e) => setNovo({ ...novo, telefone: e.target.value })}
              />
            </div>
          </fieldset>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <label htmlFor={idContrato} className="text-sm font-medium text-text-secondary">Contrato em vigor</label>
          <select
            id={idContrato}
            className={CLASSE_SELECT_VIDRO}
            value={contratoId ?? ''}
            disabled={clienteId === ''}
            onChange={(e) => setContratoEscolhido(e.target.value || null)}
          >
            <option value="">Sem contrato (tempo e material)</option>
            {/* O rótulo é o NÚMERO do contrato, e não o título: `titulo` é texto
                de negócio e fica FORA da view de escolha por decisão da 0071
                (nenhum valor, título ou objeto — a dívida 157 não reabre). */}
            {doCliente.map((c) => (
              <option key={c.id} value={c.id}>
                {c.numero !== null ? `Contrato #${c.numero}` : 'Contrato sem número'}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={idSetor} className="text-sm font-medium text-text-secondary">Setor</label>
          <select
            id={idSetor}
            className={CLASSE_SELECT_VIDRO}
            value={setorId ?? ''}
            onChange={(e) => setSetorEscolhido(e.target.value || null)}
          >
            <option value="">Escolha a fila</option>
            {(setores.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>{s.nome}</option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={idOrigem} className="text-sm font-medium text-text-secondary">Origem</label>
            <select
              id={idOrigem}
              className={CLASSE_SELECT_VIDRO}
              value={origem}
              onChange={(e) => setOrigem(e.target.value as OrigemChamado)}
            >
              {(Object.keys(ROTULO_ORIGEM) as OrigemChamado[]).map((o) => (
                <option key={o} value={o}>{ROTULO_ORIGEM[o]}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={idPrioridade} className="text-sm font-medium text-text-secondary">Prioridade</label>
            <select
              id={idPrioridade}
              className={CLASSE_SELECT_VIDRO}
              value={prioridade}
              onChange={(e) => setPrioridade(e.target.value as PrioridadeChamado)}
            >
              {(Object.keys(ROTULO_PRIORIDADE) as PrioridadeChamado[]).map((p) => (
                <option key={p} value={p}>{ROTULO_PRIORIDADE[p]}</option>
              ))}
            </select>
          </div>
        </div>

        <Input label="Título" value={titulo} onChange={(e) => setTitulo(e.target.value)} />

        <div className="flex flex-col gap-1.5">
          <label htmlFor={idDescricao} className="text-sm font-medium text-text-secondary">Descrição</label>
          <textarea
            id={idDescricao}
            value={descricao}
            rows={3}
            onChange={(e) => setDescricao(e.target.value)}
            className="min-h-24 w-full resize-y rounded-control border border-border-glass bg-surface px-4 py-2.5 text-sm text-text-primary backdrop-blur-xl transition-[border-color,box-shadow,background-color] duration-[var(--duration-fast)] ease-glass outline-none placeholder:text-text-muted focus:border-accent focus:bg-surface-strong focus:ring-2 focus:ring-accent/40"
          />
        </div>

        {/* A prévia dos dois prazos, ANTES do botão "Abrir chamado" (§9.2) --
            lida do banco (`usePreviaDeVencimentos`), nunca calculada aqui.
            Único painel com `bg-surface-sunken`: reforço tipográfico, sem
            cor nova (molde da Prévia de `SuporteConfigPage.tsx`, T9). */}
        <div data-testid="suporte-previa-prazos" className="flex flex-col gap-1 rounded-glass-sm bg-surface-sunken p-4">
          <h3 className="text-xs font-semibold tracking-wide text-text-muted uppercase">Prévia dos prazos</h3>
          {politicaId === null ? (
            <p className="text-sm text-text-muted">Escolha um cliente com contrato ou aguarde a política padrão.</p>
          ) : previa.data ? (
            <>
              <p className="text-sm text-text-primary">
                Primeira resposta até{' '}
                <span className="num font-dado font-semibold">{quando(previa.data[prioridade].primeira_resposta_vence_em)}</span>
              </p>
              <p className="text-sm text-text-primary">
                Resolução até{' '}
                <span className="num font-dado font-semibold">{quando(previa.data[prioridade].resolucao_vence_em)}</span>
              </p>
            </>
          ) : (
            <p className="text-sm text-text-muted">Calculando…</p>
          )}
        </div>
      </div>
    </Dialog>
  );
}
