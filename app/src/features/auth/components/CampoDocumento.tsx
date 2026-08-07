import { useRef } from 'react';
import { Input } from '../../../components/ui';
import { formatarCNPJParcial, formatarCPFParcial } from '../../../lib/documento';

export interface CampoDocumentoProps {
  tipo: 'cpf' | 'cnpj';
  label: string;
  value: string;
  onChange: (mascarado: string) => void;
  /** Id fixo — é por ele que o formulário devolve o foco ao campo inválido. */
  id?: string;
  hint?: string;
  error?: string;
  name?: string;
  autoComplete?: string;
  disabled?: boolean;
}

/**
 * CPF ou CNPJ com máscara VISUAL. O estado guarda a string mascarada; ao
 * servidor vai sempre o normalizado (`dadosParaEnvio` em `lib/onboarding.ts`).
 *
 * ── O teclado é diferente nos dois, e isso não é detalhe ────────────────────
 * CPF: `inputMode="numeric"` — são 11 dígitos, ponto final.
 * CNPJ: `inputMode="text"` + `autoCapitalize="characters"`. Desde 31/07/2026
 * (IN RFB 2.229/2024) o CNPJ é ALFANUMÉRICO: as 12 primeiras posições aceitam
 * letras. Um teclado numérico ali seria um bug — o usuário simplesmente não
 * conseguiria digitar o próprio CNPJ no celular.
 *
 * O caret é forçado ao fim depois do re-render, como no `InputMoeda`: a máscara
 * reescreve a string inteira a cada tecla e o cursor pularia sem isto.
 */
export function CampoDocumento({ tipo, value, onChange, ...props }: CampoDocumentoProps) {
  const ref = useRef<HTMLInputElement>(null);
  const ehCpf = tipo === 'cpf';

  return (
    <Input
      {...props}
      ref={ref}
      className="font-display tabular-nums tracking-[0.02em]"
      value={value}
      inputMode={ehCpf ? 'numeric' : 'text'}
      autoCapitalize={ehCpf ? 'off' : 'characters'}
      autoCorrect="off"
      spellCheck={false}
      placeholder={ehCpf ? '000.000.000-00' : '00.000.000/0000-00'}
      maxLength={ehCpf ? 14 : 18}
      onChange={(e) => {
        onChange(ehCpf ? formatarCPFParcial(e.target.value) : formatarCNPJParcial(e.target.value));
        requestAnimationFrame(() => {
          const el = ref.current;
          if (el) el.setSelectionRange(el.value.length, el.value.length);
        });
      }}
    />
  );
}
