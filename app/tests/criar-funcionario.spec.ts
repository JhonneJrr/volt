/**
 * `criar-funcionario` roda com `service_role` — ignora RLS por construção. As
 * duas peças mais perigosas da function (quem pode chamar, o que o corpo
 * precisa ter) foram por isso extraídas para módulos puros
 * (`autorizacao.ts`, `validacao.ts`) ao lado do `index.ts`, seguindo a mesma
 * separação de `consultor-ia/espaco.ts` e `verificar-cpf/comparar.ts`: o
 * handler é `Deno.serve` + rede (não testável em Node), a decisão em si é.
 *
 * ── O QUE ESTE ARQUIVO NÃO PROVA ────────────────────────────────────────────
 * A orquestração real com o Supabase (a consulta a `espaco_membros` rodar de
 * fato sob RLS do usuário, a criação do usuário, a compensação que apaga a
 * conta se o vínculo falhar) não roda aqui — isso exige o runtime Deno e uma
 * instância Supabase de verdade. Ver task-6-report.md para a lista explícita
 * do que ficou sem cobertura.
 */
import { test, expect } from 'playwright/test';
import { ehDonoDoEspaco } from '../../supabase/functions/criar-funcionario/autorizacao';
import { validarCorpo } from '../../supabase/functions/criar-funcionario/validacao';

// CPF real de teste (mesmo usado em documento.spec.ts / documento-servidor.spec.ts).
const CPF_VALIDO = '529.982.247-25';

const CORPO_VALIDO = {
  espaco_id: '8f4a1c2e-1b3d-4e5f-a6b7-c8d9e0f1a2b3',
  nome: 'Fulano de Tal',
  email: 'fulano@empresa.com',
  cpf: CPF_VALIDO,
  data_nascimento: '1990-05-17',
};

// ── ehDonoDoEspaco ───────────────────────────────────────────────────────────

test('ehDonoDoEspaco: aceita só quem tem papel "dono"', () => {
  expect(ehDonoDoEspaco({ papel: 'dono' })).toBe(true);
});

test('ehDonoDoEspaco: recusa um não-dono (papel "membro")', () => {
  expect(ehDonoDoEspaco({ papel: 'membro' })).toBe(false);
});

test('ehDonoDoEspaco: recusa vínculo ausente (null ou undefined)', () => {
  // É o caso do `.maybeSingle()` sem linha: o usuário não é membro do espaço,
  // ou RLS não deixou ele enxergar a linha — os dois casos têm de recusar.
  expect(ehDonoDoEspaco(null)).toBe(false);
  expect(ehDonoDoEspaco(undefined)).toBe(false);
});

test('ehDonoDoEspaco: recusa qualquer papel que não seja "dono"', () => {
  for (const papel of ['membro', 'convidado', 'admin', '', 'DONO', 'dono ']) {
    expect(ehDonoDoEspaco({ papel }), `deveria recusar papel="${papel}"`).toBe(false);
  }
});

// ── validarCorpo ─────────────────────────────────────────────────────────────

test('validarCorpo: aceita um corpo completo e válido', () => {
  const resultado = validarCorpo(CORPO_VALIDO);
  expect(resultado.ok).toBe(true);
  if (resultado.ok) {
    expect(resultado.valor.espacoId).toBe(CORPO_VALIDO.espaco_id);
    expect(resultado.valor.email).toBe('fulano@empresa.com');
    expect(resultado.valor.cpfLimpo).toBe('52998224725');
  }
});

test('validarCorpo: recusa corpo sem campo obrigatório', () => {
  const campos = ['espaco_id', 'nome', 'email', 'cpf', 'data_nascimento'] as const;
  for (const campo of campos) {
    const corpo = { ...CORPO_VALIDO, [campo]: undefined };
    const resultado = validarCorpo(corpo);
    expect(resultado.ok, `deveria recusar sem "${campo}"`).toBe(false);
  }
});

test('validarCorpo: recusa campo em branco (só espaços)', () => {
  const resultado = validarCorpo({ ...CORPO_VALIDO, nome: '   ' });
  expect(resultado.ok).toBe(false);
});

test('validarCorpo: recusa CPF com dígito verificador errado', () => {
  // Último dígito trocado — mesmo formato, DV inválido.
  const resultado = validarCorpo({ ...CORPO_VALIDO, cpf: '529.982.247-26' });
  expect(resultado.ok).toBe(false);
  if (!resultado.ok) expect(resultado.erro).toContain('CPF');
});

test('validarCorpo: recusa corpo que não é objeto', () => {
  for (const corpo of [null, undefined, 'string', 42, []]) {
    expect(validarCorpo(corpo).ok, `deveria recusar: ${JSON.stringify(corpo)}`).toBe(false);
  }
});

test('validarCorpo: email é normalizado para minúsculas', () => {
  const resultado = validarCorpo({ ...CORPO_VALIDO, email: 'Fulano@Empresa.COM' });
  expect(resultado.ok).toBe(true);
  if (resultado.ok) expect(resultado.valor.email).toBe('fulano@empresa.com');
});
