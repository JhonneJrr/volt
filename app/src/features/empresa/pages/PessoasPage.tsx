import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Badge, Button, GlassCard } from '../../../components/ui';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { useMembros } from '../../../lib/hooks';
import { mensagemDoBanco } from '../../../lib/onboarding';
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
 * Aba Pessoas da Hierarquia (mockup `aba-hierarquia.html`) — quem tem conta no
 * espaço de empresa, e o botão que cria uma nova sem mandar e-mail nenhum.
 *
 * ── Setor, Cargo e Vê mostram "—" nesta fase ────────────────────────────────
 * Decisão do brief da T7, não esquecimento: esses três só ganham dado real no
 * Plano 2 (cargos com permissão granular, setores). A tabela já nasce com as
 * cinco colunas do mockup para não precisar de outra migração de layout depois.
 *
 * ── "Situação" mostra sempre "Ativa" ────────────────────────────────────────
 * Diferente das três acima, isto NÃO é placeholder por falta de coluna: a
 * coluna `espaco_membros.ativo` já existe desde a 0031 (a 0032 até já checa
 * `and m.ativo` nas três funções do motor). O que falta é a RPC
 * `membros_do_espaco` EXPOR essa coluna — hoje ela devolve só quatro
 * (`MembroDoEspaco`, `types/espaco.ts`), e nenhum caminho do produto ainda
 * grava `ativo = false` (desligar sem apagar é funcionalidade do Plano 2/Task
 * 7). Enquanto os dois não existirem, toda linha do vínculo É, por definição,
 * um acesso ativo — mostrar "Ativa" é honesto, não é inventar dado. Registrado
 * como divergência do mockup no relatório da T7 (lá o pill também assume
 * "Senha provisória", que a RPC — de propósito, ver `lib/services/espacos.ts`
 * — também não expõe).
 */
export function PessoasPage() {
  const { espacoId, usuarioId } = useEspacoAtivo();
  const { data: membros, isLoading, error } = useMembros(espacoId);
  const [dialogoAberto, setDialogoAberto] = useState(false);

  const lista = membros ?? [];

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
              {lista.length} {lista.length === 1 ? 'pessoa tem' : 'pessoas têm'} acesso a este espaço.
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
            Ainda não há ninguém aqui além de você. Crie a primeira conta de funcionário para começar.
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
                  Vê
                </th>
                <th scope="col" className="px-5 py-3 font-semibold">
                  Situação
                </th>
              </tr>
            </thead>
            <tbody>
              {lista.map((membro) => {
                const nome = nomeVisivel(membro, usuarioId);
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
                    <td className="px-5 py-3 text-text-secondary">—</td>
                    <td className="px-5 py-3 text-text-secondary">—</td>
                    <td className="px-5 py-3 text-text-secondary">—</td>
                    <td className="px-5 py-3">
                      <Badge variant="positive">Ativa</Badge>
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
