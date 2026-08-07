import { Building2, Ticket, User } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { CaminhoCadastro } from '../../../lib/onboarding';
import { CAMINHOS } from '../../../lib/onboarding';

/**
 * Rótulo e explicação de cada caminho. A explicação responde "o que muda para
 * mim se eu escolher isto?" — não repete o rótulo com outras palavras.
 */
const DESCRICAO_CAMINHO: Record<CaminhoCadastro, { rotulo: string; ajuda: string; icone: LucideIcon }> = {
  pessoal: { rotulo: 'Pessoal', ajuda: 'Só o seu dinheiro.', icone: User },
  'criar-empresa': { rotulo: 'Criar empresa', ajuda: 'Você vira dono do caixa da empresa.', icone: Building2 },
  'entrar-empresa': { rotulo: 'Entrar numa empresa', ajuda: 'Você recebeu um código de convite.', icone: Ticket },
};

export interface EscolhaCaminhoProps {
  valor: CaminhoCadastro;
  aoEscolher: (caminho: CaminhoCadastro) => void;
  /** Nome do grupo de radios — precisa ser único por tela montada. */
  nome: string;
  /** Título do grupo, visível. É ele que nomeia o `radiogroup`. */
  titulo: string;
  disabled?: boolean;
}

/**
 * Os três caminhos do cadastro, como RADIOGROUP — não como uma terceira aba.
 *
 * A tela já tem um `tablist` para o eixo AÇÃO (entrar × criar conta); o caminho
 * é o eixo TIPO. Somar "Criar empresa" àquele tablist misturaria os dois eixos,
 * e aninhar um tablist dentro do outro quebraria a semântica de abas. Radios
 * NATIVOS (e não `role="radio"` à mão) trazem de graça o que um radiogroup
 * precisa: seleção única, navegação por setas, foco e anúncio "1 de 3".
 *
 * O input é transparente e COBRE a caixa inteira (`absolute inset-0 opacity-0`)
 * em vez de ficar em `sr-only`: assim o alvo de toque é o cartão todo, não um
 * ponto de 1px escondido atrás do ícone. A caixa é estilizada por
 * `has-[:checked]` / `has-[:focus-visible]` — o foco continua visível, e é o
 * contorno do cartão inteiro em vez de um anel num alvo de 16px.
 */
export function EscolhaCaminho({ valor, aoEscolher, nome, titulo, disabled }: EscolhaCaminhoProps) {
  return (
    <fieldset role="radiogroup" className="flex flex-col gap-2" disabled={disabled}>
      <legend className="mb-2 text-sm font-medium text-text-secondary">{titulo}</legend>

      {CAMINHOS.map((caminho) => {
        const { rotulo, ajuda, icone: Icone } = DESCRICAO_CAMINHO[caminho];
        const marcado = valor === caminho;
        return (
          <label
            key={caminho}
            className={[
              'relative flex cursor-pointer items-center gap-3 rounded-control border px-3 py-2.5',
              'transition-[background-color,border-color] duration-[var(--duration-fast)] ease-glass',
              'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent',
              'has-[:checked]:border-accent has-[:checked]:bg-accent-soft',
              marcado ? '' : 'border-border-glass bg-surface hover:bg-surface-hover',
            ].join(' ')}
          >
            <input
              type="radio"
              name={nome}
              value={caminho}
              checked={marcado}
              onChange={() => aoEscolher(caminho)}
              className="absolute inset-0 m-0 h-full w-full cursor-pointer appearance-none rounded-control opacity-0"
            />
            <Icone
              className={marcado ? 'h-5 w-5 shrink-0 text-accent' : 'h-5 w-5 shrink-0 text-text-muted'}
              strokeWidth={2}
              aria-hidden
            />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-text-primary">{rotulo}</span>
              <span className="block text-xs text-text-secondary">{ajuda}</span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
