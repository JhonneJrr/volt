import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import { Button, CLASSE_SELECT_VIDRO, GlassCard, Input, InputMoeda, cn } from '../../../components/ui';
import { ConfirmDialog } from '../../gastos/components/ConfirmDialog';
import { Dialog } from '../../gastos/components/Dialog';
import {
  cobrancasAtingidasPor,
  desfechoDoContrato,
  normalizarDiaDeVencimento,
  podeAditarContrato,
  podeGerirContrato,
  rotuloDeMotivo,
  rotuloDePeriodicidade,
  rotuloDeTipoDeAditivo,
  situacaoDoContrato,
  totalPrevistoDoContrato,
  venceAntesDoInicio,
} from '../../../lib/contratos';
import { formatBRL, formatData, parseValorBRL } from '../../../lib/format';
import {
  useAditivosDoContrato,
  useAnalisarContrato,
  useApagarContrato,
  useAssinaturasDoContrato,
  useAtualizarContrato,
  useCobrancasDoContrato,
  useDesfazerAviso,
  useEncerrarContrato,
  useGerarPlanoDeCobranca,
  usePedidoDeOrigem,
  useProgramarEncerramento,
  useRegistrarAditivo,
  useRegistrarAssinatura,
} from '../../../lib/hooks/useContratos';
import type {
  Aditivo,
  AlteracaoDeContrato,
  Cobranca,
  Contrato,
  EntradaDeAditivo,
  FiltroDeContrato,
  MotivoDeEncerramento,
  ParteDeAssinatura,
  Periodicidade,
  TipoDeAditivo,
  ViaDeAssinatura,
} from '../../../lib/services/contratos';
import { traduzirErroDeContrato } from '../../../lib/services/contratos';
import type { Cliente } from '../../../lib/services/clientes';
import type { Setor } from '../../../lib/services/hierarquia';
import type { MeuVinculo } from '../../../lib/hooks/useMeuVinculo';
import type { DataHoraISO, DataISO, MembroDoEspaco, UUID } from '../../../types';

/**
 * A ficha do contrato selecionado, com as QUATRO seções do ciclo de vida
 * (T8: 1 a 3; T9: a 4, desfecho). Casco: `FichaDoPedido`
 * (`PedidosDoEspaco.tsx`) -- um painel abaixo da tabela, aberto pela linha,
 * não um `Dialog` modal.
 *
 * ⚠️ Chamador remonta este componente por `key={contrato.id}` (`ContratosPage`
 * -- ver o comentário lá): trocar de linha selecionada reresseta todo o
 * estado local do formulário sem precisar do padrão `carregadoDe` de
 * `PoliticaDoEspaco.tsx`. Dentro de uma mesma seleção, o refetch pós-mutação
 * NÃO ressincroniza os campos digitados -- mesma doutrina daquele arquivo: a
 * pessoa acabou de salvar o que está vendo.
 *
 * ── Seção 1: "mesma tela, dois modos" (molde `PoliticaDoEspaco.tsx`) ─────────
 * Editável SÓ em rascunho E para quem `podeGerirContrato` -- as duas condições
 * juntas, nunca uma sozinha: um dono de OUTRO setor não deveria ver os campos
 * como editáveis, mesmo com o contrato em rascunho (a policy `contratos_update`
 * recusaria depois, e a UI não oferece o que ela recusa). Fora dessas duas
 * condições os campos vêm em leitura, lendo direto de `contrato` (nunca do
 * estado local do formulário).
 *
 * `Enviar para análise` é a MESMA `atualizarContrato` (`AlteracaoDeContrato`
 * aceita `status`) -- salva os campos editados e transiciona numa chamada só;
 * `Salvar` só persiste os campos, sem tocar `status`.
 *
 * `Apagar` mora AQUI (não na seção 4) e é gated por
 * `desfechoDoContrato(contrato, hoje) === 'apagar'` -- NÃO por um segundo
 * predicado escrito no JSX (dívida 164): é a mesma pura que decide o que a
 * seção 4 (T9) desenha para os outros três retornos.
 *
 * ── Seção 2: os dois botões passam `p_aprovado` LITERAL ──────────────────────
 * `Aprovar` chama `analisar.mutate({ aprovado: true, ... })`, `Devolver` chama
 * com `aprovado: false` -- nunca uma variável de estado que possa ser
 * `undefined`. NÃO existe um terceiro caminho ("Analisar" + seletor).
 *
 * ── Seção 3: o diálogo espelha as guardas 6-9 (§6.4) ─────────────────────────
 * Parte por DOIS botões fixos (empresa/cliente, nunca um `select`), via por um
 * `select` com os CINCO valores, nome e data obrigatórios com o botão
 * desabilitado enquanto o nome estiver em branco. O campo de anexo NÃO
 * aparece -- o gate do Storage não está aberto (dívida 143).
 *
 * ── Seção 4: quatro caras, decididas por `desfechoDoContrato`, NUNCA um `if` ─
 * `'encerrar'` → `Encerrar` + `Avisar encerramento`; `'cancelar'` →
 * `Cancelar contrato`; `'apagar'` → `null` **explícito** (o botão mora na
 * seção 1); `'registro'` → o registro, `readOnly`. Ver docblock de
 * `SecaoDesfecho`, abaixo.
 *
 * ── Nenhum update otimista nas cinco RPCs ────────────────────────────────────
 * Ver docblock do topo de `useContratos.ts`: mostrar "aprovado"/"assinado" e
 * reverter depois que o banco recusou por alçada seria mentir sobre
 * autorização.
 */
export function FichaDoContrato({
  contrato,
  hoje,
  espacoId,
  situacao,
  vinculo,
  clientes,
  setores,
  membros,
}: {
  contrato: Contrato;
  hoje: Date;
  espacoId: UUID | null;
  situacao: FiltroDeContrato;
  vinculo: MeuVinculo | null;
  clientes: readonly Cliente[];
  setores: readonly Setor[];
  membros: readonly MembroDoEspaco[];
}) {
  const podeGerir = podeGerirContrato(
    vinculo
      ? { papel: vinculo.papel ?? '', permissoes: vinculo.permissoes, escopo: vinculo.escopo ?? '', setorId: vinculo.setorId }
      : null,
    { setor_id: contrato.setor_id },
  );

  function nomeDoMembro(usuarioId: UUID | null): string | null {
    if (usuarioId === null) return null;
    const nome = membros.find((m) => m.usuario_id === usuarioId)?.nome;
    return nome !== null && nome !== undefined && nome.trim() !== '' ? nome : 'membro removido';
  }

  return (
    <GlassCard padding="none" data-testid="contrato-ficha" className="border-t border-border-glass">
      <SecaoIdentificacao
        contrato={contrato}
        espacoId={espacoId}
        situacao={situacao}
        podeGerir={podeGerir}
        hoje={hoje}
        vinculo={vinculo}
        clientes={clientes}
        setores={setores}
      />
      <SecaoAnalise contrato={contrato} espacoId={espacoId} podeGerir={podeGerir} nomeDoMembro={nomeDoMembro} />
      <SecaoAssinaturas contrato={contrato} espacoId={espacoId} podeGerir={podeGerir} />
      <SecaoDesfecho
        contrato={contrato}
        espacoId={espacoId}
        hoje={hoje}
        podeGerir={podeGerir}
        nomeDoMembro={nomeDoMembro}
      />
      <SecaoPlanoDeCobranca contrato={contrato} espacoId={espacoId} podeGerir={podeGerir} hoje={hoje} />
    </GlassCard>
  );
}

/** Rótulo em pt-BR de `ViaDeAssinatura`. Só desta ficha -- não é uma das oito puras de `lib/contratos.ts`. */
const ROTULOS_VIA: Record<ViaDeAssinatura, string> = {
  presencial: 'presencial',
  email: 'e-mail',
  whatsapp: 'WhatsApp',
  correios: 'correios',
  outro: 'outro',
};

const OPCOES_DE_PERIODICIDADE: Periodicidade[] = ['unica', 'mensal', 'trimestral', 'semestral', 'anual'];

/** Campo numérico opcional: vazio vira `null`, nunca `0` -- mesmo motivo de `AddContratoDialog.tsx`. */
function numeroOuNulo(texto: string): number | null {
  const t = texto.trim();
  if (t === '') return null;
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/**
 * Seção 1 -- Identificação e vigência (`6.1`, `6.4`). Editável só em rascunho
 * E para quem `podeGerirContrato`; nos demais casos, leitura direta de
 * `contrato`.
 */
function SecaoIdentificacao({
  contrato,
  espacoId,
  situacao,
  podeGerir,
  hoje,
  vinculo,
  clientes,
  setores,
}: {
  contrato: Contrato;
  espacoId: UUID | null;
  situacao: FiltroDeContrato;
  podeGerir: boolean;
  hoje: Date;
  vinculo: MeuVinculo | null;
  clientes: readonly Cliente[];
  setores: readonly Setor[];
}) {
  const formId = useId();
  const atualizar = useAtualizarContrato(espacoId, situacao);
  const apagar = useApagarContrato(espacoId, situacao);
  const [erro, setErro] = useState<string | null>(null);
  const [paraApagar, setParaApagar] = useState(false);

  const editavel = contrato.status === 'rascunho' && podeGerir;

  // Perna 0 do gatilho `contratos_congelado` (0057:464-468): contrato nascido
  // de pedido nao troca de cliente, mesmo em rascunho -- e le `old.pedido_id`,
  // entao nem apagar o pedido reabre o campo. Travado aqui em vez de deixar o
  // `update` estourar 42501.
  const clienteTravado = contrato.pedido_id !== null;

  // Perna (b) do `WITH CHECK` de `contratos_update` (0057:1231-1232): quem nao
  // tem escopo 'tudo' so grava o proprio setor -- mesma trava de
  // `AddContratoDialog.tsx` (D5), agora do lado da edicao.
  const setorTravado = vinculo !== null && vinculo.escopo !== 'tudo';

  const [clienteId, setClienteId] = useState(contrato.cliente_id);
  const [titulo, setTitulo] = useState(contrato.titulo);
  const [objeto, setObjeto] = useState(contrato.objeto ?? '');
  const [setorId, setSetorId] = useState(contrato.setor_id ?? '');
  const [valorPeriodo, setValorPeriodo] = useState(String(contrato.valor_periodo).replace('.', ','));
  const [periodicidade, setPeriodicidade] = useState<Periodicidade>(contrato.periodicidade);
  const [diaVencimento, setDiaVencimento] = useState(String(contrato.dia_vencimento));
  const [dataInicio, setDataInicio] = useState(contrato.data_inicio);
  const [dataFim, setDataFim] = useState(contrato.data_fim ?? '');
  const [renovacaoAutomatica, setRenovacaoAutomatica] = useState(contrato.renovacao_automatica);
  const [avisoDias, setAvisoDias] = useState(String(contrato.aviso_dias));
  const [slaHoras, setSlaHoras] = useState(contrato.sla_horas === null ? '' : String(contrato.sla_horas));
  const [indiceReajuste, setIndiceReajuste] = useState(contrato.indice_reajuste ?? '');

  function payload(): AlteracaoDeContrato {
    return {
      cliente_id: clienteId as AlteracaoDeContrato['cliente_id'],
      titulo: titulo.trim(),
      setor_id: setorId === '' ? null : (setorId as AlteracaoDeContrato['setor_id']),
      objeto: objeto.trim() === '' ? null : objeto.trim(),
      valor_periodo: Number.isFinite(parseValorBRL(valorPeriodo)) ? parseValorBRL(valorPeriodo) : 0,
      periodicidade,
      dia_vencimento: normalizarDiaDeVencimento(numeroOuNulo(diaVencimento)),
      data_inicio: dataInicio as AlteracaoDeContrato['data_inicio'],
      data_fim: dataFim === '' ? null : (dataFim as AlteracaoDeContrato['data_fim']),
      renovacao_automatica: renovacaoAutomatica,
      aviso_dias: numeroOuNulo(avisoDias) ?? 90,
      sla_horas: numeroOuNulo(slaHoras),
      indice_reajuste: indiceReajuste.trim() === '' ? null : indiceReajuste.trim(),
    };
  }

  function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    atualizar.mutate(
      { id: contrato.id, alteracoes: payload() },
      { onError: (err) => setErro(traduzirErroDeContrato(err)) },
    );
  }

  function enviarParaAnalise() {
    setErro(null);
    atualizar.mutate(
      { id: contrato.id, alteracoes: { ...payload(), status: 'em_analise' } },
      { onError: (err) => setErro(traduzirErroDeContrato(err)) },
    );
  }

  function confirmarApagar() {
    setParaApagar(false);
    apagar.mutate(contrato.id, { onError: (err) => setErro(traduzirErroDeContrato(err)) });
  }

  const mostrarApagar = desfechoDoContrato(contrato, hoje) === 'apagar' && podeGerir;

  const idTitulo = `${formId}-titulo`;
  const idObjeto = `${formId}-objeto`;
  const idDiaVencimento = `${formId}-dia-vencimento`;
  const idDataInicio = `${formId}-data-inicio`;
  const idDataFim = `${formId}-data-fim`;
  const idAvisoDias = `${formId}-aviso-dias`;
  const idSlaHoras = `${formId}-sla-horas`;
  const idIndiceReajuste = `${formId}-indice-reajuste`;

  return (
    <section data-testid="contrato-secao-identificacao" className="flex flex-col gap-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold text-text-primary">
          {contrato.numero === null ? 'Rascunho' : `Contrato #${contrato.numero}`} · {contrato.titulo}
        </h3>
        {mostrarApagar ? (
          <Button type="button" variant="secondary" size="sm" onClick={() => setParaApagar(true)}>
            Apagar
          </Button>
        ) : null}
      </div>

      <form onSubmit={salvar} className="flex flex-col gap-4" noValidate>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${formId}-cliente`} className="text-xs font-semibold tracking-wide text-text-muted uppercase">
              Cliente
            </label>
            {editavel && !clienteTravado ? (
              <select
                id={`${formId}-cliente`}
                className={CLASSE_SELECT_VIDRO}
                value={clienteId}
                onChange={(e) => setClienteId(e.target.value as UUID)}
              >
                {clientes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            ) : (
              <>
                <p className="flex h-11 items-center rounded-control border border-border-glass bg-surface-sunken px-4 text-sm text-text-secondary">
                  {contrato.cliente?.nome ?? '—'}
                </p>
                {editavel && clienteTravado ? (
                  <span className="text-xs text-text-muted">contrato gerado de um pedido não troca de cliente</span>
                ) : null}
              </>
            )}
          </div>

          <Input
            label="Título"
            id={idTitulo}
            value={editavel ? titulo : contrato.titulo}
            readOnly={!editavel}
            onChange={(e) => setTitulo(e.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={idObjeto} className="text-xs font-semibold tracking-wide text-text-muted uppercase">
            Objeto
          </label>
          <textarea
            id={idObjeto}
            value={editavel ? objeto : (contrato.objeto ?? '')}
            rows={3}
            readOnly={!editavel}
            onChange={(e) => setObjeto(e.target.value)}
            className="min-h-20 w-full resize-y rounded-control border border-border-glass bg-surface px-4 py-2.5 text-sm text-text-primary backdrop-blur-xl transition-[border-color,box-shadow,background-color] duration-[var(--duration-fast)] ease-glass outline-none placeholder:text-text-muted focus:border-accent focus:bg-surface-strong focus:ring-2 focus:ring-accent/40 read-only:bg-surface-sunken"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${formId}-setor`} className="text-xs font-semibold tracking-wide text-text-muted uppercase">
              Setor
            </label>
            {editavel && !setorTravado ? (
              <select
                id={`${formId}-setor`}
                className={CLASSE_SELECT_VIDRO}
                value={setorId}
                onChange={(e) => setSetorId(e.target.value)}
              >
                <option value="">Sem setor</option>
                {setores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nome}
                  </option>
                ))}
              </select>
            ) : (
              <>
                <p className="flex h-11 items-center rounded-control border border-border-glass bg-surface-sunken px-4 text-sm text-text-secondary">
                  {contrato.setor?.nome ?? 'sem setor'}
                </p>
                {editavel && setorTravado ? (
                  <span className="text-xs text-text-muted">seu acesso é restrito a um setor -- este contrato só grava no seu</span>
                ) : null}
              </>
            )}
          </div>

          {editavel ? (
            <InputMoeda label="Valor do período" value={valorPeriodo} leadingSlot="R$" onChange={setValorPeriodo} />
          ) : (
            <Input label="Valor do período" value={formatBRL(contrato.valor_periodo)} readOnly leadingSlot="R$" />
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${formId}-periodicidade`} className="text-xs font-semibold tracking-wide text-text-muted uppercase">
              Periodicidade
            </label>
            {editavel ? (
              <select
                id={`${formId}-periodicidade`}
                className={CLASSE_SELECT_VIDRO}
                value={periodicidade}
                onChange={(e) => setPeriodicidade(e.target.value as Periodicidade)}
              >
                {OPCOES_DE_PERIODICIDADE.map((p) => (
                  <option key={p} value={p}>
                    {rotuloDePeriodicidade(p)}
                  </option>
                ))}
              </select>
            ) : (
              <p className="flex h-11 items-center rounded-control border border-border-glass bg-surface-sunken px-4 text-sm text-text-secondary">
                {rotuloDePeriodicidade(contrato.periodicidade)}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Input
            label="Dia de vencimento"
            id={idDiaVencimento}
            type="number"
            inputMode="numeric"
            min={1}
            max={28}
            value={editavel ? diaVencimento : String(contrato.dia_vencimento)}
            readOnly={!editavel}
            onChange={(e) => setDiaVencimento(e.target.value)}
          />
          <Input
            label="Data de início"
            id={idDataInicio}
            type="date"
            value={editavel ? dataInicio : contrato.data_inicio}
            readOnly={!editavel}
            onChange={(e) => setDataInicio(e.target.value)}
          />
          <Input
            label="Data de fim"
            id={idDataFim}
            type="date"
            value={editavel ? dataFim : (contrato.data_fim ?? '')}
            readOnly={!editavel}
            hint={editavel ? 'Vazio = vigência indeterminada.' : undefined}
            placeholder={editavel ? undefined : 'indeterminada'}
            onChange={(e) => setDataFim(e.target.value)}
          />
        </div>

        <label
          aria-label="Renovação automática"
          className={cn(
            'flex items-start gap-3 rounded-glass-sm border border-border-glass bg-surface p-3.5',
            editavel && 'cursor-pointer transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
          )}
        >
          <input
            type="checkbox"
            checked={editavel ? renovacaoAutomatica : contrato.renovacao_automatica}
            disabled={!editavel}
            onChange={(e) => setRenovacaoAutomatica(e.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-accent-strong focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
          />
          <span className="text-sm">
            <span className="font-medium text-text-primary">Renovação automática</span>
            <span className="mt-0.5 block text-text-muted">Registro do combinado — esta versão não age sobre isso.</span>
          </span>
        </label>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Input
            label="Dias de aviso"
            id={idAvisoDias}
            type="number"
            inputMode="numeric"
            min={0}
            max={365}
            value={editavel ? avisoDias : String(contrato.aviso_dias)}
            readOnly={!editavel}
            hint={editavel ? 'Quantos dias antes do fim a lista acende o aviso.' : undefined}
            onChange={(e) => setAvisoDias(e.target.value)}
          />
          <Input
            label="SLA (horas)"
            id={idSlaHoras}
            type="number"
            inputMode="numeric"
            min={1}
            value={editavel ? slaHoras : (contrato.sla_horas === null ? '' : String(contrato.sla_horas))}
            readOnly={!editavel}
            placeholder="Sem prazo prometido"
            onChange={(e) => setSlaHoras(e.target.value)}
          />
          <Input
            label="Índice de reajuste"
            id={idIndiceReajuste}
            value={editavel ? indiceReajuste : (contrato.indice_reajuste ?? '')}
            readOnly={!editavel}
            placeholder={editavel ? 'IPCA, IGP-M, sem reajuste…' : '—'}
            onChange={(e) => setIndiceReajuste(e.target.value)}
          />
        </div>

        {erro ? (
          <p role="alert" className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative">
            {erro}
          </p>
        ) : null}

        {editavel ? (
          <div className="flex flex-wrap gap-3">
            <Button type="submit" size="sm" variant="secondary" disabled={atualizar.isPending}>
              Salvar
            </Button>
            <Button type="button" size="sm" onClick={enviarParaAnalise} disabled={atualizar.isPending}>
              Enviar para análise
            </Button>
          </div>
        ) : null}
      </form>

      <ConfirmDialog
        open={paraApagar}
        onClose={() => setParaApagar(false)}
        onConfirm={confirmarApagar}
        titulo="Apagar contrato"
        descricao="Este rascunho nunca foi analisado. Apagar é definitivo -- depois de enviado à análise, a única saída passa a ser cancelar."
        confirmLabel="Apagar"
      />
    </section>
  );
}

/**
 * Seção 2 -- Análise e aprovação (`6.2`). Os dois botões passam `p_aprovado`
 * LITERAL (`true`/`false`); o campo de parecer é obrigatório na tela ANTES de
 * ser obrigatório no banco (guarda 6), e fica desabilitado enquanto vazio.
 */
function SecaoAnalise({
  contrato,
  espacoId,
  podeGerir,
  nomeDoMembro,
}: {
  contrato: Contrato;
  espacoId: UUID | null;
  podeGerir: boolean;
  nomeDoMembro: (usuarioId: UUID | null) => string | null;
}) {
  const analisar = useAnalisarContrato(espacoId);
  const [parecer, setParecer] = useState(contrato.parecer ?? '');
  const [erro, setErro] = useState<string | null>(null);

  const emAnalise = contrato.status === 'em_analise' && podeGerir;
  const parecerVazio = parecer.trim() === '';

  function decidir(aprovado: boolean) {
    setErro(null);
    analisar.mutate(
      { contratoId: contrato.id, aprovado, parecer },
      { onError: (err) => setErro(traduzirErroDeContrato(err)) },
    );
  }

  const redator = nomeDoMembro(contrato.criado_por);
  const analista = nomeDoMembro(contrato.analisado_por);
  const aprovador = nomeDoMembro(contrato.aprovado_por);

  return (
    <section data-testid="contrato-secao-analise" className="flex flex-col gap-3 border-t border-border-glass p-5 sm:p-6">
      <span className="text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">
        Análise e aprovação
      </span>

      <p className="text-sm text-text-secondary">
        {redator !== null ? `redigido por ${redator}` : 'redigido por —'}
        {analista !== null ? ` · analisado por ${analista}` : ''}
        {contrato.analisado_em !== null ? ` em ${formatData(contrato.analisado_em)}` : ''}
        {aprovador !== null ? ` · aprovado por ${aprovador}` : ''}
      </p>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="contrato-parecer" className="text-xs font-semibold tracking-wide text-text-muted uppercase">
          Parecer
        </label>
        <textarea
          id="contrato-parecer"
          value={emAnalise ? parecer : (contrato.parecer ?? '')}
          rows={3}
          readOnly={!emAnalise}
          onChange={(e) => setParecer(e.target.value)}
          placeholder={emAnalise ? 'O parecer é obrigatório para aprovar ou devolver.' : '—'}
          className="min-h-20 w-full resize-y rounded-control border border-border-glass bg-surface px-4 py-2.5 text-sm text-text-primary backdrop-blur-xl transition-[border-color,box-shadow,background-color] duration-[var(--duration-fast)] ease-glass outline-none placeholder:text-text-muted focus:border-accent focus:bg-surface-strong focus:ring-2 focus:ring-accent/40 read-only:bg-surface-sunken"
        />
      </div>

      {erro ? (
        <p role="alert" className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative">
          {erro}
        </p>
      ) : null}

      {emAnalise ? (
        <div className="flex flex-wrap gap-3">
          <Button type="button" size="sm" disabled={parecerVazio || analisar.isPending} onClick={() => decidir(true)}>
            Aprovar
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={parecerVazio || analisar.isPending}
            onClick={() => decidir(false)}
          >
            Devolver
          </Button>
        </div>
      ) : null}
    </section>
  );
}

/**
 * Seção 3 -- Assinaturas (`6.3`, D2 sem provedor). Duas linhas fixas
 * (empresa/cliente); o diálogo espelha as guardas 6-9 de
 * `registrar_assinatura_de_contrato` (§6.4): parte por DOIS botões, via por
 * `select` com os cinco valores, nome e data obrigatórios.
 */
function SecaoAssinaturas({
  contrato,
  espacoId,
  podeGerir,
}: {
  contrato: Contrato;
  espacoId: UUID | null;
  podeGerir: boolean;
}) {
  const assinaturas = useAssinaturasDoContrato(contrato.id);
  const registrar = useRegistrarAssinatura(espacoId);
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const [parte, setParte] = useState<ParteDeAssinatura>('empresa');
  const [nome, setNome] = useState('');
  const [via, setVia] = useState<ViaDeAssinatura>('email');
  const [assinadoEm, setAssinadoEm] = useState('');

  // Assinar exige `status in ('aprovado','vigente')` (guarda 5, §6.4) -- a
  // tela não oferece o botão fora dessa janela, mesmo para quem `podeGerir`.
  const podeAssinar = podeGerir && (contrato.status === 'aprovado' || contrato.status === 'vigente');

  function abrirParaAssinar(parteEscolhida: ParteDeAssinatura) {
    setErro(null);
    setParte(parteEscolhida);
    setNome('');
    setVia('email');
    setAssinadoEm('');
    setAberto(true);
  }

  function confirmar(e: FormEvent) {
    e.preventDefault();
    if (nome.trim() === '' || assinadoEm === '') return;
    registrar.mutate(
      {
        contratoId: contrato.id,
        parte,
        nome: nome.trim(),
        via,
        assinadoEm: `${assinadoEm}T00:00:00.000Z` as DataHoraISO,
        arquivo: null,
        observacao: null,
      },
      {
        onSuccess: () => setAberto(false),
        onError: (err) => setErro(traduzirErroDeContrato(err)),
      },
    );
  }

  function linhaDe(parteAlvo: ParteDeAssinatura) {
    return assinaturas.data?.find((a) => a.parte === parteAlvo) ?? null;
  }

  const OPCOES_DE_VIA: ViaDeAssinatura[] = ['presencial', 'email', 'whatsapp', 'correios', 'outro'];

  return (
    <section data-testid="contrato-secao-assinaturas" className="flex flex-col gap-3 border-t border-border-glass p-5 sm:p-6">
      <span className="text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">Assinaturas</span>

      <ul className="flex flex-col gap-2 text-sm">
        {(['empresa', 'cliente'] as const).map((p) => {
          const linha = linhaDe(p);
          return (
            <li
              key={p}
              data-testid={`contrato-assinatura-${p}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border-glass bg-surface px-3 py-2"
            >
              <span className="text-text-secondary">
                <span className="font-medium text-text-primary capitalize">{p}</span>
                {' — '}
                {linha === null ? (
                  <span className="text-text-muted italic">não registrada</span>
                ) : (
                  <>
                    assinada por {linha.nome_signatario}, em {formatDiaMesSoData(linha.assinado_em.slice(0, 10))}, via{' '}
                    {ROTULOS_VIA[linha.via]}
                  </>
                )}
              </span>
              {podeAssinar ? (
                <Button type="button" variant="secondary" size="sm" onClick={() => abrirParaAssinar(p)}>
                  Registrar assinatura
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>

      {/* Gate do Storage fechado (dívida 143) -- nenhum campo de anexo aparece. */}
      <p className="text-xs text-text-muted">documento não anexado</p>

      <p className="text-xs text-text-muted">
        registro interno — não substitui assinatura eletrônica qualificada
      </p>

      {aberto ? (
        <form
          onSubmit={confirmar}
          className="flex flex-col gap-3 rounded-glass-sm border border-border-glass bg-surface-sunken p-4"
        >
          <div className="flex gap-2">
            {(['empresa', 'cliente'] as const).map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={parte === p}
                onClick={() => setParte(p)}
                className={cn(
                  'h-9 flex-1 rounded-control border px-3 text-sm font-medium capitalize',
                  parte === p
                    ? 'border-accent bg-accent-strong text-accent-contrast'
                    : 'border-border-glass bg-surface text-text-secondary hover:bg-surface-hover',
                )}
              >
                {p}
              </button>
            ))}
          </div>

          <Input
            label="Quem assinou"
            value={nome}
            autoComplete="off"
            onChange={(e) => setNome(e.target.value)}
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="contrato-assinatura-via" className="text-xs font-semibold tracking-wide text-text-muted uppercase">
                Via
              </label>
              <select
                id="contrato-assinatura-via"
                className={CLASSE_SELECT_VIDRO}
                value={via}
                onChange={(e) => setVia(e.target.value as ViaDeAssinatura)}
              >
                {OPCOES_DE_VIA.map((v) => (
                  <option key={v} value={v}>
                    {ROTULOS_VIA[v]}
                  </option>
                ))}
              </select>
            </div>
            <Input
              label="Data do ato"
              type="date"
              value={assinadoEm}
              onChange={(e) => setAssinadoEm(e.target.value)}
            />
          </div>

          {erro ? (
            <p role="alert" className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative">
              {erro}
            </p>
          ) : null}

          <div className="flex gap-3">
            <Button type="button" variant="secondary" size="sm" onClick={() => setAberto(false)}>
              Cancelar
            </Button>
            <Button type="submit" size="sm" disabled={nome.trim() === '' || assinadoEm === '' || registrar.isPending}>
              Confirmar assinatura
            </Button>
          </div>
        </form>
      ) : null}
    </section>
  );
}

/** As três sugestões clicáveis de obrigações sobreviventes (§8.4) -- preenchem
 * o campo sem restringi-lo (`text` livre). Some do diálogo de Cancelar
 * (`mostrarSugestoes`, abaixo): contrato que nunca vigorou raramente deixa
 * obrigação sobrevivente. */
const SUGESTOES_OBRIGACOES = ['Confidencialidade', 'Garantia', 'Não-aliciamento'];

/** Encerrar oferece os TRÊS motivos; Cancelar só `rescisao`/`distrato` --
 * `vencimento` some porque o que não começou não vence (guarda 6, §8.2). */
const OPCOES_MOTIVO_ENCERRAR: MotivoDeEncerramento[] = ['vencimento', 'rescisao', 'distrato'];
const OPCOES_MOTIVO_CANCELAR: MotivoDeEncerramento[] = ['rescisao', 'distrato'];

/**
 * `YYYY-MM-DD` de um `Date`, no eixo UTC -- o MESMO eixo de `inicioDoDia`
 * (`lib/contratos.ts`) e do `hojeUtc` de `ContratosPage.tsx:419`. Os limites
 * `min`/`max` dos campos de data desta seção têm de nascer do mesmo eixo que
 * as guardas do banco (que comparam contra `current_date`); um cálculo em
 * fuso local divergiria bem na virada da meia-noite.
 */
function isoUtc(d: Date): string {
  const ano = d.getUTCFullYear();
  const mes = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dia = String(d.getUTCDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

/** O dia seguinte a `d`, no mesmo eixo UTC de `isoUtc` -- o `min` do campo de
 * data de "Avisar encerramento"/"Alterar aviso" (guarda 6, §8.3). */
function isoAmanhaUtc(d: Date): string {
  return isoUtc(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)));
}

/** `DD/MM` a partir de uma data SÓ-DATA (`YYYY-MM-DD`) -- por split de string,
 * NUNCA `new Date(iso)`: um literal sem hora vira meia-noite UTC, e um fuso
 * negativo (Brasil) "recuaria" um dia na formatação local. Mesmo motivo do
 * helper homônimo em `ContratosPage.tsx`. */
function formatDiaMesSoData(iso: string): string {
  const [, mes, dia] = iso.split('-');
  return `${dia}/${mes}`;
}

type ModoDeDialogoDesfecho = 'encerrar' | 'cancelar' | 'avisar' | 'alterar';

const TITULO_DO_MODO: Record<ModoDeDialogoDesfecho, string> = {
  encerrar: 'Encerrar contrato',
  cancelar: 'Cancelar contrato',
  avisar: 'Avisar encerramento',
  alterar: 'Alterar aviso',
};

/** A frase de consequência, literal (Global Constraints, "Textos fixos"). O
 * `'encerrar'` não leva frase própria aqui -- a dele é o `hint` sob o campo
 * de data, porque fala do CAMPO, não do ato inteiro. */
const CONSEQUENCIA_DO_MODO: Partial<Record<ModoDeDialogoDesfecho, string>> = {
  cancelar: "o contrato passa a 'cancelado' e some da lista de em andamento; ele continua no recorte 'Encerrados'",
  avisar: 'o contrato continua vigente e em andamento; a ficha e a lista passam a mostrar "encerra em DD/MM"',
  alterar: 'o contrato continua vigente e em andamento; a ficha e a lista passam a mostrar "encerra em DD/MM"',
};

/**
 * O formulário dos QUATRO caminhos que terminam chamando `encerrar_contrato`
 * ou `programar_encerramento` (Encerrar, Cancelar contrato, Avisar
 * encerramento, Alterar aviso) -- um só componente porque os quatro pedem os
 * MESMOS três campos (motivo, data, obrigações) e diferem só em quais
 * motivos oferecer, se a data é editável e o texto de baixo. NÃO é um
 * `ConfirmDialog` -- ele só aceita título/descrição, sem campo nenhum; molde
 * `Dialog` + `AddContratoDialog.tsx`.
 *
 * `dataTravada` cobre DOIS casos: o de "Cancelar" (sempre hoje) e o de
 * "Encerrar" quando o aviso já venceu (data travada no dia do aviso, que é
 * passado -- dívida 167, §9.3).
 */
function DialogoDesfecho({
  modo,
  aberto,
  onClose,
  onConfirmar,
  pendente,
  erro,
  motivoInicial,
  dataInicial,
  obrigacoesIniciais,
  dataMin,
  dataMax,
  dataTravada = false,
  previa,
}: {
  modo: ModoDeDialogoDesfecho;
  aberto: boolean;
  onClose: () => void;
  onConfirmar: (motivo: MotivoDeEncerramento, data: DataISO, obrigacoes: string | null) => void;
  pendente: boolean;
  erro: string | null;
  motivoInicial: MotivoDeEncerramento;
  dataInicial: string;
  obrigacoesIniciais: string;
  dataMin?: string;
  dataMax?: string;
  dataTravada?: boolean;
  /** A prévia do desfecho (B16, §9.2.1) -- FUNÇÃO da data porque o campo é
   * estado LOCAL deste diálogo: uma prop de texto já montado congelaria na
   * abertura e divergiria do toast assim que a pessoa mexesse na data.
   * Só `'encerrar'` e `'cancelar'` passam esta prop -- `programar_encerramento`
   * ('avisar'/'alterar') não toca em cobrança nenhuma. */
  previa?: (data: DataISO) => string;
}) {
  const formId = useId();
  const [motivo, setMotivo] = useState<MotivoDeEncerramento>(motivoInicial);
  const [data, setData] = useState(dataInicial);
  const [obrigacoes, setObrigacoes] = useState(obrigacoesIniciais);

  // Reabre com os presets do CHAMADOR -- "Encerrar" muda os dele conforme o
  // aviso venceu ou não, "Alterar aviso" parte do aviso vigente.
  useEffect(() => {
    if (!aberto) return;
    setMotivo(motivoInicial);
    setData(dataInicial);
    setObrigacoes(obrigacoesIniciais);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);

  const opcoesMotivo = modo === 'cancelar' ? OPCOES_MOTIVO_CANCELAR : OPCOES_MOTIVO_ENCERRAR;
  // Cancelar não oferece as sugestões (§8.4) -- ver docblock de SUGESTOES_OBRIGACOES.
  const mostrarSugestoes = modo !== 'cancelar';
  const consequencia = CONSEQUENCIA_DO_MODO[modo];

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (data === '') return;
    onConfirmar(motivo, data as DataISO, obrigacoes.trim() === '' ? null : obrigacoes.trim());
  }

  const idMotivo = `${formId}-motivo`;
  const idData = `${formId}-data`;
  const idObrigacoes = `${formId}-obrigacoes`;

  return (
    <Dialog
      open={aberto}
      onClose={onClose}
      titulo={TITULO_DO_MODO[modo]}
      footer={
        <div className="flex gap-3">
          <Button variant="secondary" fullWidth onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form={formId} fullWidth disabled={pendente || data === ''}>
            Confirmar
          </Button>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate data-testid="contrato-dialogo-desfecho">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={idMotivo} className="text-xs font-semibold tracking-wide text-text-muted uppercase">
            Motivo
          </label>
          <select
            id={idMotivo}
            className={CLASSE_SELECT_VIDRO}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value as MotivoDeEncerramento)}
          >
            {opcoesMotivo.map((m) => (
              <option key={m} value={m}>
                {rotuloDeMotivo(m)}
              </option>
            ))}
          </select>
        </div>

        {dataTravada ? (
          <Input label="Data" value={formatData(data)} readOnly />
        ) : (
          <Input
            label="Data"
            id={idData}
            type="date"
            value={data}
            min={dataMin}
            max={dataMax}
            hint={modo === 'encerrar' ? 'para registrar um encerramento futuro, use Avisar encerramento' : undefined}
            onChange={(e) => setData(e.target.value)}
          />
        )}

        <div className="flex flex-col gap-1.5">
          <label htmlFor={idObrigacoes} className="text-xs font-semibold tracking-wide text-text-muted uppercase">
            Obrigações sobreviventes
          </label>
          <textarea
            id={idObrigacoes}
            value={obrigacoes}
            rows={3}
            placeholder="Ex.: sigilo por 5 anos após o término."
            onChange={(e) => setObrigacoes(e.target.value)}
            className="min-h-20 w-full resize-y rounded-control border border-border-glass bg-surface px-4 py-2.5 text-sm text-text-primary backdrop-blur-xl transition-[border-color,box-shadow,background-color] duration-[var(--duration-fast)] ease-glass outline-none placeholder:text-text-muted focus:border-accent focus:bg-surface-strong focus:ring-2 focus:ring-accent/40"
          />
          {mostrarSugestoes ? (
            <div className="flex flex-wrap gap-2">
              {SUGESTOES_OBRIGACOES.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setObrigacoes((prev) => (prev.trim() === '' ? s : `${prev}; ${s}`))}
                  className="h-8 rounded-pill border border-border-glass bg-surface px-3 text-xs font-medium text-text-secondary transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover"
                >
                  {s}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {consequencia ? <p className="text-xs text-text-muted">{consequencia}</p> : null}

        {previa ? <p className="text-sm text-text-secondary">{previa(data as DataISO)}</p> : null}

        {erro ? (
          <p role="alert" className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative">
            {erro}
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}

/**
 * Seção 4 -- Desfecho (`6.7`). A seção existe em TODO status; quem decide a
 * cara é `desfechoDoContrato` (T1), NUNCA um `if` aqui (§9.3):
 *
 *   'encerrar' -> `Encerrar` + `Avisar encerramento` (ou o aviso já ativo)
 *   'cancelar' -> `Cancelar contrato`
 *   'apagar'   -> `null` EXPLÍCITO -- o botão mora na seção 1 (T8); repetir
 *                 aqui duplicaria a policy `contratos_delete` que a pura
 *                 existe para evitar (dívida 164)
 *   'registro' -> o registro, `readOnly`, rotulado pelo `status`
 *
 * O registro (`'registro'`) é visível a qualquer membro (`contratos_select`);
 * os botões de ação (`'encerrar'`/`'cancelar'`) só a quem `podeGerir` --
 * conveniência, não segurança: quem decide de verdade são as RPCs
 * `security definer` desta migration.
 */
function SecaoDesfecho({
  contrato,
  espacoId,
  hoje,
  podeGerir,
  nomeDoMembro,
}: {
  contrato: Contrato;
  espacoId: UUID | null;
  hoje: Date;
  podeGerir: boolean;
  nomeDoMembro: (usuarioId: UUID | null) => string | null;
}) {
  const desfecho = desfechoDoContrato(contrato, hoje);

  // As mesmas cinco RPCs de T5 -- SEM `onMutate`, ver docblock do topo do
  // arquivo e de `useContratos.ts`.
  const encerrar = useEncerrarContrato(espacoId);
  const programar = useProgramarEncerramento(espacoId);
  const desfazer = useDesfazerAviso(espacoId);

  // A prévia do desfecho (B16, §9.2.1) -- o MESMO hook do bloco A (a chave é
  // a mesma `contrato.id`, então este segundo consumidor não custa consulta
  // nova). `SecaoDesfecho` continua dona das cobranças e da regra
  // (`cobrancasAtingidasPor`); o diálogo continua dono da data -- por isso a
  // prévia desce como FUNÇÃO, nunca como texto já montado.
  const cobrancas = useCobrancasDoContrato(contrato.id).data ?? [];
  const previaDesfecho =
    (jaVigorou: boolean) =>
    (data: DataISO): string =>
      `${cobrancasAtingidasPor(cobrancas, 'encerrar', { jaVigorou, data }).length} cobranças serão canceladas`;

  const [dialogo, setDialogo] = useState<ModoDeDialogoDesfecho | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  if (desfecho === 'apagar') return null; // Ver docblock -- o "Apagar" mora na seção 1.

  const hojeIso = isoUtc(hoje) as DataISO;
  const amanhaIso = isoAmanhaUtc(hoje) as DataISO;

  function fechar() {
    setDialogo(null);
    setErro(null);
  }

  // Serve TANTO "Encerrar" quanto "Cancelar contrato" -- a MESMA RPC
  // (`encerrarContrato`), com o `desfecho` que o CHAMADOR já sabia (a mesma
  // pura que decidiu o botão), passado só para o toast escolher o texto.
  function confirmarEncerrarOuCancelar(motivo: MotivoDeEncerramento, data: DataISO, obrigacoes: string | null) {
    setErro(null);
    encerrar.mutate(
      { contratoId: contrato.id, motivo, data, obrigacoes, desfecho: desfecho === 'cancelar' ? 'cancelar' : 'encerrar' },
      { onSuccess: fechar, onError: (err) => setErro(traduzirErroDeContrato(err)) },
    );
  }

  // Serve TANTO "Avisar encerramento" quanto "Alterar aviso" -- avisar duas
  // vezes REPROGRAMA (dívida 168, §8.3): não há RPC nem estado próprio para
  // "alterar".
  function confirmarAvisoOuAlteracao(motivo: MotivoDeEncerramento, data: DataISO, obrigacoes: string | null) {
    setErro(null);
    programar.mutate(
      { contratoId: contrato.id, motivo, data, obrigacoes },
      { onSuccess: fechar, onError: (err) => setErro(traduzirErroDeContrato(err)) },
    );
  }

  // O ÚNICO caminho da tela que chama `desfazerAvisoDeEncerramento` -- que já
  // manda os quatro parâmetros nomeados com os três nulos (T3); este handler
  // só encaminha o `contratoId`.
  function confirmarDesfazerAviso() {
    setErro(null);
    desfazer.mutate(contrato.id, { onError: (err) => setErro(traduzirErroDeContrato(err)) });
  }

  if (desfecho === 'registro') {
    // O rótulo segue o STATUS, não uma palavra fixa -- escrever "Encerrado" na
    // ficha de um cancelado desfaria na tela a distinção que a guarda inteira
    // de §8.2 pagou para gravar no banco.
    const rotulo = contrato.status === 'cancelado' ? 'Cancelado' : 'Encerrado';
    return (
      <section data-testid="contrato-secao-desfecho" className="flex flex-col gap-2 border-t border-border-glass p-5 sm:p-6">
        <span className="text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">Desfecho</span>
        <p className="text-sm text-text-secondary" data-testid="contrato-registro-desfecho">
          <span className="font-medium text-text-primary">
            {rotulo} em {contrato.encerrado_em !== null ? formatDiaMesSoData(contrato.encerrado_em) : '—'}
          </span>
          {contrato.motivo_encerramento !== null ? `, por ${rotuloDeMotivo(contrato.motivo_encerramento).toLowerCase()}` : ''}
          {contrato.encerrado_por !== null ? ` — por ${nomeDoMembro(contrato.encerrado_por) ?? '—'}` : ''}
        </p>
        {contrato.obrigacoes_sobreviventes !== null && contrato.obrigacoes_sobreviventes.trim() !== '' ? (
          <p className="text-sm text-text-secondary">
            Obrigações sobreviventes: {contrato.obrigacoes_sobreviventes}
          </p>
        ) : null}
      </section>
    );
  }

  if (!podeGerir) return null;

  if (desfecho === 'cancelar') {
    return (
      <section data-testid="contrato-secao-desfecho" className="flex flex-col gap-3 border-t border-border-glass p-5 sm:p-6">
        <span className="text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">Desfecho</span>

        <div>
          <Button type="button" size="sm" onClick={() => setDialogo('cancelar')}>
            Cancelar contrato
          </Button>
        </div>

        <DialogoDesfecho
          modo="cancelar"
          aberto={dialogo === 'cancelar'}
          onClose={fechar}
          onConfirmar={confirmarEncerrarOuCancelar}
          pendente={encerrar.isPending}
          erro={erro}
          motivoInicial="rescisao"
          dataInicial={hojeIso}
          obrigacoesIniciais=""
          dataTravada
          // 'cancelar' trava a data em hoje e `jaVigorou` é sempre falso --
          // a prévia diz TODAS (§4.1), dita ANTES do clique.
          previa={previaDesfecho(false)}
        />
      </section>
    );
  }

  // desfecho === 'encerrar' -- 'vigente' com `vigente_desde <= hoje`.
  const situacaoDerivada = situacaoDoContrato(contrato, hoje);
  const temAviso = situacaoDerivada === 'encerramento_avisado' || situacaoDerivada === 'encerramento_vencido';
  const avisoVencido = situacaoDerivada === 'encerramento_vencido';

  return (
    <section data-testid="contrato-secao-desfecho" className="flex flex-col gap-3 border-t border-border-glass p-5 sm:p-6">
      <span className="text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">Desfecho</span>

      {temAviso ? (
        <p className="text-sm text-text-secondary" data-testid="contrato-aviso-info">
          {avisoVencido
            ? 'encerramento vencido — efetive'
            : `encerra em ${formatDiaMesSoData(contrato.aviso_encerramento_em as string)}`}
          {contrato.aviso_encerramento_motivo !== null
            ? `, por ${rotuloDeMotivo(contrato.aviso_encerramento_motivo).toLowerCase()}`
            : ''}
          {contrato.aviso_encerramento_por !== null
            ? ` — avisado por ${nomeDoMembro(contrato.aviso_encerramento_por) ?? '—'}`
            : ''}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-3">
        <Button type="button" size="sm" onClick={() => setDialogo('encerrar')}>
          Encerrar
        </Button>

        {temAviso ? (
          <>
            <Button type="button" variant="secondary" size="sm" onClick={() => setDialogo('alterar')}>
              Alterar aviso
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={desfazer.isPending}
              onClick={confirmarDesfazerAviso}
            >
              Desfazer aviso
            </Button>
          </>
        ) : (
          <Button type="button" variant="secondary" size="sm" onClick={() => setDialogo('avisar')}>
            Avisar encerramento
          </Button>
        )}
      </div>

      {erro && dialogo === null ? (
        <p role="alert" className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative">
          {erro}
        </p>
      ) : null}

      <DialogoDesfecho
        modo="encerrar"
        aberto={dialogo === 'encerrar'}
        onClose={fechar}
        onConfirmar={confirmarEncerrarOuCancelar}
        pendente={encerrar.isPending}
        erro={erro}
        // Aviso vencido: pré-preenchido com o motivo/obrigações do aviso e a
        // data TRAVADA no dia do aviso (passado, aceito pela guarda 7) -- "o
        // sistema não age, mas entrega o formulário pronto" (dívida 167).
        motivoInicial={avisoVencido ? (contrato.aviso_encerramento_motivo ?? 'vencimento') : 'vencimento'}
        dataInicial={avisoVencido ? (contrato.aviso_encerramento_em as string) : hojeIso}
        obrigacoesIniciais={avisoVencido ? (contrato.aviso_encerramento_obrigacoes ?? '') : ''}
        dataMax={hojeIso}
        dataTravada={avisoVencido}
        // Este contrato já vigorou (é o par que decidiu 'encerrar' em vez de
        // 'cancelar' em `desfechoDoContrato`) -- a prévia recalcula a cada
        // tecla no campo de data (§8.1: `vencimento > p_data`).
        previa={previaDesfecho(true)}
      />

      <DialogoDesfecho
        modo={dialogo === 'alterar' ? 'alterar' : 'avisar'}
        aberto={dialogo === 'avisar' || dialogo === 'alterar'}
        onClose={fechar}
        onConfirmar={confirmarAvisoOuAlteracao}
        pendente={programar.isPending}
        erro={erro}
        motivoInicial={dialogo === 'alterar' ? (contrato.aviso_encerramento_motivo ?? 'rescisao') : 'rescisao'}
        dataInicial={dialogo === 'alterar' ? ((contrato.aviso_encerramento_em as string) ?? amanhaIso) : amanhaIso}
        obrigacoesIniciais={dialogo === 'alterar' ? (contrato.aviso_encerramento_obrigacoes ?? '') : ''}
        dataMin={amanhaIso}
      />
    </section>
  );
}

/** `jan/fev/.../dez` -- a competência é rótulo de MÊS (`"set/2026"`), por
 * split de string, NUNCA `new Date(iso)` -- mesmo motivo de `formatDiaMesSoData`. */
const MESES_ABREV = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** Competência (`"set/2026"`) a partir de `YYYY-MM-DD`, por split de string. */
function formatCompetencia(iso: string): string {
  const [ano, mes] = iso.split('-');
  return `${MESES_ABREV[Number(mes) - 1]}/${ano}`;
}

/** `DD/MM/AAAA`, por split de string -- a tabela do plano leva ano no vencimento. */
function formatDataCompleta(iso: string): string {
  const [ano, mes, dia] = iso.split('-');
  return `${dia}/${mes}/${ano}`;
}

/** `YYYY-MM` a partir de `YYYY-MM-DD`, por split -- o valor do `<input type="month">`. */
function mesDaData(iso: string): string {
  const [ano, mes] = iso.split('-');
  return `${ano}-${mes}`;
}

/** O mês seguinte a `"YYYY-MM"`, sem `Date` -- aritmética inteira de ano/mês. */
function mesSeguinte(mes: string): string {
  const [ano, m] = mes.split('-').map(Number);
  const proximoMes = m === 12 ? 1 : m + 1;
  const proximoAno = m === 12 ? ano + 1 : ano;
  return `${proximoAno}-${String(proximoMes).padStart(2, '0')}`;
}

/** `"YYYY-MM-DD"` a partir de `"YYYY-MM"` + o dia de vencimento, sem `Date`. */
function competenciaComDia(mes: string, dia: number): string {
  return `${mes}-${String(dia).padStart(2, '0')}`;
}

/**
 * A soma do resumo do pedido de origem (dívida 173, §9.2) -- EM CENTAVOS
 * INTEIROS (`Math.round(v * 100)`), a mesma aritmética de
 * `totalPrevistoDoContrato` (`lib/contratos.ts`), feita AQUI porque a soma é
 * da TELA, não de uma pura nova (Global Constraints: nenhuma pura nova para
 * este aviso).
 */
function somaCentavos(parcelas: readonly { valor: number }[]): number {
  const centavos = parcelas.reduce((soma, p) => soma + Math.round(p.valor * 100), 0);
  return centavos / 100;
}

/**
 * Uma linha da tabela do plano de cobrança -- competência, vencimento, valor
 * (`font-dado` + `num`, à direita) e o selo tipográfico de `cancelada`/
 * `faturada` (dívida 53: sem cor, sem `<Badge>`).
 */
function LinhaDeCobranca({ cobranca }: { cobranca: Cobranca }) {
  const selo = cobranca.cancelada_em !== null ? 'cancelada' : cobranca.faturada_em !== null ? 'faturada' : null;
  return (
    <tr className="border-b border-border-glass/60 last:border-0">
      <td className="px-4 py-2 text-left text-text-secondary">{formatCompetencia(cobranca.competencia)}</td>
      <td className="px-4 py-2 text-left text-text-secondary">{formatDataCompleta(cobranca.vencimento)}</td>
      <td className="num font-dado px-4 py-2 text-right text-text-primary">
        {formatBRL(cobranca.valor)}
        {selo ? <span className="ml-2 text-xs font-sans text-text-muted">{selo}</span> : null}
      </td>
    </tr>
  );
}

/**
 * A tabela do plano, em leitura -- casco `GlassCard padding="none"
 * className="overflow-x-auto"` (Direção de design). As canceladas SEMPRE
 * aparecem (B6: cancelar, nunca apagar); passando de três, entram por um
 * `<details>` fechado (`"N canceladas"`) -- é a ÚNICA ousadia desta tabela,
 * o resto é quieto de propósito.
 */
function TabelaDePlano({ cobrancas }: { cobrancas: readonly Cobranca[] }) {
  const vigentes = cobrancas.filter((c) => c.cancelada_em === null);
  const canceladas = cobrancas.filter((c) => c.cancelada_em !== null);
  const recolherCanceladas = canceladas.length > 3;

  return (
    <GlassCard padding="none" className="overflow-x-auto">
      <table className="w-full min-w-[420px] border-collapse text-sm">
        <caption className="sr-only">
          Plano de cobrança: competência, vencimento e valor de cada parcela.
        </caption>
        <thead>
          <tr className="border-b border-border-glass text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">
            <th scope="col" className="px-4 py-2 text-left">
              Competência
            </th>
            <th scope="col" className="px-4 py-2 text-left">
              Vencimento
            </th>
            <th scope="col" className="px-4 py-2 text-right">
              Valor
            </th>
          </tr>
        </thead>
        <tbody>
          {vigentes.map((c) => (
            <LinhaDeCobranca key={c.id} cobranca={c} />
          ))}
          {!recolherCanceladas
            ? canceladas.map((c) => <LinhaDeCobranca key={c.id} cobranca={c} />)
            : null}
        </tbody>
      </table>
      {recolherCanceladas ? (
        <details className="border-t border-border-glass motion-reduce:transition-none">
          <summary className="cursor-pointer select-none px-4 py-2 text-xs font-medium text-text-muted">
            {canceladas.length} canceladas
          </summary>
          <table className="w-full min-w-[420px] border-collapse text-sm">
            <caption className="sr-only">Cobranças canceladas deste plano.</caption>
            <tbody>
              {canceladas.map((c) => (
                <LinhaDeCobranca key={c.id} cobranca={c} />
              ))}
            </tbody>
          </table>
        </details>
      ) : null}
    </GlassCard>
  );
}

/**
 * O diálogo de "Gerar plano de cobrança" / "Gerar plano de novo" (`6.6`,
 * §9.2). As TRÊS caixas de aviso, todas condicionais e independentes: a
 * prévia da regeração (B16, dívida 186, só no modo `'regerar'`), o da dupla
 * contagem (dívida 173, só quando o contrato vem de um pedido com parcelas) e
 * o da primeira competência (dívida 175, quando ela vence antes do início).
 *
 * ⚠️ Enquanto `usePedidoDeOrigem` ainda carrega e o contrato veio de pedido,
 * o botão de confirmar espera -- nunca confirma mostrando "0 parcelas" num
 * contrato que veio de pedido.
 */
function DialogoGerarPlano({
  modo,
  aberto,
  onClose,
  contrato,
  cobrancas,
  espacoId,
  hoje,
}: {
  modo: 'gerar' | 'regerar' | null;
  aberto: boolean;
  onClose: () => void;
  contrato: Contrato;
  cobrancas: readonly Cobranca[];
  espacoId: UUID | null;
  hoje: Date;
}) {
  const formId = useId();
  const gerarPlano = useGerarPlanoDeCobranca(espacoId);
  const resumoPedido = usePedidoDeOrigem(contrato.pedido_id);
  const [competencia, setCompetencia] = useState(mesDaData(contrato.data_inicio));
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!aberto) return;
    setErro(null);
    setCompetencia(
      modo === 'regerar' && cobrancas.length > 0
        ? mesDaData(cobrancas[0].competencia)
        : mesDaData(contrato.data_inicio),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, modo]);

  if (modo === null) return null;

  const competenciaIso = `${competencia}-01` as DataISO;
  const antesDoInicio = venceAntesDoInicio(competenciaIso, contrato.dia_vencimento, contrato.data_inicio);

  const hojeIso = isoUtc(hoje) as DataISO;
  // A prévia da regeração (B16) só existe no modo 'regerar' -- ela promete o
  // que o banco faz (§9.2), e o banco só regera, nunca "gera de novo" sobre
  // um contrato sem plano.
  const atingidas =
    modo === 'regerar'
      ? cobrancasAtingidasPor(cobrancas, 'regerar', { jaVigorou: true, data: hojeIso })
      : [];
  const vencidas = atingidas.filter((c) => c.vencimento < hojeIso).length;

  const carregandoResumo = contrato.pedido_id !== null && resumoPedido.isLoading;
  const resumo = resumoPedido.data;
  const mostrarAvisoDuplaContagem = contrato.pedido_id !== null && (resumo?.parcelas.length ?? 0) > 0;

  function confirmar() {
    setErro(null);
    gerarPlano.mutate(
      { contratoId: contrato.id, primeiraCompetencia: competenciaIso },
      { onSuccess: onClose, onError: (err) => setErro(traduzirErroDeContrato(err)) },
    );
  }

  return (
    <Dialog
      open={aberto}
      onClose={onClose}
      titulo={modo === 'regerar' ? 'Gerar plano de novo' : 'Gerar plano de cobrança'}
      footer={
        <div className="flex gap-3">
          <Button variant="secondary" fullWidth onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form={formId} fullWidth disabled={gerarPlano.isPending || carregandoResumo}>
            Confirmar
          </Button>
        </div>
      }
    >
      <form
        id={formId}
        onSubmit={(e) => {
          e.preventDefault();
          confirmar();
        }}
        className="flex flex-col gap-4"
        noValidate
      >
        <Input
          label="Primeira competência"
          type="month"
          value={competencia}
          onChange={(e) => setCompetencia(e.target.value)}
        />

        {modo === 'regerar' ? (
          <p className="text-sm text-text-secondary">
            {atingidas.length} cobranças serão canceladas e substituídas, incluindo{' '}
            <span className="font-semibold text-text-primary">{vencidas}</span> já vencidas
          </p>
        ) : null}

        {mostrarAvisoDuplaContagem && resumo ? (
          <p className="text-sm text-text-secondary">
            este contrato veio do pedido #{resumo.numero}, cujas {resumo.parcelas.length} parcelas (
            {formatBRL(somaCentavos(resumo.parcelas))}) já viraram contas a receber. O plano de cobrança é um
            segundo compromisso — confirme que não é o mesmo dinheiro.
          </p>
        ) : null}

        {antesDoInicio ? (
          <div className="flex flex-col gap-2 rounded-glass-sm border border-border-glass bg-surface-sunken p-3.5 text-sm text-text-secondary">
            <p>
              a primeira cobrança vence em{' '}
              {formatDiaMesSoData(competenciaComDia(competencia, contrato.dia_vencimento))}, antes do início do
              contrato em {formatDiaMesSoData(contrato.data_inicio)}
            </p>
            <div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setCompetencia((atual) => mesSeguinte(atual))}
              >
                usar o mês seguinte
              </Button>
            </div>
          </div>
        ) : null}

        {erro ? (
          <p role="alert" className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative">
            {erro}
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}

/**
 * Seção 5 da ficha (fase 2, §9.2) -- bloco A: o plano de cobrança (`6.6`). O
 * bloco B (aditivos, `6.5`) é acrescentado pela T7 dentro do MESMO
 * `data-testid="contrato-secao-plano"`. As quatro seções anteriores não são
 * renumeradas nem reordenadas.
 *
 * 🔴 A ORDEM É A DOS VETOS (§9.2): alçada, depois periodicidade, depois
 * estado -- e só então as duas linhas de botão, cada uma com o ESTADO
 * repetido no próprio predicado (`podeGerarPlano`), nunca por confiar na
 * posição de um `if`/`else` vizinho -- foi exatamente essa confiança que fez
 * uma revisão anterior da spec mostrar "Gerar plano de novo" a um contrato
 * encerrado com plano, e o clique levava `42501`.
 *
 * ⚠️ `podeGerir === false` esconde só o BOTÃO -- o plano continua visível em
 * leitura para todo membro do espaço (policy de `select`, dívida 157).
 */
function SecaoPlanoDeCobranca({
  contrato,
  espacoId,
  podeGerir,
  hoje,
}: {
  contrato: Contrato;
  espacoId: UUID | null;
  podeGerir: boolean;
  hoje: Date;
}) {
  const cobrancasQuery = useCobrancasDoContrato(contrato.id);
  const cobrancas = cobrancasQuery.data ?? [];
  const temCobrancas = cobrancas.length > 0;

  const [dialogo, setDialogo] = useState<'gerar' | 'regerar' | null>(null);

  // Os DOIS vetos que vencem qualquer estado, e as duas linhas de botão
  // abaixo REPETEM esta mesma condição -- ver docblock.
  const podeGerarPlano =
    podeGerir &&
    contrato.periodicidade !== 'unica' &&
    (contrato.status === 'aprovado' || contrato.status === 'vigente');
  const mostrarBotaoGerar = podeGerarPlano && !temCobrancas;
  const mostrarBotaoRegerar = podeGerarPlano && temCobrancas;

  return (
    <section data-testid="contrato-secao-plano" className="flex flex-col gap-3 border-t border-border-glass p-5 sm:p-6">
      <span className="text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">
        Plano de cobrança
      </span>

      {contrato.periodicidade === 'unica' ? (
        <>
          {/* Se houver cobranças (periodicidade trocada depois de gerado o plano),
              a tabela aparece em leitura ACIMA da linha -- B6, cancelar nunca apagar. */}
          {temCobrancas ? <TabelaDePlano cobrancas={cobrancas} /> : null}
          <p className="text-sm text-text-secondary">
            cobrança única de {formatBRL(contrato.valor_periodo)} — contrato sem plano recorrente
          </p>
        </>
      ) : temCobrancas ? (
        <>
          <TabelaDePlano cobrancas={cobrancas} />
          <p className="num font-dado text-sm text-text-primary">
            total previsto: {formatBRL(totalPrevistoDoContrato(cobrancas))} em {cobrancas.filter((c) => c.cancelada_em === null).length} cobranças
          </p>
        </>
      ) : (
        <p className="text-sm text-text-muted">nenhuma cobrança prevista</p>
      )}

      {mostrarBotaoGerar ? (
        <div>
          <Button type="button" size="sm" onClick={() => setDialogo('gerar')}>
            Gerar plano de cobrança
          </Button>
        </div>
      ) : null}
      {mostrarBotaoRegerar ? (
        <div>
          <Button type="button" variant="secondary" size="sm" onClick={() => setDialogo('regerar')}>
            Gerar plano de novo
          </Button>
        </div>
      ) : null}

      <DialogoGerarPlano
        modo={dialogo}
        aberto={dialogo !== null}
        onClose={() => setDialogo(null)}
        contrato={contrato}
        cobrancas={cobrancas}
        espacoId={espacoId}
        hoje={hoje}
      />

      <BlocoAditivos
        contrato={contrato}
        espacoId={espacoId}
        podeGerir={podeGerir}
        hoje={hoje}
        cobrancas={cobrancas}
        podeIrParaPlano={mostrarBotaoRegerar}
        aoAbrirRegerarPlano={() => setDialogo('regerar')}
      />
    </section>
  );
}

const OPCOES_DE_TIPO_ADITIVO: TipoDeAditivo[] = ['reajuste', 'valor', 'prazo', 'escopo'];

/** `MM/AAAA` a partir de `YYYY-MM-DD`, por split -- o "a partir de" do aviso de
 * B13 (Global Constraints, "Textos fixos"). NUNCA `new Date(iso)`, mesmo
 * motivo de `formatDiaMesSoData`/`formatCompetencia`. */
function formatMesAnoNumerico(iso: string): string {
  const [ano, mes] = iso.split('-');
  return `${mes}/${ano}`;
}

/**
 * O escopo vigente (B11, dívida 178, §6.3) -- `Objeto` é `contratos.objeto`
 * ORIGINAL (nenhum aditivo o altera) mais os aditivos de tipo `'escopo'`, em
 * ordem de `vigencia`, cada um com sua data. É o único lugar do sistema onde o
 * escopo de hoje existe inteiro.
 */
function EscopoVigente({ contrato, aditivos }: { contrato: Contrato; aditivos: readonly Aditivo[] }) {
  const aditivosDeEscopo = aditivos
    .filter((a) => a.tipo === 'escopo')
    .slice()
    .sort((a, b) => (a.vigencia < b.vigencia ? -1 : a.vigencia > b.vigencia ? 1 : 0));

  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-semibold tracking-wide text-text-muted uppercase">Objeto</span>
      <p className="text-sm text-text-secondary">{contrato.objeto ?? '—'}</p>
      {aditivosDeEscopo.map((a) => (
        <p key={`${contrato.id}-${a.numero}`} className="text-sm text-text-secondary">
          a partir de {formatDataCompleta(a.vigencia)}: {a.observacao}
        </p>
      ))}
    </div>
  );
}

/**
 * Uma linha do bloco B -- tipo, vigência e, quando o valor mudou, o par de
 * snapshot (`"de X para Y"`, Global Constraints). Número em `font-dado` + `num`,
 * à direita como o resto da ficha. Chave de lista montada pelo CHAMADOR
 * (`${contrato_id}-${numero}`) -- não há `id` (§5.1).
 */
function LinhaDeAditivo({ aditivo }: { aditivo: Aditivo }) {
  const valorMudou = aditivo.valor_novo !== aditivo.valor_anterior;
  return (
    <li className="flex flex-col gap-0.5 rounded-control border border-border-glass bg-surface px-3 py-2 text-sm">
      <span className="text-text-secondary">
        <span className="font-medium text-text-primary">#{aditivo.numero}</span>
        {' · '}
        {rotuloDeTipoDeAditivo(aditivo.tipo).toLowerCase()}
        {aditivo.tipo === 'reajuste' && aditivo.percentual !== null
          ? ` de ${aditivo.percentual.toFixed(2).replace('.', ',')}%`
          : ''}
        {valorMudou ? (
          <>
            {' · de '}
            <span className="num font-dado">{formatBRL(aditivo.valor_anterior)}</span>
            {' para '}
            <span className="num font-dado">{formatBRL(aditivo.valor_novo)}</span>
          </>
        ) : null}
        {` · a partir de ${formatDataCompleta(aditivo.vigencia)}`}
        {aditivo.indice !== null && aditivo.indice.trim() !== '' ? ` · ${aditivo.indice}` : ''}
      </span>
      {aditivo.observacao !== null && aditivo.observacao.trim() !== '' && aditivo.tipo !== 'escopo' ? (
        <span className="text-text-muted">{aditivo.observacao}</span>
      ) : null}
    </li>
  );
}

/**
 * O diálogo de "Registrar aditivo" (`6.5`, §9.2) -- os quatro tipos, com só o
 * campo do tipo escolhido visível (percentual, valor, data ou observação).
 * 🔴 Nenhuma prévia do valor novo (B14): a conta mora no servidor. SEM update
 * otimista, mesma regra das outras RPCs desta ficha.
 */
function DialogoRegistrarAditivo({
  aberto,
  onClose,
  contrato,
  espacoId,
  hoje,
}: {
  aberto: boolean;
  onClose: () => void;
  contrato: Contrato;
  espacoId: UUID | null;
  hoje: Date;
}) {
  const formId = useId();
  const registrar = useRegistrarAditivo(espacoId);
  const [tipo, setTipo] = useState<TipoDeAditivo>('reajuste');
  const [vigencia, setVigencia] = useState('');
  const [percentual, setPercentual] = useState('');
  const [valorNovo, setValorNovo] = useState('');
  const [indice, setIndice] = useState('');
  const [dataFimNova, setDataFimNova] = useState('');
  const [observacao, setObservacao] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!aberto) return;
    setTipo('reajuste');
    setVigencia(isoUtc(hoje));
    setPercentual('');
    setValorNovo('');
    setIndice('');
    setDataFimNova('');
    setObservacao('');
    setErro(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);

  const campoDoTipoVazio =
    (tipo === 'reajuste' && percentual.trim() === '') ||
    (tipo === 'valor' && valorNovo.trim() === '') ||
    (tipo === 'prazo' && dataFimNova === '') ||
    (tipo === 'escopo' && observacao.trim() === '');
  const desabilitado = registrar.isPending || vigencia === '' || campoDoTipoVazio;

  function confirmar(e: FormEvent) {
    e.preventDefault();
    if (desabilitado) return;
    setErro(null);
    const entrada: EntradaDeAditivo = {
      tipo,
      vigencia: vigencia as EntradaDeAditivo['vigencia'],
      percentual: tipo === 'reajuste' ? numeroOuNulo(percentual) : null,
      valor_novo:
        tipo === 'valor' && Number.isFinite(parseValorBRL(valorNovo)) ? parseValorBRL(valorNovo) : null,
      data_fim_nova: tipo === 'prazo' ? (dataFimNova as EntradaDeAditivo['data_fim_nova']) : null,
      indice: tipo === 'reajuste' && indice.trim() !== '' ? indice.trim() : null,
      observacao: tipo === 'escopo' ? observacao.trim() : null,
    };
    registrar.mutate(
      { contratoId: contrato.id, entrada },
      { onSuccess: onClose, onError: (err) => setErro(traduzirErroDeContrato(err)) },
    );
  }

  const idTipo = `${formId}-tipo`;
  const idVigencia = `${formId}-vigencia`;
  const idPercentual = `${formId}-percentual`;
  const idIndice = `${formId}-indice`;
  const idDataFimNova = `${formId}-data-fim-nova`;
  const idObservacao = `${formId}-observacao`;

  return (
    <Dialog
      open={aberto}
      onClose={onClose}
      titulo="Registrar aditivo"
      footer={
        <div className="flex gap-3">
          <Button variant="secondary" fullWidth onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form={formId} fullWidth disabled={desabilitado}>
            Confirmar
          </Button>
        </div>
      }
    >
      <form id={formId} onSubmit={confirmar} className="flex flex-col gap-4" noValidate>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={idTipo} className="text-xs font-semibold tracking-wide text-text-muted uppercase">
            Tipo
          </label>
          <select
            id={idTipo}
            className={CLASSE_SELECT_VIDRO}
            value={tipo}
            onChange={(e) => setTipo(e.target.value as TipoDeAditivo)}
          >
            {OPCOES_DE_TIPO_ADITIVO.map((t) => (
              <option key={t} value={t}>
                {rotuloDeTipoDeAditivo(t)}
              </option>
            ))}
          </select>
        </div>

        <Input
          label="Vigência"
          id={idVigencia}
          type="date"
          value={vigencia}
          onChange={(e) => setVigencia(e.target.value)}
        />

        {tipo === 'reajuste' ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Percentual (%)"
              id={idPercentual}
              type="number"
              inputMode="decimal"
              min={-100}
              max={1000}
              step="0.01"
              value={percentual}
              onChange={(e) => setPercentual(e.target.value)}
            />
            <Input
              label="Índice"
              id={idIndice}
              value={indice}
              placeholder="IPCA, IGP-M…"
              onChange={(e) => setIndice(e.target.value)}
            />
          </div>
        ) : null}

        {tipo === 'valor' ? (
          <InputMoeda label="Novo valor do período" value={valorNovo} leadingSlot="R$" onChange={setValorNovo} />
        ) : null}

        {tipo === 'prazo' ? (
          <Input
            label="Nova data de fim"
            id={idDataFimNova}
            type="date"
            value={dataFimNova}
            onChange={(e) => setDataFimNova(e.target.value)}
          />
        ) : null}

        {tipo === 'escopo' ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={idObservacao} className="text-xs font-semibold tracking-wide text-text-muted uppercase">
              Descrição do novo escopo
            </label>
            <textarea
              id={idObservacao}
              value={observacao}
              rows={3}
              onChange={(e) => setObservacao(e.target.value)}
              className="min-h-20 w-full resize-y rounded-control border border-border-glass bg-surface px-4 py-2.5 text-sm text-text-primary backdrop-blur-xl transition-[border-color,box-shadow,background-color] duration-[var(--duration-fast)] ease-glass outline-none placeholder:text-text-muted focus:border-accent focus:bg-surface-strong focus:ring-2 focus:ring-accent/40"
            />
          </div>
        ) : null}

        {erro ? (
          <p role="alert" className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative">
            {erro}
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}

/**
 * Bloco B da seção 5 (`6.5`, §9.2) -- os aditivos, o escopo vigente e os TRÊS
 * estados do botão de aditivo. Acrescentado à seção que a T6 criou -- MESMO
 * `data-testid="contrato-secao-plano"`, sem `<section>` própria (é um `<div>`
 * dentro dela).
 *
 * 🔴 Os TRÊS estados, e a frase da vigência futura é parte da regra, não
 * enfeite (§9.2):
 *   `podeGerir && podeAditarContrato(contrato, hoje)` -> o botão;
 *   `podeGerir` e contrato `'vigente'` que ainda não começou -> a frase, SEM
 *     botão nenhum;
 *   sem `podeGerir` -> nem botão, nem frase -- o bloco B é lista e nada mais.
 * A frase mora DENTRO do gate de `podeGerir`: `podeAditarContrato`
 * (`lib/contratos.ts`) responde "este contrato aceita aditivo hoje?", não
 * "esta pessoa pode aditar?" -- a segunda é `podeGerirContrato`, e é esta tela
 * que compõe as duas.
 */
function BlocoAditivos({
  contrato,
  espacoId,
  podeGerir,
  hoje,
  cobrancas,
  podeIrParaPlano,
  aoAbrirRegerarPlano,
}: {
  contrato: Contrato;
  espacoId: UUID | null;
  podeGerir: boolean;
  hoje: Date;
  cobrancas: readonly Cobranca[];
  podeIrParaPlano: boolean;
  aoAbrirRegerarPlano: () => void;
}) {
  const aditivosQuery = useAditivosDoContrato(contrato.id);
  const aditivos = aditivosQuery.data ?? [];
  const [aberto, setAberto] = useState(false);

  const podeAditar = podeGerir && podeAditarContrato(contrato, hoje);
  // O mesmo par que `desfechoDoContrato` usa para distinguir "encerrar" de
  // "cancelar" ('vigente' com `vigente_desde` no futuro) -- aqui via
  // `situacaoDoContrato`, que já devolve `'a_iniciar'` para exatamente este caso.
  const aIniciar = situacaoDoContrato(contrato, hoje) === 'a_iniciar';
  const mostrarFraseVigenciaFutura = podeGerir && !podeAditar && aIniciar;

  const ultimoAditivo = aditivos.length > 0 ? aditivos[aditivos.length - 1] : null;
  const ultimoMudouValor = ultimoAditivo !== null && ultimoAditivo.valor_novo !== ultimoAditivo.valor_anterior;
  const hojeIso = isoUtc(hoje);
  // O aviso de B13 -- aritmética NA TELA, sobre a lista já carregada, sem
  // chamada nenhuma. Só quando há para onde "gerar de novo" levar
  // (`podeIrParaPlano`): um botão sem ação seria pior que a ausência dele.
  const cobrancasComValorAnterior =
    ultimoMudouValor && podeIrParaPlano
      ? cobrancas.filter(
          (c) =>
            c.cancelada_em === null &&
            c.faturada_em === null &&
            c.vencimento > hojeIso &&
            c.valor !== contrato.valor_periodo,
        )
      : [];
  const mostrarAvisoB13 = podeGerir && cobrancasComValorAnterior.length > 0;
  const primeiraCompetenciaAfetada = mostrarAvisoB13
    ? cobrancasComValorAnterior.reduce(
        (min, c) => (c.competencia < min ? c.competencia : min),
        cobrancasComValorAnterior[0].competencia,
      )
    : null;

  return (
    <>
      <div className="flex flex-col gap-3 border-t border-border-glass pt-4">
        <span className="text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">Aditivos</span>

        <EscopoVigente contrato={contrato} aditivos={aditivos} />

        {aditivos.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {aditivos.map((a) => (
              <LinhaDeAditivo key={`${contrato.id}-${a.numero}`} aditivo={a} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-text-muted">nenhum aditivo registrado</p>
        )}

        {mostrarAvisoB13 && primeiraCompetenciaAfetada !== null ? (
          <div className="flex flex-col gap-2 rounded-glass-sm border border-border-glass bg-surface-sunken p-3.5 text-sm text-text-secondary">
            <p>
              há {cobrancasComValorAnterior.length} cobranças futuras com o valor anterior — gerar plano de novo a
              partir de {formatMesAnoNumerico(primeiraCompetenciaAfetada)}
            </p>
            <div>
              <Button type="button" variant="secondary" size="sm" onClick={aoAbrirRegerarPlano}>
                Gerar plano de novo
              </Button>
            </div>
          </div>
        ) : null}

        {podeAditar ? (
          <div>
            <Button type="button" size="sm" onClick={() => setAberto(true)}>
              Registrar aditivo
            </Button>
          </div>
        ) : mostrarFraseVigenciaFutura && contrato.vigente_desde !== null ? (
          <p className="text-sm text-text-muted">
            o contrato começa em {formatDiaMesSoData(contrato.vigente_desde)}; aditivo só depois de ele estar em
            vigor
          </p>
        ) : null}
      </div>

      <DialogoRegistrarAditivo
        aberto={aberto}
        onClose={() => setAberto(false)}
        contrato={contrato}
        espacoId={espacoId}
        hoje={hoje}
      />
    </>
  );
}
