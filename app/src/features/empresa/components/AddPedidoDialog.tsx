import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import { Minus, Plus } from 'lucide-react';
import { Button, CLASSE_SELECT_VIDRO, Input, InputMoeda } from '../../../components/ui';
import { Dialog } from '../../gastos/components/Dialog';
import { BotaoDestrutivo } from '../../gastos/components/ConfirmDialog';
import {
  acimaDaPolitica,
  interpretarCondicao,
  ratearParcelas,
  subtotalCent,
  totalCent,
} from '../../../lib/vendas';
import { formatBRL, formatData, hojeBrasilISO, numeroParaMascara, parseQuantidade, parseValorBRL } from '../../../lib/format';
import type { ClienteParaEscolha } from '../../../types';
import type { EntradaDeItem, EntradaDePedido, Pedido } from '../../../lib/services/pedidos';
import type { Setor } from '../../../lib/services/hierarquia';
import type { MeuVinculo } from '../../../lib/hooks/useMeuVinculo';
import { usePolitica } from '../../../lib/hooks';
import type { UUID } from '../../../types';

/**
 * Formulário de pedido de venda (fase 1 de Vendas, `5.1` emissão / `5.3`
 * desconto sob alçada / `5.4` parcelamento). Molde literal:
 * `AddOportunidadeDialog.tsx` -- `Dialog` + `Input` + `InputMoeda` + `useId`
 * no form + o `useEffect` que sincroniza ao abrir + objeto `Erros` inline.
 *
 * ── NÃO HÁ CRIAÇÃO AVULSA (D2 da referência, espelhando a spec §1/§7.2) ─────
 * Todo pedido nasce de uma oportunidade `ganho` -- `oportunidade_id` é
 * `NOT NULL` no banco, e não existe fluxo de "escolher uma oportunidade" aqui
 * dentro. Este diálogo só abre em CRIAÇÃO com `origemOportunidade` preenchido
 * (o botão "Gerar pedido" da Comercial, T9, ou `duplicarPedido`, T7, que
 * primeiro cria o rascunho e só then abre este diálogo já em EDIÇÃO) ou em
 * EDIÇÃO de um rascunho existente (`registroEmEdicao`). Sem nenhum dos dois, o
 * `onSalvar` nunca dispara -- a validação recusa com a mesma disciplina do
 * resto do formulário, em vez de mandar `oportunidade_id` vazio ao banco.
 *
 * ── Cliente SEMPRE travado -- na criação E na edição (achado C2 da revisão
 *    do branch) ────────────────────────────────────────────────────────────
 * `origemOportunidade` é a ÚNICA forma de criar: cliente e oportunidade vêm
 * prontos e o campo Cliente aparece como texto, não `<select>` -- escolher de
 * novo um dado que a costura com o Comercial já decidiu seria a tela
 * duvidando da navegação que a trouxe aqui.
 *
 * Em EDIÇÃO (`registroEmEdicao`) o campo trava DA MESMA FORMA, e não porque a
 * policy proibiria a troca -- ela permite (`AlteracaoDePedido.cliente_id`
 * chega até o banco). O problema é a guarda 6a de `aprovar_pedido` (0054):
 * ela exige `oportunidade.cliente_id = pedido.cliente_id`, e `oportunidade_id`
 * NUNCA muda depois de criado o rascunho. Trocar o cliente aqui salva sem
 * erro nenhum e só quebra na hora de aprovar (42501, "o cliente do pedido não
 * é o da oportunidade") -- tarde demais para o usuário entender o que fez.
 * Travar o campo, em vez de deixar a troca e validar depois, é a escolha:
 * nenhuma tela deste produto oferece uma ação que o banco vai recusar sem
 * dizer o motivo na hora (mesma doutrina do "gating por verbo é conveniência"
 * de `PedidosDoEspaco.tsx`) -- aqui o motivo é ainda mais forte, porque o erro
 * só aparece numa ação SEGUINTE, não na mesma tela.
 *
 * ── Setor da venda -- D5 na tela ─────────────────────────────────────────────
 * `<select>` pré-selecionado com o setor do PRÓPRIO autor (`vinculo.setorId`)
 * -- é essa sugestão que faz o setor nulo (venda que some da DRE de todo
 * escopo `setor`) ser raro em vez de ser o caminho comum. Quem não tem escopo
 * `tudo` só grava o próprio setor (WITH CHECK de `pedidos_insert`/`_update`,
 * 0054): para essa pessoa o campo nasce TRAVADO, e não uma escolha que o banco
 * vai negar depois -- "quem decide é o banco" continua valendo, travar aqui é
 * só não OFERECER o que seria recusado.
 *
 * ── A prévia ao vivo do rateio -- o elemento memorável da fase ──────────────
 * Rotulada "Parcelas, se aprovar hoje": a data-base REAL é o `current_date` da
 * aprovação no servidor (guarda 8 de `aprovar_pedido`), e um rascunho aprovado
 * daqui a uma semana terá outras datas. Rotular é mais honesto que fingir que
 * a prévia é promessa -- ela usa `hojeBrasilISO()` do navegador, só para
 * ilustrar o formato do rateio (mesmas funções puras de `lib/vendas.ts` que o
 * banco usa na aprovação de verdade).
 *
 * ── Como os itens são enviados (spec §7.4, fixado) ───────────────────────────
 * UM SÓ submit: `onSalvar` recebe `EntradaDePedido` e o array de
 * `EntradaDeItem` juntos, montados do MESMO estado local. "Novo item" e
 * "Remover item" só mexem em estado local -- não existe mutação por item, nem
 * botão "salvar item". `ordem` é o índice na lista.
 *
 * ── T10: o aviso de teto, abaixo do Desconto -- REGISTRA, não recusa (D2) ───
 * `acimaDaPolitica` (T3, pura) compara o desconto digitado com
 * `vendas_politica.desconto_teto_pct` -- nunca um recálculo próprio. Sem teto
 * configurado (`null`), nada aparece: nunca se afirma "dentro da política" por
 * não se saber se existe uma. Se a leitura falhar ou a tabela ainda não
 * existir (`ehTabelaAusente`, antes da 0055), o aviso também some -- fail-quiet
 * é o certo aqui, porque ele é conveniência e o botão de salvar NUNCA é
 * desabilitado por causa dele. Molde: o aviso de colisão de nome de cliente em
 * `AddClienteDialog.tsx` (`data-testid="cliente-colisao"`).
 */

type Erros = {
  conta?: string;
  condicao?: string;
  desconto?: string;
  itens?: string;
};

interface LinhaItem {
  descricao: string;
  quantidade: string;
  valorUnitario: string;
}

function linhaVazia(): LinhaItem {
  return { descricao: '', quantidade: '1', valorUnitario: '' };
}

export function AddPedidoDialog({
  open,
  onClose,
  onSalvar,
  onExcluir,
  registroEmEdicao = null,
  origemOportunidade = null,
  clientes,
  contas,
  setores,
  vinculo,
  espacoId = null,
  erro = null,
}: {
  open: boolean;
  onClose: () => void;
  onSalvar: (entrada: EntradaDePedido, itens: EntradaDeItem[]) => void;
  onExcluir?: () => void;
  registroEmEdicao?: Pedido | null;
  /** Preenche e TRAVA cliente/oportunidade -- o fluxo "Gerar pedido" (T9). `null` fora dele. */
  origemOportunidade?: { oportunidadeId: UUID; clienteId: UUID; clienteNome: string } | null;
  /** A lista vem da VIEW (fase Hierarquia): medido, este `<select>` le so `id` e `nome`. */
  clientes: readonly ClienteParaEscolha[];
  contas: readonly { id: UUID; nome: string }[];
  setores: readonly Setor[];
  vinculo: MeuVinculo | null;
  /** Le o teto de `vendas_politica` (T10). `null` = aviso nunca aparece. */
  espacoId?: UUID | null;
  erro?: string | null;
}) {
  const formId = useId();
  const editando = registroEmEdicao !== null;

  const [clienteId, setClienteId] = useState('');
  const [contaId, setContaId] = useState('');
  const [condicaoTexto, setCondicaoTexto] = useState('');
  const [descontoTexto, setDescontoTexto] = useState('0');
  const [setorId, setSetorId] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [itens, setItens] = useState<LinhaItem[]>([linhaVazia()]);
  const [erros, setErros] = useState<Erros>({});

  // Travado nos dois modos (achado C2): em criação vem de `origemOportunidade`,
  // em edição vem do próprio registro -- nunca um `<select>` que deixaria
  // divergir do cliente da oportunidade vinculada (guarda 6a de `aprovar_pedido`).
  //  ANEXO 2 da Task 11: o nome sai da lista de escolha que este dialogo ja
  //  recebe -- o embed `cliente:clientes(nome)` do servico de pedidos saiu,
  //  porque voltaria `null` para um cargo com `ver_vendas` e sem `ver_comercial`.
  const clienteTravadoNome = editando
    ? (clientes.find((c) => c.id === registroEmEdicao?.cliente_id)?.nome ?? '—')
    : (origemOportunidade?.clienteNome ?? null);
  // Não tem escopo `tudo` -> só o próprio setor é aceito pelo banco (D5). O
  // campo nasce travado nessa hora -- nunca oferecendo o que seria recusado.
  const setorTravado = vinculo !== null && vinculo.escopo !== 'tudo';

  useEffect(() => {
    if (!open) return;
    if (registroEmEdicao) {
      setClienteId(registroEmEdicao.cliente_id);
      setContaId(registroEmEdicao.conta_id);
      setCondicaoTexto(registroEmEdicao.condicao_dias.join('/'));
      setDescontoTexto(String(registroEmEdicao.desconto_pct));
      setSetorId(registroEmEdicao.setor_id ?? '');
      setObservacoes(registroEmEdicao.observacoes ?? '');
      const ordenados = [...registroEmEdicao.itens].sort((a, b) => a.ordem - b.ordem);
      setItens(
        ordenados.length > 0
          ? ordenados.map((item) => ({
              descricao: item.descricao,
              quantidade: String(item.quantidade),
              valorUnitario: numeroParaMascara(item.valor_unitario),
            }))
          : [linhaVazia()],
      );
    } else {
      setClienteId(origemOportunidade?.clienteId ?? '');
      setContaId('');
      setCondicaoTexto('');
      setDescontoTexto('0');
      // D5: sugere o setor do próprio autor -- o gesto que torna o setor nulo raro.
      setSetorId(vinculo?.setorId ?? '');
      setObservacoes('');
      setItens([linhaVazia()]);
    }
    setErros({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, registroEmEdicao?.id, origemOportunidade?.oportunidadeId]);

  const oportunidadeId = registroEmEdicao?.oportunidade_id ?? origemOportunidade?.oportunidadeId ?? null;

  // T10: `vendas_politica` e legivel por todo membro. Falha de leitura (ou
  // tabela ainda ausente) deixa `teto` como `undefined` -- `?? null` cai no
  // mesmo "sem teto configurado" que `acimaDaPolitica` ja trata, entao o
  // aviso simplesmente nao aparece (fail-quiet).
  const politica = usePolitica(espacoId);
  const teto = politica.data?.desconto_teto_pct ?? null;

  const itensParaCalculo = itens.map((item) => ({
    quantidade: parseQuantidade(item.quantidade) || 0,
    valor_unitario: parseValorBRL(item.valorUnitario) || 0,
  }));
  const descontoNum = Number(descontoTexto.replace(',', '.'));
  const subtotal = subtotalCent(itensParaCalculo);
  const total = totalCent(subtotal, Number.isFinite(descontoNum) ? descontoNum : 0);
  const condicaoParaPrevia = interpretarCondicao(condicaoTexto);
  const parcelasPrevia = condicaoParaPrevia ? ratearParcelas(total, condicaoParaPrevia, hojeBrasilISO()) : [];

  function atualizarItem(indice: number, campo: keyof LinhaItem, valor: string) {
    setItens((prev) => prev.map((item, i) => (i === indice ? { ...item, [campo]: valor } : item)));
    if (erros.itens) setErros((p) => ({ ...p, itens: undefined }));
  }

  function adicionarItem() {
    setItens((prev) => [...prev, linhaVazia()]);
  }

  function removerItem(indice: number) {
    setItens((prev) => (prev.length === 1 ? prev : prev.filter((_, i) => i !== indice)));
  }

  function handleSubmit(evento: FormEvent) {
    evento.preventDefault();
    const novos: Erros = {};

    if (contaId === '') novos.conta = 'Escolha a conta que vai receber.';

    const condicaoValida = interpretarCondicao(condicaoTexto);
    if (condicaoValida === null) novos.condicao = 'Condição inválida — use dias separados por "/", ex.: "30/60".';

    if (!Number.isFinite(descontoNum) || descontoNum < 0 || descontoNum > 100)
      novos.desconto = 'Desconto inválido — use um número entre 0 e 100.';

    const itensValidos = itens.filter((item) => item.descricao.trim() !== '');
    if (itensValidos.length === 0) novos.itens = 'Adicione ao menos um item com descrição.';

    if (Object.keys(novos).length > 0) {
      setErros(novos);
      return;
    }

    if (oportunidadeId === null || clienteId === '') {
      // Defensivo: este diálogo só deveria abrir para criar com
      // `origemOportunidade`, ou para editar um rascunho que já tem os dois.
      setErros({ itens: 'Este pedido não tem uma oportunidade associada.' });
      return;
    }

    onSalvar(
      {
        espaco_id: registroEmEdicao?.espaco_id ?? '',
        cliente_id: clienteId as EntradaDePedido['cliente_id'],
        oportunidade_id: oportunidadeId as EntradaDePedido['oportunidade_id'],
        conta_id: contaId as EntradaDePedido['conta_id'],
        setor_id: setorId === '' ? null : (setorId as EntradaDePedido['setor_id']),
        desconto_pct: descontoNum,
        condicao_dias: condicaoValida ?? [0],
        observacoes: observacoes.trim() === '' ? null : observacoes.trim(),
      },
      itensValidos.map((item, indice) => ({
        descricao: item.descricao.trim(),
        quantidade: parseQuantidade(item.quantidade) || 0,
        valor_unitario: parseValorBRL(item.valorUnitario) || 0,
        ordem: indice,
      })),
    );
  }

  const idConta = `${formId}-conta`;
  const idCondicao = `${formId}-condicao`;
  const idDesconto = `${formId}-desconto`;
  const idSetor = `${formId}-setor`;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo={editando ? 'Editar pedido' : 'Novo pedido'}
      descricao={
        editando
          ? 'Só um rascunho aceita edição — aprovado e cancelado são imutáveis.'
          : origemOportunidade
            ? `Pedido para ${origemOportunidade.clienteNome}, a partir da oportunidade ganha.`
            : 'Itens, condição comercial e o setor que recebe a venda.'
      }
      largura="lg"
      footer={
        <div className="flex flex-col gap-3">
          <div className="flex gap-3">
            <Button variant="secondary" fullWidth onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" form={formId} fullWidth>
              {editando ? 'Salvar alterações' : 'Criar pedido'}
            </Button>
          </div>
          {editando && onExcluir ? <BotaoDestrutivo onClick={onExcluir}>Excluir pedido</BotaoDestrutivo> : null}
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {clienteTravadoNome !== null ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold tracking-wide text-text-muted uppercase">Cliente</span>
              <p className="flex h-11 items-center rounded-control border border-border-glass bg-surface-sunken px-4 text-sm text-text-secondary">
                {clienteTravadoNome}
              </p>
            </div>
          ) : (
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
                onChange={(e) => setClienteId(e.target.value)}
              >
                <option value="">Escolha o cliente…</option>
                {clientes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor={idConta} className="text-xs font-semibold tracking-wide text-text-muted uppercase">
              Conta de recebimento
            </label>
            <select
              id={idConta}
              className={CLASSE_SELECT_VIDRO}
              value={contaId}
              onChange={(e) => {
                setContaId(e.target.value);
                if (erros.conta) setErros((p) => ({ ...p, conta: undefined }));
              }}
            >
              <option value="">Escolha a conta…</option>
              {contas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
            {erros.conta ? (
              <p role="alert" className="text-sm text-negative">
                {erros.conta}
              </p>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Input
            label="Condição"
            id={idCondicao}
            value={condicaoTexto}
            autoComplete="off"
            placeholder="30/60"
            hint={erros.condicao ? undefined : 'Dias separados por "/". Vazio = à vista.'}
            onChange={(e) => {
              setCondicaoTexto(e.target.value);
              if (erros.condicao) setErros((p) => ({ ...p, condicao: undefined }));
            }}
            error={erros.condicao}
          />
          <div className="flex flex-col gap-1.5">
            <Input
              label="Desconto (%)"
              id={idDesconto}
              type="number"
              inputMode="decimal"
              min={0}
              max={100}
              step="0.01"
              value={descontoTexto}
              onChange={(e) => {
                setDescontoTexto(e.target.value);
                if (erros.desconto) setErros((p) => ({ ...p, desconto: undefined }));
              }}
              error={erros.desconto}
            />
            {/* T10: registra, nao recusa (D2) -- o salvar segue habilitado em
                qualquer caminho. Sem teto configurado, nada aparece aqui. */}
            {acimaDaPolitica(descontoNum, teto) ? (
              <p
                data-testid="pedido-acima-da-politica"
                role="status"
                aria-live="polite"
                className="rounded-control border border-border-glass bg-surface px-3 py-2 text-sm text-text-secondary"
              >
                Acima da política da empresa (teto de {teto}%). Vai precisar de aprovação com alçada.
              </p>
            ) : null}
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={idSetor} className="text-xs font-semibold tracking-wide text-text-muted uppercase">
              Setor da venda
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
        </div>

        <Input
          label="Observações"
          value={observacoes}
          autoComplete="off"
          placeholder="Condições especiais, contato do cliente…"
          onChange={(e) => setObservacoes(e.target.value)}
        />

        {/* Itens -- descrição, quantidade, valor unitário, com adicionar/remover linha (spec §7.4). */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-text-muted uppercase">Itens</span>
            <Button type="button" variant="ghost" size="sm" onClick={adicionarItem}>
              <Plus size={14} aria-hidden /> Novo item
            </Button>
          </div>

          <div className="flex flex-col gap-2">
            {itens.map((item, indice) => (
              <div
                key={indice}
                className="grid grid-cols-1 items-end gap-2 rounded-control border border-border-glass bg-surface p-3 sm:grid-cols-[1fr_88px_128px_auto]"
              >
                <Input
                  label={indice === 0 ? 'Descrição' : undefined}
                  aria-label="Descrição do item"
                  value={item.descricao}
                  autoComplete="off"
                  placeholder="Ex.: Licenciamento anual"
                  onChange={(e) => atualizarItem(indice, 'descricao', e.target.value)}
                />
                <Input
                  label={indice === 0 ? 'Qtd.' : undefined}
                  aria-label="Quantidade"
                  value={item.quantidade}
                  inputMode="decimal"
                  autoComplete="off"
                  onChange={(e) => atualizarItem(indice, 'quantidade', e.target.value)}
                />
                <InputMoeda
                  label={indice === 0 ? 'Valor unitário' : undefined}
                  aria-label="Valor unitário"
                  value={item.valorUnitario}
                  leadingSlot="R$"
                  placeholder="0,00"
                  onChange={(v) => atualizarItem(indice, 'valorUnitario', v)}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={itens.length === 1}
                  onClick={() => removerItem(indice)}
                  aria-label="Remover item"
                >
                  <Minus size={14} aria-hidden />
                </Button>
              </div>
            ))}
          </div>
          {erros.itens ? (
            <p role="alert" className="text-sm text-negative">
              {erros.itens}
            </p>
          ) : null}
        </div>

        {/* O ELEMENTO MEMORÁVEL: a prévia ao vivo do rateio, rotulada "se
            aprovar hoje" -- a data-base real é o `current_date` do servidor
            na aprovação, não este instante do navegador. */}
        <div className="flex flex-col gap-3 rounded-glass-sm border border-accent/40 bg-accent-soft/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="num rounded-pill bg-accent px-2.5 py-1 text-[10px] font-bold tracking-[0.1em] text-accent-contrast uppercase">
              Parcelas, se aprovar hoje
            </span>
            <span className="text-xs text-text-secondary">
              Total líquido:{' '}
              <span className="num font-dado font-semibold text-text-primary">{formatBRL(total / 100)}</span>
            </span>
          </div>

          {condicaoParaPrevia === null ? (
            <p className="text-sm text-text-muted">Informe uma condição válida para ver o rateio.</p>
          ) : parcelasPrevia.length === 0 ? (
            <p className="text-sm text-text-muted">Sem itens ainda — o rateio aparece aqui.</p>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {parcelasPrevia.map((parcela) => (
                <div
                  key={parcela.numero}
                  className="flex flex-col gap-0.5 rounded-control border border-border-glass bg-surface px-3 py-2"
                >
                  <span className="text-[10px] font-semibold tracking-wide text-text-muted uppercase">
                    Parcela {parcela.numero} · {parcela.dias === 0 ? 'à vista' : `${parcela.dias} dias`}
                  </span>
                  <span className="num font-dado text-sm font-semibold text-text-primary">
                    {formatBRL(parcela.valorCent / 100)}
                  </span>
                  <span className="text-xs text-text-muted">{formatData(parcela.vencimento)}</span>
                </div>
              ))}
            </div>
          )}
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
