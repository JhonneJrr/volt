import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Badge, Button, cn, GlassCard } from '../../../components/ui';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { useCargos, useDefinirAtivoDoMembro, useDefinirCargoDoMembro, useMembros, useSetores, useVinculos } from '../../../lib/hooks';
import { mensagemDoBanco } from '../../../lib/onboarding';
import { ROTULO_ESCOPO } from '../../../lib/permissoes';
import type { Cargo, Setor } from '../../../lib/services/hierarquia';
import type { VinculoDoMembro } from '../../../lib/services/espacos';
import type { MembroDoEspaco, UUID } from '../../../types';
import { DialogoCriarFuncionario } from '../components/DialogoCriarFuncionario';

/** Nome nulo NÃO é caso raro: informar o nome é opcional, e o perfil nasce NULL
 *  (mesmo raciocínio de `features/espacos/components/SecaoMembros.tsx`). */
const SEM_NOME = 'Sem nome ainda';

/** Mesmo vidro do `<select>` de `DialogoCriarFuncionario`, num porte que cabe numa célula de tabela. */
const CLASSE_SELECT_LINHA = cn(
  'h-9 rounded-control border border-border-glass bg-surface px-2.5 text-sm text-text-primary backdrop-blur-xl',
  'transition-[border-color,box-shadow,background-color] duration-[var(--duration-fast)] ease-glass',
  'outline-none focus:border-accent focus:bg-surface-strong focus:ring-2 focus:ring-accent/40',
  'disabled:opacity-60',
);

function nomeVisivel(membro: MembroDoEspaco, usuarioId: UUID | null): string {
  if (membro.nome !== null && membro.nome.trim() !== '') return membro.nome;
  return membro.usuario_id === usuarioId ? 'Você' : SEM_NOME;
}

function Avatar({ nome }: { nome: string }) {
  const letra = nome.trim().charAt(0).toUpperCase() || '?';
  return (
    <span
      aria-hidden
      className="flex size-8 shrink-0 items-center justify-center rounded-pill bg-accent-soft text-xs font-bold text-accent-strong"
    >
      {letra}
    </span>
  );
}

/**
 * "Vê" deixou de ser coluna própria (brief da Task 7, seção 2 — decisão do
 * dono: "essa coluna de vê é desnecessária, pq ela é atrelada ao cargo... se
 * o cargo dela já é setado pelo admin mestre com as permissões corretas?").
 * `escopo` é propriedade do CARGO, não do membro — uma coluna à parte
 * escrevia o mesmo dado duas vezes. Mas o nome do cargo sozinho ("Analista")
 * não responde "quem vê o dinheiro da empresa inteira?", que é pergunta de
 * segurança — por isso o escopo dobra DENTRO da célula do cargo.
 *
 * A linha do DONO nunca terá `cargo_id` — ele passa por cima de toda regra de
 * hierarquia por desenho (0029/0032), então essa coluna mostrava "—" para ele
 * PARA SEMPRE, e foi a primeira coisa que o dono estranhou ao abrir o próprio
 * app. Aqui o texto do dono vem só de `papel`, sem depender de cargo nenhum:
 * "—" não é honesto para quem já tem acesso total.
 */
function textoDaCelulaDeCargo(
  membro: MembroDoEspaco,
  vinculo: VinculoDoMembro | undefined,
  cargos: Cargo[],
): string {
  if (membro.papel === 'dono') return 'Dono · vê e faz tudo';

  const cargoId = vinculo?.cargo_id ?? null;
  const cargo = cargoId === null ? undefined : cargos.find((c) => c.id === cargoId);
  if (!cargo) return 'Sem cargo atribuído';

  const escopoTexto = ROTULO_ESCOPO[cargo.escopo];
  const escopoMinusculo = escopoTexto.charAt(0).toLowerCase() + escopoTexto.slice(1);
  return `${cargo.nome} · ${escopoMinusculo}`;
}

function nomeDoSetor(vinculo: VinculoDoMembro | undefined, setores: Setor[]): string {
  const setorId = vinculo?.setor_id ?? null;
  if (setorId === null) return '—';
  return setores.find((s) => s.id === setorId)?.nome ?? '—';
}

/**
 * Explica o "—" de Setor (achado 1 da revisão — Step 5.1 do brief não tinha
 * chegado). Sem setor não é "faltou preencher": é um estado real, e o `—`
 * cru lia como o dono estranhou ao abrir o próprio app pela primeira vez
 * (`docs/ROADMAP-EMPRESA.md`, PARTE 4).
 */
function tituloDoSetor(vinculo: VinculoDoMembro | undefined): string | undefined {
  return (vinculo?.setor_id ?? null) === null ? 'Ninguém atribuiu esta pessoa a um setor ainda.' : undefined;
}

/**
 * Explica "Sem cargo atribuído" (achado 1 da revisão). O texto do BRIEF
 * ("esta pessoa lança e edita só o que ela mesma fez") descreve os verbos
 * do CARGO PADRÃO — não o estado sem cargo nenhum. Sem `cargo_id`, a policy
 * lê `left join cargos` e casa `permissoes`/`escopo` NULOS: `p_permissao =
 * any(null)` é `null`, nunca `true`, para QUALQUER verbo — é a checagem do
 * próprio `0032:526-541` ("ficam MUDOS ate receberem um cargo"). Usar o
 * texto do brief aqui alegaria uma capacidade que a pessoa não tem; o title
 * abaixo descreve o comportamento real.
 */
function tituloDoCargo(membro: MembroDoEspaco, vinculo: VinculoDoMembro | undefined): string | undefined {
  if (membro.papel === 'dono') return undefined;
  return (vinculo?.cargo_id ?? null) === null
    ? 'Sem cargo: esta pessoa ainda não pode lançar nem editar nada. Um cargo libera o acesso.'
    : undefined;
}

/**
 * Uma linha da tabela — componente próprio (não JSX inline dentro do
 * `.map()`) porque as ações de trocar cargo/setor (achado C2 da auditoria) e
 * de desligar/religar (Task 8) precisam de hook e estado POR PESSOA
 * (`useDefinirCargoDoMembro`/`useDefinirAtivoDoMembro`, o erro de cada uma),
 * e Hooks não podem viver dentro de um callback de `.map()`.
 *
 * `podeEditar` é `souDono && membro.papel !== 'dono'`: só o dono consegue
 * chamar `definir_cargo_do_membro` e `definir_ativo_do_membro` (as duas RPCs
 * recusam qualquer outro chamador com 42501), e a linha do PRÓPRIO dono
 * nunca ganha os `<select>` nem o botão Desligar/Religar — ele não tem cargo
 * por desenho (0029/0032), "trocar o cargo dele" não é uma ação que existe, e
 * `definir_ativo_do_membro` recusaria desligá-lo de qualquer forma (22023,
 * ver `0036_desligar_membro.sql`).
 *
 * O `<select>` fica ABAIXO do texto (`nomeDoSetor`/`textoDaCelulaDeCargo`),
 * nunca no lugar dele: o texto já carrega o escopo por extenso ("Analista ·
 * vê só os lançamentos do setor dela"), informação que a lista de nomes de
 * um `<select>` não consegue expressar tão bem, e trocar o texto por um
 * controle regrediria a leitura que a Task 7 já entregou (e que
 * `hierarquia.spec.ts` prova).
 */
function LinhaDeMembro({
  espacoId,
  membro,
  vinculo,
  cargos,
  setores,
  usuarioId,
  podeEditar,
}: {
  espacoId: UUID;
  membro: MembroDoEspaco;
  vinculo: VinculoDoMembro | undefined;
  cargos: Cargo[];
  setores: Setor[];
  usuarioId: UUID | null;
  podeEditar: boolean;
}) {
  const nome = nomeVisivel(membro, usuarioId);
  const ativo = vinculo?.ativo ?? true;
  const definir = useDefinirCargoDoMembro();
  const definirAtivo = useDefinirAtivoDoMembro();
  const [erro, setErro] = useState<string | null>(null);

  async function trocar(cargoId: UUID | null, setorId: UUID | null) {
    setErro(null);
    try {
      await definir.mutateAsync({ espacoId, usuarioId: membro.usuario_id, cargoId, setorId });
    } catch (e) {
      setErro(mensagemDoBanco(e));
    }
  }

  async function alternarAtivo(novoAtivo: boolean) {
    setErro(null);
    try {
      await definirAtivo.mutateAsync({ espacoId, usuarioId: membro.usuario_id, ativo: novoAtivo });
    } catch (e) {
      setErro(mensagemDoBanco(e));
    }
  }

  return (
    <>
      <tr className={cn('border-b border-border-glass last:border-b-0', !ativo && 'opacity-55')}>
        <td className="px-5 py-3">
          <div className="flex items-center gap-2.5">
            <Avatar nome={nome} />
            <span
              className={nome === SEM_NOME ? 'text-text-secondary italic' : 'font-medium text-text-primary'}
            >
              {nome}
            </span>
          </div>
        </td>
        <td className="px-5 py-3 text-text-secondary">
          <div className="flex flex-col gap-1.5">
            <span title={tituloDoSetor(vinculo)}>{nomeDoSetor(vinculo, setores)}</span>
            {podeEditar && (
              <select
                aria-label={`Trocar setor de ${nome}`}
                className={CLASSE_SELECT_LINHA}
                value={vinculo?.setor_id ?? ''}
                disabled={definir.isPending}
                onChange={(e) =>
                  void trocar(vinculo?.cargo_id ?? null, e.target.value === '' ? null : (e.target.value as UUID))
                }
              >
                <option value="">Sem setor</option>
                {setores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nome}
                  </option>
                ))}
              </select>
            )}
          </div>
        </td>
        <td className="px-5 py-3 text-text-secondary">
          <div className="flex flex-col gap-1.5">
            <span title={tituloDoCargo(membro, vinculo)}>{textoDaCelulaDeCargo(membro, vinculo, cargos)}</span>
            {podeEditar && (
              <select
                aria-label={`Trocar cargo de ${nome}`}
                className={CLASSE_SELECT_LINHA}
                value={vinculo?.cargo_id ?? ''}
                disabled={definir.isPending}
                onChange={(e) =>
                  void trocar(e.target.value === '' ? null : (e.target.value as UUID), vinculo?.setor_id ?? null)
                }
              >
                <option value="">Sem cargo</option>
                {cargos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            )}
          </div>
        </td>
        <td className="px-5 py-3">
          <div className="flex flex-col items-start gap-1.5">
            <Badge variant={ativo ? 'positive' : 'neutral'}>{ativo ? 'Ativa' : 'Desligada'}</Badge>
            {podeEditar && (
              <button
                type="button"
                onClick={() => void alternarAtivo(!ativo)}
                disabled={definirAtivo.isPending}
                title={ativo ? 'Desligar não apaga — os lançamentos permanecem com a autoria de quem lançou.' : undefined}
                className="text-xs font-medium text-accent underline-offset-2 hover:underline disabled:opacity-60"
              >
                {ativo ? 'Desligar' : 'Religar'}
              </button>
            )}
          </div>
        </td>
      </tr>
      {erro && (
        <tr className="border-b border-border-glass last:border-b-0">
          <td colSpan={4} className="px-5 pb-3">
            <p role="alert" className="text-xs text-negative">
              {erro}
            </p>
          </td>
        </tr>
      )}
    </>
  );
}

/**
 * Aba Pessoas da Hierarquia (mockup `aba-hierarquia.html`) — quem tem conta no
 * espaço de empresa, e o botão que cria uma nova sem mandar e-mail nenhum.
 * Primeira das três abas de `HierarquiaPage` (Task 7) — segue tela própria
 * (não rota própria) desde então, mas continua sem receber props: lê
 * `espacoId`/`usuarioId` de `useEspacoAtivo()` como sempre leu.
 *
 * ── Setor e Cargo agora mostram dado real (Task 7) ──────────────────────────
 * Vinham fixos em "—" (dívida registrada na revisão da Task 5, ligada ao
 * docblock que defendia isso "até o Plano 2" — esta fase). `useMembros`
 * continua trazendo só nome/avatar/papel (a RPC `membros_do_espaco` expõe
 * EXATAMENTE essas quatro colunas de propósito, para nunca ler `perfis` por
 * leitura cruzada); `cargo_id`/`setor_id` de cada membro vêm de
 * `useVinculos`, uma leitura DIRETA de `espaco_membros` — tabela sem PII
 * nenhuma, então sem o mesmo motivo para passar por RPC. Setor sem
 * atribuição mostra "—" (estado real: ninguém pôs a pessoa num setor ainda);
 * Cargo sem atribuição mostra "Sem cargo atribuído" (mais honesto que "—",
 * que lê como "faltou preencher" em vez de "de fato não tem").
 *
 * ── "Situação" — desligar e religar sem apagar (Task 8) ─────────────────────
 * Também vem de `useVinculos` (`ativo`, coluna que já existia desde a 0031).
 * O caminho de ESCRITA nasceu na migration 0036: `definir_ativo_do_membro`
 * grava `ativo = false`/`true` sem apagar o vínculo — os lançamentos
 * permanecem com a autoria de quem lançou (spec D5), diferente de remover
 * (DELETE, definitivo). Cada linha em que `podeEditar` é verdadeiro ganha o
 * botão "Desligar"/"Religar" ao lado do pill, e a linha inteira fica
 * esmaecida (`opacity-55`) quando `ativo` é falso — sinal visual de que
 * aquela pessoa está fora, sem precisar ler o texto do pill. A RPC recusa
 * tocar a linha do próprio dono (`22023`) — raciocínio completo no
 * cabeçalho de `supabase/migrations/0036_desligar_membro.sql`. Por isso a
 * linha do dono nunca ganha o botão: `podeEditar` já é `souDono &&
 * membro.papel !== 'dono'`, o mesmo recorte que protege os `<select>` de
 * cargo/setor logo abaixo.
 *
 * ── Recorte por quem olha (brief da Task 7, seção 8) ────────────────────────
 * O dono vê todo mundo. Quem não é dono — QUALQUER membro ativo chega a esta
 * aba, `gerir_pessoas` não é guarda de rota nenhuma, só do botão "Criar conta
 * de funcionário" logo abaixo (achado Importante 2 da revisão ampla) — vê só
 * quem está no MESMO setor que ele — nunca a empresa inteira. O servidor (RLS
 * de `espaco_membros`) já libera a leitura da tabela inteira para qualquer
 * membro; este recorte é só para a TELA não mostrar mais gente do que o
 * pedido do dono ("separar a aba do dono e a do funcionário/gerente")
 * pretende — não é a defesa de segurança (essa é do banco, na escrita).
 *
 * ── Trocar cargo/setor de quem já está dentro (Task 6, achado C2) ──────────
 * Até a migration 0035, `espaco_membros` não tinha UPDATE por caminho
 * nenhum: cargo só era atribuível no instante da criação da conta. Todo
 * membro anterior à 2B, e todo funcionário criado com "— sem cargo —",
 * ficaria com o que o cargo nulo dá PARA SEMPRE. `LinhaDeMembro` fecha isso:
 * cada linha em que `podeEditar` é verdadeiro (só o dono, nunca a própria
 * linha do dono) ganha dois `<select>` — Setor e Cargo — salvando por
 * `useDefinirCargoDoMembro`, que chama `definir_cargo_do_membro` (RPC, não
 * UPDATE direto: abrir UPDATE em `espaco_membros` para `authenticated`
 * deixaria qualquer membro editar o próprio vínculo, `papel` incluído). Quem
 * não é dono continua vendo só o texto (`nomeDoSetor`/`textoDaCelulaDeCargo`)
 * — a RPC recusaria a troca de qualquer forma (42501), então oferecer o
 * `<select>` a quem não pode usá-lo seria a mesma dívida da seção 8
 * ("+ Novo oferecido a quem o RLS recusa").
 */
export function PessoasPage() {
  const { espacoId, usuarioId } = useEspacoAtivo();
  const membrosQ = useMembros(espacoId);
  const vinculosQ = useVinculos(espacoId);
  const cargosQ = useCargos(espacoId);
  const setoresQ = useSetores(espacoId);
  const [dialogoAberto, setDialogoAberto] = useState(false);

  const isLoading = membrosQ.isLoading || vinculosQ.isLoading || cargosQ.isLoading || setoresQ.isLoading;
  const error = membrosQ.error ?? vinculosQ.error ?? cargosQ.error ?? setoresQ.error;

  const todosMembros = membrosQ.data ?? [];
  const vinculos = vinculosQ.data ?? [];
  const cargos = cargosQ.data ?? [];
  const setores = setoresQ.data ?? [];

  const vinculoPorUsuario = new Map(vinculos.map((v) => [v.usuario_id, v]));
  const meuVinculo = vinculoPorUsuario.get(usuarioId ?? '') ?? null;
  const souDono = meuVinculo?.papel === 'dono';
  const meuCargo = cargos.find((c) => c.id === meuVinculo?.cargo_id) ?? null;
  // Achado Importante 2 da revisão ampla: o verbo `gerir_pessoas` nunca era
  // consultado no FRONTEND — o botão abaixo era gated só por `espacoId &&`, e
  // qualquer membro ativo (sem o verbo) chegava a preencher o formulário
  // inteiro só para levar 403 da Edge Function no envio. Não era buraco de
  // segurança (o servidor já recusava), mas era o defeito "oferecer o que o
  // servidor recusa" que esta fase corrigiu em todos os outros controles
  // desta mesma tela (Novo cargo, Novo setor, os dois `<select>`, Desligar/
  // Religar) — este ficou de fora.
  const possoCriarFuncionario = souDono || (meuCargo?.permissoes.includes('gerir_pessoas') ?? false);

  const lista = souDono
    ? todosMembros
    : todosMembros.filter((m) => (vinculoPorUsuario.get(m.usuario_id)?.setor_id ?? null) === (meuVinculo?.setor_id ?? null));

  return (
    <div className="flex flex-col gap-6 p-6 lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-text-primary">Pessoas</h1>
          {/* Task 9a, item 6: SÓ afirma a contagem quando ela é dado de verdade
              — nem em erro, nem em carregamento (achado da auditoria 2026-08-19,
              Grupo 4: `lista = membros ?? []` fazia "0 pessoas têm acesso"
              aparecer nos dois estados, uma afirmação falsa sobre o espaço).
              M4 da revisão: `espacoId === null` também não é "zero pessoas" —
              é `useMembros` DESABILITADA (`enabled: espacoId !== null`), então
              `isLoading` já vem `false` e `error` já vem `null` por vacuidade;
              sem esta checagem extra a mesma afirmação falsa reaparecia aqui. */}
          {espacoId !== null && !isLoading && !error && (
            <p className="text-sm text-text-secondary">
              {/* Achado Importante 8 da revisão da Task 7: `lista` é a lista
                  RECORTADA (item 8 do brief) para quem não é dono, mas a
                  frase continuava afirmando "acesso a este espaço" — uma
                  contagem que sobra da empresa inteira, não do que a tela
                  realmente mostra. Regride o achado da auditoria 2026-08-19
                  (Grupo 4, comentário logo acima): "só afirmar a contagem
                  quando ela é dado de verdade" também vale para O QUE a
                  contagem está contando, não só para quando ela aparece.

                  Achado 3 da rodada 2: "no seu setor" também é falso quando
                  o próprio observador não está em setor nenhum — `lista`
                  agrupa, nesse caso, todo mundo com `setor_id` nulo (o
                  filtro de igualdade acima trata nulo === nulo como "mesmo
                  grupo"), mas dizer "seu setor" sobre alguém sem setor
                  inventa um setor que não existe. Terceira frase, só para
                  esse caso. */}
              {souDono
                ? `${lista.length} ${lista.length === 1 ? 'pessoa tem' : 'pessoas têm'} acesso a este espaço.`
                : meuVinculo?.setor_id
                  ? `${lista.length} ${lista.length === 1 ? 'pessoa tem' : 'pessoas têm'} acesso no seu setor.`
                  : `${lista.length} ${lista.length === 1 ? 'pessoa tem' : 'pessoas têm'} acesso, sem setor definido.`}
            </p>
          )}
        </div>

        {espacoId && possoCriarFuncionario && (
          <Button
            onClick={() => setDialogoAberto(true)}
            // Enquanto o diálogo está aberto este botão some da árvore de
            // acessibilidade (e do tab order) — sem isso, "Criar conta de
            // funcionário" (o gatilho) e "Criar conta" (o envio, dentro do
            // diálogo) ficariam os dois visíveis a leitor de tela/teste ao
            // mesmo tempo, ambíguos por nome. Continua MONTADO (não
            // desmontado) de propósito: é o mesmo nó que o `Dialog`
            // compartilhado devolve o foco ao fechar — desmontá-lo quebraria
            // essa devolução.
            aria-hidden={dialogoAberto || undefined}
            tabIndex={dialogoAberto ? -1 : undefined}
          >
            <Plus size={16} aria-hidden />
            Criar conta de funcionário
          </Button>
        )}
      </div>

      <GlassCard padding="none" className="overflow-x-auto">
        {error ? (
          <p role="alert" className="p-5 text-sm text-negative">
            {mensagemDoBanco(error)}
          </p>
        ) : isLoading ? (
          <div className="h-24 animate-pulse" role="status" aria-live="polite">
            <span className="sr-only">Carregando pessoas…</span>
          </div>
        ) : lista.length === 0 ? (
          <p className="p-5 text-sm text-text-secondary">
            {todosMembros.length === 0
              ? 'Ainda não há ninguém aqui além de você. Crie a primeira conta de funcionário para começar.'
              : 'Ninguém no seu setor tem conta ainda.'}
          </p>
        ) : (
          <table className="w-full min-w-[640px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border-glass text-left text-xs tracking-wide text-text-muted uppercase">
                <th scope="col" className="px-5 py-3 font-semibold">
                  Pessoa
                </th>
                <th scope="col" className="px-5 py-3 font-semibold">
                  Setor
                </th>
                <th scope="col" className="px-5 py-3 font-semibold">
                  Cargo
                </th>
                <th scope="col" className="px-5 py-3 font-semibold">
                  Situação
                </th>
              </tr>
            </thead>
            <tbody>
              {lista.map((membro) => (
                <LinhaDeMembro
                  key={membro.usuario_id}
                  espacoId={espacoId as UUID}
                  membro={membro}
                  vinculo={vinculoPorUsuario.get(membro.usuario_id)}
                  cargos={cargos}
                  setores={setores}
                  usuarioId={usuarioId}
                  podeEditar={souDono && membro.papel !== 'dono'}
                />
              ))}
            </tbody>
          </table>
        )}
      </GlassCard>

      {espacoId && (
        <DialogoCriarFuncionario
          open={dialogoAberto}
          onClose={() => setDialogoAberto(false)}
          espacoId={espacoId}
        />
      )}
    </div>
  );
}
