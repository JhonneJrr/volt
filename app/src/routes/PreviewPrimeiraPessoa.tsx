import { useState } from 'react';
import { PrimeiraPessoa } from '../features/empresa/components/PrimeiraPessoa';

/**
 * Preview de DEV da camada de primeiro acesso (`/__preview/empresa-primeira-pessoa`).
 *
 * Igual às outras rotas `/__preview/*`, monta o componente DIRETO, sem filtro de
 * modo: `useModo()` resolve `'pessoal'` em `localhost` salvo `VITE_MODO=empresa`
 * (achado da T9a), e envolver a rota em `SoNaPortaDeEmpresa` a faria redirecionar
 * no projeto `visual` — que roda sem essa variável.
 *
 * ── Por que um arquivo próprio, e não um componente dentro de `router.tsx` ───
 * Duas razões, as duas medidas:
 *
 * 1. A camada precisa mesmo FECHAR. `aoFechar` como no-op deixaria `aberta`
 *    sempre `true`, e o teste do Escape passaria sem que nada fechasse —
 *    provaria só que a tecla não derruba a página. Fechar de verdade exige
 *    estado, e estado exige um componente.
 * 2. `router.tsx` exporta `router` (que não é componente), então TODO componente
 *    declarado lá custa um aviso `react(only-export-components)`. A baseline
 *    deste projeto é 37 avisos e não sobe — `PreviewShell.tsx` já mora fora de
 *    `router.tsx` pela mesma razão.
 *
 * Os dois handlers FECHAM e nenhum NAVEGA: esta rota não tem sessão, então um
 * `navigate` para `/empresa/pessoas` bateria no `ProtectedRoute` e a camada
 * sumiria da tela pelo motivo errado no meio do teste.
 */
const EMPRESA_PREVIEW = 'Torres Consultoria';

/** Só a INICIAL é usada — é ela que ocupa o primeiro assento da trilha. */
const PESSOA_PREVIEW = 'Joana Torres';

export function PreviewPrimeiraPessoa() {
  const [aberta, setAberta] = useState(true);

  return (
    <PrimeiraPessoa
      aberta={aberta}
      nomeEmpresa={EMPRESA_PREVIEW}
      nomePessoa={PESSOA_PREVIEW}
      aoAbrirCadastro={() => setAberta(false)}
      aoFechar={() => setAberta(false)}
    />
  );
}
