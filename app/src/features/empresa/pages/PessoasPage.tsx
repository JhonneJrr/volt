import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Badge, Button, GlassCard } from '../../../components/ui';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { useCargos, useMembros, useSetores, useVinculos } from '../../../lib/hooks';
import { mensagemDoBanco } from '../../../lib/onboarding';
import { ROTULO_ESCOPO } from '../../../lib/permissoes';
import type { Cargo, Setor } from '../../../lib/services/hierarquia';
import type { VinculoDoMembro } from '../../../lib/services/espacos';
import type { MembroDoEspaco, UUID } from '../../../types';
import { DialogoCriarFuncionario } from '../components/DialogoCriarFuncionario';

/** Nome nulo NÃO é caso raro: informar o nome é opcional, e o perfil nasce NULL
 *  (mesmo raciocínio de `features/espacos/components/SecaoMembros.tsx`). */
const SEM_NOME = 'Sem nome ainda';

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
 * ── "Situação" ───────────────────────────────────────────────────────────────
 * Também vem de `useVinculos` agora (`ativo`, coluna que já existia desde a
 * 0031). Hoje nenhum caminho do produto grava `ativo = false` (desligar sem
 * apagar continua sem botão nesta fase) — então na prática o pill sempre lê
 * "Ativa", mas isso deixou de ser um valor fixo no componente e passou a ser
 * o valor real da coluna, pronto para o dia em que "desligar" ganhar UI.
 *
 * ── Recorte por quem olha (brief da Task 7, seção 8) ────────────────────────
 * O dono vê todo mundo. Quem não é dono (só chega aqui com `gerir_pessoas`)
 * vê só quem está no MESMO setor que ele — nunca a empresa inteira. O
 * servidor (RLS de `espaco_membros`) já libera a leitura da tabela inteira
 * para qualquer membro; este recorte é só para a TELA não mostrar mais gente
 * do que o pedido do dono ("separar a aba do dono e a do funcionário/gerente")
 * pretende — não é a defesa de segurança (essa é do banco, na escrita).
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

        {espacoId && (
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
              {lista.map((membro) => {
                const nome = nomeVisivel(membro, usuarioId);
                const vinculo = vinculoPorUsuario.get(membro.usuario_id);
                const ativo = vinculo?.ativo ?? true;
                return (
                  <tr key={membro.usuario_id} className="border-b border-border-glass last:border-b-0">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar nome={nome} />
                        <span
                          className={
                            nome === SEM_NOME ? 'text-text-secondary italic' : 'font-medium text-text-primary'
                          }
                        >
                          {nome}
                        </span>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-text-secondary">{nomeDoSetor(vinculo, setores)}</td>
                    <td className="px-5 py-3 text-text-secondary">{textoDaCelulaDeCargo(membro, vinculo, cargos)}</td>
                    <td className="px-5 py-3">
                      <Badge variant={ativo ? 'positive' : 'neutral'}>{ativo ? 'Ativa' : 'Desligada'}</Badge>
                    </td>
                  </tr>
                );
              })}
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
