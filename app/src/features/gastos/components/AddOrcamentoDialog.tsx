import { useEffect, useId, useState } from 'react';
import { Button, InputMoeda, Icone, IconeSelect, CLASSE_SELECT_VIDRO } from '../../../components/ui';
import type { Categoria, Orcamento } from '../../../types';
import type { Setor } from '../../../lib/services/hierarquia';
import { Dialog } from './Dialog';
import { BotaoDestrutivo } from './ConfirmDialog';
import { parseValorBRL, numeroParaMascara } from '../../../lib/format';
import { nomeDoCentro } from '../../../lib/agregacao';

/** Payload que o formulário devolve. O `mes_referencia` é resolvido na página. */
export type OrcamentoFormValue = {
  categoria_id: string;
  limite: number;
  /**
   * Centro de custo escolhido (migration 0037, microprocesso 2.1). `null` =
   * "Sem centro definido". **Opcional** — e omitido de propósito quando
   * `setoresDisponiveis` está ausente (espaço PESSOAL): a migration 0037
   * está commitada mas NÃO aplicada em produção, então mandar `setor_id`
   * (mesmo `null`) no insert do app pessoal faz o PostgREST responder
   * `PGRST204` ("coluna não existe no cache do schema") — a criação de
   * orçamento morre em silêncio (achado CRÍTICO da revisão da Task 9: o
   * `onError` do `crud.ts` só desfaz o otimista, sem toast). Este campo só
   * pode existir no payload quando o CHAMADOR sabe que o espaço é de
   * empresa — nunca "sempre presente, às vezes `null`".
   */
  setor_id?: string | null;
};

export type AddOrcamentoDialogProps = {
  open: boolean;
  onClose: () => void;
  onSalvar: (input: OrcamentoFormValue) => void;
  /** Categorias de despesa AINDA sem orçamento no mês (opções de criação). */
  categoriasDisponiveis: Categoria[];
  /** Rótulo do mês em foco, ex.: "Julho 2026" (contexto no cabeçalho). */
  mesLabel: string;
  /** Quando presente, o diálogo abre em modo edição pré-preenchido. */
  registroEmEdicao?: Orcamento | null;
  /** Categoria do orçamento em edição (para exibir o rótulo fixo). */
  categoriaEmEdicao?: Categoria | null;
  /** Aciona o fluxo de exclusão (com confirmação) — só no modo edição. */
  onExcluir?: () => void;
  /**
   * Setores do espaço, para o seletor de centro de custo (migration 0037).
   * Deixe `undefined` no espaço PESSOAL — lá não há setor, e o seletor não
   * deve aparecer: forçá-lo criaria cadastro que a pessoa física nunca pediu
   * (mesma razão do caso 1 da nota da 0031).
   */
  setoresDisponiveis?: Setor[];
  /**
   * Fase Metas de receita (02/09, só no Volt Empresa): o MESMO formulário
   * serve para definir uma META por categoria de receita — muda só o que se
   * lê (título, descrição, rótulo do valor, botão, vazio). Ausente = os
   * textos de sempre ("Definir orçamento", "Limite mensal"…); o app pessoal
   * nunca passa isto.
   */
  rotulos?: Partial<{
    titulo: string;
    descricao: string;
    valor: string;
    erroValor: string;
    salvar: string;
    semCategorias: string;
  }>;
};

type Erros = Partial<Record<'limite' | 'categoria', string>>;

export function AddOrcamentoDialog({
  open,
  onClose,
  onSalvar,
  categoriasDisponiveis,
  mesLabel,
  registroEmEdicao = null,
  categoriaEmEdicao = null,
  onExcluir,
  setoresDisponiveis,
  rotulos,
}: AddOrcamentoDialogProps) {
  const formId = useId();
  const texto = {
    titulo: rotulos?.titulo ?? 'Definir orçamento',
    descricao: rotulos?.descricao ?? `Defina um teto de gasto por categoria para ${mesLabel}.`,
    valor: rotulos?.valor ?? 'Limite mensal',
    erroValor: rotulos?.erroValor ?? 'Informe um limite maior que zero.',
    salvar: rotulos?.salvar ?? 'Salvar orçamento',
    semCategorias:
      rotulos?.semCategorias ??
      `Todas as categorias de despesa já têm orçamento definido para ${mesLabel}. Edite um orçamento existente ou crie uma nova categoria de despesa.`,
  };
  const editando = registroEmEdicao !== null;
  // Na criação, só há como orçar se sobrou ao menos uma categoria de despesa.
  const semCategorias = !editando && categoriasDisponiveis.length === 0;

  const [categoriaId, setCategoriaId] = useState('');
  const [limite, setLimite] = useState('');
  // '' é "Sem centro definido" (valor do <option> vazio) — vira `null` no
  // submit. Task 19 (dívida 18): NÃO é "Empresa inteira" — o realizado desta
  // linha só soma transações sem setor, não o total da empresa. Mesmo termo
  // que `AddMetaDialog.tsx` já usa, via `nomeDoCentro` (`lib/agregacao.ts`).
  const [setorId, setSetorId] = useState('');
  const [erros, setErros] = useState<Erros>({});

  // Sincroniza os campos ao abrir: pré-preenche em edição, limpa em criação.
  useEffect(() => {
    if (!open) return;
    if (registroEmEdicao) {
      setCategoriaId(registroEmEdicao.categoria_id);
      setLimite(numeroParaMascara(registroEmEdicao.limite));
      setSetorId(registroEmEdicao.setor_id ?? '');
    } else {
      setCategoriaId('');
      setLimite('');
      setSetorId('');
    }
    setErros({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, registroEmEdicao?.id]);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const limiteNum = parseValorBRL(limite);
    const novosErros: Erros = {};
    if (!editando && !categoriaId) novosErros.categoria = 'Escolha uma categoria.';
    if (!Number.isFinite(limiteNum) || limiteNum <= 0) novosErros.limite = texto.erroValor;

    if (Object.keys(novosErros).length > 0) {
      setErros(novosErros);
      return;
    }

    // `setor_id` só entra no payload quando o seletor existe de verdade
    // (espaço de empresa). No espaço pessoal (`setoresDisponiveis`
    // ausente), a CHAVE nem aparece no objeto — não é o mesmo que mandar
    // `setor_id: null` (achado CRÍTICO da revisão: a chave presente já
    // quebra o insert antes da migration 0037 ser aplicada).
    onSalvar({
      categoria_id: categoriaId,
      limite: limiteNum,
      ...(setoresDisponiveis ? { setor_id: setorId || null } : {}),
    });
  }

  const podeSalvar = editando || !semCategorias;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo={editando ? 'Editar orçamento' : texto.titulo}
      descricao={editando ? `Ajuste o limite planejado para ${mesLabel}.` : texto.descricao}
      footer={
        <div className="flex flex-col gap-3">
          <div className="flex gap-3">
            <Button variant="secondary" fullWidth onClick={onClose}>
              {podeSalvar ? 'Cancelar' : 'Fechar'}
            </Button>
            {podeSalvar ? (
              <Button type="submit" form={formId} fullWidth>
                {editando ? 'Salvar alterações' : texto.salvar}
              </Button>
            ) : null}
          </div>
          {editando && onExcluir ? (
            <BotaoDestrutivo onClick={onExcluir}>Excluir orçamento</BotaoDestrutivo>
          ) : null}
        </div>
      }
    >
      {semCategorias ? (
        <p className="py-4 text-center text-sm text-text-secondary">{texto.semCategorias}</p>
      ) : (
        <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          {editando ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-text-secondary">Categoria</span>
              <div className="flex h-11 items-center gap-2 rounded-control border border-border-glass bg-surface px-3.5 text-text-primary">
                {categoriaEmEdicao ? (
                  <>
                    <Icone
                      nome={categoriaEmEdicao.icone}
                      size={18}
                      style={{ color: categoriaEmEdicao.cor ?? undefined }}
                    />
                    <span className="font-medium">{categoriaEmEdicao.nome}</span>
                  </>
                ) : (
                  <span className="text-text-secondary">Categoria</span>
                )}
              </div>
            </div>
          ) : (
            <IconeSelect
              label="Categoria"
              value={categoriaId}
              onChange={setCategoriaId}
              error={erros.categoria}
              options={categoriasDisponiveis.map((c) => ({
                value: c.id,
                label: c.nome,
                icone: c.icone,
                cor: c.cor,
              }))}
            />
          )}

          {setoresDisponiveis ? (
            <div className="flex flex-col gap-1.5">
              {editando ? (
                // `<div>` não é rotulável — `<label htmlFor>` apontando pra
                // ele não associa nada pro leitor de tela (achado Minor 5 da
                // revisão). Mesmo padrão do rótulo fixo da Categoria acima:
                // um `<span>` de texto, sem `htmlFor`.
                <>
                  <span className="text-sm font-medium text-text-secondary">Centro de custo</span>
                  <div className="flex h-11 items-center rounded-control border border-border-glass bg-surface px-3.5 text-text-primary">
                    <span className="font-medium">
                      {nomeDoCentro(setorId === '' ? null : setorId, setoresDisponiveis, false)}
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
                    className={CLASSE_SELECT_VIDRO}
                  >
                    <option value="">Sem centro definido</option>
                    {setoresDisponiveis.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nome}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>
          ) : null}

          <InputMoeda
            label={texto.valor}
            leadingSlot="R$"
            placeholder="0,00"
            value={limite}
            onChange={setLimite}
            error={erros.limite}
          />
        </form>
      )}
    </Dialog>
  );
}
