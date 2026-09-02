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
import { Button, ICONES_CATEGORIA, Icone, Input, nomeIconeInicial } from '../../../components/ui';
import type { NomeIcone } from '../../../components/ui';
import { corHexValida } from '../../../lib/corSetorValidacao';
import { formatBRL } from '../../../lib/format';
import { useAtualizarSetor, useApagarSetor, useSetores } from '../../../lib/hooks';
import { mensagemDoBanco } from '../../../lib/onboarding';
import type { Escopo } from '../../../lib/permissoes';
import type { EntradaDeSetor, Setor } from '../../../lib/services/hierarquia';
import type { UUID } from '../../../types';
import { CategoriasDoSetor, SeletorDeIcone } from '../components/CategoriasDoSetor';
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
  const iconeInicial = nomeIconeInicial(setor.icone, ICONES_CATEGORIA[0]);
  const [icone, setIcone] = useState<NomeIcone>(iconeInicial);
  const [erroNome, setErroNome] = useState<string | null>(null);
  const [erroCor, setErroCor] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [paraApagar, setParaApagar] = useState(false);
  const [erroApagar, setErroApagar] = useState<string | null>(null);
  // Achado 2 da revisão final de branch inteiro (Task 7): a Task 6 removeu a
  // pill visível "Setor salvo." confiando no toast, mas o toast vive FORA do
  // `role="dialog" aria-modal="true"` deste painel -- leitor de tela
  // tipicamente suprime conteúdo fora do modal focado. `anuncioSucesso`
  // reintroduz só a confirmação para quem usa AT, sem caixa visível
  // nenhuma (`sr-only`), sem repetir o texto para quem enxerga.
  const [anuncioSucesso, setAnuncioSucesso] = useState(false);

  function limparFeedback() {
    if (erro) setErro(null);
    if (anuncioSucesso) setAnuncioSucesso(false);
  }

  async function salvar() {
    const nomeTrim = nome.trim();
    const corTrim = cor.trim();
    // ── OS DOIS CORTES COM A REDE FICAM AQUI ────────────────────────────────
    // Nome vazio (achado M2 da revisão): `setores.nome` é `not null` mas
    // sem CHECK de vazio -- sem este gate, "Salvar" com o campo apagado
    // gravava uma coluna vazia (e uma linha sem rótulo na grade). O caminho
    // de CRIAÇÃO já tem essa guarda (`CriacaoInline.tsx`, "Informe o nome
    // d{o|a} X") -- este é o espelho dela na EDIÇÃO.
    if (nomeTrim === '') {
      setErroNome('Informe o nome do setor.');
      return;
    }
    setErroNome(null);
    // Cor mal formada nunca sai desta função: nenhum `mutateAsync` (logo
    // nenhum `fetch`) é disparado quando `corHexValida` recusa. String vazia
    // é "nenhuma cor escolhida" (mesma regra de `corHexValida`/`Setor.cor`),
    // não um valor a validar como hex.
    if (corTrim !== '' && !corHexValida(corTrim)) {
      setErroCor('Cor inválida — use o formato #RRGGBB (ex.: #7C6FE8).');
      return;
    }
    setErroCor(null);
    setErro(null);
    // `icone` só entra no corpo quando o usuário de fato MUDOU o seletor
    // (achado M3 da revisão): sem isto, quem só editava o NOME de um setor
    // sem ícone escolhido gravava o ícone default (`ICONES_CATEGORIA[0]`)
    // como se tivesse sido uma escolha -- `atualizarSetor` trata campo
    // omitido como UPDATE PARCIAL (`services/hierarquia.ts:123-124`), então
    // omitir aqui é "não mexe nessa coluna", o comportamento certo.
    const entrada: EntradaDeSetor = {
      nome: nomeTrim,
      cor: corTrim === '' ? null : corTrim,
      ...(icone !== iconeInicial ? { icone } : {}),
    };
    try {
      await atualizarSetor.mutateAsync({ setorId: setor.id, entrada });
      setAnuncioSucesso(true);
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
  const iconeMudou = icone !== iconeInicial;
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
            error={erroNome ?? undefined}
            onChange={(e) => {
              limparFeedback();
              setErroNome(null);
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

          {/* Reaproveitado de `CategoriasDoSetor.tsx` (achado M5 da revisão) —
              não uma terceira cópia do mesmo fieldset. */}
          <SeletorDeIcone
            icone={icone}
            cor={corPreview}
            aoMudarIcone={(nomeIcone) => {
              limparFeedback();
              setIcone(nomeIcone);
            }}
          />

          <div className="flex items-center justify-end gap-3">
            {erro && (
              <p role="alert" className="text-sm text-negative">
                {erro}
              </p>
            )}
            {anuncioSucesso && (
              <p role="status" className="sr-only">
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
