import { useEffect, useId, useState } from 'react';
import { Button, Input, InputMoeda, Icone, ICONES_META, nomeIconeInicial, CLASSE_SELECT_VIDRO } from '../../../components/ui';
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

/**
 * Rótulo do centro de custo em modo EDIÇÃO (campo somente-leitura, ver o
 * comentário no JSX). `pending`/`erro` vêm ANTES do valor: uma query em voo
 * ou com erro não pode virar "Sem centro definido" — a meta pode TER centro,
 * só ainda não sabemos qual (achado Important 1 da revisão da rodada 1).
 * Mesmo padrão de `nomeDoCentro` (`lib/agregacao.ts`), mas sem o rótulo
 * "Empresa inteira" proibido pela dívida 18.
 */
function nomeCentro(
  setorId: string | null,
  setores: Setor[] | undefined,
  pending: boolean,
  erro: boolean,
): string {
  if (pending) return 'Carregando…';
  if (erro) return 'Não foi possível carregar';
  if (setorId === null) return 'Sem centro definido';
  return setores?.find((s) => s.id === setorId)?.nome ?? 'Centro removido';
}

/**
 * Rótulo da `<option>` extra do responsável ATUAL, quando ele não está na
 * lista de escolha (filtrada por `ativo`) — decisão do dono em 23/08: o
 * responsável volta a ser editável, mas o caso de uso É o membro desligado
 * (a fase anterior entregou Desligar/Religar). Só é chamada quando o membro
 * já foi confirmado fora da lista de ativos, então achar aqui significa
 * desligado; não achar significa removido do cadastro — mesmo vocabulário
 * de `nomeCentro` ("Centro removido").
 */
function rotuloMembroAtual(responsavelId: string, membros: MembroDoEspaco[]): string {
  const membro = membros.find((m) => m.usuario_id === responsavelId);
  if (!membro) return 'Responsável removido';
  return `${membro.nome ?? 'Sem nome'} (desligado)`;
}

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
   * A consulta de setores está em voo/com erro. Sem isto, `setoresDisponiveis`
   * chegando `[]` (padrão de "ainda não resolveu") é indistinguível de "esta
   * empresa não cadastrou centro nenhum" — achado Important 1 da revisão da
   * rodada 1. Ignorado quando `setoresDisponiveis` é `undefined`.
   */
  setoresPending?: boolean;
  setoresErro?: boolean;
  /**
   * Membros do espaço, para o seletor de responsável (migration 0038,
   * microprocesso 1.2), alimentado por `useMembros`. Deixe `undefined` no
   * espaço PESSOAL — mesma razão de `setoresDisponiveis`.
   */
  membrosDisponiveis?: MembroDoEspaco[];
  /** Irmãos de `setoresPending`/`setoresErro`, para a consulta de membros. */
  membrosPending?: boolean;
  membrosErro?: boolean;
};

type Erros = Partial<Record<'nome' | 'valor_alvo', string>>;

export function AddMetaDialog({
  open,
  onClose,
  onSalvar,
  registroEmEdicao = null,
  onExcluir,
  setoresDisponiveis,
  setoresPending = false,
  setoresErro = false,
  membrosDisponiveis,
  membrosPending = false,
  membrosErro = false,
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
                {editando ? (
                  // Somente-leitura em edição — mesmo padrão de
                  // `AddOrcamentoDialog`. Um `<select>` controlado que
                  // pré-preenche com um id ausente da lista (query em voo,
                  // com erro, ou setor removido do cadastro) cai em
                  // `selectedIndex = -1` e mostra EM BRANCO uma meta que TEM
                  // centro (Important 1 da revisão da rodada 1). O texto
                  // estático nunca tem esse problema: ou sabe o nome, ou diz
                  // por que ainda não sabe.
                  <>
                    <span className="text-sm font-medium text-text-secondary">Centro de custo</span>
                    <div className="flex h-11 items-center rounded-control border border-border-glass bg-surface px-3.5 text-text-primary">
                      <span className="font-medium">
                        {nomeCentro(setorId || null, setoresDisponiveis, setoresPending, setoresErro)}
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <label htmlFor={`${formId}-setor`} className="text-sm font-medium text-text-secondary">
                      Centro de custo
                    </label>
                    <select
                      id={`${formId}-setor`}
                      value={setorId}
                      onChange={(e) => setSetorId(e.target.value)}
                      disabled={setoresPending || setoresErro}
                      className={CLASSE_SELECT_VIDRO}
                    >
                      {setoresPending ? (
                        <option value="">Carregando centros…</option>
                      ) : setoresErro ? (
                        <option value="">Não foi possível carregar os centros</option>
                      ) : (
                        <>
                          {/* Nulo NÃO significa "toda a empresa vê" (dívida
                              18, RLS da 0038 recorta por escopo) — por isso o
                              rótulo é neutro, não "Empresa inteira". */}
                          <option value="">Sem centro definido</option>
                          {setoresDisponiveis.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.nome}
                            </option>
                          ))}
                        </>
                      )}
                    </select>
                  </>
                )}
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
                  disabled={membrosPending || membrosErro}
                  className={CLASSE_SELECT_VIDRO}
                >
                  {membrosPending ? (
                    // O `value` do placeholder é o `responsavelId` ATUAL, não
                    // uma string vazia fixa — é o que evita o `selectedIndex
                    // = -1` que a rodada 1 consertou (decisão do dono em
                    // 23/08: reabrir edição sem reintroduzir o defeito). Em
                    // edição, o valor pré-carregado pode já ser um id real
                    // antes da consulta responder; se o único `<option>`
                    // fosse `value=""`, o navegador não acharia o `value`
                    // atual na lista e cairia em branco.
                    <option value={responsavelId}>Carregando responsáveis…</option>
                  ) : membrosErro ? (
                    <option value={responsavelId}>Não foi possível carregar os responsáveis</option>
                  ) : (
                    <>
                      <option value="">Sem responsável definido</option>
                      {/* O caso de uso É o membro desligado (dono, 23/08): a
                          fase anterior entregou Desligar/Religar, então
                          `responsavel_id` de uma meta antiga frequentemente
                          aponta para alguém fora da lista de ATIVOS abaixo.
                          Esta `<option>` mostra quem é hoje, sem oferecê-lo
                          como escolha nova (`disabled`) — só aparece quando
                          o valor atual não está entre os ativos, então nunca
                          duplica uma opção já listada. */}
                      {responsavelId && !membrosDisponiveis.some((m) => m.ativo && m.usuario_id === responsavelId) ? (
                        <option value={responsavelId} disabled>
                          {rotuloMembroAtual(responsavelId, membrosDisponiveis)}
                        </option>
                      ) : null}
                      {/* Só membros ATIVOS entram como opção de ESCOLHA —
                          oferecer um desligado para uma meta NOVA (ou trocar
                          de responsável) é ruído previsível (Minor 6 da
                          revisão da rodada 1). O desligado da meta atual
                          aparece só no `<option>` acima, não aqui. */}
                      {membrosDisponiveis
                        .filter((m) => m.ativo)
                        .map((m) => (
                          <option key={m.usuario_id} value={m.usuario_id}>
                            {m.nome ?? 'Sem nome'}
                          </option>
                        ))}
                    </>
                  )}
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
