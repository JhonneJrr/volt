import { cn } from '../../../components/ui';
import { iniciais } from '../../../lib/nomes';

const TAMANHOS = {
  sm: 'size-7 text-[10px]',
  md: 'size-11 text-[13px]',
  lg: 'size-[72px] text-[24px]',
} as const;

/**
 * O avatar SEM foto do Volt Empresa (fase Perfil, decisão do dono 02/09:
 * "iniciais é mais profissional"). Iniciais do nome sobre o gradiente do
 * Volt — o mesmo que o botão da topbar já usava vazio.
 *
 * Decorativo de ponta a ponta (`aria-hidden`): o nome está sempre escrito ao
 * lado, em texto de verdade. `nome` nulo (ainda carregando) desenha só o
 * gradiente — nunca um "?" na topbar.
 */
export function Avatar({
  nome,
  tamanho = 'md',
  className,
  plano = false,
}: {
  nome: string | null;
  tamanho?: keyof typeof TAMANHOS;
  className?: string;
  /** Sem o gradiente: a cor vem do CSS de quem chama (disco sólido da barra de status do Painel). */
  plano?: boolean;
}) {
  return (
    <span
      aria-hidden
      data-testid="avatar-iniciais"
      className={cn(
        'grid shrink-0 place-items-center rounded-pill font-bold text-white select-none',
        TAMANHOS[tamanho],
        className,
      )}
      style={plano ? undefined : { background: 'linear-gradient(135deg, var(--accent), #e14f9a)' }}
    >
      {nome ? iniciais(nome) : ''}
    </span>
  );
}
