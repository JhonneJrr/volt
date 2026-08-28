/**
 * O painel de Setor (Tarefa 3 do plano A2 "Hierarquia: painéis e abas
 * somem", spec B4) — o conteúdo REAL que `HierarquiaPage.tsx` põe dentro de
 * `PainelHierarquia` (Tarefa 2) quando `selecao.tipo === 'setor'`. Este
 * componente é a MOLDURA em volta de duas peças que já existiam:
 *
 * 1. `CategoriasDoSetor` (`features/empresa/components/CategoriasDoSetor.tsx`)
 *    — o spec B4 registra que a primeira versão do desenho da Hierarquia
 *    trocou as abas pela matriz e PERDEU SILENCIOSAMENTE a lista de
 *    categorias que vivia dentro de `AbaSetores`. Este painel é onde elas
 *    voltam a morar — reaproveitado por INTEIRO (as ~185 linhas que já
 *    fazem leitura, criação com ícone/cor e edição/exclusão de categoria,
 *    `:213-398`), nunca reescrito nem recortado.
 * 2. `gastoPorSetor` (`lib/agregacao.ts`) — a mesma função pura que
 *    `GastoPorSetor.tsx` (Painel-hub) já usa. `HierarquiaPage` calcula UMA
 *    vez, para o mesmo conjunto de transações do período que alimenta o
 *    cabeçalho da coluna em `GradeHierarquia` — os dois números nunca podem
 *    divergir porque são o MESMO cálculo, não dois.
 *
 * ── Quem pode editar/apagar (0030:127-136) ──────────────────────────────
 * `setores_update`/`setores_delete` são DONO-SÓ, sem exceção nenhuma (ao
 * contrário de `cargos_update`, que a 0045 abriu para delegados) — por isso
 * o único gate aqui é `souDono`, sem o eixo de escopo/nível que
 * `EditorDeCargo` precisa. Quem não é dono vê os mesmos dados, sem os
 * controles (mesmo padrão de `DetalheCargoSomenteLeitura`, em
 * `HierarquiaPage.tsx`).
 *
 * ── A cor é recusada ANTES de qualquer rede (Step 2 do brief) ───────────
 * `corHexValida` roda aqui, em `salvar()`, e só chama a mutation se passar.
 * `atualizarSetor` (`services/hierarquia.ts`) valida de novo por dentro — a
 * tela nunca é a defesa — mas o gate daqui é o que garante que uma cor mal
 * formada nunca dispara um PATCH: o `throw` de dentro de `atualizarSetor`
 * acontece ANTES do `supabase.from('setores').update(...)`, então mesmo sem
 * este gate local nenhum PATCH sairia — mas duplicar a checagem aqui dá
 * feedback sem esperar a promise girar, e é o que o teste desta tarefa mede
 * (nenhuma requisição de rede, erro inline imediato).
 *
 * ── O botão de apagar mostra o motivo, não "erro" (Step 4 do brief) ─────
 * `apagarSetor` conta as cinco tabelas que referenciam o setor e monta uma
 * frase honesta ("Este setor ainda tem 3 lançamentos...") antes de tentar o
 * DELETE — e traduz o `55000` do trigger `impedir_apagar_setor_em_uso`
 * (migration 0049, já aplicada em produção) se o servidor pegar uma janela
 * que o cliente perdeu. `mensagemDoBanco` deixa essa frase passar intacta
 * (ela só reescreve JWT/rede/`P0002`) — este painel só precisa MOSTRÁ-LA,
 * nunca substituí-la por uma mensagem genérica própria.
 */
import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button, Icone, ICONES_CATEGORIA, Input, cn, nomeIconeInicial } from '../../../components/ui';
import type { NomeIcone } from '../../../components/ui';
import { corHexValida } from '../../../lib/corSetorValidacao';
import { formatBRL } from '../../../lib/format';
import { useAtualizarSetor, useApagarSetor, useSetores } from '../../../lib/hooks';
import { mensagemDoBanco } from '../../../lib/onboarding';
import type { Escopo } from '../../../lib/permissoes';
import type { Setor } from '../../../lib/services/hierarquia';
import type { UUID } from '../../../types';
import { CategoriasDoSetor } from '../components/CategoriasDoSetor';
import { EstadoCarregando, EstadoErro } from '../components/EstadosDaTela';
import { ConfirmDialog } from '../../gastos/components/ConfirmDialog';
import { corDoSetor } from './corDoSetor';

export interface PainelDeSetorProps {
  espacoId: UUID;
  setorId: UUID;
  aoFechar: () => void;
  souDono: boolean;
  /** Passado adiante para `CategoriasDoSetor` — ver o comentário de
   *  `meuEscopoAlcanca` lá: a escrita de categoria de setor é dono OU membro
   *  do PRÓPRIO setor com escopo `setor`/`tudo`, uma régua diferente da de
   *  `souDono` que gate os campos do setor em si. */
  meuSetorId: UUID | null;
  meuEscopo: Escopo | null;
  /** Gasto do período (reais, só SAÍDAS) — `lib/agregacao.ts:gastoPorSetor`,
   *  o MESMO cálculo que alimenta o cabeçalho da coluna na grade (mesma
   *  fonte, nunca dois números divergentes). `null` enquanto a query de
   *  transações do período ainda está em voo — distinto de `0`, que é "zero
   *  gasto de verdade" (a mesma disciplina que `useMatrizDaHierarquia` já
   *  segue: nunca afirma uma contagem antes dela ser dado real). */
  gasto: number | null;
  /** Rótulo do mês ativo (`useMesAtivo().periodo.rotulo`, ex. "Agosto de
   *  2026") — só para o texto do bloco de gasto. */
  mesRotulo: string;
}

/**
 * Carrega o setor pelo id e delega o corpo de verdade para
 * `ConteudoDoPainelDeSetor`, com `key={setor.id}` — mesmo padrão de
 * `AbaCargos`/`EditorDeCargo`: o estado de edição (nome/cor/ícone em
 * digitação) não pode sobreviver a uma troca de setor por baixo dele.
 */
export function PainelDeSetor(props: PainelDeSetorProps) {
  const setoresQuery = useSetores(props.espacoId);

  if (setoresQuery.isLoading) return <EstadoCarregando texto="Carregando setor…" />;
  if (setoresQuery.error) return <EstadoErro erro={setoresQuery.error} />;

  const setor = setoresQuery.data?.find((s) => s.id === props.setorId) ?? null;
  if (!setor) {
    return <p className="text-sm text-text-secondary">Setor não encontrado.</p>;
  }

  return <ConteudoDoPainelDeSetor key={setor.id} setor={setor} {...props} />;
}

function ConteudoDoPainelDeSetor({
  espacoId,
  aoFechar,
  souDono,
  meuSetorId,
  meuEscopo,
  gasto,
  mesRotulo,
  setor,
}: PainelDeSetorProps & { setor: Setor }) {
  const atualizarSetor = useAtualizarSetor(espacoId);
  const apagarSetorMutation = useApagarSetor(espacoId);

  const [nome, setNome] = useState(setor.nome);
  const [cor, setCor] = useState(setor.cor ?? '');
  const [icone, setIcone] = useState<NomeIcone>(() => nomeIconeInicial(setor.icone, ICONES_CATEGORIA[0]));
  const [erroCor, setErroCor] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const [paraApagar, setParaApagar] = useState(false);
  const [erroApagar, setErroApagar] = useState<string | null>(null);

  function limparFeedback() {
    if (erro) setErro(null);
    if (salvo) setSalvo(false);
  }

  async function salvar() {
    const corTrim = cor.trim();
    // ── O CORTE COM A REDE FICA AQUI ──────────────────────────────────────
    // Uma cor mal formada nunca sai desta função: nenhum `mutateAsync` (logo
    // nenhum `fetch`) é disparado quando `corHexValida` recusa. String vazia
    // é "nenhuma cor escolhida" (mesma regra de `corHexValida`/`Setor.cor`),
    // não um valor a validar como hex.
    if (corTrim !== '' && !corHexValida(corTrim)) {
      setErroCor('Cor inválida — use o formato #RRGGBB (ex.: #7C6FE8).');
      return;
    }
    setErroCor(null);
    setErro(null);
    setSalvo(false);
    try {
      await atualizarSetor.mutateAsync({
        setorId: setor.id,
        entrada: { nome, cor: corTrim === '' ? null : corTrim, icone },
      });
      setSalvo(true);
    } catch (e) {
      setErro(mensagemDoBanco(e));
    }
  }

  async function confirmarApagar() {
    // Mesmo raciocínio de `CategoriasDoSetor.confirmarExclusao`/
    // `AbaCargos.apagar`: fecha o `ConfirmDialog` ANTES de saber o
    // resultado, para o `role="alert"` de erro não ficar escondido atrás
    // dele.
    setParaApagar(false);
    setErroApagar(null);
    try {
      await apagarSetorMutation.mutateAsync(setor.id);
      aoFechar();
    } catch (e) {
      setErroApagar(mensagemDoBanco(e));
    }
  }

  const nomeMudou = nome.trim() !== setor.nome;
  const corMudou = cor.trim() !== (setor.cor ?? '');
  const iconeMudou = icone !== nomeIconeInicial(setor.icone, ICONES_CATEGORIA[0]);
  const hasMudanca = nomeMudou || corMudou || iconeMudou;

  const corPreview = corDoSetor({ id: setor.id, cor: cor.trim() === '' ? null : cor.trim() });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="flex size-11 shrink-0 items-center justify-center rounded-glass-sm"
          style={{ backgroundColor: `${corPreview}24`, boxShadow: `inset 0 0 0 1px ${corPreview}40` }}
        >
          <Icone nome={icone} size={20} style={{ color: corPreview }} />
        </span>
        <p className="min-w-0 flex-1 truncate text-base font-semibold text-text-primary">{setor.nome}</p>
      </div>

      {/* Gasto do período — microprocesso 1.2, mesma fonte que o cabeçalho
          da coluna na grade (`gastoPorSetor`, `lib/agregacao.ts`). */}
      <div className="rounded-glass-sm border border-border-glass bg-surface px-3.5 py-2.5">
        <p className="text-xs font-semibold tracking-wide text-text-muted uppercase">Gasto em {mesRotulo}</p>
        <p className="text-lg font-bold text-text-primary" data-testid="painel-setor-gasto">
          {gasto === null ? 'Carregando…' : formatBRL(gasto)}
        </p>
      </div>

      {souDono ? (
        <div className="flex flex-col gap-4">
          <Input
            label="Nome do setor"
            value={nome}
            onChange={(e) => {
              limparFeedback();
              setNome(e.target.value);
            }}
          />

          <Input
            label="Cor (hex)"
            placeholder="#7C6FE8"
            value={cor}
            error={erroCor ?? undefined}
            onChange={(e) => {
              limparFeedback();
              setErroCor(null);
              setCor(e.target.value);
            }}
          />

          <fieldset role="radiogroup" className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium text-text-secondary">Ícone</legend>
            <div className="grid max-h-[148px] grid-cols-5 gap-2 overflow-y-auto">
              {ICONES_CATEGORIA.map((nomeIcone) => {
                const ativo = nomeIcone === icone;
                return (
                  <button
                    key={nomeIcone}
                    type="button"
                    role="radio"
                    aria-checked={ativo}
                    aria-label={`Ícone ${nomeIcone}`}
                    onClick={() => {
                      limparFeedback();
                      setIcone(nomeIcone);
                    }}
                    className={cn(
                      'flex aspect-square items-center justify-center rounded-glass-sm border',
                      'transition-colors duration-[var(--duration-fast)] ease-glass',
                      'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                      ativo
                        ? 'border-accent bg-accent-soft text-accent-strong'
                        : 'border-border-glass bg-surface text-text-secondary hover:bg-surface-hover',
                    )}
                  >
                    <Icone nome={nomeIcone} size={16} style={ativo ? { color: corPreview } : undefined} />
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="flex items-center justify-end gap-3">
            {erro && (
              <p role="alert" className="text-sm text-negative">
                {erro}
              </p>
            )}
            {salvo && !erro && (
              <p role="status" className="text-sm text-positive">
                Setor salvo.
              </p>
            )}
            <Button type="button" onClick={() => void salvar()} disabled={atualizarSetor.isPending || !hasMudanca}>
              {atualizarSetor.isPending ? 'Salvando…' : 'Salvar'}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          <p className="text-xs font-semibold tracking-wide text-text-muted uppercase">Cor</p>
          <p className="text-sm text-text-secondary">{setor.cor ?? 'Nenhuma escolhida'}</p>
        </div>
      )}

      {/* As categorias do setor — requisito, não extra (spec B4). MESMO
          componente que `AbaSetores` já usa, reaproveitado por inteiro. */}
      <CategoriasDoSetor
        espacoId={espacoId}
        setorId={setor.id}
        nomeSetor={setor.nome}
        souDono={souDono}
        meuSetorId={meuSetorId}
        meuEscopo={meuEscopo}
      />

      {souDono && (
        <div className="border-t border-border-glass pt-4">
          {erroApagar && (
            <p role="alert" className="mb-2 text-sm text-negative">
              {erroApagar}
            </p>
          )}
          <Button type="button" variant="ghost" onClick={() => setParaApagar(true)}>
            <Trash2 size={14} aria-hidden />
            Apagar setor
          </Button>
        </div>
      )}

      <ConfirmDialog
        open={paraApagar}
        onClose={() => setParaApagar(false)}
        onConfirm={() => void confirmarApagar()}
        titulo={`Apagar "${setor.nome}"?`}
        descricao="Isto apaga o setor. Se pessoas, lançamentos, categorias, orçamentos ou metas ainda estiverem vinculados a ele, a exclusão é recusada — mova ou remova o que estiver usando o setor antes de tentar de novo."
        confirmLabel="Apagar setor"
      />
    </div>
  );
}
