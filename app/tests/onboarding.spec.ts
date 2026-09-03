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
  MSG_CNPJ_OBRIGATORIO,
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

for (const caminho of ['pessoal', 'criar-empresa'] as const) {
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

test('ehCaminho aceita só os dois valores do cadastro — a 0027 tirou "entrar-empresa"', () => {
  expect(ehCaminho('pessoal')).toBe(true);
  expect(ehCaminho('criar-empresa')).toBe(true);
  expect(ehCaminho('entrar-empresa')).toBe(false);
  expect(ehCaminho('dono')).toBe(false);
  expect(ehCaminho(null)).toBe(false);
  expect(ehCaminho(3)).toBe(false);
});

// ── Validação: obrigatórios por caminho ─────────────────────────────────────

test('Pessoal: tudo em branco é válido (o caminho é pulável por desenho)', () => {
  expect(validarOnboarding('pessoal', CAMPOS_VAZIOS)).toEqual({});
});

test('Criar empresa: CPF, nome da empresa e CNPJ são todos obrigatórios (task 6b)', () => {
  // ANTES da task 6b, CNPJ era opcional aqui — a migration 0029 fechou essa
  // porta no banco (RPC recusa CNPJ ausente), e a re-revisão da T6b (CRÍTICO)
  // cobrou o bloqueio já no cliente: a tela não pode mais convidar quem
  // preenche a valer o que o banco recusaria depois.
  const erros = validarOnboarding('criar-empresa', CAMPOS_VAZIOS);
  expect(erros.cpf).toBeTruthy();
  expect(erros.empresa).toBeTruthy();
  expect(erros.cnpj).toBe(MSG_CNPJ_OBRIGATORIO);

  const semCnpj = validarOnboarding(
    'criar-empresa',
    campos({ cpf: CPF_OK, empresa: 'Padaria do João' }),
  );
  expect(semCnpj.cnpj).toBe(MSG_CNPJ_OBRIGATORIO);

  const ok = validarOnboarding(
    'criar-empresa',
    campos({ cpf: CPF_OK, empresa: 'Padaria do João', cnpj: CNPJ_OK }),
  );
  expect(ok).toEqual({});
});

test('CNPJ só de pontuação conta como AUSENTE, não como DV inválido (rodada de correção 2)', () => {
  // Achado do revisor: `campos.cnpj.trim()` deixava sobreviver uma entrada
  // só de pontuação ("..", "--") — não é whitespace, então `.trim()` não a
  // esvazia, e ela caía na mensagem de DV inválido em vez da de "obrigatório".
  // `normalizarDocumento` (mesma função que `CriarEmpresaDialog` já usava)
  // remove tudo que não é alfanumérico, então essa entrada vira `''` de
  // verdade e recebe a mensagem certa.
  const base = { cpf: CPF_OK, empresa: 'Padaria do João' };
  for (const cnpjSoPontuacao of ['..', '--', '  . .  ', '/-.']) {
    const erros = validarOnboarding('criar-empresa', campos({ ...base, cnpj: cnpjSoPontuacao }));
    expect(erros.cnpj, `cnpj="${cnpjSoPontuacao}" deveria contar como ausente`).toBe(
      MSG_CNPJ_OBRIGATORIO,
    );
  }

  // O mesmo vale para CPF (mesma função, mesmo bug em potencial).
  const cpfSoPontuacao = validarOnboarding(
    'criar-empresa',
    campos({ cpf: '..', empresa: 'Padaria do João', cnpj: CNPJ_OK }),
  );
  expect(cpfSoPontuacao.cpf).toBe('Informe seu CPF.');
});

test('a mensagem de CNPJ ausente é a mesma literal que o banco usa (0029)', () => {
  // Não é coincidência: `app/src/lib/onboarding.ts` copia o texto exato de
  // `c_cnpj_obrigatorio` na migration 0029, para quem eventualmente vir a
  // mensagem crua do servidor (um caminho que não deveria mais existir, mas
  // pode existir por um bug futuro) ler o mesmo texto que o formulário já
  // mostrava.
  expect(MSG_CNPJ_OBRIGATORIO).toBe('Informe o CNPJ da empresa.');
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
  });

  // O estado é UM só (é o que preserva os valores ao alternar de caminho), mas
  // o payload é recortado pelo caminho escolhido.
  const pessoal = dadosParaEnvio('pessoal', preenchido);
  expect(pessoal.empresa).toBeNull();
  expect(pessoal.cnpj).toBeNull();

  const empresa = dadosParaEnvio('criar-empresa', preenchido);
  expect(empresa.empresa).toBe('Padaria');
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
  // Mesma redação de `app/tests/visual/onboarding.spec.ts` (a 0028 tirou o
  // "código de convite" da mensagem que o banco devolve na colisão de CNPJ).
  const colisao = 'Essa empresa já está cadastrada no Volt.';
  expect(mensagemDoBanco({ message: colisao })).toBe(colisao);
  // Outro exemplo de mensagem GENÉRICA de usuário, real e ainda viva (a de
  // `definir_cpf`, 0021) — não "Convite inválido ou expirado.", que era a de
  // `aceitar_convite`, removida pela 0027.
  expect(mensagemDoBanco({ message: 'CPF inválido.' })).toBe('CPF inválido.');
  expect(mensagemDoBanco({ message: 'Muitas tentativas. Tente novamente em uma hora.' })).toBe(
    'Muitas tentativas. Tente novamente em uma hora.',
  );
});

test('PGRST116 (UPDATE que a RLS deixou em 0 linhas) vira frase de permissão em PT, não o inglês cru', () => {
  // Ajustes pós-teste (02/09): funcionário sem `editar_alheio` clicava em
  // "Conferir" no lançamento do colega e via "Cannot coerce the result to a
  // single JSON object" — o `.single()` de `atualizarTransacao` sobre zero
  // linhas. A causa é permissão; a mensagem tem de dizer isso.
  //
  // Frase NEUTRA desde 03/09 (fase Projetos): `atualizarProjeto` cai no MESMO
  // código quando a policy de `projetos` recusa, e "este lançamento" mentiria
  // para quem editava um projeto.
  expect(
    mensagemDoBanco({ code: 'PGRST116', message: 'Cannot coerce the result to a single JSON object' }),
  ).toBe('Você não tem permissão para alterar este registro.');
});

test('só o erro de programador e a falha de rede são substituídos', () => {
  expect(mensagemDoBanco({ message: 'não autenticado' })).toContain('sessão expirou');
  expect(mensagemDoBanco(new TypeError('Failed to fetch'))).toContain('Sem conexão');
  expect(mensagemDoBanco({})).toBe('Não foi possível salvar agora. Tente de novo.');
  expect(mensagemDoBanco(null)).toBe('Não foi possível salvar agora. Tente de novo.');
});

test('a FK do cliente vira frase em PT -- mas so quando a constraint e a dela', () => {
  // 23001 = restrict_violation, o que `on delete restrict` levanta de verdade
  // (medido em PGlite, 03/09; a 0049:25 diz 23503 para OUTRO cenario).
  expect(
    mensagemDoBanco({
      code: '23001',
      message:
        'update or delete on table "clientes" violates foreign key constraint "fk_oportunidade_cliente" on table "oportunidades"',
    }),
  ).toBe('Este cliente tem oportunidades registradas — encerre-as antes de apagar.');

  // 23503 entra junto porque um NO ACTION postergado o produziria, e a frase
  // certa e a mesma -- desde que seja a MESMA constraint.
  expect(
    mensagemDoBanco({
      code: '23503',
      message: 'violates foreign key constraint "fk_oportunidade_cliente"',
    }),
  ).toBe('Este cliente tem oportunidades registradas — encerre-as antes de apagar.');

  // A ANCORA que prova que a guarda funciona: `23503` de OUTRA constraint (a
  // FK composta da 0031, no vinculo de funcionario) NAO pode falar em
  // oportunidades -- `mensagemDoBanco` serve sete telas.
  const outra = 'insert or update on table "espaco_membros" violates foreign key constraint "fk_membro_cargo"';
  expect(mensagemDoBanco({ code: '23503', message: outra })).toBe(outra);
});
