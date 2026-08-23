import { useEffect, useId, useState } from 'react';
import { Button, Input, InputMoeda, Icone, ICONES_META, nomeIconeInicial } from '../../../components/ui';
import { cn } from '../../../components/ui/utils';
import { CATEGORICAL_PALETTE } from '../../../components/charts';
import type { Meta, MembroDoEspaco } from '../../../types';
import type { Setor } from '../../../lib/services/hierarquia';
import type { NovaMetaInput } from '../useMetasData';
import { Dialog } from '../../gastos/components/Dialog';
import { BotaoDestrutivo } from '../../gastos/components/ConfirmDialog';
import { parseValorBRL, numeroParaMascara } from '../../../lib/format';

/** Ícones (Lucide) sugeridos para uma meta. */
const ICONES = ICONES_META;

const CORES = [...CATEGORICAL_PALETTE];

/** Mesmo vidro do `<select>` de `AddOrcamentoDialog` — não há Select no design system. */
const CLASSE_SELECT = cn(
  'h-11 w-full rounded-control border border-border-glass bg-surface px-4 backdrop-blur-xl',
  'text-text-primary transition-[border-color,box-shadow,background-color]',
  'duration-[var(--duration-fast)] ease-glass',
  'outline-none focus:border-accent focus:bg-surface-strong focus:ring-2 focus:ring-accent/40',
);

export type AddMetaDialogProps = {
  open: boolean;
  onClose: () => void;
  onSalvar: (input: NovaMetaInput) => void;
  /** Quando presente, o diálogo abre em modo edição pré-preenchido. */
  registroEmEdicao?: Meta | null;
  /** Aciona o fluxo de exclusão (com confirmação) — só no modo edição. */
  onExcluir?: () => void;
  /**
   * Setores do espaço, para o seletor de centro de custo (migration 0038,
   * microprocesso 1.2). Deixe `undefined` no espaço PESSOAL — lá não há
   * setor, e o seletor não deve aparecer (mesmo padrão de
   * `AddOrcamentoDialog.setoresDisponiveis`).
   */
  setoresDisponiveis?: Setor[];
  /**
   * Membros do espaço, para o seletor de responsável (migration 0038,
   * microprocesso 1.2), alimentado por `useMembros`. Deixe `undefined` no
   * espaço PESSOAL — mesma razão de `setoresDisponiveis`.
   */
  membrosDisponiveis?: MembroDoEspaco[];
};

type Erros = Partial<Record<'nome' | 'valor_alvo', string>>;

export function AddMetaDialog({
  open,
  onClose,
  onSalvar,
  registroEmEdicao = null,
  onExcluir,
  setoresDisponiveis,
  membrosDisponiveis,
}: AddMetaDialogProps) {
  const formId = useId();
  const editando = registroEmEdicao !== null;
  const [nome, setNome] = useState('');
  const [valorAlvo, setValorAlvo] = useState('');
  const [prazo, setPrazo] = useState('');
  const [icone, setIcone] = useState<string>(ICONES[0]);
  const [cor, setCor] = useState<string>(CORES[0]);
  // '' é "sem centro definido" / "sem responsável definido" (opção vazia do
  // <select>) — vira `null` no submit. Ver o comentário no JSX abaixo sobre
  // por que NÃO se chama "Empresa inteira" (dívida 18).
  const [setorId, setSetorId] = useState('');
  const [responsavelId, setResponsavelId] = useState('');
  const [erros, setErros] = useState<Erros>({});

  useEffect(() => {
    if (!open) return;
    if (registroEmEdicao) {
      setNome(registroEmEdicao.nome);
      setValorAlvo(numeroParaMascara(registroEmEdicao.valor_alvo));
      setPrazo(registroEmEdicao.prazo ?? '');
      setIcone(nomeIconeInicial(registroEmEdicao.icone, ICONES[0]));
      setCor(registroEmEdicao.cor ?? CORES[0]);
      setSetorId(registroEmEdicao.setor_id ?? '');
      setResponsavelId(registroEmEdicao.responsavel_id ?? '');
      setErros({});
    } else {
      setNome('');
      setValorAlvo('');
      setPrazo('');
      setIcone(ICONES[0]);
      setCor(CORES[0]);
      setSetorId('');
      setResponsavelId('');
      setErros({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, registroEmEdicao?.id]);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const valorNum = parseValorBRL(valorAlvo);
    const novosErros: Erros = {};
    if (!nome.trim()) novosErros.nome = 'Dê um nome à meta.';
    if (!Number.isFinite(valorNum) || valorNum <= 0)
      novosErros.valor_alvo = 'Informe um valor-alvo maior que zero.';

    if (Object.keys(novosErros).length > 0) {
      setErros(novosErros);
      return;
    }

    // `setor_id`/`responsavel_id` só entram no payload quando o seletor
    // correspondente existe de verdade (espaço de empresa). No espaço
    // pessoal (props ausentes), a CHAVE nem aparece no objeto — mesma
    // defesa de `AddOrcamentoDialog` contra o CRÍTICO da Task 9: a
    // migration 0038 está commitada mas NÃO aplicada em produção, então
    // mandar a chave (mesmo `null`) no insert do app pessoal faria o
    // PostgREST responder `PGRST204`.
    onSalvar({
      nome: nome.trim(),
      valor_alvo: valorNum,
      prazo: prazo || null,
      icone,
      cor,
      ...(setoresDisponiveis ? { setor_id: setorId || null } : {}),
      ...(membrosDisponiveis ? { responsavel_id: responsavelId || null } : {}),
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
          <InputMoeda
            label="Valor-alvo"
            leadingSlot="R$"
            placeholder="0,00"
            value={valorAlvo}
            onChange={setValorAlvo}
            error={erros.valor_alvo}
          />
          <Input
            label="Prazo (opcional)"
            type="date"
            value={prazo}
            onChange={(e) => setPrazo(e.target.value)}
          />
        </div>

        {setoresDisponiveis || membrosDisponiveis ? (
          <div className="grid grid-cols-2 gap-4">
            {setoresDisponiveis ? (
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${formId}-setor`} className="text-sm font-medium text-text-secondary">
                  Centro de custo
                </label>
                <select
                  id={`${formId}-setor`}
                  value={setorId}
                  onChange={(e) => setSetorId(e.target.value)}
                  className={CLASSE_SELECT}
                >
                  {/* Nulo NÃO significa "toda a empresa vê" (dívida 18, RLS da
                      0038 recorta por escopo) — por isso o rótulo é neutro,
                      não "Empresa inteira". */}
                  <option value="">Sem centro definido</option>
                  {setoresDisponiveis.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nome}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {membrosDisponiveis ? (
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${formId}-responsavel`} className="text-sm font-medium text-text-secondary">
                  Responsável
                </label>
                <select
                  id={`${formId}-responsavel`}
                  value={responsavelId}
                  onChange={(e) => setResponsavelId(e.target.value)}
                  className={CLASSE_SELECT}
                >
                  <option value="">Sem responsável definido</option>
                  {membrosDisponiveis.map((m) => (
                    <option key={m.usuario_id} value={m.usuario_id}>
                      {m.nome ?? 'Sem nome'}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>
        ) : null}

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
