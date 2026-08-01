import { useEffect, useId, useState } from 'react';
import { Button, Input, InputMoeda } from '../../../components/ui';
import { cn } from '../../../components/ui/utils';
import { Dialog } from '../../gastos/components/Dialog';
import { BotaoDestrutivo } from '../../gastos/components/ConfirmDialog';
import {
  numeroParaMascara,
  parseQuantidade,
  parseValorBRL,
  valorParaInput,
} from '../../../lib/format';
import type { Ativo, ClasseAtivo } from '../../../types';
import type { NovoAtivoInput } from '../useInvestirData';

const CLASSES: { id: ClasseAtivo; rotulo: string; dica: string }[] = [
  { id: 'acao', rotulo: 'Ação', dica: 'Ex.: PETR4, VALE3' },
  { id: 'fii', rotulo: 'FII', dica: 'Ex.: HGLG11, MXRF11' },
  { id: 'cripto', rotulo: 'Cripto', dica: 'Use o id da CoinGecko: bitcoin, ethereum' },
];

export type AddAtivoDialogProps = {
  open: boolean;
  onClose: () => void;
  onSalvar: (input: NovoAtivoInput) => void;
  /** Quando presente, o diálogo abre em modo edição pré-preenchido. */
  registroEmEdicao?: Ativo | null;
  /**
   * Tickers já usados (em MAIÚSCULAS), sem o do registro em edição. A tabela tem
   * `unique (usuario_id, ticker)`: sem este aviso, cadastrar repetido falharia
   * no servidor e o card otimista sumiria sem explicação.
   */
  tickersExistentes?: string[];
  /** Aciona o fluxo de exclusão (com confirmação) — só no modo edição. */
  onExcluir?: () => void;
};

type Erros = Partial<Record<'ticker' | 'nome' | 'quantidade' | 'preco_medio', string>>;

/** Botão do seletor de classe (ação / FII / cripto). */
function ClasseOpcao({
  ativo,
  rotulo,
  onClick,
}: {
  ativo: boolean;
  rotulo: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={ativo}
      onClick={onClick}
      className={cn(
        'flex-1 rounded-control border py-2.5 text-sm font-semibold',
        'transition-colors duration-[var(--duration-fast)] ease-glass',
        'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
        ativo
          ? 'border-accent bg-accent-soft text-accent-strong'
          : 'border-border-glass bg-surface text-text-secondary hover:bg-surface-hover hover:text-text-primary',
      )}
    >
      {rotulo}
    </button>
  );
}

/**
 * Criar/editar uma POSIÇÃO da carteira. A v1 não tem histórico de compras:
 * comprar mais é editar quantidade e preço médio aqui (é o que a spec decidiu).
 *
 * ARMADILHA que este formulário resolve: `quantidade` é FRACIONÁRIA (cripto tem
 * 8 casas) e por isso usa `parseQuantidade`, que não arredonda. Só o `preco_medio`
 * é dinheiro e passa pelo `InputMoeda` + `parseValorBRL` (máscara de centavos).
 * Trocar um pelo outro transformaria 0,00123456 BTC em zero em silêncio.
 */
export function AddAtivoDialog({
  open,
  onClose,
  onSalvar,
  registroEmEdicao = null,
  tickersExistentes = [],
  onExcluir,
}: AddAtivoDialogProps) {
  const formId = useId();
  const editando = registroEmEdicao !== null;
  const [ticker, setTicker] = useState('');
  const [nome, setNome] = useState('');
  const [classe, setClasse] = useState<ClasseAtivo>('acao');
  const [quantidade, setQuantidade] = useState('');
  const [precoMedio, setPrecoMedio] = useState('');
  const [erros, setErros] = useState<Erros>({});

  useEffect(() => {
    if (!open) return;
    if (registroEmEdicao) {
      setTicker(registroEmEdicao.ticker);
      setNome(registroEmEdicao.nome);
      setClasse(registroEmEdicao.classe);
      setQuantidade(valorParaInput(registroEmEdicao.quantidade));
      setPrecoMedio(numeroParaMascara(registroEmEdicao.preco_medio));
    } else {
      setTicker('');
      setNome('');
      setClasse('acao');
      setQuantidade('');
      setPrecoMedio('');
    }
    setErros({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, registroEmEdicao?.id]);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    // Cripto usa o id da CoinGecko (minúsculo); bolsa usa o código em maiúsculas.
    const tickerLimpo =
      classe === 'cripto' ? ticker.trim().toLowerCase() : ticker.trim().toUpperCase();
    const qtd = parseQuantidade(quantidade);
    const preco = parseValorBRL(precoMedio);

    const novosErros: Erros = {};
    if (!tickerLimpo) novosErros.ticker = 'Informe o código do ativo.';
    else if (!editando && tickersExistentes.includes(tickerLimpo.toUpperCase()))
      novosErros.ticker = 'Você já tem esse ativo. Edite a posição existente.';
    if (!nome.trim()) novosErros.nome = 'Dê um nome ao ativo.';
    if (!Number.isFinite(qtd) || qtd <= 0)
      novosErros.quantidade = 'Informe uma quantidade maior que zero.';
    if (!Number.isFinite(preco) || preco < 0)
      novosErros.preco_medio = 'Informe o preço médio pago.';

    if (Object.keys(novosErros).length > 0) {
      setErros(novosErros);
      return;
    }

    onSalvar({
      ticker: tickerLimpo,
      nome: nome.trim(),
      classe,
      quantidade: qtd,
      preco_medio: preco,
    });
  }

  const dicaClasse = CLASSES.find((c) => c.id === classe)?.dica ?? '';

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo={editando ? 'Editar ativo' : 'Novo ativo'}
      descricao={
        editando
          ? 'Comprou mais? Some à quantidade e ajuste o preço médio.'
          : 'Registre quanto você tem e por quanto comprou — a cotação vem sozinha.'
      }
      footer={
        <div className="flex flex-col gap-3">
          <div className="flex gap-3">
            <Button variant="secondary" fullWidth onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" form={formId} fullWidth>
              {editando ? 'Salvar alterações' : 'Adicionar ativo'}
            </Button>
          </div>
          {editando && onExcluir ? (
            <BotaoDestrutivo onClick={onExcluir}>Excluir ativo</BotaoDestrutivo>
          ) : null}
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-text-secondary">Classe</legend>
          <div className="flex gap-2" role="radiogroup" aria-label="Classe do ativo">
            {CLASSES.map((c) => (
              <ClasseOpcao
                key={c.id}
                ativo={c.id === classe}
                rotulo={c.rotulo}
                onClick={() => setClasse(c.id)}
              />
            ))}
          </div>
        </fieldset>

        <Input
          label="Código do ativo"
          placeholder={classe === 'cripto' ? 'bitcoin' : 'PETR4'}
          autoComplete="off"
          autoCapitalize={classe === 'cripto' ? 'none' : 'characters'}
          spellCheck={false}
          value={ticker}
          onChange={(e) => setTicker(e.target.value)}
          hint={dicaClasse}
          error={erros.ticker}
        />

        <Input
          label="Nome"
          placeholder={classe === 'cripto' ? 'Ex.: Bitcoin' : 'Ex.: Petrobras PN'}
          autoComplete="off"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          error={erros.nome}
        />

        <div className="grid grid-cols-2 gap-4">
          <Input
            label="Quantidade"
            placeholder="0"
            inputMode="decimal"
            autoComplete="off"
            value={quantidade}
            onChange={(e) => setQuantidade(e.target.value)}
            hint="Aceita fração: 0,00123456"
            error={erros.quantidade}
          />
          <InputMoeda
            label="Preço médio"
            leadingSlot="R$"
            placeholder="0,00"
            value={precoMedio}
            onChange={setPrecoMedio}
            error={erros.preco_medio}
          />
        </div>
      </form>
    </Dialog>
  );
}
