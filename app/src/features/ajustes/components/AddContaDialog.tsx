import { useEffect, useId, useState } from 'react';
import { Button, Input } from '../../../components/ui';
import { cn } from '../../../components/ui/utils';
import { CATEGORICAL_PALETTE } from '../../../components/charts';
import type { Conta, TipoConta } from '../../../types';
import type { ContaInput } from '../useAjustesData';
import { Dialog } from '../../gastos/components/Dialog';
import { BotaoDestrutivo } from '../../gastos/components/ConfirmDialog';

/** Emojis sugeridos para contas (carteira, bancos, cartões). */
const ICONES = [
  '💰', '👛', '💵', '🏦', '💳', '🏧', '🐷', '📥',
  '🟣', '🟠', '🔵', '🟢', '💜', '🧾', '💎', '⭐',
];

const CORES = [...CATEGORICAL_PALETTE];

const TIPOS: { valor: TipoConta; rotulo: string }[] = [
  { valor: 'carteira', rotulo: 'Carteira (dinheiro)' },
  { valor: 'banco', rotulo: 'Conta bancária' },
  { valor: 'cartao', rotulo: 'Cartão de crédito' },
];

/** Converte "1.234,56" / "1234,56" / "1234.56" / "-50" em número. */
function parseValor(texto: string): number {
  const t = texto.trim();
  if (!t) return 0;
  const normalizado = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  return Number(normalizado);
}

/** Número → string editável em pt-BR ("1234.5" → "1234,5"). */
function valorParaInput(valor: number): string {
  return String(valor).replace('.', ',');
}

export type AddContaDialogProps = {
  open: boolean;
  onClose: () => void;
  onSalvar: (input: ContaInput) => void;
  registroEmEdicao?: Conta | null;
  /** Aciona o fluxo de exclusão (com confirmação) — só no modo edição. */
  onExcluir?: () => void;
};

type Erros = Partial<Record<'nome' | 'saldo_inicial', string>>;

export function AddContaDialog({
  open,
  onClose,
  onSalvar,
  registroEmEdicao = null,
  onExcluir,
}: AddContaDialogProps) {
  const formId = useId();
  const editando = registroEmEdicao !== null;

  const [nome, setNome] = useState('');
  const [tipo, setTipo] = useState<TipoConta>('banco');
  const [instituicao, setInstituicao] = useState('');
  const [saldoInicial, setSaldoInicial] = useState('');
  const [icone, setIcone] = useState<string>(ICONES[0]);
  const [cor, setCor] = useState<string>(CORES[0]);
  const [incluirNoSaldo, setIncluirNoSaldo] = useState(true);
  const [erros, setErros] = useState<Erros>({});

  useEffect(() => {
    if (!open) return;
    if (registroEmEdicao) {
      setNome(registroEmEdicao.nome);
      setTipo(registroEmEdicao.tipo);
      setInstituicao(registroEmEdicao.instituicao ?? '');
      setSaldoInicial(valorParaInput(registroEmEdicao.saldo_inicial));
      setIcone(registroEmEdicao.icone ?? ICONES[0]);
      setCor(registroEmEdicao.cor ?? CORES[0]);
      setIncluirNoSaldo(registroEmEdicao.incluir_no_saldo_geral);
      setErros({});
    } else {
      setNome('');
      setTipo('banco');
      setInstituicao('');
      setSaldoInicial('');
      setIcone(ICONES[0]);
      setCor(CORES[0]);
      setIncluirNoSaldo(true);
      setErros({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, registroEmEdicao?.id]);

  // Ao escolher "cartão de crédito", sugerimos deixá-lo fora do saldo geral —
  // só quando o usuário ainda não tocou nesse campo (criação).
  function handleTipo(novoTipo: TipoConta) {
    setTipo(novoTipo);
    if (!editando && novoTipo === 'cartao') setIncluirNoSaldo(false);
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const saldoNum = parseValor(saldoInicial);
    const novosErros: Erros = {};
    if (!nome.trim()) novosErros.nome = 'Dê um nome à conta.';
    if (!Number.isFinite(saldoNum)) novosErros.saldo_inicial = 'Informe um valor válido.';

    if (Object.keys(novosErros).length > 0) {
      setErros(novosErros);
      return;
    }

    onSalvar({
      nome: nome.trim(),
      tipo,
      instituicao: instituicao.trim() ? instituicao.trim() : null,
      saldo_inicial: saldoNum,
      icone,
      cor,
      incluir_no_saldo_geral: incluirNoSaldo,
    });
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo={editando ? 'Editar conta' : 'Nova conta'}
      descricao={
        editando
          ? 'Ajuste os dados desta conta. O saldo atual é derivado das transações.'
          : 'Adicione um banco, cartão ou carteira para lançar transações nele.'
      }
      footer={
        <div className="flex flex-col gap-3">
          <div className="flex gap-3">
            <Button variant="secondary" fullWidth onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" form={formId} fullWidth>
              {editando ? 'Salvar alterações' : 'Criar conta'}
            </Button>
          </div>
          {editando && onExcluir ? (
            <BotaoDestrutivo onClick={onExcluir}>Excluir conta</BotaoDestrutivo>
          ) : null}
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <Input
          label="Nome da conta"
          placeholder="Ex.: Nubank, Carteira, Cartão Inter…"
          autoComplete="off"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          error={erros.nome}
        />

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${formId}-tipo`} className="text-sm font-medium text-text-secondary">
            Tipo
          </label>
          <select
            id={`${formId}-tipo`}
            value={tipo}
            onChange={(e) => handleTipo(e.target.value as TipoConta)}
            className={cn(
              'h-11 w-full rounded-control border border-border-glass bg-surface px-4 backdrop-blur-xl',
              'text-text-primary transition-[border-color,box-shadow,background-color]',
              'duration-[var(--duration-fast)] ease-glass',
              'outline-none focus:border-accent focus:bg-surface-strong focus:ring-2 focus:ring-accent/40',
            )}
          >
            {TIPOS.map((t) => (
              <option key={t.valor} value={t.valor}>
                {t.rotulo}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Input
            label="Instituição (opcional)"
            placeholder="Ex.: Nubank"
            autoComplete="off"
            value={instituicao}
            onChange={(e) => setInstituicao(e.target.value)}
          />
          <Input
            label="Saldo inicial"
            leadingSlot="R$"
            inputMode="decimal"
            placeholder="0,00"
            autoComplete="off"
            value={saldoInicial}
            onChange={(e) => setSaldoInicial(e.target.value)}
            error={erros.saldo_inicial}
          />
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-text-secondary">Ícone</legend>
          <div className="grid grid-cols-8 gap-2" role="radiogroup" aria-label="Ícone da conta">
            {ICONES.map((emoji) => {
              const ativo = emoji === icone;
              return (
                <button
                  key={emoji}
                  type="button"
                  role="radio"
                  aria-checked={ativo}
                  aria-label={`Ícone ${emoji}`}
                  onClick={() => setIcone(emoji)}
                  className={cn(
                    'flex aspect-square items-center justify-center rounded-glass-sm border text-lg',
                    'transition-colors duration-[var(--duration-fast)] ease-glass',
                    'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                    ativo
                      ? 'border-accent bg-accent-soft'
                      : 'border-border-glass bg-surface hover:bg-surface-hover',
                  )}
                >
                  {emoji}
                </button>
              );
            })}
          </div>
          <Input
            aria-label="Emoji personalizado"
            placeholder="Ou digite um emoji…"
            autoComplete="off"
            maxLength={4}
            value={icone}
            onChange={(e) => setIcone(e.target.value)}
          />
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-text-secondary">Cor</legend>
          <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label="Cor da conta">
            {CORES.map((hex) => {
              const ativo = hex === cor;
              return (
                <button
                  key={hex}
                  type="button"
                  role="radio"
                  aria-checked={ativo}
                  aria-label={`Cor ${hex}`}
                  onClick={() => setCor(hex)}
                  className={cn(
                    'size-8 rounded-pill transition-transform duration-[var(--duration-fast)] ease-glass',
                    'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                    ativo
                      ? 'ring-2 ring-text-primary ring-offset-2 ring-offset-surface-strong'
                      : 'hover:scale-110',
                  )}
                  style={{ backgroundColor: hex }}
                />
              );
            })}
          </div>
        </fieldset>

        <label
          className={cn(
            'flex cursor-pointer items-start gap-3 rounded-glass-sm border border-border-glass',
            'bg-surface p-3.5 transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
          )}
        >
          <input
            type="checkbox"
            checked={incluirNoSaldo}
            onChange={(e) => setIncluirNoSaldo(e.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-accent-strong focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
          />
          <span className="text-sm">
            <span className="font-medium text-text-primary">Incluir no saldo geral</span>
            <span className="mt-0.5 block text-text-muted">
              Cartão de crédito normalmente fica fora do saldo geral, pois representa dívida,
              não dinheiro disponível.
            </span>
          </span>
        </label>
      </form>
    </Dialog>
  );
}
