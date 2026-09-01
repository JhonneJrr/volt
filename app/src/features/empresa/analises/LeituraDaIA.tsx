import { GlassCard, Button } from '../../../components/ui';
import { useMeuVinculo } from '../../../lib/hooks/useMeuVinculo';
import { RotuloDeMicroprocesso } from '../components/RotuloDeMicroprocesso';
import type { FatosDoPeriodo } from './fatosDoPeriodo';
import { useLeituraDaIA } from './useLeituraDaIA';

/**
 * A leitura da IA — Fase C, Task 4 (microprocesso `1.5`).
 *
 * Os QUATRO ESTADOS de `EstadoDaLeitura` (spec D3), decididos aqui e só aqui:
 * `ociosa` (explicação + botão), `gerando` (`role="status"`, esqueleto que
 * RESERVA a altura para não pular o layout quando o texto chegar), `pronta`
 * (texto + hora + "Gerar de novo") e `falhou` (`role="alert"` + "Tentar de
 * novo"). `pronta` ganha um quinto recorte, `desatualizada`, quando um
 * lançamento novo muda a assinatura dos fatos — o texto ANTIGO continua
 * visível (é a única coisa que o usuário já pagou), só ganha um aviso.
 *
 * ── O gate de exibição é LITERAL, e mora aqui — nunca em `app/src/lib/` ──
 * Ver Decisão 1 do plano da Fase C. Esconder o botão quando `vinculo` não traz
 * `usar_consultor` é conveniência de tela: quem decide de VERDADE é o servidor
 * (`consultor-ia/permissao.ts`, que consulta `espacos_onde_posso` no banco).
 * Um helper de conveniência em `lib/` contaria como "motor" na varredura de
 * `app/tests/permissoes.spec.ts` — motor de mentira, porque só decide
 * visibilidade, não autorização. Por isso o gate fica embutido no componente,
 * em `features/`, fora da varredura.
 */
export function LeituraDaIA({ fatos }: { fatos: FatosDoPeriodo | null }) {
  const { estado, desatualizada, gerar } = useLeituraDaIA(fatos);
  const { vinculo } = useMeuVinculo();
  const podeGerar = vinculo?.papel === 'dono' || (vinculo?.permissoes ?? []).includes('usar_consultor');
  const desabilitado = fatos === null || estado.fase === 'gerando';

  const rotuloBotao =
    estado.fase === 'pronta' ? 'Gerar de novo' : estado.fase === 'falhou' ? 'Tentar de novo' : 'Analisar este período';

  return (
    <GlassCard className="cartao-terminal flex flex-col gap-3">
      {/* Mesmo rótulo indexado dos outros blocos da Análises -- este era o
          único cartão do módulo com um título próprio (13px, sans), fora do
          padrão que a Task 6 unificou (auditoria visual de 01/09). */}
      <div className="flex flex-col gap-1">
        <RotuloDeMicroprocesso codigo="1.5" texto="leitura do resultado" />
        <p className="text-[11px] text-text-muted">O app calcula. A IA narra. Ela nunca soma nada.</p>
      </div>

      {estado.fase === 'ociosa' && (
        <p className="text-sm text-text-secondary">
          A IA lê os números deste painel e escreve, em português, o que aconteceu no período —
          ela não calcula nada, só narra o que já está na tela.
        </p>
      )}

      {estado.fase === 'gerando' && (
        <div role="status" aria-live="polite" className="flex min-h-[128px] flex-col gap-2">
          <span className="sr-only">Gerando a leitura deste período…</span>
          <div className="h-4 w-full animate-pulse rounded-glass-sm bg-surface" />
          <div className="h-4 w-5/6 animate-pulse rounded-glass-sm bg-surface" />
          <div className="h-4 w-full animate-pulse rounded-glass-sm bg-surface" />
          <div className="h-4 w-2/3 animate-pulse rounded-glass-sm bg-surface" />
        </div>
      )}

      {estado.fase === 'falhou' && (
        <p
          role="alert"
          className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative"
        >
          {estado.mensagem}
        </p>
      )}

      {estado.fase === 'pronta' && (
        <>
          <p data-testid="analises-leitura-texto" className="text-sm text-text-primary">
            {estado.texto}
          </p>
          <p data-testid="analises-leitura-hora" className="text-xs text-text-muted">
            gerada às {estado.hora}
          </p>
          {desatualizada && (
            <p
              data-testid="analises-leitura-desatualizada"
              role="status"
              className="rounded-control border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning"
            >
              Entraram lançamentos depois desta leitura — gere de novo para atualizar.
            </p>
          )}
        </>
      )}

      {podeGerar && (
        <Button
          type="button"
          variant="secondary"
          size="md"
          onClick={gerar}
          disabled={desabilitado}
          className="self-start"
        >
          {rotuloBotao}
        </Button>
      )}
    </GlassCard>
  );
}
