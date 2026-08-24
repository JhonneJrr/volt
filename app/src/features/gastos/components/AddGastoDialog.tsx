import { useEffect, useId, useMemo, useState } from 'react';
import { Button, Input, InputMoeda, IconeSelect } from '../../../components/ui';
import { cn } from '../../../components/ui/utils';
import type { Categoria, Conta, TipoTransacao, Transacao } from '../../../types';
import type { NovoGastoInput } from '../useGastosData';
import { Dialog } from './Dialog';
import { BotaoDestrutivo } from './ConfirmDialog';
import { parseValorBRL, numeroParaMascara } from '../../../lib/format';

/**
 * Botão do seletor de tipo (entrada/saída), só na criação com
 * `permitirEscolherTipo`. MESMO padrão visual de
 * `carteira/components/AddMovimentacaoDialog.tsx:27-60` (o único outro lugar
 * do app que já deixa a pessoa escolher entrada/saída num formulário) —
 * duplicado aqui (não extraído para um componente compartilhado) porque é
 * ~15 linhas de botão apresentacional, e extrair tocaria a feature Carteira
 * do app pessoal por um ganho que esta task não pediu.
 */
function TipoOpcao({
  ativo,
  tom,
  onClick,
  children,
}: {
  ativo: boolean;
  tom: 'positive' | 'negative';
  onClick: () => void;
  children: React.ReactNode;
}) {
  const corAtiva =
    tom === 'positive'
      ? 'border-transparent bg-positive-soft text-positive'
      : 'border-transparent bg-negative-soft text-negative';
  return (
    <button
      type="button"
      aria-pressed={ativo}
      onClick={onClick}
      className={cn(
        'flex-1 rounded-control border py-2.5 text-sm font-semibold',
        'transition-colors duration-[var(--duration-fast)] ease-glass',
        'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
        ativo
          ? corAtiva
          : 'border-border-glass bg-surface text-text-secondary hover:bg-surface-hover hover:text-text-primary',
      )}
    >
      {children}
    </button>
  );
}

export type AddGastoDialogProps = {
  open: boolean;
  onClose: () => void;
  onSalvar: (input: NovoGastoInput) => void;
  categorias: Categoria[];
  contas: Conta[];
  /** Data pré-preenchida (YYYY-MM-DD) no modo criação. */
  dataPadrao: string;
  /** Descrição pré-preenchida no modo criação (ex.: boleto compartilhado). */
  descricaoInicial?: string;
  /** Valor pré-preenchido em REAIS no modo criação (ex.: total lido da nota). */
  valorInicial?: number;
  /** Categoria pré-selecionada (id) no modo criação. */
  categoriaInicial?: string;
  /** Quando presente, o diálogo abre em modo edição pré-preenchido. */
  registroEmEdicao?: Transacao | null;
  /** Aciona o fluxo de exclusão (com confirmação) — só no modo edição. */
  onExcluir?: () => void;
  /**
   * Dívida 19 (Task 15): habilita o checkbox "marcar como pendente" na
   * criação. **Ausente** (não `false`) na `GastosPage`/`CompartilharPage` —
   * mesmo padrão de `AddOrcamentoDialog.setoresDisponiveis`: o seletor some
   * quando não se aplica, em vez de aparecer desabilitado.
   */
  permitirPendente?: boolean;
  /**
   * Task 17 (o eixo saída × entrada): habilita o seletor "+ Entrada / − Saída"
   * na criação. **Ausente** (não `false`) na `GastosPage`/`CompartilharPage`
   * — mesmo padrão de `permitirPendente` acima: o campo some quando não se
   * aplica, o app pessoal continua criando só saídas.
   */
  permitirEscolherTipo?: boolean;
};

type Erros = Partial<Record<'valor' | 'descricao' | 'categoria' | 'conta' | 'data', string>>;

export function AddGastoDialog({
  open,
  onClose,
  onSalvar,
  categorias,
  contas,
  dataPadrao,
  descricaoInicial,
  valorInicial,
  categoriaInicial,
  registroEmEdicao = null,
  onExcluir,
  permitirPendente = false,
  permitirEscolherTipo = false,
}: AddGastoDialogProps) {
  const formId = useId();
  const editando = registroEmEdicao !== null;
  const [valor, setValor] = useState('');
  const [descricao, setDescricao] = useState('');
  const [categoriaId, setCategoriaId] = useState('');
  const [contaId, setContaId] = useState('');
  const [data, setData] = useState(dataPadrao);
  // Default `false` = liquidada, o comportamento de sempre (dívida 19).
  const [pendente, setPendente] = useState(false);
  // Default 'saida', o comportamento de sempre (Task 17).
  const [tipo, setTipo] = useState<TipoTransacao>('saida');
  const [erros, setErros] = useState<Erros>({});

  const ehEntrada = tipo === 'entrada';

  // As categorias que `useGastosData` entrega já vêm filtradas certo pra
  // cada porta (só despesa por padrão; despesa + receita com
  // `todosOsTipos`) — aqui só separamos pelo tipo ESCOLHIDO no formulário,
  // mesmo idioma de `AddMovimentacaoDialog.categoriasDoTipo`
  // (carteira/components/AddMovimentacaoDialog.tsx:82-86).
  const categoriasDoTipo = useMemo(
    () => categorias.filter((c) => c.tipo === (ehEntrada ? 'receita' : 'despesa')),
    [categorias, ehEntrada],
  );

  function reset() {
    setValor('');
    setDescricao('');
    setCategoriaId('');
    setContaId('');
    setData(dataPadrao);
    setPendente(false);
    setTipo('saida');
    setErros({});
  }

  function trocarTipo(novo: TipoTransacao) {
    if (novo === tipo) return;
    setTipo(novo);
    // A categoria pertence ao outro conjunto agora — limpa para evitar
    // ficar com uma categoria de despesa presa numa entrada (ou vice-versa).
    setCategoriaId('');
    setErros((e) => ({ ...e, categoria: undefined }));
  }

  // Sincroniza os campos ao abrir: pré-preenche em edição, limpa em criação.
  useEffect(() => {
    if (!open) return;
    if (registroEmEdicao) {
      setValor(numeroParaMascara(registroEmEdicao.valor));
      setDescricao(registroEmEdicao.descricao);
      setCategoriaId(registroEmEdicao.categoria_id ?? '');
      setContaId(registroEmEdicao.conta_id);
      setData(registroEmEdicao.data);
      // Achado da revisão da Task 17 (Important 1): sem isto, `tipo` ficava
      // preso em 'saida' ao abrir uma ENTRADA pra edição — `categoriasDoTipo`
      // (abaixo) filtrava só despesa, e a categoria de receita já preenchida
      // sumia do seletor (Categoria aparecia vazia, como se o registro
      // tivesse perdido a categoria).
      //
      // reverte a decisão das Tasks 15/17 por ordem do dono (24/08) — spec
      // Empresa 3 §6.3: o seletor de tipo e o checkbox de pendência agora
      // aparecem TAMBÉM em edição, então `tipo` (acima) e `pendente` (abaixo)
      // sincronizam com o registro para abrir já refletindo o estado atual.
      setTipo(registroEmEdicao.tipo);
      setPendente(!registroEmEdicao.efetivada);
      setErros({});
    } else {
      reset();
      if (descricaoInicial) setDescricao(descricaoInicial);
      if (valorInicial !== undefined && valorInicial > 0) setValor(numeroParaMascara(valorInicial));
      if (categoriaInicial) setCategoriaId(categoriaInicial);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, registroEmEdicao?.id, descricaoInicial, valorInicial, categoriaInicial]);

  function fechar() {
    reset();
    onClose();
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const valorNum = parseValorBRL(valor);
    const novosErros: Erros = {};
    if (!Number.isFinite(valorNum) || valorNum <= 0)
      novosErros.valor = 'Informe um valor maior que zero.';
    if (!descricao.trim()) novosErros.descricao = 'Descreva o gasto.';
    if (!categoriaId) novosErros.categoria = 'Escolha uma categoria.';
    if (!contaId) novosErros.conta = 'Escolha uma conta.';
    if (!data) novosErros.data = 'Informe a data.';

    if (Object.keys(novosErros).length > 0) {
      setErros(novosErros);
      return;
    }

    onSalvar({
      valor: valorNum,
      descricao: descricao.trim(),
      categoria_id: categoriaId,
      conta_id: contaId,
      data,
      // `pendente` só entra no payload quando o checkbox pode aparecer —
      // omitido (não `false`) fora da Lançamentos, prova em
      // checkbox-pendente.spec.ts (tests/visual-empresa/) com
      // `'pendente' in corpo`.
      //
      // reverte a decisão das Tasks 15/17 por ordem do dono (24/08) — spec
      // Empresa 3 §6.3: o campo agora entra também em EDIÇÃO (o `&&
      // !editando` que existia aqui saiu) — o efeito de sincronização acima
      // (`setPendente(!registroEmEdicao.efetivada)`) garante que, sem tocar
      // no checkbox, o valor mandado é o mesmo que já estava no registro.
      ...(permitirPendente ? { pendente } : {}),
      // `tipo` só entra no payload quando o seletor pode aparecer —
      // omitido (não `'saida'`) fora da Lançamentos: `adicionarGasto` já
      // assume `'saida'` quando o campo falta.
      //
      // reverte a decisão das Tasks 15/17 por ordem do dono (24/08) — spec
      // Empresa 3 §6.3: o `&& !editando` que existia aqui saiu (achado da
      // revisão da Task 17, Minor 3, agora obsoleto) — o seletor aparece
      // também em edição, e o efeito de sincronização acima
      // (`setTipo(registroEmEdicao.tipo)`) garante que, sem tocar no
      // seletor, o valor mandado é o mesmo tipo que já estava no registro.
      ...(permitirEscolherTipo ? { tipo } : {}),
    });
    reset();
  }

  return (
    <Dialog
      open={open}
      onClose={fechar}
      // Título/descrição/botão condicionais ao tipo só na CRIAÇÃO (mesma
      // fronteira do checkbox e do seletor acima — editar nunca muda o
      // tipo). Sem `permitirEscolherTipo`, `ehEntrada` nunca é `true`
      // (o seletor não existe pra trocar `tipo`), então o texto continua
      // idêntico ao de sempre em `GastosPage`/`CompartilharPage`.
      titulo={editando ? 'Editar gasto' : ehEntrada ? 'Adicionar entrada' : 'Adicionar gasto'}
      descricao={
        editando
          ? 'Atualize os dados desta despesa.'
          : ehEntrada
            ? 'Registre uma entrada rapidamente.'
            : 'Registre uma despesa rapidamente.'
      }
      footer={
        <div className="flex flex-col gap-3">
          <div className="flex gap-3">
            <Button variant="secondary" fullWidth onClick={fechar}>
              Cancelar
            </Button>
            <Button type="submit" form={formId} fullWidth>
              {editando ? 'Salvar alterações' : ehEntrada ? 'Salvar entrada' : 'Salvar gasto'}
            </Button>
          </div>
          {editando && onExcluir ? (
            <BotaoDestrutivo onClick={onExcluir}>Excluir gasto</BotaoDestrutivo>
          ) : null}
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        {permitirEscolherTipo ? (
          // Task 17: mesmo padrão visual de
          // `AddMovimentacaoDialog.tsx:188-199` (o precedente concreto que o
          // `frontend-design` usou).
          //
          // reverte a decisão das Tasks 15/17 por ordem do dono (24/08) —
          // spec Empresa 3 §6.3: o `&& !editando` que restringia este
          // seletor à criação saiu — editar um lançamento agora também
          // permite trocar o tipo.
          <div role="group" aria-label="Tipo de lançamento" className="flex gap-2">
            <TipoOpcao ativo={ehEntrada} tom="positive" onClick={() => trocarTipo('entrada')}>
              + Entrada
            </TipoOpcao>
            <TipoOpcao ativo={!ehEntrada} tom="negative" onClick={() => trocarTipo('saida')}>
              − Saída
            </TipoOpcao>
          </div>
        ) : null}
        <InputMoeda
          label="Valor"
          leadingSlot="R$"
          placeholder="0,00"
          value={valor}
          onChange={setValor}
          error={erros.valor}
        />
        <Input
          label="Descrição"
          placeholder={
            permitirEscolherTipo && ehEntrada
              ? 'Ex.: Venda, cliente, recebimento…'
              : 'Ex.: Mercado, Uber, farmácia…'
          }
          autoComplete="off"
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
          error={erros.descricao}
        />
        <IconeSelect
          label="Categoria"
          value={categoriaId}
          onChange={setCategoriaId}
          error={erros.categoria}
          options={categoriasDoTipo.map((c) => ({
            value: c.id,
            label: c.nome,
            icone: c.icone,
            cor: c.cor,
          }))}
        />
        <div className="grid grid-cols-2 gap-4">
          <IconeSelect
            label="Conta"
            value={contaId}
            onChange={setContaId}
            error={erros.conta}
            options={contas.map((c) => ({
              value: c.id,
              label: c.nome,
              icone: c.icone,
              cor: c.cor,
            }))}
          />
          <Input
            label="Data"
            type="date"
            value={data}
            onChange={(e) => setData(e.target.value)}
            error={erros.data}
          />
        </div>
        {permitirPendente ? (
          // Dívida 19 (Task 15): a única forma que a UI tem hoje de fazer
          // "A pagar"/"A receber" e "Conferência" encherem. Mesma gramática
          // visual do checkbox de `AddContaDialog.tsx` (label-cartão + título
          // + subtítulo).
          //
          // reverte a decisão das Tasks 15/17 por ordem do dono (24/08) —
          // spec Empresa 3 §6.3: o `&& !editando` que restringia este
          // checkbox à criação saiu — editar um lançamento agora também
          // permite trocar a pendência (esse caminho deixa de ser a ÚNICA
          // forma de mudar `efetivada`; a `ConferenciaPage` continua existindo
          // como atalho, não como o único).
          //
          // Task 17: rótulo e subtítulo condicionais ao tipo escolhido —
          // "pago" não descreve um recebimento. Decisão declarada no
          // relatório da task: rótulo condicional (não um termo neutro),
          // porque o mesmo diálogo já condiciona outros textos ao tipo
          // (placeholder da Descrição acima, e `AddMovimentacaoDialog`, o
          // precedente, condiciona até o texto do botão "Salvar").
          <label
            aria-label={ehEntrada ? 'Ainda não foi recebido' : 'Ainda não foi pago'}
            className="flex cursor-pointer items-start gap-3 rounded-glass-sm border border-border-glass bg-surface p-3.5 transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover"
          >
            <input
              type="checkbox"
              checked={pendente}
              onChange={(e) => setPendente(e.target.checked)}
              className="mt-0.5 size-4 shrink-0 accent-accent-strong focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
            />
            <span className="text-sm">
              <span className="font-medium text-text-primary">
                {ehEntrada ? 'Ainda não foi recebido' : 'Ainda não foi pago'}
              </span>
              <span className="mt-0.5 block text-text-muted">
                {ehEntrada
                  ? 'Fica pendente até você confirmar — aparece em Conferência e A receber.'
                  : 'Fica pendente até você confirmar — aparece em Conferência e A pagar.'}
              </span>
            </span>
          </label>
        ) : null}
      </form>
    </Dialog>
  );
}
