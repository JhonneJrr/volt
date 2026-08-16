import { useState } from 'react';
import { Building2, Plus, User } from 'lucide-react';
import { Badge, Button, GlassCard, LinhaDagua } from '../../../components/ui';
import { cn } from '../../../components/ui/utils';
import { useEspacoAtivo, useEspacos } from '../../../lib/espacoAtivoContexto';
import type { EspacoResumo } from '../../../lib/espacoAtivoContexto';
import type { UUID } from '../../../types';
import { CriarEmpresaDialog } from './CriarEmpresaDialog';
import { SecaoMembros } from './SecaoMembros';

/**
 * O SELETOR DE ESPAÇO — e, quando o espaço ativo é uma empresa, quem tem acesso
 * a ela.
 *
 * ── Por que mora em Ajustes, e não no cabeçalho ─────────────────────────────
 * O `AppShell` foi medido, não chutado. A 320px o cabeçalho já leva a marca
 * (com a assinatura NOVRA), o atalho de Ajustes e o alternador de tema; a barra
 * de abas do Ajustes, com TRÊS itens, ocupa 288px de 288px disponíveis — um
 * quarto item ("Espaços") estouraria, exatamente como a 6ª aba da Fase 7b
 * estourou a bottom nav. Um seletor com nome de empresa (que pode ser longo) e
 * ação de troca não cabe em nenhum dos dois com dignidade. Então: a TROCA mora
 * aqui, num cartão que abre a página de Ajustes, e o cabeçalho ganha só um
 * INDICADOR discreto — a linha da marca passa a dizer o nome da empresa quando o
 * espaço ativo não é o pessoal (`useNomeDoEspacoAtivo`), e essa linha leva até
 * aqui num toque.
 *
 * ── A linha d'água ──────────────────────────────────────────────────────────
 * A mesma do onboarding (T7), com o mesmo sentido: separa dois lados que existem
 * de verdade — "onde você está" e "quem mais está aqui". Por isso ela só é
 * desenhada quando há empresa ativa; no espaço pessoal não há segundo lado.
 *
 * ── Por que "Criar empresa" pode ficar desabilitado (task 6b, rodada de
 *    correção 2) ──────────────────────────────────────────────────────────
 * `criar_espaco_empresa` (migration `0029`) recusa quem já é membro de
 * algum espaço NÃO-pessoal — mesma classe do CRÍTICO já corrigido no
 * onboarding: uma tela não pode convidar o que o banco vai recusar. O dado
 * já está em `useEspacos()`: `jaTemEmpresa` é a mesma pergunta que a RPC
 * faz (`some((e) => !e.pessoal)`). Desabilitar (em vez de esconder) deixa a
 * explicação visível — "não deixe o usuário descobrir clicando" também vale
 * para "descobrir que a opção sumiu".
 */
const MSG_JA_TEM_EMPRESA =
  'Sua conta já participa de uma empresa. Não é possível criar outra pela mesma conta.';

export function EspacosCard() {
  const { espacoId, setEspacoId, ehPessoal, usuarioId } = useEspacoAtivo();
  const { data: espacos, isLoading } = useEspacos();
  const [criando, setCriando] = useState(false);

  // Enquanto a lista não chega (ou se a consulta falhar), o espaço pessoal já é
  // o ativo — mostrá-lo é a verdade, e some o piscar de uma lista vazia.
  const pessoalPadrao: EspacoResumo[] =
    usuarioId === null ? [] : [{ id: usuarioId, nome: 'Pessoal', pessoal: true }];
  const lista: EspacoResumo[] = espacos !== undefined && espacos.length > 0 ? espacos : pessoalPadrao;
  const jaTemEmpresa = lista.some((espaco) => !espaco.pessoal);

  return (
    <GlassCard className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-text-primary">Espaços</h2>
          <p className="text-xs text-text-muted">
            Onde seus lançamentos entram. Cada espaço tem contas, categorias e histórico próprios.
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setCriando(true)}
          disabled={jaTemEmpresa}
        >
          <Plus size={16} strokeWidth={2.5} aria-hidden />
          Criar empresa
        </Button>
      </div>

      {jaTemEmpresa ? <p className="text-xs text-text-muted">{MSG_JA_TEM_EMPRESA}</p> : null}

      <ul className="flex flex-col gap-2" aria-busy={isLoading || undefined}>
        {lista.map((espaco) => {
          const selecionado = espaco.id === espacoId;
          const Icone = espaco.pessoal ? User : Building2;
          return (
            <li key={espaco.id}>
              <button
                type="button"
                onClick={() => setEspacoId(espaco.id as UUID)}
                aria-current={selecionado ? 'true' : undefined}
                className={cn(
                  'flex w-full items-center gap-3 rounded-control border px-3 py-2.5 text-left',
                  'transition-[background-color,border-color] duration-[var(--duration-fast)] ease-glass',
                  'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                  selecionado
                    ? 'border-accent bg-accent-soft'
                    : 'border-border-glass bg-surface hover:bg-surface-hover',
                )}
              >
                <Icone
                  size={20}
                  strokeWidth={2}
                  aria-hidden
                  className={selecionado ? 'shrink-0 text-accent' : 'shrink-0 text-text-muted'}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-text-primary">
                    {espaco.nome}
                  </span>
                  <span className="block text-xs text-text-secondary">
                    {espaco.pessoal ? 'Só o seu dinheiro' : 'Caixa da empresa'}
                  </span>
                </span>
                {selecionado ? <Badge variant="accent">atual</Badge> : null}
              </button>
            </li>
          );
        })}
      </ul>

      {!ehPessoal && espacoId !== null ? (
        <>
          <LinhaDagua />
          <SecaoMembros espacoId={espacoId} usuarioId={usuarioId} />
        </>
      ) : null}

      <CriarEmpresaDialog
        open={criando}
        onClose={() => setCriando(false)}
        aoCriar={(novo) => {
          // A lista já foi refeita (o hook espera o refetch) — sem isso o
          // provider descartaria o espaço novo por não o encontrar na lista.
          setEspacoId(novo);
          setCriando(false);
        }}
      />
    </GlassCard>
  );
}
