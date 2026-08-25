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
 * conta se o vínculo falhar, o retorno de `deleteUser` sendo conferido) não
 * roda aqui — isso exige o runtime Deno e uma instância Supabase de verdade.
 * Ver `task-6-report.md` (seção "Rodada de correção 1") para a lista
 * explícita do que ficou sem cobertura.
 *
 * ── ACHADO DA REVISÃO ADVERSARIAL (rodada de correção 1) ───────────────────
 * A primeira versão do veredito perguntava só "é dono DESTE espaço?".
 * Isso é a pergunta ERRADA: todo usuário do Volt pessoal é `dono` do PRÓPRIO
 * espaço pessoal (`handle_new_user()` v5 + backfill da 0022). Um usuário
 * comum passando `espaco_id: <o próprio uid>` seria aprovado de verdade. A
 * pergunta certa — testada abaixo — é "é dono de um espaço de EMPRESA?".
 *
 * ── E DESDE A TASK 5 (Empresa 2B): dono **OU** o verbo `gerir_pessoas` ─────
 * O veredito virou `podeCriarFuncionario(vinculo, temGerirPessoas)`, e o
 * `temGerirPessoas` vem do BANCO (`espacos_onde_posso`, migration 0032), não
 * de uma reimplementação do motor em TypeScript. Os testes abaixo cobrem as
 * duas armadilhas do caminho novo: o verbo NÃO vale em espaço pessoal (a
 * função do banco devolve o espaço pessoal de quem é dono dele), e vínculo
 * inativo não autoriza ninguém.
 */
import { test, expect } from 'playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  podeCriarFuncionario,
  podeOutorgarCargoOuSetor,
  rpcContemEspaco,
  vereditoDoVerbo,
  MSG_SETOR_FORA_DO_PROPRIO,
  MSG_CARGO_MAIOR_QUE_O_PROPRIO,
  type CargoParaOutorga,
} from '../../supabase/functions/criar-funcionario/autorizacao';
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

// ── podeCriarFuncionario ─────────────────────────────────────────────────────

/** Um vínculo de dono ATIVO num espaço de EMPRESA — o caso feliz. */
const DONO_DE_EMPRESA = { papel: 'dono', ativo: true, espaco: { pessoal: false } };

test('podeCriarFuncionario: aceita dono ATIVO de um espaço de EMPRESA', () => {
  expect(podeCriarFuncionario(DONO_DE_EMPRESA, false)).toBe(true);
});

test('podeCriarFuncionario: RECUSA dono de um espaço PESSOAL (o achado da revisão)', () => {
  // Todo usuário do Volt pessoal é 'dono' do próprio espaço pessoal
  // (handle_new_user v5 + backfill da 0022). Sem esta checagem, qualquer
  // usuário comum passaria o próprio uid como espaco_id e seria aprovado.
  expect(podeCriarFuncionario({ ...DONO_DE_EMPRESA, espaco: { pessoal: true } }, false)).toBe(false);
});

test('podeCriarFuncionario: recusa um não-dono SEM o verbo, em espaço de empresa', () => {
  expect(podeCriarFuncionario({ ...DONO_DE_EMPRESA, papel: 'membro' }, false)).toBe(false);
});

test('podeCriarFuncionario: ACEITA um não-dono que TEM `gerir_pessoas` (Task 5)', () => {
  // O par positivo do teste acima, no MESMO vínculo: a única diferença é o
  // veredito que veio do banco. Sem este caso, o verbo poderia não estar
  // ligado a nada e os outros testes continuariam verdes.
  expect(podeCriarFuncionario({ ...DONO_DE_EMPRESA, papel: 'membro' }, true)).toBe(true);
});

test('podeCriarFuncionario: o VERBO não vale em espaço PESSOAL', () => {
  // A armadilha do caminho novo: `espacos_onde_posso` devolve TAMBÉM o espaço
  // pessoal de quem é dono dele (o ramo `papel = 'dono'` curto-circuita lá
  // dentro). Se o verbo autorizasse sozinho, o buraco da rodada de correção 1
  // voltaria inteiro por outra porta.
  expect(
    podeCriarFuncionario({ papel: 'membro', ativo: true, espaco: { pessoal: true } }, true),
  ).toBe(false);
});

test('podeCriarFuncionario: vínculo INATIVO não autoriza — nem dono, nem quem tem o verbo', () => {
  // `ativo` entrou na 0031 e a 0032 pôs `and m.ativo` nas três funções do
  // motor: desligar alguém tem de valer na chamada seguinte. Sem esta guarda,
  // um ex-sócio desligado continuaria criando contas enquanto já não consegue
  // nem ver um lançamento.
  expect(podeCriarFuncionario({ ...DONO_DE_EMPRESA, ativo: false }, false)).toBe(false);
  expect(podeCriarFuncionario({ ...DONO_DE_EMPRESA, papel: 'membro', ativo: false }, true)).toBe(
    false,
  );
});

test('podeCriarFuncionario: recusa vínculo ausente (null ou undefined)', () => {
  // É o caso do `.maybeSingle()` sem linha: o usuário não é membro do espaço,
  // ou RLS não deixou ele enxergar a linha — os dois casos têm de recusar.
  expect(podeCriarFuncionario(null, false)).toBe(false);
  expect(podeCriarFuncionario(undefined, false)).toBe(false);
  // Nem com o verbo: sem vínculo, nenhum espaço de empresa foi provado.
  expect(podeCriarFuncionario(null, true)).toBe(false);
});

test('podeCriarFuncionario: recusa quando o dado do espaço vem ausente/incompleto', () => {
  expect(podeCriarFuncionario({ ...DONO_DE_EMPRESA, espaco: null }, false)).toBe(false);
  // Simula falha de embed (chave nem presente na linha, não só `null`).
  const semEspaco = { papel: 'dono', ativo: true } as unknown as Parameters<
    typeof podeCriarFuncionario
  >[0];
  expect(podeCriarFuncionario(semEspaco, false)).toBe(false);
});

test('podeCriarFuncionario: recusa quando `ativo` vem ausente (fail-closed no formato)', () => {
  // A coluna é `not null default true` (0031): ausência aqui significa consulta
  // torta, não membro ativo — e dado ausente não pode virar autorização por
  // acidente, do mesmo jeito que `pessoal`.
  expect(podeCriarFuncionario({ papel: 'dono', espaco: { pessoal: false } }, false)).toBe(false);
});

test('podeCriarFuncionario: recusa qualquer papel que não seja "dono" quando não há verbo', () => {
  for (const papel of ['membro', 'convidado', 'admin', '', 'DONO', 'dono ']) {
    expect(
      podeCriarFuncionario({ ...DONO_DE_EMPRESA, papel }, false),
      `deveria recusar papel="${papel}"`,
    ).toBe(false);
  }
});

// ── rpcContemEspaco ──────────────────────────────────────────────────────────
// A ponte entre a resposta de `espacos_onde_posso` e o veredito. Ela existe
// porque a diferença entre as duas serializações do PostgREST, chegando calada,
// viraria um 403 para quem TEM o verbo — indistinguível de "não tem permissão".

const ESPACO = '8f4a1c2e-1b3d-4e5f-a6b7-c8d9e0f1a2b3';
const OUTRO_ESPACO = '00000000-0000-4000-8000-000000000001';

test('rpcContemEspaco: acha o espaço na lista de escalares (a forma do PostgREST)', () => {
  expect(rpcContemEspaco([OUTRO_ESPACO, ESPACO], ESPACO)).toBe(true);
});

test('rpcContemEspaco: acha o espaço também na forma de objeto', () => {
  expect(rpcContemEspaco([{ espacos_onde_posso: ESPACO }], ESPACO)).toBe(true);
});

test('rpcContemEspaco: NÃO acha o que não está lá — nas duas formas', () => {
  // Par negativo dos dois positivos acima, pelos MESMOS formatos: sem isto,
  // uma implementação que devolvesse `true` sempre passaria nos dois.
  expect(rpcContemEspaco([OUTRO_ESPACO], ESPACO)).toBe(false);
  expect(rpcContemEspaco([{ espacos_onde_posso: OUTRO_ESPACO }], ESPACO)).toBe(false);
  expect(rpcContemEspaco([], ESPACO)).toBe(false);
});

test('rpcContemEspaco: fail-closed em tudo que não é lista', () => {
  for (const dados of [null, undefined, 'texto', 42, { espacos_onde_posso: ESPACO }]) {
    expect(rpcContemEspaco(dados, ESPACO), `deveria recusar: ${JSON.stringify(dados)}`).toBe(false);
  }
});

// ── vereditoDoVerbo ──────────────────────────────────────────────────────────
// A LIGAÇÃO entre a resposta de `espacos_onde_posso` e o espaço DESTA chamada.
// `rpcContemEspaco` já é bem coberta acima; o que falta prender é o par
// positivo/negativo por ESPAÇO — o mutante que a revisão da Task 5 mediu
// (trocar a ligação por `espacosComVerbo.length > 0`) só morre se algum teste
// falhar quando o verbo existe em OUTRO espaço, não no pedido.

test('vereditoDoVerbo: aprova quando o espaço pedido está na lista devolvida pelo banco', () => {
  expect(vereditoDoVerbo([OUTRO_ESPACO, ESPACO], ESPACO)).toBe(true);
});

test('vereditoDoVerbo: RECUSA quando só um OUTRO espaço está na lista — o vazamento entre empresas', () => {
  // Par negativo: uma gerente com `gerir_pessoas` na empresa A (aqui,
  // OUTRO_ESPACO) não pode criar funcionário na empresa B (ESPACO) só porque
  // tem o verbo em algum lugar. `espacosComVerbo.length > 0` aprovaria isto —
  // é exatamente o mutante que este teste mata.
  expect(vereditoDoVerbo([OUTRO_ESPACO], ESPACO)).toBe(false);
});

test('vereditoDoVerbo: fail-closed quando a lista vem vazia ou em formato inesperado', () => {
  expect(vereditoDoVerbo([], ESPACO)).toBe(false);
  expect(vereditoDoVerbo(null, ESPACO)).toBe(false);
  expect(vereditoDoVerbo(undefined, ESPACO)).toBe(false);
});

// ── podeOutorgarCargoOuSetor ─────────────────────────────────────────────────
// O achado CRÍTICO da revisão da Task 5, versão RATIFICADA pelo dono em
// 2026-08-22: o não-dono com `gerir_pessoas` outorga sim, mas só DENTRO DO QUE
// ELE JÁ TEM (setor igual ao dele; cargo com permissões ⊆ e escopo ≤ os dele).
// Prova nos dois sentidos, como a restrição global do projeto exige.

/** Setor do PRÓPRIO vínculo do chamador não-dono. */
const SETOR_DO_VINCULO = '11111111-1111-4111-8111-111111111111';
/** Um setor de OUTRA parte do espaço — não o do chamador. */
const SETOR_FORA_DO_VINCULO = '33333333-3333-4333-8333-333333333333';
/** `cargo_id` genérico do CORPO — o veredito não compara ids, só os objetos lidos do banco. */
const CARGO_ID_ALVO = '22222222-2222-4222-8222-222222222222';

const CARGO_DO_CHAMADOR: CargoParaOutorga = {
  permissoes: ['lancar_despesa', 'ver_relatorio'],
  escopo: 'setor',
};
/** Mesmas permissões e mesmo escopo do chamador — "cargo igual ao dele". */
const CARGO_ALVO_IGUAL: CargoParaOutorga = {
  permissoes: ['lancar_despesa', 'ver_relatorio'],
  escopo: 'setor',
};
/** Um verbo (`gerir_pessoas`) que o chamador NÃO tem — não é subconjunto. */
const CARGO_ALVO_VERBO_A_MAIS: CargoParaOutorga = {
  permissoes: ['lancar_despesa', 'ver_relatorio', 'gerir_pessoas'],
  escopo: 'setor',
};
/** Permissões dentro do subconjunto, mas escopo `tudo` > `setor` do chamador. */
const CARGO_ALVO_ESCOPO_MAIOR: CargoParaOutorga = {
  permissoes: ['lancar_despesa'],
  escopo: 'tudo',
};
/** Permissões dentro do subconjunto, escopo `proprios` < `setor` do chamador
 *  — ESTRITAMENTE menor, não igual (achado 3c da revisão ampla). */
const CARGO_ALVO_ESCOPO_MENOR: CargoParaOutorga = {
  permissoes: ['lancar_despesa'],
  escopo: 'proprios',
};

test('podeOutorgarCargoOuSetor: o DONO outorga qualquer cargo/setor do espaço — permitido', () => {
  // Sem mudança de comportamento: nem os cargos nem o setor do vínculo do
  // dono entram na conta — ele passa até `undefined` para provar que o ramo
  // do dono curto-circuita antes de olhar qualquer um dos dois.
  expect(
    podeOutorgarCargoOuSetor({
      papel: 'dono',
      cargoIdAlvo: CARGO_ID_ALVO,
      setorIdAlvo: SETOR_FORA_DO_VINCULO,
      setorIdVinculo: null,
      cargoDoChamador: undefined,
      cargoAlvo: undefined,
    }),
  ).toBe(null);
});

test('podeOutorgarCargoOuSetor: não-dono outorga o PRÓPRIO setor + um cargo igual ao dele — permitido', () => {
  expect(
    podeOutorgarCargoOuSetor({
      papel: 'membro',
      cargoIdAlvo: CARGO_ID_ALVO,
      setorIdAlvo: SETOR_DO_VINCULO,
      setorIdVinculo: SETOR_DO_VINCULO,
      cargoDoChamador: CARGO_DO_CHAMADOR,
      cargoAlvo: CARGO_ALVO_IGUAL,
    }),
  ).toBe(null);
});

test('podeOutorgarCargoOuSetor: não-dono outorga cargo com um VERBO a mais que o dele — RECUSADO', () => {
  // O par negativo do achado Crítico, eixo das permissões: `gerir_pessoas` no
  // alvo e ausente no chamador quebra o `⊆` — é a escalada de privilégio que
  // a revisão encontrou.
  expect(
    podeOutorgarCargoOuSetor({
      papel: 'membro',
      cargoIdAlvo: CARGO_ID_ALVO,
      setorIdAlvo: null,
      setorIdVinculo: SETOR_DO_VINCULO,
      cargoDoChamador: CARGO_DO_CHAMADOR,
      cargoAlvo: CARGO_ALVO_VERBO_A_MAIS,
    }),
  ).toBe(MSG_CARGO_MAIOR_QUE_O_PROPRIO);
});

test('podeOutorgarCargoOuSetor: não-dono outorga cargo de ESCOPO maior (setor → tudo) — RECUSADO', () => {
  // O par negativo do achado Crítico, eixo do escopo: permissões dentro do
  // subconjunto não basta se o escopo do alvo é maior — os DOIS eixos valem
  // ao mesmo tempo.
  expect(
    podeOutorgarCargoOuSetor({
      papel: 'membro',
      cargoIdAlvo: CARGO_ID_ALVO,
      setorIdAlvo: null,
      setorIdVinculo: SETOR_DO_VINCULO,
      cargoDoChamador: CARGO_DO_CHAMADOR,
      cargoAlvo: CARGO_ALVO_ESCOPO_MAIOR,
    }),
  ).toBe(MSG_CARGO_MAIOR_QUE_O_PROPRIO);
});

// Achado 3c da revisão ampla: os testes cobrem escopo IGUAL (permitido) e
// escopo MAIOR (recusado), mas nenhum prova `proprios` sob `setor` —
// escopo ESTRITAMENTE MENOR — permitido. Sem este teste, um mutante que
// trocasse `rankAlvo > rankChamador` por `rankAlvo !== rankChamador` em
// `autorizacao.ts:244` sobreviveria: ele também recusa quando `rankAlvo <
// rankChamador`, e nenhum teste existente pega isso.
test('podeOutorgarCargoOuSetor: não-dono outorga cargo de ESCOPO estritamente menor (proprios ← setor) — permitido', () => {
  expect(
    podeOutorgarCargoOuSetor({
      papel: 'membro',
      cargoIdAlvo: CARGO_ID_ALVO,
      setorIdAlvo: null,
      setorIdVinculo: SETOR_DO_VINCULO,
      cargoDoChamador: CARGO_DO_CHAMADOR,
      cargoAlvo: CARGO_ALVO_ESCOPO_MENOR,
    }),
  ).toBe(null);
});

test('podeOutorgarCargoOuSetor: não-dono outorga um SETOR que não é o dele — RECUSADO', () => {
  expect(
    podeOutorgarCargoOuSetor({
      papel: 'membro',
      cargoIdAlvo: null,
      setorIdAlvo: SETOR_FORA_DO_VINCULO,
      setorIdVinculo: SETOR_DO_VINCULO,
      cargoDoChamador: undefined,
      cargoAlvo: undefined,
    }),
  ).toBe(MSG_SETOR_FORA_DO_PROPRIO);

  // Vínculo do chamador com setor_id NULO: o único valor aceito também é nulo.
  expect(
    podeOutorgarCargoOuSetor({
      papel: 'membro',
      cargoIdAlvo: null,
      setorIdAlvo: SETOR_FORA_DO_VINCULO,
      setorIdVinculo: null,
      cargoDoChamador: undefined,
      cargoAlvo: undefined,
    }),
  ).toBe(MSG_SETOR_FORA_DO_PROPRIO);
});

test('podeOutorgarCargoOuSetor: não-dono CADASTRA sem outorgar nada (os dois nulos) — permitido (Task 5)', () => {
  // Cadastrar sem outorgar continua liberado para quem tem `gerir_pessoas` —
  // o que fica reservado ao QUE ELE JÁ TEM é só a ATRIBUIÇÃO.
  expect(
    podeOutorgarCargoOuSetor({
      papel: 'membro',
      cargoIdAlvo: null,
      setorIdAlvo: null,
      setorIdVinculo: SETOR_DO_VINCULO,
      cargoDoChamador: undefined,
      cargoAlvo: undefined,
    }),
  ).toBe(null);
  expect(
    podeOutorgarCargoOuSetor({
      papel: undefined,
      cargoIdAlvo: null,
      setorIdAlvo: null,
      setorIdVinculo: null,
      cargoDoChamador: undefined,
      cargoAlvo: undefined,
    }),
  ).toBe(null);
});

test('podeOutorgarCargoOuSetor: não-dono SEM cargo no vínculo mandando cargo_id — RECUSADO (fail-closed)', () => {
  // cargoDoChamador vem null porque o vínculo dele não tem cargo_id — mesmo
  // que o cargo alvo exista e seja "fraco", sem o cargo do chamador para
  // comparar não há como aprovar. Nunca o benefício da dúvida.
  expect(
    podeOutorgarCargoOuSetor({
      papel: 'membro',
      cargoIdAlvo: CARGO_ID_ALVO,
      setorIdAlvo: null,
      setorIdVinculo: null,
      cargoDoChamador: null,
      cargoAlvo: CARGO_ALVO_IGUAL,
    }),
  ).toBe(MSG_CARGO_MAIOR_QUE_O_PROPRIO);
});

test('podeOutorgarCargoOuSetor: fail-closed quando o cargo ALVO não aparece na consulta', () => {
  // Não é do espaço, ou o RLS não o entrega — indistinguíveis daqui, e é
  // assim que tem de ser: recusa do mesmo jeito.
  expect(
    podeOutorgarCargoOuSetor({
      papel: 'membro',
      cargoIdAlvo: CARGO_ID_ALVO,
      setorIdAlvo: null,
      setorIdVinculo: SETOR_DO_VINCULO,
      cargoDoChamador: CARGO_DO_CHAMADOR,
      cargoAlvo: null,
    }),
  ).toBe(MSG_CARGO_MAIOR_QUE_O_PROPRIO);
});

test('podeOutorgarCargoOuSetor: fail-closed quando `permissoes` vem nulo em qualquer um dos dois lados', () => {
  expect(
    podeOutorgarCargoOuSetor({
      papel: 'membro',
      cargoIdAlvo: CARGO_ID_ALVO,
      setorIdAlvo: null,
      setorIdVinculo: SETOR_DO_VINCULO,
      cargoDoChamador: { permissoes: null, escopo: 'setor' },
      cargoAlvo: CARGO_ALVO_IGUAL,
    }),
  ).toBe(MSG_CARGO_MAIOR_QUE_O_PROPRIO);
  expect(
    podeOutorgarCargoOuSetor({
      papel: 'membro',
      cargoIdAlvo: CARGO_ID_ALVO,
      setorIdAlvo: null,
      setorIdVinculo: SETOR_DO_VINCULO,
      cargoDoChamador: CARGO_DO_CHAMADOR,
      cargoAlvo: { permissoes: null, escopo: 'setor' },
    }),
  ).toBe(MSG_CARGO_MAIOR_QUE_O_PROPRIO);
});

test('podeOutorgarCargoOuSetor: fail-closed quando `escopo` vem fora do mapa conhecido', () => {
  expect(
    podeOutorgarCargoOuSetor({
      papel: 'membro',
      cargoIdAlvo: CARGO_ID_ALVO,
      setorIdAlvo: null,
      setorIdVinculo: SETOR_DO_VINCULO,
      cargoDoChamador: { permissoes: [], escopo: 'inexistente' },
      cargoAlvo: { permissoes: [], escopo: 'setor' },
    }),
  ).toBe(MSG_CARGO_MAIOR_QUE_O_PROPRIO);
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

test('validarCorpo: nome sai com trim (espaços nas pontas cortados)', () => {
  const resultado = validarCorpo({ ...CORPO_VALIDO, nome: '  Fulano de Tal  ' });
  expect(resultado.ok).toBe(true);
  if (resultado.ok) expect(resultado.valor.nome).toBe('Fulano de Tal');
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

test('validarCorpo: recusa e-mail malformado', () => {
  for (const email of ['fulano@', 'fulano', '@empresa.com', 'fulano@empresa', 'fulano @empresa.com']) {
    const resultado = validarCorpo({ ...CORPO_VALIDO, email });
    expect(resultado.ok, `deveria recusar e-mail="${email}"`).toBe(false);
  }
});

test('validarCorpo: recusa campo com tipo errado (não-string), não só ausente', () => {
  // O endurecimento que vai além do brief: `123` e `{}` não são "ausentes" no
  // sentido de `undefined`, mas também não servem — `textoNaoVazio` trata
  // qualquer não-string como ausente, e é isso que este teste trava.
  expect(validarCorpo({ ...CORPO_VALIDO, espaco_id: 123 }).ok).toBe(false);
  expect(validarCorpo({ ...CORPO_VALIDO, nome: {} }).ok).toBe(false);
  expect(validarCorpo({ ...CORPO_VALIDO, email: ['fulano@empresa.com'] }).ok).toBe(false);
  expect(validarCorpo({ ...CORPO_VALIDO, cpf: 52998224725 }).ok).toBe(false);
  expect(validarCorpo({ ...CORPO_VALIDO, data_nascimento: null }).ok).toBe(false);
});

// ── setor_id e cargo_id: OPCIONAIS, mas nunca tortos (Task 5) ───────────────
// `validarCorpo` é o único ponto do corpo que roda em teste — o `index.ts` é
// `Deno.serve` + rede. Se estes casos não estiverem aqui, não estão em lugar
// nenhum.

const SETOR = '11111111-1111-4111-8111-111111111111';
const CARGO = '22222222-2222-4222-8222-222222222222';

test('validarCorpo: setor e cargo AUSENTES viram null — pular é legítimo (spec D7)', () => {
  const resultado = validarCorpo(CORPO_VALIDO);
  expect(resultado.ok).toBe(true);
  if (resultado.ok) {
    expect(resultado.valor.setorId).toBe(null);
    expect(resultado.valor.cargoId).toBe(null);
  }
});

test('validarCorpo: setor e cargo em uuid chegam inteiros do outro lado', () => {
  // O par POSITIVO do teste acima, pelo mesmo caminho: sem ele, uma
  // implementação que zerasse os dois campos sempre passaria no de cima.
  const resultado = validarCorpo({ ...CORPO_VALIDO, setor_id: SETOR, cargo_id: CARGO });
  expect(resultado.ok).toBe(true);
  if (resultado.ok) {
    expect(resultado.valor.setorId).toBe(SETOR);
    expect(resultado.valor.cargoId).toBe(CARGO);
  }
});

test('validarCorpo: nulo e string vazia também são "pulei o passo", não erro', () => {
  const resultado = validarCorpo({ ...CORPO_VALIDO, setor_id: null, cargo_id: '   ' });
  expect(resultado.ok).toBe(true);
  if (resultado.ok) {
    expect(resultado.valor.setorId).toBe(null);
    expect(resultado.valor.cargoId).toBe(null);
  }
});

test('validarCorpo: recusa setor/cargo que NÃO é string', () => {
  // Diferente de ausente: `42` e `{}` não são "pulei o passo".
  expect(validarCorpo({ ...CORPO_VALIDO, setor_id: 42 }).ok).toBe(false);
  expect(validarCorpo({ ...CORPO_VALIDO, cargo_id: {} }).ok).toBe(false);
  expect(validarCorpo({ ...CORPO_VALIDO, setor_id: [SETOR] }).ok).toBe(false);
  expect(validarCorpo({ ...CORPO_VALIDO, cargo_id: true }).ok).toBe(false);
});

test('validarCorpo: recusa setor/cargo que não é uuid — em vez de coagir para null', () => {
  // Coagir o lixo para `null` seria pior que recusar: a conta nasceria sem
  // cargo nenhum e o admin veria "criada com sucesso", acreditando ter dado
  // um cargo que a pessoa não tem.
  for (const torto of ['Comercial', '123', SETOR.slice(0, -1), `${SETOR} `.replace('-', '_')]) {
    const r = validarCorpo({ ...CORPO_VALIDO, setor_id: torto });
    expect(r.ok, `deveria recusar setor_id="${torto}"`).toBe(false);
    if (!r.ok) expect(r.erro).toContain('cargo');
  }
  expect(validarCorpo({ ...CORPO_VALIDO, cargo_id: 'Analista' }).ok).toBe(false);
});

// ── Tripwire de texto: a consulta de autorização NUNCA usa sbAdmin ─────────
//
// LIMITE HONESTO: isto é um tripwire de TEXTO — mesmo padrão de
// `app/tests/sem-convite.spec.ts` e `app/tests/sem-medidor-inventado.spec.ts`
// — não uma prova de comportamento. Não roda a function, não fala com o
// Supabase. Um refactor deliberadamente hostil (renomear a variável, ou
// indireção via alias) passaria batido. Ainda assim pega o erro mais caro
// possível e mais realista: alguém trocando `sbUsuario` por `sbAdmin` na
// consulta a `espaco_membros`, o que tornaria a checagem de dono inútil —
// `service_role` enxerga TODAS as linhas de TODOS os espaços.

function raizDoRepo(): string {
  let dir = process.cwd();
  for (let i = 0; i < 5; i += 1) {
    if (existsSync(join(dir, 'supabase', 'functions', 'criar-funcionario', 'index.ts'))) return dir;
    dir = join(dir, '..');
  }
  throw new Error('não achei a raiz do repo subindo a partir de ' + process.cwd());
}

test('tripwire: a consulta a espaco_membros está pendurada em sbUsuario, não em sbAdmin', () => {
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'criar-funcionario', 'index.ts');
  const codigo = readFileSync(caminho, 'utf8');

  const ondeConsulta = codigo.indexOf(".from('espaco_membros')");
  expect(ondeConsulta, "a consulta a 'espaco_membros' sumiu do index.ts").toBeGreaterThan(0);

  // A ocorrência de `sbUsuario` mais próxima ANTES da consulta tem de estar
  // mais perto do que a ocorrência de `sbAdmin` mais próxima antes dela — ou
  // seja, é `sbUsuario` quem inicia a cadeia `.from(...)`.
  const posSbUsuario = codigo.lastIndexOf('sbUsuario', ondeConsulta);
  const posSbAdmin = codigo.lastIndexOf('sbAdmin', ondeConsulta);
  expect(posSbUsuario, 'nenhuma menção a sbUsuario antes da consulta a espaco_membros').toBeGreaterThan(-1);
  expect(
    posSbUsuario,
    'a consulta a espaco_membros parece pendurada em sbAdmin, não em sbUsuario — ' +
      'isso tornaria a checagem de dono inútil (service_role ignora RLS)',
  ).toBeGreaterThan(posSbAdmin);
});

test('tripwire: SUPABASE_SERVICE_ROLE_KEY só é lida DEPOIS do retorno 403', () => {
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'criar-funcionario', 'index.ts');
  const codigo = readFileSync(caminho, 'utf8');

  const ondeRetorna403 = codigo.indexOf(
    "'Você não tem permissão para criar contas nesta empresa.' }, 403)",
  );
  const ondeServiceRole = codigo.indexOf("Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')");
  expect(ondeRetorna403, 'o retorno 403 sumiu ou mudou de texto no index.ts').toBeGreaterThan(-1);
  expect(ondeServiceRole, 'SUPABASE_SERVICE_ROLE_KEY sumiu do index.ts').toBeGreaterThan(-1);
  expect(
    ondeServiceRole,
    'service_role está sendo lido ANTES da checagem de dono — na prática isso não ' +
      'muda o comportamento (a chave só é usada depois), mas é o tipo de proximidade ' +
      'que facilita um próximo refactor usar service_role cedo demais por engano',
  ).toBeGreaterThan(ondeRetorna403);
});

// ── Tripwires da re-revisão da T6 (Parte 3) e do teto de contas (0029) ─────
//
// Mesmo limite honesto dos dois tripwires acima: leem o `index.ts` como
// texto, não executam a function. Pegam o refactor mais provável de
// reintroduzir cada achado, não qualquer forma possível de regressão.

test('tripwire: o embed espacos!inner(pessoal) está presente no select de espaco_membros', () => {
  // Achado da re-revisão da T6 (Parte 3.4): remover o embed deixa TODOS os
  // testes de `ehDonoDoEspaco` verdes (ela só decide a partir do que a
  // consulta devolve) e a function vira 403 para todo mundo — `vinculo.espaco`
  // some e `espaco?.pessoal === false` nunca bate. Só um tripwire de texto
  // pega isto, porque a função pura não tem como saber que o embed sumiu da
  // consulta que a alimenta.
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'criar-funcionario', 'index.ts');
  const codigo = readFileSync(caminho, 'utf8');
  expect(
    codigo,
    'o embed espacos!inner(pessoal) sumiu do select -- sem ele, ehDonoDoEspaco recebe ' +
      'espaco sempre ausente/incompleto e a function vira 403 para todo mundo',
  ).toContain('espaco:espacos!inner(pessoal)');
});

test('tripwire: o teto de contas (registrar_provisionamento_funcionario) é checado ANTES de criar o usuário', () => {
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'criar-funcionario', 'index.ts');
  const codigo = readFileSync(caminho, 'utf8');

  const ondeTeto = codigo.indexOf('registrar_provisionamento_funcionario');
  const ondeCreateUser = codigo.indexOf('auth.admin.createUser');
  expect(ondeTeto, 'a chamada ao RPC de teto de contas (0029) sumiu do index.ts').toBeGreaterThan(-1);
  expect(ondeCreateUser, 'a criação do usuário (auth.admin.createUser) sumiu do index.ts').toBeGreaterThan(-1);
  expect(
    ondeTeto,
    'o teto de contas precisa ser checado ANTES de criar o usuário -- senão o teto de ' +
      '20/hora não impede nada',
  ).toBeLessThan(ondeCreateUser);
});

test('tripwire: status 422 sozinho não basta para "já existe" -- precisa do regex também', () => {
  // Achado da re-revisão da T6 (Parte 3.1): o GoTrue usa 422 também para
  // senha fraca e e-mail malformado. `status === 422` SOZINHO (com `||` logo
  // depois) aprovava "já existe" para qualquer um desses -- ativamente
  // errado. Agora só conta quando 422 aparece em CONJUNTO (`&&`) com o regex.
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'criar-funcionario', 'index.ts');
  const codigo = readFileSync(caminho, 'utf8');

  expect(codigo, 'a checagem de status 422 sumiu do index.ts').toContain('status === 422');
  expect(
    codigo,
    '422 não pode aparecer sozinho seguido de `||` -- isso reintroduziria o achado da ' +
      'Parte 3.1 (422 de senha fraca / e-mail malformado virando "já existe")',
  ).not.toMatch(/status === 422\s*\|\|/);
  expect(
    codigo,
    '422 precisa estar em conjunto (&&) com o regex de mensagem',
  ).toMatch(/status === 422\s*&&/);
});

test('tripwire: novoId é zerado depois de uma compensação bem-sucedida (sem risco de dupla compensação)', () => {
  // Achado da re-revisão da T6 (Parte 3.2): sem zerar `novoId`, um throw
  // DEPOIS de uma compensação bem-sucedida faria o catch externo tentar
  // apagar de novo um usuário que já não existe, e registrar "ficou ÓRFÃO"
  // para ninguém. O padrão certo aparece nos DOIS pontos que chamam
  // `compensar()`: o branch de erro do passo 5 e o catch externo.
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'criar-funcionario', 'index.ts');
  const codigo = readFileSync(caminho, 'utf8');

  const ocorrencias = codigo.match(/if \(compensou\) novoId = null;/g) ?? [];
  expect(
    ocorrencias.length,
    'esperava "if (compensou) novoId = null;" nos dois pontos que chamam compensar()',
  ).toBeGreaterThanOrEqual(2);
});

test('tripwire: o 429 do teto de contas só sai quando o código da RPC é 54000', () => {
  // Achado da re-revisão da T6b (Importante 1): a primeira versão tratava
  // QUALQUER erro de `registrar_provisionamento_funcionario` como "teto
  // estourado" e sempre devolvia 429 -- mesma classe do achado do 422 (Parte
  // 3.1). Função inexistente depois de um rollback sem a Edge Function
  // revertida junto (ver `rollback/0029_down.sql`), erro de rede, RLS
  // quebrado: nenhum desses é "muitas contas criadas", e o 429 mentiria.
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'criar-funcionario', 'index.ts');
  const codigo = readFileSync(caminho, 'utf8');

  const ondeChamaRpc = codigo.indexOf("sbAdmin.rpc('registrar_provisionamento_funcionario'");
  // O STATUS de verdade (não uma menção em comentário, que também contém
  // "429" ao explicar o achado): o literal do `json(..., tetoEstourado ?
  // 429 : 500)`.
  const onde429 = codigo.indexOf('tetoEstourado ? 429 : 500', ondeChamaRpc);
  const onde54000 = codigo.indexOf("'54000'", ondeChamaRpc);

  expect(ondeChamaRpc, 'a chamada ao RPC de teto sumiu do index.ts').toBeGreaterThan(-1);
  expect(onde429, 'o retorno condicional 429/500 sumiu ou mudou de forma no index.ts').toBeGreaterThan(-1);
  expect(
    onde54000,
    'nenhuma checagem de errcode 54000 entre a chamada da RPC e o 429 -- qualquer erro viraria 429',
  ).toBeGreaterThan(-1);
  expect(onde54000, 'a checagem do código 54000 deveria vir ANTES do retorno 429').toBeLessThan(onde429);
});

test('tripwire: o catch externo captura o erro e registra discriminantes sem PII', () => {
  // Achado da re-revisão da T6 (Parte 3.3): antes, `catch { ... }` descartava
  // o erro por completo -- um 500 aqui era mudo no log. Agora `catch (err)`
  // captura e `discriminantesDeErro(err)` extrai só name/code (nunca a
  // `message`, que pode carregar CPF/e-mail).
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'criar-funcionario', 'index.ts');
  const codigo = readFileSync(caminho, 'utf8');

  expect(codigo, 'o catch externo deveria capturar o erro (catch (err)) para poder logar discriminantes').toContain(
    'catch (err)',
  );
  expect(codigo, 'discriminantesDeErro(err) sumiu do index.ts').toContain('discriminantesDeErro(err)');
  expect(codigo, 'o log de exceção não tratada deveria incluir name= e code=').toMatch(
    /name=\$\{erroNome\}\s*code=\$\{erroCodigo\}/,
  );
});

// ── Tripwires da Task 5 (setor, cargo e o verbo `gerir_pessoas`) ───────────
//
// Mesmo limite honesto dos anteriores: leem o `index.ts` como texto, não
// executam a function. O que eles cobrem, porém, não tem outro jeito de ser
// coberto sem Deno e sem uma instância Supabase: a gravação do vínculo e a
// consulta do verbo são orquestração, não decisão pura.

test('tripwire: o insert do vínculo GRAVA setor_id e cargo_id', () => {
  // O mutante que este teste mata: a function deixar de gravar `cargo_id` (ou
  // `setor_id`). Todos os testes de `validarCorpo` continuariam verdes — ele
  // valida o corpo, não a escrita —, o formulário continuaria mandando os dois
  // campos, e a pessoa nasceria sem cargo nenhum, calada.
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'criar-funcionario', 'index.ts');
  const codigo = readFileSync(caminho, 'utf8');

  const ondeInsert = codigo.indexOf(".from('espaco_membros')\n          .insert({");
  const ondeInsertSolto = codigo.indexOf('.insert({');
  const inicio = ondeInsert > -1 ? ondeInsert : ondeInsertSolto;
  expect(inicio, "o insert em 'espaco_membros' sumiu do index.ts").toBeGreaterThan(0);

  // Sem os comentários: apagar o código e deixar a prosa que o explica NÃO
  // pode passar (mesmo cuidado de `permissoes.spec.ts`).
  const trecho = codigo.slice(inicio, inicio + 900).replace(/^\s*\/\/.*$/gm, '');
  expect(trecho, 'o insert do vínculo não grava setor_id').toContain('setor_id: setorId');
  expect(trecho, 'o insert do vínculo não grava cargo_id').toContain('cargo_id: cargoId');
});

test('tripwire: a consulta do verbo gerir_pessoas usa sbUsuario, não sbAdmin', () => {
  // Mesma classe do tripwire da consulta a `espaco_membros`: `espacos_onde_posso`
  // é `security definer` mas lê `auth.uid()`. Com `service_role` não há `uid`
  // nenhum — a consulta voltaria VAZIA e todo não-dono levaria 403, um bug
  // silencioso que nenhum teste de função pura pega.
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'criar-funcionario', 'index.ts');
  const codigo = readFileSync(caminho, 'utf8');

  const ondeRpc = codigo.indexOf("'espacos_onde_posso'");
  expect(ondeRpc, 'a consulta do verbo gerir_pessoas sumiu do index.ts').toBeGreaterThan(0);
  expect(codigo, 'o verbo consultado deixou de ser gerir_pessoas').toContain(
    "p_permissao: 'gerir_pessoas'",
  );

  const posSbUsuario = codigo.lastIndexOf('sbUsuario', ondeRpc);
  const posSbAdmin = codigo.lastIndexOf('sbAdmin', ondeRpc);
  expect(posSbUsuario, 'nenhuma menção a sbUsuario antes da chamada de espacos_onde_posso').toBeGreaterThan(-1);
  expect(
    posSbUsuario,
    'a chamada a espacos_onde_posso parece pendurada em sbAdmin -- com service_role não há ' +
      'auth.uid(), a consulta volta vazia e todo não-dono leva 403',
  ).toBeGreaterThan(posSbAdmin);
});

test('tripwire: o 23503 do vínculo vira mensagem sobre setor/cargo, não um 500 mudo', () => {
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'criar-funcionario', 'index.ts');
  const codigo = readFileSync(caminho, 'utf8');

  const onde23503 = codigo.indexOf("erroVinculo?.code === '23503'");
  const ondeMensagem = codigo.indexOf('Esse setor ou cargo não é desta empresa.');
  expect(onde23503, 'a tradução do 23503 (FK composta da 0031) sumiu do index.ts').toBeGreaterThan(-1);
  expect(ondeMensagem, 'a mensagem do setor/cargo de outra empresa sumiu do index.ts').toBeGreaterThan(
    onde23503,
  );
});

// ── Tripwires do achado Crítico da Task 5 (outorgar ≠ cadastrar) e do ────────
// recorte por espaço (a ligação de vereditoDoVerbo) ──────────────────────────
//
// As duas funções puras acima já são testadas diretamente; o que falta é
// provar que `index.ts` de fato as CHAMA (e não uma reimplementação inline) —
// é a lacuna que a revisão da Task 5 mediu: sem isto, alguém trocaria a
// ligação e nenhum teste unit perceberia.

test('tripwire: a guarda de outorga roda ANTES do insert em espaco_membros, devolvendo a mensagem do veredito', () => {
  // A versão RATIFICADA pelo dono em 2026-08-22 não devolve mais uma mensagem
  // ESTÁTICA: `podeOutorgarCargoOuSetor` agora escolhe entre
  // MSG_SETOR_FORA_DO_PROPRIO e MSG_CARGO_MAIOR_QUE_O_PROPRIO, e o index.ts só
  // repassa o que ela devolveu (`erro: erroOutorga`). O que este tripwire
  // prende é a LIGAÇÃO: a guarda roda, e a resposta 400 usa o veredito dela —
  // não uma reimplementação inline nem uma mensagem fixa que ignora o motivo.
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'criar-funcionario', 'index.ts');
  const codigo = readFileSync(caminho, 'utf8');

  const ondeGuarda = codigo.indexOf('podeOutorgarCargoOuSetor({');
  const ondeRetorno400 = codigo.indexOf('json({ erro: erroOutorga }, 400)');
  const ondeInsert = codigo.indexOf('.insert({');

  expect(ondeGuarda, 'a chamada a podeOutorgarCargoOuSetor sumiu do index.ts').toBeGreaterThan(-1);
  expect(
    ondeRetorno400,
    'o retorno 400 com a mensagem do veredito (erro: erroOutorga) sumiu do index.ts',
  ).toBeGreaterThan(-1);
  expect(ondeInsert, 'o insert em espaco_membros sumiu do index.ts').toBeGreaterThan(-1);
  expect(
    ondeGuarda,
    'a guarda de outorga precisa rodar ANTES do insert do vínculo -- senão o vínculo ' +
      'pode nascer com cargo_id/setor_id de quem não tem privilégio para outorgar',
  ).toBeLessThan(ondeInsert);
  expect(
    ondeRetorno400,
    'o retorno 400 deveria vir logo depois da chamada da guarda',
  ).toBeGreaterThan(ondeGuarda);
});

test('tripwire: os campos de podeOutorgarCargoOuSetor batem 1:1 com o que index.ts leu — a LIGAÇÃO, não só a função pura', () => {
  // Achado da revisão da onda 4+5 (Importante 1): a função pura em
  // `autorizacao.ts` já é bem coberta (testes acima + prova por mutação no
  // relatório desta task) -- mas a LIGAÇÃO em `index.ts` (que dado lido do
  // banco vai para qual campo do objeto de parâmetros) não tinha tripwire
  // nenhum. Duas mutações comem a suíte 100% verde sem isto:
  //   1. `setorIdVinculo: setorId` no lugar de `setorIdVinculo: vinculo?.setor_id
  //      ?? null` compara o corpo com ele mesmo -- o eixo do setor aprova SEMPRE.
  //   2. Trocar os VALORES de `cargoDoChamador`/`cargoAlvo` entre si inverte o
  //      `⊆` -- o gerente passaria a poder outorgar qualquer cargo cujas
  //      permissões CONTENHAM as dele, a escalada de privilégio original de volta.
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'criar-funcionario', 'index.ts');
  // Normaliza CRLF -> LF: o arquivo em disco (Windows) usa `\r\n`, e o
  // `toContain` multi-linha abaixo precisa de um separador de linha estável.
  const codigo = readFileSync(caminho, 'utf8').replace(/\r\n/g, '\n');

  const ondeChamada = codigo.indexOf('podeOutorgarCargoOuSetor({');
  expect(ondeChamada, 'a chamada a podeOutorgarCargoOuSetor sumiu do index.ts').toBeGreaterThan(-1);

  // Janela curta (a lista de parâmetros é sempre a mesma forma, ~260 chars) —
  // impede que o `toContain` case por acidente em outro lugar do arquivo.
  const trecho = codigo.slice(ondeChamada, ondeChamada + 260);

  expect(
    trecho,
    'setorIdVinculo precisa vir do VÍNCULO do chamador (vinculo?.setor_id), nunca do ' +
      'corpo (setorId) -- senão o eixo do setor aprova sempre, comparando o pedido com ele mesmo',
  ).toContain('setorIdVinculo: vinculo?.setor_id ?? null');

  // Forma SHORTHAND exata, nesta ORDEM: um mutante que trocasse os valores
  // entre os dois campos escreveria `cargoDoChamador: cargoAlvo, cargoAlvo:
  // cargoDoChamador,` -- texto diferente, que este `toContain` não casa.
  expect(
    trecho,
    'cargoDoChamador precisa chegar como o próprio cargoDoChamador (nunca trocado com ' +
      'cargoAlvo) -- senão o ⊆ inverte e a escalada de privilégio original volta',
  ).toContain('cargoDoChamador,\n      cargoAlvo,');
});

test('tripwire: os predicados do .find que resolvem cargoDoChamador/cargoAlvo não estão trocados', () => {
  // Achado da re-revisão (observação do re-revisor, tratada nesta rodada por
  // decisão do dono -- é a MESMA classe de defeito do tripwire acima, um
  // pouco ACIMA da janela dele). `cargoDoChamador`/`cargoAlvo` nascem de dois
  // `.find` sobre a MESMA lista (`linhas`), um por `vinculo?.cargo_id` (o
  // chamador) e outro por `cargoId` (o alvo, do corpo). Trocar os dois
  // PREDICADOS entre si inverte o `⊆` exatamente como a mutação 2 do tripwire
  // acima -- mas fora dos 260 caracteres daquela janela: o tripwire de cima
  // continuaria verde, e a função pura `podeOutorgarCargoOuSetor` continuaria
  // correta em isolamento (ela só recebe os dois objetos já montados). Não há
  // teste end-to-end do handler para pegar isto de outro jeito -- todos os
  // testes de `index.ts` aqui são tripwires textuais.
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'criar-funcionario', 'index.ts');
  const codigo = readFileSync(caminho, 'utf8').replace(/\r\n/g, '\n');

  const ondeFind = codigo.indexOf('linhas.find(');
  expect(ondeFind, 'os .find que resolvem cargoDoChamador/cargoAlvo sumiram do index.ts').toBeGreaterThan(-1);

  const trecho = codigo.slice(ondeFind - 20, ondeFind + 200);

  expect(
    trecho,
    'cargoDoChamador precisa vir do .find por vinculo?.cargo_id (o CHAMADOR) -- senão ' +
      'o ⊆ inverte, a mesma escalada de privilégio do achado 1',
  ).toContain('cargoDoChamador = linhas.find((c) => c.id === vinculo?.cargo_id) ?? null;');

  expect(
    trecho,
    'cargoAlvo precisa vir do .find por cargoId (o ALVO do corpo) -- senão o ⊆ inverte',
  ).toContain('cargoAlvo = linhas.find((c) => c.id === cargoId) ?? null;');
});

test('tripwire: o veredito do verbo por espaço usa vereditoDoVerbo(espacosComVerbo, espacoId), não uma reimplementação', () => {
  // O mutante que este teste mata: trocar a chamada por
  // `espacosComVerbo.length > 0` (ou qualquer outra coisa que ignore
  // `espacoId`) -- nenhum teste de `vereditoDoVerbo` isolada pegaria isso,
  // porque a função pura continuaria correta; só a LIGAÇÃO teria mudado.
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'criar-funcionario', 'index.ts');
  const codigo = readFileSync(caminho, 'utf8');

  expect(
    codigo,
    'index.ts deveria chamar vereditoDoVerbo(espacosComVerbo, espacoId) -- sem isso, o ' +
      'recorte por espaço do verbo gerir_pessoas pode ter sido substituído por algo que ' +
      'não confere o espaço (ex.: espacosComVerbo.length > 0), vazando o verbo entre empresas',
  ).toContain('vereditoDoVerbo(espacosComVerbo, espacoId)');
});

// ── Tripwire do achado de produção 24/08 (Task 1, Fase Empresa 4) ──────────
//
// Mesmo limite honesto dos anteriores: lê o index.ts como texto, não executa
// a function.

test("tripwire: o UPDATE de perfis grava tipo_conta: 'trabalho' -- sem isso o funcionário nasce 'pessoal' (achado 24/08)", () => {
  // Medido ao vivo em produção em 24/08, com o funcionário QA: a function
  // gravava tipo_conta:'trabalho' só em app_metadata, canal que NINGUÉM lê --
  // handle_new_user() lê raw_user_meta_data e aplica o default 'pessoal'. O
  // UPDATE de perfis é o único lugar que grava a COLUNA de verdade; sem
  // tipo_conta aqui, todo funcionário provisionado nascia 'pessoal' e a porta
  // da empresa o expulsava ("esta conta é pessoal").
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'criar-funcionario', 'index.ts');
  const codigo = readFileSync(caminho, 'utf8');

  const ondeUpdate = codigo.indexOf(".from('perfis')");
  expect(ondeUpdate, "o UPDATE de perfis sumiu do index.ts").toBeGreaterThan(-1);

  // Sem os comentários: apagar o código e deixar a prosa que o explica NÃO
  // pode passar (mesmo cuidado do tripwire de setor_id/cargo_id acima).
  const trecho = codigo.slice(ondeUpdate, ondeUpdate + 900).replace(/^\s*\/\/.*$/gm, '');
  expect(
    trecho,
    "o UPDATE de perfis não grava tipo_conta: 'trabalho' -- sem isso o funcionário nasce " +
      "'pessoal' (default do trigger handle_new_user) e é expulso da porta da empresa",
  ).toContain("tipo_conta: 'trabalho'");
});
