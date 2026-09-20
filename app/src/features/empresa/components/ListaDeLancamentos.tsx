import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowDownCircle, ArrowUpCircle, Check, CheckCircle2, Clock, Info, Paperclip } from 'lucide-react';
import { Badge, Button, GlassCard, Icone, cn } from '../../../components/ui';
import { agruparPorDia } from '../../gastos/components/ListaGastos';
import { formatBRL, formatDiaMes } from '../../../lib/format';
import { MOTIVO_SEM_SALDO, motivoDoFaceTravado, motivoDoTipoTravado } from '../../../lib/regrasDeTitulo';
import { useCategorias, useTransacoes } from '../../../lib/hooks';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { subirNota } from '../../../lib/services/anexos';
import { queryKeys } from '../../../lib/query-keys';
import type { FiltroTransacoes } from '../../../lib/services';
import type { Categoria, OrigemTransacao, Transacao } from '../../../types';
import type { NovoGastoInput } from '../../gastos/useGastosData';
import { CelulaEditavel } from './CelulaEditavel';

const ORIGEM_LABEL: Record<Exclude<OrigemTransacao, 'manual'>, string> = {
  notificacao: 'Automático',
  boleto: 'Boleto',
  banco: 'Banco',
};

export interface AcaoDeLinha {
  rotulo: string;
  aoClicar: (t: Transacao) => void;
}

/**
 * 🔴 C DA RODADA 2 — O TRIPWIRE DE TIPO. `edicaoInline` e `guardaDoFace` andam
 * JUNTOS: quem oferece a célula editável do valor tem de dizer, para cada
 * linha, quanto dela já foi baixado. A rodada 1 fechou o furo só no bloco 2 de
 * Contas (`modoTitulo`); Lançamentos desenhava a MESMA célula, com a mesma
 * gravação em `transacoes.valor`, e continuou aberta — um título com baixa
 * aparece lá porque é `transacoes` com `efetivada = false`.
 *
 * Aqui a regra deixa de depender de alguém lembrar: uma tela nova que passe
 * `edicaoInline` sem `guardaDoFace` **não compila**. Regex não pega isso; o
 * compilador pega.
 *
 * 🔴 A3 (revisão externa): o MESMO saldo governa o botão de TIPO. O banco
 * deriva o sinal de toda baixa do `tipo` atual do título; trocá-lo com baixa
 * inverte dinheiro que já andou. Por isso `guardaDoFace` decide as duas células
 * (face e tipo), e a troca em si sai por `corrigirTipo` da porta guardada.
 */
export interface GuardaDoFace {
  /**
   * O saldo DA VIEW `titulos_em_aberto` para esta linha, ou `undefined` quando
   * a tela não sabe (a view não devolveu a linha, a leitura falhou, ainda está
   * carregando). `undefined` FECHA a célula — fail-closed.
   */
  saldoDe: (t: Transacao) => number | undefined;
}

interface PropsBase {
  filtro: FiltroTransacoes;
  /** Frase mostrada quando não há nada — específica da tela, nunca genérica. */
  vazio: string;
  /** `data-testid` do total, para o teste ancorar sem depender de texto solto. */
  idDoTotal: string;
  acao?: AcaoDeLinha;
  /**
   * Task 2 (Volt Empresa, ruling do controlador): quando presente, a lista
   * renderiza ESTES itens em vez de buscar sozinha via `useTransacoes(filtro)`
   * — `filtro` continua obrigatório (mantém a assinatura estável) mas é
   * ignorado nesse modo, e a busca própria fica DESLIGADA (`useTransacoes`
   * recebe `enabled: false`, não some — regra dos Hooks). Existe porque
   * `LancamentosPage` já tem os itens do MÊS/quinzena/categoria filtrados
   * via `useGastosData` + filtragem local (a quinzena não é expressável em
   * `FiltroTransacoes`) — pedir de novo aqui duplicaria a busca e destoaria
   * do que a página já decidiu mostrar. Opt-in: `PendenciasPage` não passa
   * isto, então continua buscando por conta própria, ZERO mudança de
   * comportamento para ela.
   */
  itensPreCarregados?: Transacao[];
  /**
   * Task 4 (Onda A, spec §5 decisão f) introduziu esta prop DEGRADADA: o
   * clipe abaixo ficava sempre `disabled`, com um aviso fixo "em breve",
   * porque o bucket `notas`/as policies de `storage.objects` ainda não
   * existiam em produção. Task 1 (dívida 26, 25/08) religou: o gate caiu (o
   * SQL foi aplicado em 25/08, ver o relatório desta task), então o clipe
   * agora aciona um `<input type="file">` oculto e chama `subirNota`
   * (`lib/services/anexos.ts`) de verdade. Opt-in da MESMA família de
   * `edicaoInline`/`itensPreCarregados` (ausente = nenhuma linha muda,
   * `PendenciasPage` continua sem passar isto). `aoAbrirDetalhes` continua
   * abrindo `DrawerDetalhes` via o botão separado "Ver detalhes".
   */
  anexos?: {
    aoAbrirDetalhes: (t: Transacao) => void;
  };
  /**
   * Task 8 (Onda C, spec §6, dor 4 do dono: "criei um setor e ele não aparece
   * em lugar nenhum") — MESMA família opt-in de `itensPreCarregados`/
   * `edicaoInline`/`anexos` acima: ausente, nenhuma linha muda (render
   * idêntico a antes desta task); presente, toda linha com `setor_id`
   * não-nulo ganha um chip pequeno com o NOME do setor (nunca o uuid cru).
   * Uma linha com `setor_id` que não bate com nenhum item desta lista (setor
   * apagado, ou a lista ainda não chegou) fica SEM chip — mesma disciplina de
   * `GastoPorSetor.tsx` (nunca mostrar id cru), só que aqui "não achei"
   * escolhe desenhar nada em vez de "Setor removido": a linha cabe pouco
   * espaço e o chip é decoração, não a informação central da linha.
   */
  setores?: Array<{ id: string; nome: string }>;
  /**
   * Ajustes pós-teste (02/09): "posso ALTERAR esta linha?" — o espelho de
   * exibição da policy `transacoes_update` (`podeEditarTransacao`,
   * `lib/permissoes.ts`). Quando devolve `false` para uma linha, ela é
   * desenhada SÓ LEITURA: nada de `CelulaEditavel`/seletor de categoria,
   * nem o par tipo/pendência, nem o clipe de anexo, nem a `acao`
   * ("Conferir") — tudo o que por baixo é o MESMO UPDATE que o RLS
   * recusaria com 0 linhas (PGRST116). "Ver detalhes" fica (é leitura).
   * Ausente = sempre `true` (mesma família opt-in das props acima).
   */
  podeEditar?: (t: Transacao) => boolean;
  /**
   * Fase FitaCaixa (02/09): o `id` da linha a DESTACAR — quem chega por
   * `/empresa/lancamentos?item=<id>` (clique na fita do Painel) vê a linha
   * rolada até o centro e com um anel na cor do Volt por ~2 s. Toda linha
   * ganha `data-id` para o destino achá-la. Ausente = nada muda.
   */
  destacarId?: string | null;
  /**
   * T21 (fase Contas, bloco 2 da tela de Contas): as linhas são TÍTULOS da
   * view `titulos_em_aberto`, não `transacoes` — mesma família opt-in das
   * props acima (ausente, nenhuma linha muda).
   *
   * 🔴 Presente, o número que a linha mostra é o SALDO (`saldoDe`), nunca o
   * valor de face: um título de R$ 300 com R$ 100 já baixados deve R$ 200, e
   * é isso que "a pagar" quer dizer (spec §4.2). Quando a baixa foi parcial a
   * linha diz o face ao lado ("de R$ 300,00"), para ninguém achar que o título
   * encolheu.
   *
   * 🔴 C1 da revisão final: a célula EDITÁVEL do face existe SÓ enquanto o
   * título não tem baixa (`faceEhEditavel`). Com baixa, o face vira texto e a
   * linha diz por quê — corrigi-lo ali mudaria o saldo de dinheiro que já
   * andou, e o saldo pode ir a negativo sem nenhum erro do banco.
   *
   * 🔴 NENHUMA SOMA DE LINHA: o total de cada dia some, e o rodapé mostra
   * `total` — o número que o BANCO apurou (`titulos_por_faixa`). Somar os
   * itens aqui cairia no teto de 1.000 linhas do PostgREST em silêncio.
   * `total` ausente = rodapé sem total (nunca um total inventado).
   *
   * A view não projeta `categoria_id` nem `origem`: a linha não mostra
   * categoria nem selo de origem, em vez de mostrar "Sem categoria" para um
   * título que tem categoria — e o seletor de categoria some junto, porque
   * gravaria por cima de um valor que a tela nunca leu.
   */
  modoTitulo?: {
    saldoDe: (t: Transacao) => number;
    /**
     * T21 rodada 1: a porta da BAIXA é outra que a da edição. O "Conferir" e o
     * interruptor de pendência são baixa/estorno (`baixar_titulo`, 0067), e
     * aparecem por ESTE predicado — nunca por `podeEditar`, que espelha a
     * policy de UPDATE de `transacoes` e continua governando as células de
     * descrição, data, valor e tipo.
     */
    podeBaixar: (t: Transacao) => boolean;
    total?: number;
    /**
     * T22 rodada 1 (I4): a baixa COM DETALHES — parcial, juros, multa,
     * desconto, outra conta ou outra data. Aparece ao lado da `acao` e pela
     * MESMA porta (`podeBaixar`); abre o `DialogoDeBaixa`.
     */
    acaoDetalhada?: AcaoDeLinha;
    /** T22 rodada 3: a baixa desta linha está em andamento — desabilita a ação, o interruptor e a baixa detalhada (duplo clique). */
    ocupado?: (t: Transacao) => boolean;
  };
}

/**
 * O par indissociável (ver `GuardaDoFace`): oferecer a edição inline OBRIGA a
 * dizer o saldo de cada linha. O docblock de `edicaoInline` que morava na
 * interface base está preservado aqui.
 *
 * `edicaoInline` (Task 3, Volt Empresa, spec §5): descrição/valor/data de cada
 * linha viram `CelulaEditavel` (clique → `<input>`) e a categoria vira um
 * `<select>` inline no clique — a lista deixa de precisar de um modal para
 * editar. `aoEditar` recebe só os campos que o USUÁRIO tocou; quem monta o
 * `NovoGastoInput` completo (os 5 campos-base, reenviando idempotente o que
 * não mudou) é o consumidor. Opt-in: ausente (o Painel, as vistas de leitura)
 * não muda NENHUM hunk de render.
 *
 * FIX ROUND (24/08, ordem do dono): a Task 3 tirou o `AddGastoDialog` de
 * `LancamentosPage` e, com ele, o ÚNICO caminho de UI para trocar `tipo`
 * (entrada/saída) ou `pendente` (efetivada) de um lançamento JÁ EXISTENTE.
 * Fechado aqui: cada linha ganha um botão compacto de tipo (cicla
 * saída/entrada) e um `role="switch"` de pendência, ambos dentro deste MESMO
 * `edicaoInline` — chamam `aoEditar(id, { tipo })`/`aoEditar(id, { pendente })`.
 */
type ComEdicaoInline = {
  edicaoInline: { aoEditar: (id: string, campos: Partial<NovoGastoInput>) => void };
  guardaDoFace: GuardaDoFace;
};

/** Sem edição inline não há célula de valor: não há o que guardar. */
type SemEdicaoInline = { edicaoInline?: undefined; guardaDoFace?: undefined };

export type ListaDeLancamentosProps = PropsBase & (ComEdicaoInline | SemEdicaoInline);

/**
 * Select de categoria que só aparece ao clicar — mesmo espírito de
 * `CelulaEditavel`, mas com opções fixas (não cabe no formato
 * texto/dinheiro/data dela), então fica local a este arquivo em vez de
 * genérico.
 */
function SeletorCategoriaInline({
  categoriaAtual,
  categoriaId,
  categorias,
  rotulo,
  aoEditar,
}: {
  categoriaAtual: Categoria | undefined;
  categoriaId: string | null;
  categorias: Categoria[];
  rotulo: string;
  aoEditar: (novoId: string) => void;
}) {
  const [editando, setEditando] = useState(false);
  const selectRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    if (editando) selectRef.current?.focus();
  }, [editando]);

  if (editando) {
    return (
      <select
        ref={selectRef}
        aria-label={rotulo}
        defaultValue={categoriaId ?? ''}
        onChange={(e) => {
          const novo = e.target.value;
          setEditando(false);
          if (novo !== (categoriaId ?? '')) aoEditar(novo);
        }}
        onBlur={() => setEditando(false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setEditando(false);
        }}
        className="h-11 w-full min-w-0 rounded-control border border-accent bg-surface px-2 text-xs text-text-primary outline-none focus:ring-2 focus:ring-accent/40"
      >
        <option value="">Sem categoria</option>
        {categorias.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
          </option>
        ))}
      </select>
    );
  }

  return (
    <button
      type="button"
      aria-label={rotulo}
      onClick={() => setEditando(true)}
      className="flex h-11 w-full min-w-0 items-center truncate rounded-control px-1 text-left text-xs text-text-muted hover:bg-surface-hover hover:text-text-primary focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
    >
      {categoriaAtual?.nome ?? 'Sem categoria'}
    </button>
  );
}

/**
 * Clipe de anexar nota fiscal de UMA linha (Task 1, dívida 26). Aciona um
 * `<input type="file">` oculto (`sr-only`, associado por `ref` — mesmo
 * truque de "botão que abre o seletor nativo" que qualquer upload em React
 * precisa) e chama `subirNota(espacoId, transacaoId, arquivo)`
 * (`lib/services/anexos.ts`, já pronta e testada — esta função só a invoca).
 * Erro vira mensagem inline (`role="alert"`, mesmo padrão de
 * `PessoasPage.tsx`), nunca `alert()` do navegador. Local a este arquivo
 * (não em `components/ui`) porque conhece o domínio "transação/espaço", que
 * não é genérico o bastante para virar componente compartilhado.
 *
 * I4 da revisão final do branch: `subirNota` é chamada direto do serviço
 * (`lib/services/anexos.ts`), fora de qualquer mutation do TanStack Query —
 * sem isto, a query de transações cacheada nunca sabia que `boleto_url`
 * mudou, e abrir o drawer depois mostrava "Anexar nota fiscal" como se nada
 * tivesse subido. `queryClient.invalidateQueries` na MESMA chave que
 * `useTransacoes` usa (`queryKeys.transacoes.porEspaco`) força o refetch; um
 * ícone de check por 2s dá o feedback de sucesso que a lista não tinha
 * nenhum.
 */
function ClipeDeAnexo({ transacao, espacoId }: { transacao: Transacao; espacoId: string | null }) {
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState(false);
  const queryClient = useQueryClient();

  async function aoSelecionarArquivo(evento: ChangeEvent<HTMLInputElement>) {
    const arquivo = evento.target.files?.[0];
    // Limpa o `value` já aqui: sem isso, escolher o MESMO arquivo de novo
    // (ex.: depois de corrigir um erro) não dispararia `onChange` de novo.
    evento.target.value = '';
    if (!arquivo || !espacoId) return;

    setErro(null);
    setSucesso(false);
    setEnviando(true);
    try {
      await subirNota(espacoId, transacao.id, arquivo);
      await queryClient.invalidateQueries({ queryKey: queryKeys.transacoes.porEspaco(espacoId) });
      setSucesso(true);
      setTimeout(() => setSucesso(false), 2000);
    } catch (erroCapturado) {
      setErro(erroCapturado instanceof Error ? erroCapturado.message : 'Não consegui enviar o anexo agora. Tente de novo.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="relative flex items-center">
      {/* FIX (regressão de 98985a0): a caixa tocável precisa ser o `<label>`
          — mesmo padrão de `DrawerDetalhes.tsx` (seção "Anexo") — e não um
          `<button>` irmão do `<input>` associado só por `ref`. O helper de
          piso tocável (`tests/visual/helpers/piso.ts`, Regra 3) mede um
          `input[sr-only]` PELO `<label>` ancestral; sem essa relação de DOM
          ele media o `<input>` de 1px direto. `aria-label` fica no
          `<input>` (não no `<label>`, que não tem texto visível aqui —
          só o ícone, decorativo) para o nome acessível do controle
          continuar sendo "Anexar nota fiscal de <descrição>". */}
      <label
        aria-disabled={enviando}
        className={cn(
          'flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-control border border-border-glass',
          'text-text-secondary hover:bg-surface-hover hover:text-text-primary',
          'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent has-[:focus-visible]:outline-offset-2',
          enviando && 'pointer-events-none cursor-wait opacity-60',
        )}
      >
        {sucesso ? <Check size={16} aria-hidden className="text-positive" data-testid="anexo-sucesso" /> : <Paperclip size={16} aria-hidden />}
        <input
          type="file"
          accept="image/*,application/pdf"
          aria-label={`Anexar nota fiscal de ${transacao.descricao || 'lançamento'}`}
          disabled={enviando}
          className="sr-only"
          onChange={aoSelecionarArquivo}
        />
      </label>
      {erro ? (
        <p
          role="alert"
          className="absolute top-full left-1/2 z-10 mt-1 w-40 -translate-x-1/2 rounded-control border border-negative/40 bg-surface-strong px-2 py-1 text-xs text-negative shadow-glass-lg"
        >
          {erro}
        </p>
      ) : null}
    </div>
  );
}

/**
 * A lista que serve Lançamentos, A pagar, A receber, Conferência e (Task 3)
 * Pendências — cada uma só muda o `filtro` (via `FiltroTransacoes` da
 * Task 1), a frase de vazio e a `acao` por linha. A API de props não mudou
 * na Task 3: as 4 telas de sempre continuam passando exatamente o mesmo.
 *
 * Enriquecimento da Task 3 (achado: esta era a lista mais "crua" do produto,
 * comparada a `ListaGastos.tsx`) — mesma gramática visual dela agora:
 * sinal+cor por tipo, ícone+cor da categoria (mesmo lookup, copiado dali),
 * agrupamento por dia via `agruparPorDia` (exportada de lá para não
 * duplicar), `GlassCard` como superfície, `.num font-dado` para dinheiro.
 */
export function ListaDeLancamentos({
  filtro,
  vazio,
  idDoTotal,
  acao,
  itensPreCarregados,
  edicaoInline: edicaoInlineDaLista,
  guardaDoFace,
  anexos,
  setores,
  podeEditar,
  destacarId,
  modoTitulo,
}: ListaDeLancamentosProps) {
  const buscaPropriaHabilitada = itensPreCarregados === undefined;
  const {
    data: itensDaBusca,
    isPending,
    isError,
  } = useTransacoes(filtro, { enabled: buscaPropriaHabilitada });
  const itens = itensPreCarregados ?? itensDaBusca;
  const { data: categorias } = useCategorias();
  const { espacoId } = useEspacoAtivo();

  const categoriaPorId = useMemo(
    () => new Map<string, Categoria>((categorias ?? []).map((c) => [c.id, c])),
    [categorias],
  );

  // Task 8: só existe quando `setores` foi passado — ausente, o Map fica
  // vazio e nenhuma linha encontra setor nenhum (equivalente a nunca desenhar
  // o chip), sem precisar de um `if` extra no JSX abaixo.
  const setorPorId = useMemo(
    () => new Map<string, string>((setores ?? []).map((s) => [s.id, s.nome])),
    [setores],
  );

  // Centavos inteiros: soma em float diverge do numeric exato do Postgres.
  const total = useMemo(
    () => (itens ?? []).reduce((s, t) => s + Math.round(t.valor * 100), 0) / 100,
    [itens],
  );

  const grupos = useMemo(() => agruparPorDia(itens ?? []), [itens]);

  if (buscaPropriaHabilitada && isPending) {
    return (
      <GlassCard padding="none">
        <p className="p-4 text-sm text-text-muted">Carregando lançamentos…</p>
      </GlassCard>
    );
  }

  if (buscaPropriaHabilitada && isError) {
    return (
      <GlassCard padding="none">
        <p className="p-4 text-sm text-text-muted">Não consegui carregar agora. Recarregue a página.</p>
      </GlassCard>
    );
  }

  if (!itens || itens.length === 0) {
    return (
      <GlassCard padding="none">
        <p className="p-4 text-sm text-text-muted">{vazio}</p>
      </GlassCard>
    );
  }

  return (
    <GlassCard padding="none">
      <div className="flex flex-col divide-y divide-border-glass">
        {grupos.map((grupo) => (
          <section key={grupo.data} aria-label={`Lançamentos de ${formatDiaMes(grupo.data)}`} className="p-4">
            <div className="mb-2 flex items-center gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
                {formatDiaMes(grupo.data)}
              </h3>
              {modoTitulo ? null : (
                <span className="num font-dado ml-auto text-xs font-semibold text-text-muted">
                  {formatBRL(grupo.total)}
                </span>
              )}
            </div>
            <ul className="flex flex-col divide-y divide-border-glass">
              {grupo.itens.map((t) => {
                const categoria = t.categoria_id ? categoriaPorId.get(t.categoria_id) : undefined;
                const cor = categoria?.cor ?? '#8A90A6';
                const ehEntrada = t.tipo === 'entrada';
                const nomeDoSetor = t.setor_id ? setorPorId.get(t.setor_id) : undefined;
                // Linha só leitura quando quem olha não pode alterá-la: o
                // `edicaoInline` e o clipe viram `undefined` SÓ para esta
                // linha, e os ramos `: (` de sempre desenham o texto.
                const editavel = podeEditar ? podeEditar(t) : true;
                const edicaoInline = editavel ? edicaoInlineDaLista : undefined;
                // T21 rodada 1: em `modoTitulo` a ação e o interruptor seguem a
                // porta da baixa; fora dele, a de edição (como sempre).
                const baixavel = modoTitulo ? modoTitulo.podeBaixar(t) : editavel;
                const interruptor = baixavel ? edicaoInlineDaLista : undefined;
                // 🔴 C da rodada 2: o veredito do FACE, da regra de DOMÍNIO
                // (`lib/regrasDeTitulo`), vale nas DUAS listas -- no bloco 2 de
                // Contas e em Lançamentos. `null` = pode editar; qualquer outra
                // coisa é o motivo, e a célula vira texto.
                const faceTravado = edicaoInline
                  ? motivoDoFaceTravado(t.valor, guardaDoFace?.saldoDe(t))
                  : null;
                //  A trava EXPLICADA é só a que a pessoa pode resolver ("estorne
                //  antes"). "Ainda não sei o saldo" é o estado normal enquanto a
                //  leitura da view não chega: ali a célula fecha do mesmo jeito
                //  (fail-closed), mas em SILÊNCIO — a linha fica igual a uma
                //  linha sem permissão de editar, em vez de piscar um aviso que
                //  se desfaz sozinho um instante depois.
                const explicaTrava = faceTravado !== null && faceTravado !== MOTIVO_SEM_SALDO;
                //  🔴 A3 (revisão externa): o TIPO segue a mesma regra do face, pelo
                //  mesmo motivo — o banco deriva o sinal de TODAS as baixas do `tipo`
                //  atual do título, e trocá-lo com baixa inverte dinheiro que já
                //  andou. `null` = o botão existe; senão ele fecha, e a linha diz
                //  por quê (só quando a pessoa pode resolver: "não sei o saldo"
                //  fecha em silêncio visual, com o motivo no tooltip).
                const tipoTravado = edicaoInline
                  ? motivoDoTipoTravado(t.valor, guardaDoFace?.saldoDe(t))
                  : null;
                const explicaTipo = tipoTravado !== null && tipoTravado !== MOTIVO_SEM_SALDO;
                return (
                  <li
                    key={t.id}
                    data-id={t.id}
                    data-destacado={destacarId === t.id ? 'true' : undefined}
                    className={cn(
                      'flex items-center gap-3 py-3 first:pt-0 last:pb-0',
                      // T21: em `modoTitulo` a linha QUEBRA no celular (o botão
                      // "Conferir" desce) em vez de estourar a página em 320px.
                      modoTitulo && 'flex-wrap',
                      'rounded-glass-sm transition-[box-shadow] duration-[var(--duration-base)] motion-reduce:transition-none',
                      destacarId === t.id && 'ring-2 ring-accent ring-offset-2 ring-offset-surface',
                    )}
                  >
                    <span
                      aria-hidden
                      className="flex size-10 shrink-0 items-center justify-center rounded-glass-sm"
                      style={{ backgroundColor: `${cor}24`, boxShadow: `inset 0 0 0 1px ${cor}40` }}
                    >
                      <Icone nome={categoria?.icone ?? 'tag'} size={18} style={{ color: cor }} />
                    </span>
                    <div className="min-w-0 flex-1">
                      {edicaoInline ? (
                        <CelulaEditavel
                          valor={t.descricao}
                          formato="texto"
                          rotulo={`Descrição de ${t.descricao || 'lançamento'}`}
                          aoGravar={(novo) => edicaoInline.aoEditar(t.id, { descricao: novo })}
                        />
                      ) : (
                        <p className="truncate text-sm font-medium text-text-primary">
                          {t.descricao || 'Sem descrição'}
                        </p>
                      )}
                      {edicaoInline ? (
                        <div className="flex items-center gap-2">
                          {/* T21: título da view não traz `categoria_id` — sem seletor. */}
                          {modoTitulo ? null : (
                            <div className="min-w-0 flex-1">
                              <SeletorCategoriaInline
                                categoriaAtual={categoria}
                                categoriaId={t.categoria_id}
                                categorias={categorias ?? []}
                                rotulo={`Categoria de ${t.descricao || 'lançamento'}`}
                                aoEditar={(novoId) =>
                                  edicaoInline.aoEditar(t.id, { categoria_id: novoId === '' ? null : novoId })
                                }
                              />
                            </div>
                          )}
                          <div className="w-28 shrink-0">
                            <CelulaEditavel
                              valor={t.data}
                              formato="data"
                              rotulo={`Data de ${t.descricao || 'lançamento'}`}
                              aoGravar={(novo) => edicaoInline.aoEditar(t.id, { data: novo })}
                            />
                          </div>
                        </div>
                      ) : modoTitulo ? null : (
                        <p className="truncate text-xs text-text-muted">{categoria?.nome ?? 'Sem categoria'}</p>
                      )}
                      {nomeDoSetor ? (
                        <span className="mt-1 inline-flex w-fit max-w-full items-center truncate rounded-pill bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent-strong">
                          {nomeDoSetor}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      {modoTitulo ? (
                        // T21: o número da linha é o SALDO; o face é secundário
                        // (e é ele que a célula editável grava).
                        //
                        // 🔴 C1 da revisão final: a célula do face só existe
                        // enquanto o título NÃO tem baixa. Com baixa, corrigir o
                        // face muda o saldo por baixo do dinheiro que já andou —
                        // e o banco não tem rede nenhuma contra isso. Aí ela vira
                        // texto, com o motivo em linguagem de gente ao lado.
                        <>
                          <span
                            data-saldo
                            className={cn('num font-dado text-sm font-semibold', ehEntrada ? 'text-positive' : 'text-negative')}
                          >
                            {ehEntrada ? '+' : '−'} {formatBRL(modoTitulo.saldoDe(t))}
                          </span>
                          {edicaoInline && faceTravado === null ? (
                            <span className="num font-dado flex items-center gap-1 text-xs text-text-secondary">
                              <span aria-hidden>face</span>
                              <span className="min-w-24 [&>input]:w-24">
                                <CelulaEditavel
                                  valor={String(t.valor)}
                                  formato="dinheiro"
                                  rotulo={`Valor de face de ${t.descricao || 'lançamento'}`}
                                  aoGravar={(novo) => edicaoInline.aoEditar(t.id, { valor: Number(novo) })}
                                />
                              </span>
                            </span>
                          ) : modoTitulo.saldoDe(t) < t.valor ? (
                            <span
                              data-face-travada={edicaoInline ? '' : undefined}
                              className="flex flex-wrap items-baseline justify-end gap-x-1 text-xs text-text-secondary"
                            >
                              <span className="num font-dado">de {formatBRL(t.valor)}</span>
                              {explicaTrava ? <span className="text-text-muted">· {faceTravado}</span> : null}
                            </span>
                          ) : null}
                        </>
                      ) : edicaoInline ? (
                        <span
                          className={cn(
                            'num font-dado flex items-center gap-1 text-sm font-semibold',
                            ehEntrada ? 'text-positive' : 'text-negative',
                          )}
                        >
                          <span aria-hidden>{ehEntrada ? '+' : '−'}</span>{' '}
                          {/* `min-w-24`, não `w-24`: com largura FIXA de 96px
                              qualquer valor de quatro dígitos ("R$ 1.000,00" já
                              tem 100px em JetBrains Mono 14px + `px-1`) perdia
                              o último dígito -- "R$ 12.000,0" na produção
                              (auditoria visual de 01/09). Em leitura a coluna
                              cresce com o valor; em edição o `<input>` (que é
                              `w-full`, e num pai de largura automática viraria
                              ~211px) fica nos MESMOS 96px de antes, medido. */}
                          {/* 🔴 C da rodada 2: em Lançamentos a MESMA célula
                              gravava `transacoes.valor` sem regra nenhuma, e um
                              título COM baixa aparece nesta lista (é
                              `transacoes` com `efetivada = false`). O veredito
                              de domínio decide, aqui também. */}
                          {faceTravado === null ? (
                            <span className="min-w-24 [&>input]:w-24">
                              <CelulaEditavel
                                valor={String(t.valor)}
                                formato="dinheiro"
                                rotulo={`Valor de ${t.descricao || 'lançamento'}`}
                                aoGravar={(novo) => edicaoInline.aoEditar(t.id, { valor: Number(novo) })}
                              />
                            </span>
                          ) : explicaTrava ? (
                            <span data-face-travada className="num font-dado flex flex-wrap items-baseline gap-x-1">
                              {formatBRL(t.valor)}
                              <span className="font-sans text-xs font-normal text-text-muted">· {faceTravado}</span>
                            </span>
                          ) : (
                            //  Saldo ainda desconhecido: o MESMO desenho de uma
                            //  linha só-leitura, sem célula e sem aviso.
                            formatBRL(t.valor)
                          )}
                        </span>
                      ) : (
                        <span
                          className={cn('num font-dado text-sm font-semibold', ehEntrada ? 'text-positive' : 'text-negative')}
                        >
                          {ehEntrada ? '+' : '−'} {formatBRL(t.valor)}
                        </span>
                      )}
                      {edicaoInline || interruptor ? (
                        <div className="flex items-center gap-1">
                          {edicaoInline ? (
                          <>
                          {/* Tipo: botão único que CICLA saída↔entrada (em vez
                              do par Saída/Entrada de `LinhaRapidaLancamento`)
                              — a linha da tabela tem menos largura que a
                              coluna dedicada da linha rápida de criação; um
                              controle de 44px em vez de dois cobre o mesmo
                              piso tocável gastando metade do espaço. */}
                          {tipoTravado === null ? (
                            <button
                              type="button"
                              aria-label={ehEntrada ? 'Marcar como saída' : 'Marcar como entrada'}
                              onClick={() =>
                                // A categoria escolhida pertence ao outro conjunto
                                // (despesa × receita) -- mesma cautela de
                                // `LinhaRapidaLancamento.trocarTipo`: limpa
                                // `categoria_id` na MESMA edição, nunca deixa a
                                // categoria antiga sobreviver à troca de tipo
                                // (achado #3 da revisão final).
                                edicaoInline.aoEditar(t.id, {
                                  tipo: ehEntrada ? 'saida' : 'entrada',
                                  categoria_id: null,
                                })
                              }
                              className={cn(
                                'flex h-11 w-11 shrink-0 items-center justify-center rounded-control border',
                                'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                                ehEntrada
                                  ? 'border-transparent bg-positive-soft text-positive'
                                  : 'border-transparent bg-negative-soft text-negative',
                              )}
                            >
                              {ehEntrada ? (
                                <ArrowUpCircle size={18} aria-hidden />
                              ) : (
                                <ArrowDownCircle size={18} aria-hidden />
                              )}
                            </button>
                          ) : (
                            //  Fechado: o mesmo ícone, sem ser botão (não há o que
                            //  clicar). O motivo vai no tooltip e no nome acessível.
                            <span
                              role="img"
                              data-tipo-fechado
                              aria-label={`${ehEntrada ? 'Entrada' : 'Saída'} — ${tipoTravado}`}
                              title={tipoTravado}
                              className={cn(
                                'flex h-11 w-11 shrink-0 items-center justify-center rounded-control border opacity-60',
                                ehEntrada
                                  ? 'border-transparent bg-positive-soft text-positive'
                                  : 'border-transparent bg-negative-soft text-negative',
                              )}
                            >
                              {ehEntrada ? (
                                <ArrowUpCircle size={18} aria-hidden />
                              ) : (
                                <ArrowDownCircle size={18} aria-hidden />
                              )}
                            </span>
                          )}
                          </>
                          ) : null}
                          {interruptor ? (
                          <>
                          {/* Pendência: mesmo padrão `role="switch"` que
                              `LinhaRapidaLancamento` já usa na criação —
                              mesmos rótulos ("Ainda não foi recebido"/"Ainda
                              não foi pago"), só sem o texto "Pendente" ao
                              lado (não cabe na linha da tabela; o
                              `aria-label` carrega o significado). */}
                          <button
                            type="button"
                            role="switch"
                            aria-checked={!t.efetivada}
                            aria-label={ehEntrada ? 'Ainda não foi recebido' : 'Ainda não foi pago'}
                            disabled={modoTitulo?.ocupado?.(t) ?? false}
                            onClick={() => interruptor.aoEditar(t.id, { pendente: t.efetivada })}
                            className={cn(
                              'flex h-11 w-11 shrink-0 items-center justify-center rounded-control border',
                              'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                              !t.efetivada
                                ? 'border-transparent bg-accent-soft text-accent-strong'
                                : 'border-border-glass bg-surface text-text-secondary hover:bg-surface-hover',
                            )}
                          >
                            {!t.efetivada ? <Clock size={18} aria-hidden /> : <CheckCircle2 size={18} aria-hidden />}
                          </button>
                          </>
                          ) : null}
                        </div>
                      ) : null}
                      {explicaTipo ? (
                        <span data-tipo-travado className="max-w-56 text-right text-xs text-text-muted">
                          tipo: {tipoTravado}
                        </span>
                      ) : null}
                      {!modoTitulo && t.origem !== 'manual' ? (
                        <Badge variant="neutral" className="py-0.5">
                          {ORIGEM_LABEL[t.origem]}
                        </Badge>
                      ) : null}
                    </div>
                    {anexos ? (
                      <div className="flex shrink-0 items-center gap-1">
                        {/* O clipe é um UPDATE em `transacoes` (`boleto_url`) por
                            baixo — mesma policy que a edição; "Ver detalhes" é
                            só leitura e fica para todo mundo. */}
                        {editavel ? <ClipeDeAnexo transacao={t} espacoId={espacoId} /> : null}
                        <button
                          type="button"
                          aria-label={`Ver detalhes de ${t.descricao || 'lançamento'}`}
                          onClick={() => anexos.aoAbrirDetalhes(t)}
                          className={cn(
                            'flex h-11 w-11 shrink-0 items-center justify-center rounded-control border border-border-glass',
                            'text-text-secondary hover:bg-surface-hover hover:text-text-primary',
                            'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                          )}
                        >
                          <Info size={16} aria-hidden />
                        </button>
                      </div>
                    ) : null}
                    {acao && baixavel ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="md"
                        disabled={modoTitulo?.ocupado?.(t) ?? false}
                        onClick={() => acao.aoClicar(t)}
                      >
                        {acao.rotulo}
                      </Button>
                    ) : null}
                    {modoTitulo?.acaoDetalhada && baixavel ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="md"
                        disabled={modoTitulo.ocupado?.(t) ?? false}
                        onClick={() => modoTitulo.acaoDetalhada?.aoClicar(t)}
                        aria-label={`${modoTitulo.acaoDetalhada.rotulo} de ${t.descricao || 'título sem descrição'}`}
                      >
                        {modoTitulo.acaoDetalhada.rotulo}…
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      {/* T21: em `modoTitulo` o rodapé é o total do BANCO, ou nenhum. */}
      {modoTitulo && modoTitulo.total === undefined ? null : (
        <div className="flex justify-between border-t border-border-glass p-4 text-sm font-semibold text-text-primary">
          <span>{modoTitulo ? 'Total em aberto' : 'Total'}</span>
          <span data-testid={idDoTotal} className="num font-dado">
            {formatBRL(modoTitulo ? modoTitulo.total : total)}
          </span>
        </div>
      )}
    </GlassCard>
  );
}
