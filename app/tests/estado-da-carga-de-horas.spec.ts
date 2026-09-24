import { expect, test } from 'playwright/test';
import { estadoDaCargaDeHoras } from '../src/features/empresa/components/suporte/estadoDaCargaDeHoras';

/**
 * Conserto residual da onda-de-conserto-do-fecho (A7): `periodos_a_fechar` e
 * `consumo_de_horas` ficaram atras de `ver_suporte`, e um cargo com
 * `gerir_contratos` sem `ver_suporte` e LEGAL (a coerencia so liga
 * `gerir_contratos => ver_contratos`). A prova que importa e a PRIORIDADE:
 * `erro` tem de vencer `vazio` mesmo com lista vazia -- e' exatamente o caso
 * do achado (RPC nega com `42501`, `useQuery` erra, e a secao sem esta
 * prioridade caia no MESMO ramo de "nao ha nada pendente"/"sem pacote").
 */
test('erro vence vazio mesmo com lista vazia -- o caso do achado (42501 sem dado)', () => {
  // Ancora positiva do achado: isError true e SEM dado (o que a RPC devolve
  // quando o cargo nao tem `ver_suporte`) tem de dar 'erro', nunca 'vazio'.
  expect(estadoDaCargaDeHoras(false, true, false)).toBe('erro');
  // Ancora da MESMA prova, o outro lado: sem erro e sem dado e' 'vazio' de
  // verdade (nao ha nada pendente / sem pacote), nao 'erro'.
  expect(estadoDaCargaDeHoras(false, false, false)).toBe('vazio');
});

test('carregando vence os dois -- nunca pisca "erro" ou "vazio" antes da resposta chegar', () => {
  expect(estadoDaCargaDeHoras(true, true, false)).toBe('carregando');
  expect(estadoDaCargaDeHoras(true, false, false)).toBe('carregando');
  expect(estadoDaCargaDeHoras(true, false, true)).toBe('carregando');
});

test('com dado bom, sem erro e sem carregar, e o render normal (positiva final)', () => {
  expect(estadoDaCargaDeHoras(false, false, true)).toBe('dados');
});
