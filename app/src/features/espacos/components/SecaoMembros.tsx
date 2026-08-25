import { Badge } from '../../../components/ui';
import { cn } from '../../../components/ui/utils';
import { useMembros } from '../../../lib/hooks';
import { mensagemDoBanco } from '../../../lib/onboarding';
import type { MembroDoEspaco, PapelEspaco, UUID } from '../../../types';

/**
 * O papel em português. O enum nasceu completo na 0022, mas nesta fase só
 * `dono` muda comportamento — os outros cinco são, hoje, sinônimos de "membro".
 * Mostrá-los assim mesmo é honesto: é o que está gravado na linha, e é o que
 * vai virar permissão quando os papéis chegarem.
 */
const PAPEL: Record<PapelEspaco, string> = {
  dono: 'Dono',
  financeiro: 'Financeiro',
  aprovador: 'Aprovador',
  lancador: 'Lançador',
  leitura: 'Leitura',
  contador: 'Contador',
};

/** Nome nulo NÃO é caso raro: informar o nome é opcional, e o perfil nasce NULL. */
const SEM_NOME = 'Sem nome ainda';

function nomeVisivel(membro: MembroDoEspaco, usuarioId: UUID | null): string {
  if (membro.nome !== null && membro.nome.trim() !== '') return membro.nome;
  return membro.usuario_id === usuarioId ? 'Você' : SEM_NOME;
}

function Inicial({ nome }: { nome: string }) {
  const letra = nome.trim().charAt(0).toUpperCase() || '?';
  return (
    <span
      aria-hidden
      className="flex size-10 shrink-0 items-center justify-center rounded-glass-sm bg-accent-soft font-display text-sm font-bold text-accent-strong"
    >
      {letra}
    </span>
  );
}

export interface SecaoMembrosProps {
  espacoId: UUID;
  usuarioId: UUID | null;
}

/**
 * Quem tem acesso ao espaço da empresa.
 *
 * ── A lista vem da RPC, NUNCA de `perfis` ───────────────────────────────────
 * `membros_do_espaco` devolve quatro colunas e nada mais. A alternativa óbvia
 * (uma policy deixando colegas lerem `perfis` uns dos outros) exporia CPF e data
 * de nascimento de todo mundo do espaço. A RPC não é um atalho: é a fronteira.
 *
 * ── O aviso do topo não é enfeite ───────────────────────────────────────────
 * Até os papéis diferenciados existirem, quem entra vê, edita e apaga o caixa
 * inteiro da empresa. A spec pediu isso "sem meias palavras", e o lugar certo de
 * dizê-lo é bem em cima da lista de quem tem acesso.
 *
 * ── O Remover MUDOU de casa (Task 5, dívidas 14/15) ─────────────────────────
 * Até esta task, esta seção tinha o único caminho de Remover — só o dono,
 * com `UserMinus`/`ConfirmDialog`/`useRemoverMembro`. A Hierarquia
 * (`PessoasPage.tsx`, aba "Hierarquia" do app Empresa) é onde a gestão de
 * pessoas da empresa vive — e desde a 0039 essa ação também é de quem tem
 * `gerir_pessoas`, não só do dono, uma autoridade que este app (Pessoal,
 * Ajustes) não tem contexto nenhum para calcular (não lê `cargos`/`setores`).
 * Duplicar o botão aqui seria uma SEGUNDA porta para a mesma RPC, sem o
 * recorte de outorga que `PessoasPage` aplica — por isso ele sai de vez, e no
 * lugar fica só um apontador para onde a ação foi morar.
 */
export function SecaoMembros({ espacoId, usuarioId }: SecaoMembrosProps) {
  const { data: membros, isLoading, error } = useMembros(espacoId);

  const lista = membros ?? [];

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-text-primary">Quem tem acesso</h3>
          <p className="text-xs text-text-muted">
            Nesta fase, todo membro vê, edita e apaga o caixa inteiro da empresa.
          </p>
        </div>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative"
        >
          {mensagemDoBanco(error)}
        </p>
      ) : isLoading ? (
        <div className="h-14 animate-pulse rounded-glass bg-surface" role="status" aria-live="polite">
          <span className="sr-only">Carregando membros…</span>
        </div>
      ) : (
        <ul className="divide-y divide-border-glass">
          {lista.map((membro) => {
            const nome = nomeVisivel(membro, usuarioId);
            const souEu = membro.usuario_id === usuarioId;
            return (
              <li key={membro.usuario_id} className="flex items-center gap-3 py-3">
                <Inicial nome={nome} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p
                      className={cn(
                        'truncate font-medium text-text-primary',
                        nome === SEM_NOME && 'italic text-text-secondary',
                      )}
                    >
                      {nome}
                    </p>
                    {souEu && nome !== 'Você' ? <Badge variant="neutral">você</Badge> : null}
                  </div>
                  <p className="text-xs text-text-muted">{PAPEL[membro.papel]}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Quem ainda não preencheu o nome aparece como "Sem nome ainda" — o nome
          vem do perfil de cada pessoa, e informá-lo é opcional. Dizer isso aqui
          evita a leitura de que a lista está quebrada. */}
      {!error && !isLoading && lista.some((m) => nomeVisivel(m, usuarioId) === SEM_NOME) ? (
        <p className="text-xs text-text-muted">
          “{SEM_NOME}” é quem ainda não preencheu o próprio nome — só a pessoa consegue preencher.
        </p>
      ) : null}

      {/* O Remover (e a troca de cargo/setor, e o Desligar/Religar) mudaram de
          casa na Task 5 — ver o docblock acima. Este apontador substitui o
          botão que existia aqui. */}
      <p className="text-xs text-text-muted">A gestão de pessoas da empresa fica na aba Hierarquia.</p>
    </section>
  );
}
