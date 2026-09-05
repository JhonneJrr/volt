import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import { Button, CLASSE_SELECT_VIDRO, Input, InputMoeda } from '../../../components/ui';
import { Dialog } from '../../gastos/components/Dialog';
import { normalizarDiaDeVencimento, rotuloDePeriodicidade } from '../../../lib/contratos';
import { parseValorBRL } from '../../../lib/format';
import type { EntradaDeContrato, Periodicidade } from '../../../lib/services/contratos';
import type { Cliente } from '../../../lib/services/clientes';
import type { Setor } from '../../../lib/services/hierarquia';
import type { MeuVinculo } from '../../../lib/hooks/useMeuVinculo';

/**
 * O caminho AVULSO da D1 (`6.1`, migration 0057): cliente escolhido, valores
 * digitados, `pedido_id` nunca aparece. Molde literal: `AddPedidoDialog.tsx`
 * -- `Dialog` + `Input` + `InputMoeda` + `useId` no form + o `useEffect` que
 * sincroniza ao abrir + objeto `Erros` inline.
 *
 * ── SEM CAMPO DE PEDIDO, de propósito ────────────────────────────────────────
 * `pedido_id` está fora do `grant insert` da 0057 (§4.9 da spec) -- um campo
 * que devolvesse `42501` seria mentira na tela. Contrato que "deveria"
 * apontar para um pedido nasce pelo botão "Gerar contrato" da aba Pedidos
 * (T11), que passa por `criar_contrato_do_pedido`, não por este diálogo.
 *
 * ── É um `insert` sob RLS, não uma RPC ───────────────────────────────────────
 * A policy `contratos_insert` só aceita `status = 'rascunho'` no `WITH
 * CHECK` -- este formulário não oferece nenhum outro estado, e `status` nem
 * entra no payload (`criarContrato`, `services/contratos.ts`, deixa o
 * default do banco valer).
 *
 * ── Setor -- mesma trava de `AddPedidoDialog.tsx` (D5) ───────────────────────
 * Quem não tem escopo `tudo` só grava o próprio setor
 * (perna (b) do `WITH CHECK` de `contratos_insert`) -- o campo nasce travado
 * nessa hora, pré-preenchido com `vinculo.setorId`, em vez de oferecer uma
 * escolha que o banco recusaria depois.
 *
 * ── `dia_vencimento` passa por `normalizarDiaDeVencimento` (T1) ─────────────
 * O `check` do banco é `between 1 and 28`; digitar 31 devolveria `23514` por
 * uma coisa que a tela sabia evitar (dívida 147). A normalização acontece
 * SÓ no envio -- o campo mostra o que a pessoa digitou até esse instante.
 *
 * ── `data_fim` vazia é `null`, e isso é "indeterminada" ──────────────────────
 * Não é erro -- o `check` `contratos_periodo_coerente` aceita nulo. Mesma
 * doutrina de `AddProjetoDialog.tsx` para as datas.
 *
 * ── Campo numérico vazio vira `null`, nunca `0` (SLA) ────────────────────────
 * `sla_horas` é a única coluna numérica desta tela em que `0` teria
 * significado próprio e inválido -- o `check (sla_horas > 0)` do banco
 * recusaria um zero que `Number('')` produziria em silêncio. `numeroOuNulo`
 * (abaixo) existe só para isto; `valor_periodo` e `aviso_dias` não têm o
 * mesmo problema (o primeiro aceita `0` de verdade, o `check` do segundo é
 * `between 0 and 365` e o campo nunca fica de fora do envio).
 *
 * ── O texto do plano de cobrança -- §2.2 dito na tela, não escondido dela ────
 * "O plano de cobrança ainda não existe nesta versão" é literal, sob o campo
 * de periodicidade -- `valor_periodo` é o valor de CADA cobrança, não o
 * total do contrato, e esta fase não soma nada disso.
 */

type Erros = { cliente?: string; titulo?: string };

const OPCOES_DE_PERIODICIDADE: Periodicidade[] = ['unica', 'mensal', 'trimestral', 'semestral', 'anual'];

/** Campo numérico opcional: vazio vira `null`, nunca `0` -- ver docblock. */
function numeroOuNulo(texto: string): number | null {
  const t = texto.trim();
  if (t === '') return null;
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export function AddContratoDialog({
  open,
  onClose,
  onSalvar,
  clientes,
  setores,
  vinculo,
  erro = null,
}: {
  open: boolean;
  onClose: () => void;
  onSalvar: (entrada: EntradaDeContrato) => void;
  clientes: readonly Cliente[];
  setores: readonly Setor[];
  vinculo: MeuVinculo | null;
  erro?: string | null;
}) {
  const formId = useId();

  const [clienteId, setClienteId] = useState('');
  const [titulo, setTitulo] = useState('');
  const [objeto, setObjeto] = useState('');
  const [setorId, setSetorId] = useState('');
  const [valorPeriodo, setValorPeriodo] = useState('');
  const [periodicidade, setPeriodicidade] = useState<Periodicidade>('unica');
  const [diaVencimento, setDiaVencimento] = useState('10');
  const [dataInicio, setDataInicio] = useState('');
  const [dataFim, setDataFim] = useState('');
  const [renovacaoAutomatica, setRenovacaoAutomatica] = useState(false);
  const [avisoDias, setAvisoDias] = useState('90');
  const [slaHoras, setSlaHoras] = useState('');
  const [indiceReajuste, setIndiceReajuste] = useState('');
  const [erros, setErros] = useState<Erros>({});

  // D5: quem não tem escopo `tudo` só grava o próprio setor -- mesma forma
  // de `AddPedidoDialog.tsx`. O campo nasce travado, não oferecendo o que a
  // policy `contratos_insert` recusaria depois.
  const setorTravado = vinculo !== null && vinculo.escopo !== 'tudo';

  useEffect(() => {
    if (!open) return;
    setClienteId('');
    setTitulo('');
    setObjeto('');
    setSetorId(vinculo?.setorId ?? '');
    setValorPeriodo('');
    setPeriodicidade('unica');
    setDiaVencimento('10');
    setDataInicio('');
    setDataFim('');
    setRenovacaoAutomatica(false);
    setAvisoDias('90');
    setSlaHoras('');
    setIndiceReajuste('');
    setErros({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function handleSubmit(evento: FormEvent) {
    evento.preventDefault();
    const novos: Erros = {};

    if (clienteId === '') novos.cliente = 'Escolha o cliente.';
    if (titulo.trim() === '') novos.titulo = 'Dê um título ao contrato.';

    if (Object.keys(novos).length > 0) {
      setErros(novos);
      return;
    }

    const valorNum = valorPeriodo.trim() === '' ? 0 : parseValorBRL(valorPeriodo);
    const avisoNum = numeroOuNulo(avisoDias);

    onSalvar({
      cliente_id: clienteId as EntradaDeContrato['cliente_id'],
      titulo: titulo.trim(),
      setor_id: setorId === '' ? null : (setorId as EntradaDeContrato['setor_id']),
      objeto: objeto.trim() === '' ? null : objeto.trim(),
      valor_periodo: Number.isFinite(valorNum) ? valorNum : 0,
      periodicidade,
      // Normaliza SÓ no envio -- o `check` do banco é `between 1 and 28`
      // (dívida 147).
      dia_vencimento: normalizarDiaDeVencimento(numeroOuNulo(diaVencimento)),
      data_inicio: dataInicio === '' ? undefined : (dataInicio as EntradaDeContrato['data_inicio']),
      // Vazia é `null`, e isso é "indeterminada" -- não é erro.
      data_fim: dataFim === '' ? null : (dataFim as EntradaDeContrato['data_fim']),
      renovacao_automatica: renovacaoAutomatica,
      aviso_dias: avisoNum ?? undefined,
      sla_horas: numeroOuNulo(slaHoras),
      indice_reajuste: indiceReajuste.trim() === '' ? null : indiceReajuste.trim(),
    });
  }

  const idTitulo = `${formId}-titulo`;
  const idObjeto = `${formId}-objeto`;
  const idSetor = `${formId}-setor`;
  const idPeriodicidade = `${formId}-periodicidade`;
  const idDiaVencimento = `${formId}-dia-vencimento`;
  const idDataInicio = `${formId}-data-inicio`;
  const idDataFim = `${formId}-data-fim`;
  const idAvisoDias = `${formId}-aviso-dias`;
  const idSlaHoras = `${formId}-sla-horas`;
  const idIndiceReajuste = `${formId}-indice-reajuste`;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo="Novo contrato"
      descricao="Contrato avulso, sem pedido de origem. Nasce como rascunho, pronto para enviar à análise."
      largura="lg"
      footer={
        <div className="flex gap-3">
          <Button variant="secondary" fullWidth onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form={formId} fullWidth>
            Criar contrato
          </Button>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={`${formId}-cliente`}
              className="text-xs font-semibold tracking-wide text-text-muted uppercase"
            >
              Cliente
            </label>
            <select
              id={`${formId}-cliente`}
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

          <Input
            label="Título"
            id={idTitulo}
            value={titulo}
            autoComplete="off"
            placeholder="Prestação de serviços de consultoria"
            onChange={(e) => {
              setTitulo(e.target.value);
              if (erros.titulo) setErros((p) => ({ ...p, titulo: undefined }));
            }}
            error={erros.titulo}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={idObjeto} className="text-xs font-semibold tracking-wide text-text-muted uppercase">
            Objeto
          </label>
          <textarea
            id={idObjeto}
            value={objeto}
            rows={3}
            placeholder="O que este contrato cobre, em texto livre."
            onChange={(e) => setObjeto(e.target.value)}
            className="min-h-20 w-full resize-y rounded-control border border-border-glass bg-surface px-4 py-2.5 text-sm text-text-primary backdrop-blur-xl transition-[border-color,box-shadow,background-color] duration-[var(--duration-fast)] ease-glass outline-none placeholder:text-text-muted focus:border-accent focus:bg-surface-strong focus:ring-2 focus:ring-accent/40"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={idSetor} className="text-xs font-semibold tracking-wide text-text-muted uppercase">
              Setor
            </label>
            {setorTravado ? (
              <p className="flex h-11 items-center rounded-control border border-border-glass bg-surface-sunken px-4 text-sm text-text-secondary">
                {setores.find((s) => s.id === setorId)?.nome ?? 'Sem setor'}
              </p>
            ) : (
              <select
                id={idSetor}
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
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <InputMoeda label="Valor do período" value={valorPeriodo} leadingSlot="R$" placeholder="0,00" onChange={setValorPeriodo} />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={idPeriodicidade} className="text-xs font-semibold tracking-wide text-text-muted uppercase">
              Periodicidade
            </label>
            <select
              id={idPeriodicidade}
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
          </div>
        </div>

        {/* O corte de §2.2, dito na tela -- literal, sob o campo de periodicidade. */}
        <p className="text-xs text-text-muted">o plano de cobrança ainda não existe nesta versão</p>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Input
            label="Dia de vencimento"
            id={idDiaVencimento}
            type="number"
            inputMode="numeric"
            min={1}
            max={28}
            value={diaVencimento}
            hint="Entre 1 e 28 — dia 29/30/31 não existe em todo mês."
            onChange={(e) => setDiaVencimento(e.target.value)}
          />
          <Input
            label="Data de início"
            id={idDataInicio}
            type="date"
            value={dataInicio}
            onChange={(e) => setDataInicio(e.target.value)}
          />
          <Input
            label="Data de fim"
            id={idDataFim}
            type="date"
            value={dataFim}
            hint="Vazio = vigência indeterminada."
            onChange={(e) => setDataFim(e.target.value)}
          />
        </div>

        <label
          aria-label="Renovação automática"
          className="flex cursor-pointer items-start gap-3 rounded-glass-sm border border-border-glass bg-surface p-3.5 transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover"
        >
          <input
            type="checkbox"
            checked={renovacaoAutomatica}
            onChange={(e) => setRenovacaoAutomatica(e.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-accent-strong focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
          />
          <span className="text-sm">
            <span className="font-medium text-text-primary">Renovação automática</span>
            <span className="mt-0.5 block text-text-muted">
              Registro do combinado — esta versão não age sobre isso.
            </span>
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
            value={avisoDias}
            hint="Quantos dias antes do fim a lista acende o aviso."
            onChange={(e) => setAvisoDias(e.target.value)}
          />
          <Input
            label="SLA (horas)"
            id={idSlaHoras}
            type="number"
            inputMode="numeric"
            min={1}
            value={slaHoras}
            placeholder="Sem prazo prometido"
            onChange={(e) => setSlaHoras(e.target.value)}
          />
          <Input
            label="Índice de reajuste"
            id={idIndiceReajuste}
            value={indiceReajuste}
            autoComplete="off"
            placeholder="IPCA, IGP-M, sem reajuste…"
            onChange={(e) => setIndiceReajuste(e.target.value)}
          />
        </div>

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
