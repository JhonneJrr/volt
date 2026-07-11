import { useId } from 'react';
import { Badge, Button, GlassCard, Input, ThemeToggle } from './index';

/**
 * Showcase isolada do design system — só para validação visual do agent
 * design-system. NÃO é a tela final do app (roteamento/telas são do agent
 * frontend). Fica fora de App.tsx de propósito, para não conflitar com o
 * agent architecture que controla o ponto de entrada e o roteamento.
 *
 * Para inspecionar manualmente, renderize <Showcase /> em qualquer rota
 * temporária ou importe pontualmente. Não deve ser referenciada em produção.
 */
export function Showcase() {
  const emailId = useId();

  return (
    <div className="min-h-svh px-4 py-8 sm:px-8 lg:px-12">
      <div className="mx-auto flex max-w-5xl flex-col gap-10">
        <header className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-display text-text-primary">Design System</h1>
            <p className="text-text-secondary">Glassmorphism · tokens + componentes-base</p>
          </div>
          <ThemeToggle />
        </header>

        {/* Tipografia */}
        <GlassCard>
          <h2 className="mb-4 text-lg font-semibold text-text-primary">Tipografia</h2>
          <div className="flex flex-col gap-2">
            <p className="text-display-lg text-text-primary">R$ 4.280,90</p>
            <p className="text-display text-text-primary">R$ 1.150,00</p>
            <p className="text-xl font-semibold text-text-primary">Título de seção</p>
            <p className="text-base text-text-primary">Texto primário — corpo padrão.</p>
            <p className="text-sm text-text-secondary">Texto secundário — legendas, labels.</p>
            <p className="text-xs text-text-muted">Texto muted — timestamps, metadados.</p>
          </div>
        </GlassCard>

        {/* Cores semânticas */}
        <GlassCard>
          <h2 className="mb-4 text-lg font-semibold text-text-primary">Cores semânticas</h2>
          <div className="flex flex-wrap gap-3">
            <Badge variant="positive">+ R$ 2.500,00</Badge>
            <Badge variant="negative">- R$ 89,90</Badge>
            <Badge variant="accent">Alimentação</Badge>
            <Badge variant="neutral">manual</Badge>
          </div>
        </GlassCard>

        {/* Botões */}
        <GlassCard>
          <h2 className="mb-4 text-lg font-semibold text-text-primary">Botões</h2>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary">Adicionar gasto</Button>
            <Button variant="secondary">Cancelar</Button>
            <Button variant="ghost">Ver detalhes</Button>
            <Button variant="primary" size="sm">
              Pequeno
            </Button>
            <Button variant="primary" size="lg">
              Grande
            </Button>
            <Button variant="primary" disabled>
              Desabilitado
            </Button>
          </div>
        </GlassCard>

        {/* Inputs */}
        <GlassCard padding="lg" className="max-w-md">
          <h2 className="mb-4 text-lg font-semibold text-text-primary">Formulário</h2>
          <div className="flex flex-col gap-4">
            <Input label="Descrição" placeholder="Ex: Mercado" />
            <Input label="Valor" leadingSlot="R$" placeholder="0,00" hint="Use ponto ou vírgula" />
            <Input
              id={emailId}
              label="E-mail"
              type="email"
              placeholder="voce@email.com"
              error="E-mail inválido"
            />
          </div>
        </GlassCard>

        {/* Cards empilhados / interativo */}
        <div className="grid gap-6 sm:grid-cols-2">
          <GlassCard interactive>
            <p className="text-sm text-text-secondary">Gastos do mês</p>
            <p className="mt-1 text-display text-negative">R$ 1.842,30</p>
            <p className="mt-2 text-sm text-text-muted">Card interativo — passe o mouse</p>
          </GlassCard>
          <GlassCard strong>
            <p className="text-sm text-text-secondary">Saldo geral</p>
            <p className="mt-1 text-display text-positive">R$ 6.120,55</p>
            <p className="mt-2 text-sm text-text-muted">Superfície "strong" (mais opaca)</p>
          </GlassCard>
        </div>
      </div>
    </div>
  );
}

export default Showcase;
