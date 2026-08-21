/**
 * `lib/cadastroEmpresa.ts` — o par que carrega o cadastro da empresa através da
 * confirmação de e-mail.
 *
 * O defeito que este módulo consertou (2026-08-21, apontado pelo dono depois de
 * testar): com confirmação de e-mail ativa o `signUp` volta SEM sessão, o app
 * jogava fora tudo o que a Recepção coletou, e o `OnboardingPage` pedia os
 * MESMOS cinco campos de novo. Agora os dados atravessam pelo `options.data` do
 * `signUp` (→ `raw_user_meta_data` no servidor) e o primeiro login conclui
 * sozinho.
 *
 * ── O que este arquivo protege, e por que é aqui ────────────────────────────
 * `metadadosDoCadastro` (o que ESCREVE no metadado) e `lerDadosPendentes` (o
 * que LÊ) são duas funções em pontas opostas de uma viagem que passa pelo
 * servidor e por um clique de e-mail. Nada no TypeScript liga uma à outra: o
 * lado que lê recebe `unknown`, de propósito, porque o que volta do servidor
 * não tem tipo garantido. Renomear uma chave num lado só compila, passa no
 * lint, e some — o cadastro simplesmente volta a pedir tudo de novo, em
 * silêncio, para quem confirmou o e-mail.
 *
 * Por isso o contrato é testado como IDA E VOLTA, e não como duas listas de
 * nomes de chave: duas listas seriam uma terceira cópia da mesma decisão, livre
 * para divergir junto. O teste de ida e volta só passa se os dois lados
 * concordarem de fato.
 *
 * E `lerDadosPendentes` falha FECHADO de propósito — os casos negativos abaixo
 * são metade do valor do módulo, não guarnição. Completar um cadastro pela
 * metade criaria uma empresa com dado torto (CNPJ é único no índice da 0029) e
 * sem ninguém para consertar.
 */
import { expect, test } from 'playwright/test';
import { lerDadosPendentes, metadadosDoCadastro } from '../src/lib/cadastroEmpresa';
import type { DadosEmpresaPendente } from '../src/lib/cadastroEmpresa';

/** CPF com DV válido — o mesmo que os testes de browser deste projeto usam. */
const CPF = '11144477735';
/** CNPJ alfanumérico válido (IN RFB 2.229/2024), como em `recepcao.spec.ts`. */
const CNPJ = 'A1B2C3D4E5F668';

const DADOS: DadosEmpresaPendente = {
  nome: 'Joana Torres',
  cpf: CPF,
  nascimento: '1988-05-02',
  cnpj: CNPJ,
  nomeEmpresa: 'Torres Consultoria',
};

/**
 * O metadado completo é SEMPRE produzido por `metadadosDoCadastro`, nunca
 * escrito à mão aqui: uma cópia literal das chaves neste arquivo continuaria
 * verde depois de um rename e esconderia exatamente o defeito que estes testes
 * existem para pegar.
 */
const COMPLETO = metadadosDoCadastro(DADOS);

// ── O contrato: ida e volta ─────────────────────────────────────────────────

test('ida e volta: o que `metadadosDoCadastro` escreve é exatamente o que `lerDadosPendentes` lê', () => {
  expect(lerDadosPendentes(metadadosDoCadastro(DADOS))).toEqual(DADOS);
});

test('ida e volta com documento MASCARADO: a volta traz o documento normalizado', () => {
  // A Recepção já normaliza antes de chamar, mas o `CriarEmpresaDialog` e o
  // colar-do-clipboard existem — e o servidor guarda o que mandarem. A volta
  // tem de ser o documento CRU, que é o que as RPCs `definir_cpf` e
  // `criar_espaco_empresa` esperam.
  const mascarado: DadosEmpresaPendente = { ...DADOS, cpf: '111.444.777-35', cnpj: 'A1.B2C.3D4/E5F6-68' };
  expect(lerDadosPendentes(metadadosDoCadastro(mascarado))).toEqual(DADOS);
});

test('nenhuma chave escrita é decoração: apagar qualquer uma FECHA a leitura', () => {
  const chaves = Object.keys(COMPLETO);
  // Trava contra o teste virar vácuo: se `metadadosDoCadastro` passasse a
  // devolver `{}`, o laço abaixo não rodaria nenhuma vez e ficaria verde.
  expect(chaves.length, 'o metadado saiu vazio — o laço abaixo não mediria nada').toBe(6);

  for (const chave of chaves) {
    const semUma: Record<string, unknown> = { ...COMPLETO };
    delete semUma[chave];
    expect(
      lerDadosPendentes(semUma),
      `sem "${chave}" a leitura deveria falhar fechado — a chave está sendo escrita à toa`,
    ).toBeNull();
  }
});

// ── Falha fechado: cada motivo, um por um ───────────────────────────────────

test('metadado ausente ou não-objeto devolve null', () => {
  // `null` é o valor que `useCadastroPendente` passa quando não há sessão
  // (`sessao?.user?.user_metadata ?? null`); os outros são o que um servidor
  // ou um mock podem devolver no lugar do objeto esperado.
  for (const entrada of [null, undefined, '', 'trabalho', 42, []] as const) {
    expect(lerDadosPendentes(entrada), `entrada: ${JSON.stringify(entrada)}`).toBeNull();
  }
});

test('metadado de conta PESSOAL não é cadastro de empresa pendente', () => {
  // O cadastro pessoal (`LoginPage`) não manda metadado nenhum, mas o gatilho
  // da 0026 aceita `tipo_conta: 'pessoal'` — e um dia alguém vai mandar. Ler
  // isso como "empresa por criar" abriria uma empresa para quem nunca pediu.
  expect(lerDadosPendentes({ ...COMPLETO, tipo_conta: 'pessoal' })).toBeNull();
  expect(lerDadosPendentes({ ...COMPLETO, tipo_conta: '' })).toBeNull();
});

test('campo de texto vazio (ou só espaço) devolve null', () => {
  for (const chave of ['nome', 'nascimento', 'nome_empresa'] as const) {
    expect(lerDadosPendentes({ ...COMPLETO, [chave]: '' }), `"${chave}" vazio`).toBeNull();
    expect(lerDadosPendentes({ ...COMPLETO, [chave]: '   ' }), `"${chave}" só com espaço`).toBeNull();
  }
});

test('CPF com dígito verificador INVÁLIDO devolve null', () => {
  // Último dígito trocado: 11 dígitos, formato perfeito, DV que não fecha.
  // A RPC `definir_cpf` também recusaria (0021) — mas aí a pessoa já teria
  // visto "Criando sua empresa…" e um erro de banco no lugar do formulário
  // que resolve o problema dela.
  expect(lerDadosPendentes({ ...COMPLETO, cpf: '11144477734' })).toBeNull();
  expect(lerDadosPendentes({ ...COMPLETO, cpf: '11111111111' })).toBeNull();
  expect(lerDadosPendentes({ ...COMPLETO, cpf: '111444777' })).toBeNull();
});

test('CNPJ com dígito verificador INVÁLIDO devolve null', () => {
  expect(lerDadosPendentes({ ...COMPLETO, cnpj: 'A1B2C3D4E5F669' })).toBeNull();
  expect(lerDadosPendentes({ ...COMPLETO, cnpj: 'A1B2C3D4E5F6' })).toBeNull();
});

test('o caminho feliz continua feliz depois de todos os "null" acima', () => {
  // Âncora positiva do arquivo inteiro: se `lerDadosPendentes` passasse a
  // devolver `null` para tudo, TODOS os testes negativos acima ficariam verdes
  // por vacuidade — e o app cairia no formulário manual para sempre, que é o
  // defeito original de volta.
  const lido = lerDadosPendentes(COMPLETO);
  expect(lido).not.toBeNull();
  expect(lido?.nomeEmpresa).toBe('Torres Consultoria');
  expect(lido?.cnpj).toBe(CNPJ);
});
