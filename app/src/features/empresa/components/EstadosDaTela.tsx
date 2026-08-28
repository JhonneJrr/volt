import { mensagemDoBanco } from '../../../lib/onboarding';

// ── Estados compartilhados pelas abas Cargos e Setores ──────────────────────
//
// Movidos de `HierarquiaPage.tsx` (Tarefa 2 do plano A2 "Hierarquia: painéis
// e abas somem") — corpo byte-a-byte idêntico ao que vivia lá em
// `:455-476`. A razão do movimento não é estética: a Tarefa 6 do mesmo plano
// esvazia `HierarquiaPage` (as abas somem, a grade vira o padrão), e os três
// estados precisavam de um endereço que sobrevivesse a essa poda — um
// arquivo próprio, sem depender da página que está prestes a encolher.

export function EstadoCarregando({ texto }: { texto: string }) {
  return (
    <div className="h-32 animate-pulse" role="status" aria-live="polite">
      <span className="sr-only">{texto}</span>
    </div>
  );
}

export function EstadoErro({ erro }: { erro: unknown }) {
  return (
    <p role="alert" className="text-sm text-negative">
      {mensagemDoBanco(erro)}
    </p>
  );
}

export function EstadoVazio({ children }: { children: string }) {
  return <p className="text-sm text-text-secondary">{children}</p>;
}
