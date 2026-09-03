import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import { Button, CLASSE_SELECT_VIDRO, Input, InputMoeda } from '../../../components/ui';
import { Dialog } from '../../gastos/components/Dialog';
import { BotaoDestrutivo } from '../../gastos/components/ConfirmDialog';
import { ESTAGIOS, rotuloDoEstagio, type EstagioOportunidade } from '../../../lib/comercial';
import { hojeBrasilISO, numeroParaMascara, parseValorBRL } from '../../../lib/format';
import type { Cliente } from '../../../lib/services/clientes';
import type { EntradaDeOportunidade, Oportunidade } from '../../../lib/services/oportunidades';
import type { MembroDoEspaco } from '../../../types';

/**
 * Cadastro e edicao de uma oportunidade (fase 1 de Comercial, `4.2` / `4.7`;
 * `4.4`/`4.5`/`4.6` cobertos em parte por `observacoes` e `valor_estimado`).
 *
 * ── Tres regras que este arquivo carrega, e o porque ────────────────────────
 * 1. CLIENTE E OBRIGATORIO. `oportunidades.cliente_id` e `NOT NULL` na 0052 --
 *    nao existe negocio sem contraparte. O `<select>` vem da lista JA
 *    CARREGADA; nao ha consulta nova aqui.
 * 2. MOTIVO DA PERDA so aparece quando o estagio e `perdido`. Texto LIVRE, nao
 *    enum: motivos reais variam por ramo, e um enum errado forcaria o usuario a
 *    escolher a opcao menos falsa -- dado pior que nenhum.
 * 3. QUANDO O ESTAGIO VIRA `ganho` OU `perdido`, A UI GRAVA
 *    `data_fechamento = hojeBrasilISO()`. O banco NAO policia essa combinacao
 *    (0052, Bloco C): um check acoplado devolveria 23514 num update que so move
 *    o estagio, porque o idioma de UPDATE parcial deste repo grava campo a
 *    campo. Voltando o estagio para um aberto, a data e LIMPA (`null`) -- senao
 *    ficaria uma data de fechamento num negocio que nao fechou.
 * 4. MOTIVO DA PERDA NAO E ZERADO ao trocar de estagio. O campo so aparece na
 *    tela quando o estagio e `perdido` (regra 2), mas o texto ja digitado
 *    continua sendo enviado independente do estagio atual -- sair de `perdido`
 *    por engano (ou pra corrigir outra coisa) nao pode apagar em silencio o
 *    que o usuario escreveu.
 *
 * O RESPONSAVEL vem de `membros_do_espaco` (a RPC), unico caminho: a RLS de
 * `perfis` nao deixa ler a linha do colega. E metadado -- NAO entra em policy
 * nenhuma (molde literal de `metas.responsavel_id`, 0038:61-71).
 *
 * ATENCAO: Nenhum identificador aqui se chama `Proposta`: esse nome (e `TipoProposta`,
 * `PropostaChat`, `PropostaArmazenada`) ja e do Consultor IA. `proposta` e
 * valor do ENUM do banco; o tipo TS e `EstagioOportunidade`.
 */

type Erros = { titulo?: string; cliente?: string; valor?: string };

export function AddOportunidadeDialog({
  open,
  onClose,
  onSalvar,
  onExcluir,
  registroEmEdicao = null,
  clientes,
  membros,
  erro = null,
}: {
  open: boolean;
  onClose: () => void;
  onSalvar: (entrada: EntradaDeOportunidade) => void;
  onExcluir?: () => void;
  registroEmEdicao?: Oportunidade | null;
  clientes: readonly Cliente[];
  membros: readonly MembroDoEspaco[];
  erro?: string | null;
}) {
  const formId = useId();
  const editando = registroEmEdicao !== null;

  const [titulo, setTitulo] = useState('');
  const [clienteId, setClienteId] = useState('');
  const [estagio, setEstagio] = useState<EstagioOportunidade>('lead');
  const [valor, setValor] = useState('');
  const [prevista, setPrevista] = useState('');
  const [responsavel, setResponsavel] = useState('');
  const [motivoPerda, setMotivoPerda] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [erros, setErros] = useState<Erros>({});

  useEffect(() => {
    if (!open) return;
    if (registroEmEdicao) {
      setTitulo(registroEmEdicao.titulo);
      setClienteId(registroEmEdicao.cliente_id);
      setEstagio(registroEmEdicao.estagio);
      setValor(numeroParaMascara(registroEmEdicao.valor_estimado));
      setPrevista(registroEmEdicao.data_prevista ?? '');
      setResponsavel(registroEmEdicao.responsavel_id ?? '');
      setMotivoPerda(registroEmEdicao.motivo_perda ?? '');
      setObservacoes(registroEmEdicao.observacoes ?? '');
    } else {
      setTitulo('');
      setClienteId('');
      setEstagio('lead');
      setValor('');
      setPrevista('');
      setResponsavel('');
      setMotivoPerda('');
      setObservacoes('');
    }
    setErros({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, registroEmEdicao?.id]);

  // Campo vazio conta como 0 -- o `default 0` da 0052 existe justamente para
  // deixar cadastrar o lead antes de saber o valor.
  const valorNum = valor.trim() === '' ? 0 : parseValorBRL(valor);
  const fechado = estagio === 'ganho' || estagio === 'perdido';

  function handleSubmit(evento: FormEvent) {
    evento.preventDefault();
    const novos: Erros = {};
    if (titulo.trim() === '') novos.titulo = 'Dê um título à oportunidade.';
    if (clienteId === '') novos.cliente = 'Escolha o cliente desta oportunidade.';
    if (!Number.isFinite(valorNum) || valorNum < 0)
      novos.valor = 'Valor inválido — use um número maior ou igual a zero.';

    if (Object.keys(novos).length > 0) {
      setErros(novos);
      return;
    }

    onSalvar({
      titulo: titulo.trim(),
      cliente_id: clienteId as EntradaDeOportunidade['cliente_id'],
      estagio,
      valor_estimado: valorNum,
      data_prevista: prevista === '' ? null : prevista,
      // Regra 3 do docblock: a UI e quem carimba a data de fechamento.
      data_fechamento: fechado ? (registroEmEdicao?.data_fechamento ?? hojeBrasilISO()) : null,
      responsavel_id: responsavel === '' ? null : (responsavel as EntradaDeOportunidade['responsavel_id']),
      // Regra 4 do docblock: o texto NAO e zerado ao trocar de estagio.
      motivo_perda: motivoPerda.trim() !== '' ? motivoPerda.trim() : null,
      observacoes: observacoes.trim() === '' ? null : observacoes.trim(),
    });
  }

  const idCliente = `${formId}-cliente`;
  const idEstagio = `${formId}-estagio`;
  const idResponsavel = `${formId}-responsavel`;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo={editando ? 'Editar oportunidade' : 'Nova oportunidade'}
      descricao={
        editando
          ? 'Mova o estágio, ajuste o valor ou registre o desfecho.'
          : 'Um negócio em aberto: com quem, quanto vale e quando deve fechar.'
      }
      footer={
        <div className="flex flex-col gap-3">
          <div className="flex gap-3">
            <Button variant="secondary" fullWidth onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" form={formId} fullWidth>
              {editando ? 'Salvar alterações' : 'Salvar oportunidade'}
            </Button>
          </div>
          {editando && onExcluir ? (
            <BotaoDestrutivo onClick={onExcluir}>Excluir oportunidade</BotaoDestrutivo>
          ) : null}
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <Input
          label="Título"
          value={titulo}
          autoComplete="off"
          placeholder="Fornecimento mensal"
          onChange={(e) => {
            setTitulo(e.target.value);
            if (erros.titulo) setErros((p) => ({ ...p, titulo: undefined }));
          }}
          error={erros.titulo}
        />

        <div className="flex flex-col gap-1.5">
          <label htmlFor={idCliente} className="text-xs font-semibold tracking-wide text-text-muted uppercase">
            Cliente
          </label>
          <select
            id={idCliente}
            className={CLASSE_SELECT_VIDRO}
            value={clienteId}
            onChange={(e) => {
              setClienteId(e.target.value);
              if (erros.cliente) setErros((p) => ({ ...p, cliente: undefined }));
            }}
          >
            <option value="">Escolha o cliente…</option>
            {clientes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
          {erros.cliente ? (
            <p role="alert" className="text-sm text-negative">
              {erros.cliente}
            </p>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={idEstagio} className="text-xs font-semibold tracking-wide text-text-muted uppercase">
              Estágio
            </label>
            <select
              id={idEstagio}
              className={CLASSE_SELECT_VIDRO}
              value={estagio}
              onChange={(e) => setEstagio(e.target.value as EstagioOportunidade)}
            >
              {ESTAGIOS.map((valorEstagio) => (
                <option key={valorEstagio} value={valorEstagio}>
                  {rotuloDoEstagio(valorEstagio)}
                </option>
              ))}
            </select>
          </div>
          <InputMoeda label="Valor estimado" value={valor} onChange={setValor} error={erros.valor} />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Data prevista"
            type="date"
            value={prevista}
            onChange={(e) => setPrevista(e.target.value)}
          />
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={idResponsavel}
              className="text-xs font-semibold tracking-wide text-text-muted uppercase"
            >
              Responsável
            </label>
            <select
              id={idResponsavel}
              className={CLASSE_SELECT_VIDRO}
              value={responsavel}
              onChange={(e) => setResponsavel(e.target.value)}
            >
              <option value="">Sem responsável</option>
              {membros.map((m) => (
                <option key={m.usuario_id} value={m.usuario_id}>
                  {m.nome ?? 'Sem nome'}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* So quando o desfecho e perda. Texto livre -- ver a regra 2. */}
        {estagio === 'perdido' ? (
          <Input
            label="Motivo da perda"
            value={motivoPerda}
            autoComplete="off"
            placeholder="Preço, prazo, concorrente…"
            onChange={(e) => setMotivoPerda(e.target.value)}
          />
        ) : null}

        <Input
          label="Observações"
          value={observacoes}
          autoComplete="off"
          placeholder="Onde a negociação está"
          onChange={(e) => setObservacoes(e.target.value)}
        />

        {erro ? (
          <p
            role="alert"
            className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative"
          >
            {erro}
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}
