/**
 * T7 — o GATE do onboarding e a validação do formulário.
 *
 * O teste mais importante deste arquivo é o primeiro: **sessão de usuário
 * antigo não dispara tela nenhuma**. É o teste de aceite da fase Empresa ("a
 * pessoa física não percebe nada") e a prova da emenda #29 da auditoria — o
 * gate NÃO pode ser derivado de `perfis.cpf is null`, porque TODOS os usuários
 * atuais têm `cpf` NULL por decisão da spec e isso empurraria a base inteira
 * para uma tela de documento no próximo login.
 *
 * Tudo aqui é Node puro: `lib/onboarding.ts` não importa React, Supabase nem
 * toca no DOM no caminho de decisão.
 */
import { test, expect } from 'playwright/test';
import {
  CAMPOS_VAZIOS,
  MSG_DV_INVALIDO,
  VALIDADE_MARCA_MS,
  dadosParaEnvio,
  decidirOnboarding,
  ehCaminho,
  mensagemDoBanco,
  serializarMarca,
  validarOnboarding,
} from '../src/lib/onboarding';
import type { CamposOnboarding } from '../src/lib/onboarding';
import { formatarCNPJParcial, formatarCPFParcial } from '../src/lib/documento';

const AGORA = Date.UTC(2026, 7, 6, 12, 0, 0);

/** CPF válido (11144477735) e CNPJs válidos — numérico legado e alfanumérico. */
const CPF_OK = '111.444.777-35';
const CPF_DV_ERRADO = '111.444.777-36';
const CNPJ_OK = '11.222.333/0001-81';
const CNPJ_ALFA_OK = 'A1.B2C.3D4/E5F6-68';
const CNPJ_DV_ERRADO = '11.222.333/0001-82';

function campos(parcial: Partial<CamposOnboarding>): CamposOnboarding {
  return { ...CAMPOS_VAZIOS, ...parcial };
}

// ── O GATE ──────────────────────────────────────────────────────────────────

test('ACEITE DA FASE: sessão de usuário antigo NÃO dispara o onboarding', () => {
  // Usuário antigo = navegador que nunca passou pelo cadastro novo, logo sem a
  // chave `volt.onboarding`. `getItem` de chave ausente devolve exatamente
  // `null` — que é o que este teste alimenta.
  expect(decidirOnboarding(null, AGORA)).toBeNull();
  // E o caso adjacente: chave presente mas vazia (storage limpo pela metade).
  expect(decidirOnboarding('', AGORA)).toBeNull();
});

test('o gate não tem NENHUMA entrada além da marca — não existe caminho por "cpf nulo"', () => {
  // Um perfil de usuário antigo, com cpf NULL, passado como se fosse a marca:
  // nada disso vira caminho. A função só entende a própria marca.
  const perfilAntigo = JSON.stringify({ id: 'u1', nome: 'Ana', cpf: null, tipo_pessoa: null });
  expect(decidirOnboarding(perfilAntigo, AGORA)).toBeNull();
  expect(decidirOnboarding(JSON.stringify({ cpf: null }), AGORA)).toBeNull();
});

for (const caminho of ['pessoal', 'criar-empresa', 'entrar-empresa'] as const) {
  test(`marca recém-escrita dispara o caminho "${caminho}"`, () => {
    expect(decidirOnboarding(serializarMarca(caminho, AGORA), AGORA)).toBe(caminho);
  });
}

test('marca velha (cadastro abandonado) não emboscar ninguém: fora da janela, não dispara', () => {
  const naBorda = serializarMarca('criar-empresa', AGORA - VALIDADE_MARCA_MS + 1000);
  expect(decidirOnboarding(naBorda, AGORA)).toBe('criar-empresa');

  const passada = serializarMarca('criar-empresa', AGORA - VALIDADE_MARCA_MS - 1);
  expect(decidirOnboarding(passada, AGORA)).toBeNull();
});

test('marca com carimbo no futuro (relógio do aparelho mexido) não dispara', () => {
  expect(decidirOnboarding(serializarMarca('pessoal', AGORA + 60_000), AGORA)).toBeNull();
});

test('marca corrompida, de outro formato ou com caminho desconhecido não dispara', () => {
  expect(decidirOnboarding('{isto não é json', AGORA)).toBeNull();
  expect(decidirOnboarding('"pessoal"', AGORA)).toBeNull();
  expect(decidirOnboarding('null', AGORA)).toBeNull();
  expect(decidirOnboarding(JSON.stringify({ caminho: 'admin', em: AGORA }), AGORA)).toBeNull();
  expect(decidirOnboarding(JSON.stringify({ caminho: 'pessoal' }), AGORA)).toBeNull();
  expect(decidirOnboarding(JSON.stringify({ caminho: 'pessoal', em: 'ontem' }), AGORA)).toBeNull();
});

test('ehCaminho aceita só os três valores do cadastro', () => {
  expect(ehCaminho('pessoal')).toBe(true);
  expect(ehCaminho('criar-empresa')).toBe(true);
  expect(ehCaminho('entrar-empresa')).toBe(true);
  expect(ehCaminho('dono')).toBe(false);
  expect(ehCaminho(null)).toBe(false);
  expect(ehCaminho(3)).toBe(false);
});

// ── Validação: obrigatórios por caminho ─────────────────────────────────────

test('Pessoal: tudo em branco é válido (o caminho é pulável por desenho)', () => {
  expect(validarOnboarding('pessoal', CAMPOS_VAZIOS)).toEqual({});
});

test('Criar empresa: CPF e nome da empresa são obrigatórios; CNPJ não é', () => {
  const erros = validarOnboarding('criar-empresa', CAMPOS_VAZIOS);
  expect(erros.cpf).toBeTruthy();
  expect(erros.empresa).toBeTruthy();
  expect(erros.cnpj).toBeUndefined();

  const ok = validarOnboarding('criar-empresa', campos({ cpf: CPF_OK, empresa: 'Padaria do João' }));
  expect(ok).toEqual({});
});

test('Entrar numa empresa: código do convite e CPF são obrigatórios', () => {
  const erros = validarOnboarding('entrar-empresa', CAMPOS_VAZIOS);
  expect(erros.codigo).toBeTruthy();
  expect(erros.cpf).toBeTruthy();
  expect(erros.empresa).toBeUndefined();

  const ok = validarOnboarding('entrar-empresa', campos({ cpf: CPF_OK, codigo: 'abc123' }));
  expect(ok).toEqual({});
});

// ── Validação: o dígito verificador BLOQUEIA ────────────────────────────────

test('CPF com DV inválido bloqueia — inclusive no caminho Pessoal, onde ele é OPCIONAL', () => {
  // Opcional quer dizer "pode ficar em branco", não "pode estar errado".
  expect(validarOnboarding('pessoal', campos({ cpf: CPF_DV_ERRADO })).cpf).toBe(MSG_DV_INVALIDO);
  expect(validarOnboarding('criar-empresa', campos({ cpf: CPF_DV_ERRADO, empresa: 'X' })).cpf).toBe(
    MSG_DV_INVALIDO,
  );
  expect(validarOnboarding('pessoal', campos({ cpf: CPF_OK })).cpf).toBeUndefined();
});

test('CNPJ com DV inválido bloqueia; alfanumérico válido passa', () => {
  const base = { cpf: CPF_OK, empresa: 'Padaria do João' };
  expect(validarOnboarding('criar-empresa', campos({ ...base, cnpj: CNPJ_DV_ERRADO })).cnpj).toBe(
    MSG_DV_INVALIDO,
  );
  expect(validarOnboarding('criar-empresa', campos({ ...base, cnpj: CNPJ_OK })).cnpj).toBeUndefined();
  // Desde 31/07/2026 o CNPJ é alfanumérico (IN RFB 2.229/2024).
  expect(validarOnboarding('criar-empresa', campos({ ...base, cnpj: CNPJ_ALFA_OK })).cnpj).toBeUndefined();
});

test('a mensagem do DV é a literal da spec (não consulta órgão nenhum)', () => {
  expect(MSG_DV_INVALIDO).toBe(
    'Esse número não confere. Confira se digitou certo — a gente valida pelo cálculo do próprio documento, não consulta nenhum órgão.',
  );
});

test('data de nascimento: limite estático de 1900 e nada no futuro', () => {
  const hoje = '2026-08-06';
  expect(validarOnboarding('pessoal', campos({ nascimento: '1990-03-14' }), hoje)).toEqual({});
  expect(validarOnboarding('pessoal', campos({ nascimento: '1899-12-31' }), hoje).nascimento).toBeTruthy();
  expect(validarOnboarding('pessoal', campos({ nascimento: '2026-08-07' }), hoje).nascimento).toBeTruthy();
  expect(validarOnboarding('pessoal', campos({ nascimento: '' }), hoje).nascimento).toBeUndefined();
});

// ── Normalização antes do envio ─────────────────────────────────────────────

test('ao servidor vai o documento CRU e normalizado, nunca a máscara', () => {
  const envio = dadosParaEnvio(
    'criar-empresa',
    campos({ nome: '  Ana Lima  ', cpf: CPF_OK, cnpj: CNPJ_ALFA_OK, empresa: ' Padaria do João ' }),
  );
  expect(envio.cpf).toBe('11144477735');
  expect(envio.cnpj).toBe('A1B2C3D4E5F668');
  expect(envio.nome).toBe('Ana Lima');
  expect(envio.empresa).toBe('Padaria do João');
});

test('campos de outro caminho não vazam para a RPC', () => {
  const preenchido = campos({
    nome: 'Ana',
    cpf: CPF_OK,
    empresa: 'Padaria',
    cnpj: CNPJ_OK,
    codigo: 'convite-xyz',
  });

  // O estado é UM só (é o que preserva os valores ao alternar de caminho), mas
  // o payload é recortado pelo caminho escolhido.
  const pessoal = dadosParaEnvio('pessoal', preenchido);
  expect(pessoal.empresa).toBeNull();
  expect(pessoal.cnpj).toBeNull();
  expect(pessoal.codigo).toBeNull();

  const empresa = dadosParaEnvio('criar-empresa', preenchido);
  expect(empresa.empresa).toBe('Padaria');
  expect(empresa.codigo).toBeNull();

  const convite = dadosParaEnvio('entrar-empresa', preenchido);
  expect(convite.codigo).toBe('convite-xyz');
  expect(convite.empresa).toBeNull();
  expect(convite.cnpj).toBeNull();
});

test('vazio vira null, não string vazia (a RPC trata null, não "")', () => {
  const envio = dadosParaEnvio('pessoal', CAMPOS_VAZIOS);
  expect(envio.nome).toBeNull();
  expect(envio.cpf).toBeNull();
  expect(envio.dataNascimento).toBeNull();
});

// ── Máscaras progressivas ───────────────────────────────────────────────────

test('máscara de CPF cresce com a digitação e descarta o que não for dígito', () => {
  expect(formatarCPFParcial('1')).toBe('1');
  expect(formatarCPFParcial('111')).toBe('111');
  expect(formatarCPFParcial('1114')).toBe('111.4');
  expect(formatarCPFParcial('1114447')).toBe('111.444.7');
  expect(formatarCPFParcial('11144477735')).toBe('111.444.777-35');
  expect(formatarCPFParcial('111.444.777-35')).toBe('111.444.777-35');
  expect(formatarCPFParcial('abc111')).toBe('111');
  expect(formatarCPFParcial('111444777359999')).toBe('111.444.777-35');
});

test('máscara de CNPJ aceita LETRAS nas 12 primeiras posições e só dígitos nos DVs', () => {
  expect(formatarCNPJParcial('a1b2c3')).toBe('A1.B2C.3');
  expect(formatarCNPJParcial('A1B2C3D4E5F668')).toBe('A1.B2C.3D4/E5F6-68');
  expect(formatarCNPJParcial('11222333000181')).toBe('11.222.333/0001-81');
  // Letra na posição de DV é ruído: não entra.
  expect(formatarCNPJParcial('11222333000-1AB')).toBe('11.222.333/0001');
  expect(formatarCNPJParcial('11.222.333/0001-81999')).toBe('11.222.333/0001-81');
});

// ── Erros do banco ──────────────────────────────────────────────────────────

test('a mensagem do banco é EXIBIDA como veio quando é mensagem de usuário', () => {
  // Genérica de propósito (mata o oráculo de enumeração): não reescrever.
  const colisao = 'Essa empresa já está no Volt — peça o código de convite a quem a cadastrou.';
  expect(mensagemDoBanco({ message: colisao })).toBe(colisao);
  expect(mensagemDoBanco({ message: 'Convite inválido ou expirado.' })).toBe('Convite inválido ou expirado.');
  expect(mensagemDoBanco({ message: 'Muitas tentativas. Tente novamente em uma hora.' })).toBe(
    'Muitas tentativas. Tente novamente em uma hora.',
  );
});

test('só o erro de programador e a falha de rede são substituídos', () => {
  expect(mensagemDoBanco({ message: 'não autenticado' })).toContain('sessão expirou');
  expect(mensagemDoBanco(new TypeError('Failed to fetch'))).toContain('Sem conexão');
  expect(mensagemDoBanco({})).toBe('Não foi possível salvar agora. Tente de novo.');
  expect(mensagemDoBanco(null)).toBe('Não foi possível salvar agora. Tente de novo.');
});
