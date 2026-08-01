import { useRef } from 'react';
import type { InputProps } from './Input';
import { Input } from './Input';
import { mascaraCentavos } from '../../lib/format';

export type InputMoedaProps = Omit<InputProps, 'onChange' | 'value' | 'inputMode'> & {
  /** String já mascarada em pt-BR ("1.234,56"). O dono do estado guarda isto. */
  value: string;
  /** Recebe a string remascarada a cada tecla — pronta para `parseValorBRL`. */
  onChange: (mascarado: string) => void;
};

/**
 * Campo de dinheiro com MÁSCARA DE CENTAVOS: o usuário digita só dígitos e a
 * vírgula/pontos crescem da direita, como nos apps de banco. O valor exibido é
 * sempre parseável por `parseValorBRL` no submit — não muda o contrato dos
 * formulários, só a fluidez de digitação. O caret é forçado ao fim porque a
 * máscara reescreve a string inteira a cada tecla (senão o cursor pularia).
 */
export function InputMoeda({ value, onChange, ...props }: InputMoedaProps) {
  const ref = useRef<HTMLInputElement>(null);

  return (
    <Input
      {...props}
      ref={ref}
      inputMode="numeric"
      autoComplete="off"
      value={value}
      onChange={(e) => {
        onChange(mascaraCentavos(e.target.value));
        // Depois do re-render controlado, o caret vai para o fim da string nova.
        requestAnimationFrame(() => {
          const el = ref.current;
          if (el) el.setSelectionRange(el.value.length, el.value.length);
        });
      }}
    />
  );
}
