import { useEffect, useId, useState } from 'react';
import { Button, Input, Icone, ICONES_META, nomeIconeInicial } from '../../../components/ui';
import { cn } from '../../../components/ui/utils';
import { CATEGORICAL_PALETTE } from '../../../components/charts';
import type { Meta } from '../../../types';
import type { NovaMetaInput } from '../useMetasData';
import { Dialog } from '../../gastos/components/Dialog';
import { BotaoDestrutivo } from '../../gastos/components/ConfirmDialog';

/** Converte "1.234,56" / "1234,56" / "1234.56" em número. */
function parseValor(texto: string): number {
  const t = texto.trim();
  if (!t) return Number.NaN;
  const normalizado = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  return Number(normalizado);
}

/** Ícones (Lucide) sugeridos para uma meta. */
const ICONES = ICONES_META;

const CORES = [...CATEGORICAL_PALETTE];

/** Número → string editável em pt-BR ("1234.5" → "1234,5"). */
function valorParaInput(valor: number): string {
  return String(valor).replace('.', ',');
}

export type AddMetaDialogProps = {
  open: boolean;
  onClose: () => void;
  onSalvar: (input: NovaMetaInput) => void;
  /** Quando presente, o diálogo abre em modo edição pré-preenchido. */
  registroEmEdicao?: Meta | null;
  /** Aciona o fluxo de exclusão (com confirmação) — só no modo edição. */
  onExcluir?: () => void;
};

type Erros = Partial<Record<'nome' | 'valor_alvo', string>>;

export function AddMetaDialog({
  open,
  onClose,
  onSalvar,
  registroEmEdicao = null,
  onExcluir,
}: AddMetaDialogProps) {
  const formId = useId();
  const editando = registroEmEdicao !== null;
  const [nome, setNome] = useState('');
  const [valorAlvo, setValorAlvo] = useState('');
  const [prazo, setPrazo] = useState('');
  const [icone, setIcone] = useState<string>(ICONES[0]);
  const [cor, setCor] = useState<string>(CORES[0]);
  const [erros, setErros] = useState<Erros>({});

  useEffect(() => {
    if (!open) return;
    if (registroEmEdicao) {
      setNome(registroEmEdicao.nome);
      setValorAlvo(valorParaInput(registroEmEdicao.valor_alvo));
      setPrazo(registroEmEdicao.prazo ?? '');
      setIcone(nomeIconeInicial(registroEmEdicao.icone, ICONES[0]));
      setCor(registroEmEdicao.cor ?? CORES[0]);
      setErros({});
    } else {
      setNome('');
      setValorAlvo('');
      setPrazo('');
      setIcone(ICONES[0]);
      setCor(CORES[0]);
      setErros({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, registroEmEdicao?.id]);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const valorNum = parseValor(valorAlvo);
    const novosErros: Erros = {};
    if (!nome.trim()) novosErros.nome = 'Dê um nome à meta.';
    if (!Number.isFinite(valorNum) || valorNum <= 0)
      novosErros.valor_alvo = 'Informe um valor-alvo maior que zero.';

    if (Object.keys(novosErros).length > 0) {
      setErros(novosErros);
      return;
    }

    onSalvar({
      nome: nome.trim(),
      valor_alvo: valorNum,
      prazo: prazo || null,
      icone,
      cor,
    });
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo={editando ? 'Editar meta' : 'Nova meta'}
      descricao={
        editando
          ? 'Ajuste o objetivo e o progresso continua sendo calculado pelos aportes.'
          : 'Defina um objetivo e acompanhe o progresso rumo a ele.'
      }
      footer={
        <div className="flex flex-col gap-3">
          <div className="flex gap-3">
            <Button variant="secondary" fullWidth onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" form={formId} fullWidth>
              {editando ? 'Salvar alterações' : 'Criar meta'}
            </Button>
          </div>
          {editando && onExcluir ? (
            <BotaoDestrutivo onClick={onExcluir}>Excluir meta</BotaoDestrutivo>
          ) : null}
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <Input
          label="Nome da meta"
          placeholder="Ex.: Reserva de emergência, Viagem…"
          autoComplete="off"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          error={erros.nome}
        />
        <div className="grid grid-cols-2 gap-4">
          <Input
            label="Valor-alvo"
            leadingSlot="R$"
            inputMode="decimal"
            placeholder="0,00"
            autoComplete="off"
            value={valorAlvo}
            onChange={(e) => setValorAlvo(e.target.value)}
            error={erros.valor_alvo}
          />
          <Input
            label="Prazo (opcional)"
            type="date"
            value={prazo}
            onChange={(e) => setPrazo(e.target.value)}
          />
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-text-secondary">Ícone</legend>
          <div className="grid grid-cols-8 gap-2" role="radiogroup" aria-label="Ícone da meta">
            {ICONES.map((nome) => {
              const ativo = nome === icone;
              return (
                <button
                  key={nome}
                  type="button"
                  role="radio"
                  aria-checked={ativo}
                  aria-label={`Ícone ${nome}`}
                  onClick={() => setIcone(nome)}
                  className={cn(
                    'flex aspect-square items-center justify-center rounded-glass-sm border',
                    'transition-colors duration-[var(--duration-fast)] ease-glass',
                    'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                    ativo
                      ? 'border-accent bg-accent-soft text-accent-strong'
                      : 'border-border-glass bg-surface text-text-secondary hover:bg-surface-hover',
                  )}
                >
                  <Icone nome={nome} size={20} style={ativo ? { color: cor } : undefined} />
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-text-secondary">Cor</legend>
          <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label="Cor da meta">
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
      </form>
    </Dialog>
  );
}
