/**
 * Onboarding pós-cadastro — a lógica PURA: o gate, a validação do formulário e
 * a normalização do que vai ao servidor.
 *
 * Módulo puro de propósito (sem React, sem Supabase, sem DOM no caminho de
 * decisão): é o que permite provar o gate em Node, no projeto `unit`.
 *
 * ── O GATE, e por que ele NÃO olha `perfis.cpf` ─────────────────────────────
 * A tentação óbvia seria "se `cpf is null`, mostre o onboarding". Isso jogaria
 * a BASE INTEIRA numa tela de documento no próximo login: por decisão da spec
 * (2026-08-06), TODO usuário atual tem `cpf` NULL, e ficar assim é um estado
 * legítimo e permanente para quem é pessoa física. Derivar o gate do dado
 * confundiria "não informou" com "acabou de se cadastrar".
 *
 * O gate é EXPLÍCITO e vem do FLUXO: quem passou pelo cadastro escolhendo um
 * caminho deixa uma marca (`volt.onboarding` no localStorage) que sobrevive ao
 * desvio da confirmação de e-mail — o cadastro devolve a pessoa para o modo
 * "entrar", então estado de React não serviria. Usuário antigo nunca escreveu
 * essa chave, logo `decidirOnboarding(null)` devolve `null` e ele não vê nada
 * novo. Esse é o teste de aceite da fase.
 *
 * ── E por que a marca é CONSUMIDA na entrada da tela ────────────────────────
 * Para não prender ninguém. A marca é apagada assim que o onboarding aparece,
 * não quando ele é concluído: se a pessoa fechar a aba no meio, o próximo login
 * entra direto no app. O preço é que o onboarding não se repete sozinho — e
 * esse é o preço certo, porque nenhum campo dele é obrigatório para usar o
 * Volt (criar empresa ganha entrada própria em Ajustes na T8).
 */

import { normalizarDocumento, validarCNPJ, validarCPF } from './documento';

/** Os dois caminhos do cadastro (spec "Fluxos"). */
export type CaminhoCadastro = 'pessoal' | 'criar-empresa';

export const CAMINHOS: readonly CaminhoCadastro[] = ['pessoal', 'criar-empresa'];

/** Chave do localStorage. Prefixo `volt.` como em `volt.espacoAtivo`. */
export const CHAVE_ONBOARDING = 'volt.onboarding';

/**
 * Validade da marca. Uma marca velha é lixo de um cadastro abandonado — depois
 * de um dia ela não representa mais "acabei de me cadastrar", e disparar o
 * onboarding semanas depois seria uma emboscada.
 */
export const VALIDADE_MARCA_MS = 24 * 60 * 60 * 1000;

/** O que o cadastro grava no localStorage. */
export interface MarcaOnboarding {
  caminho: CaminhoCadastro;
  /** Instante do cadastro, em ms (`Date.now()`). */
  em: number;
}

export function ehCaminho(valor: unknown): valor is CaminhoCadastro {
  return typeof valor === 'string' && (CAMINHOS as readonly string[]).includes(valor);
}

/**
 * O GATE. Recebe o conteúdo CRU do localStorage (ou `null` quando a chave não
 * existe) e devolve o caminho a mostrar, ou `null` para "não mostre nada".
 *
 * Função pura: recebe o texto e o relógio, não toca em `window`. É ela que os
 * testes usam para provar que sessão de usuário antigo (`null`) não dispara
 * tela nenhuma.
 */
export function decidirOnboarding(bruta: string | null, agoraMs: number = Date.now()): CaminhoCadastro | null {
  if (bruta === null || bruta === '') return null;

  let dado: unknown;
  try {
    dado = JSON.parse(bruta);
  } catch {
    // Chave corrompida (ou escrita por outra versão do app): trata como ausente.
    return null;
  }

  if (typeof dado !== 'object' || dado === null) return null;
  const marca = dado as Partial<MarcaOnboarding>;
  if (!ehCaminho(marca.caminho)) return null;
  if (typeof marca.em !== 'number' || !Number.isFinite(marca.em)) return null;
  // `em` no futuro (relógio do aparelho mexido) conta como fora da janela.
  const idade = agoraMs - marca.em;
  if (idade < 0 || idade > VALIDADE_MARCA_MS) return null;

  return marca.caminho;
}

/** Serializa a marca. Separado do `window` para o teste conseguir alimentar `decidirOnboarding`. */
export function serializarMarca(caminho: CaminhoCadastro, agoraMs: number = Date.now()): string {
  return JSON.stringify({ caminho, em: agoraMs } satisfies MarcaOnboarding);
}

// ── Acesso ao localStorage ──────────────────────────────────────────────────
// Todo acesso vai em try/catch: o Safari em modo privado LANÇA ao tocar em
// `localStorage`. Sem persistência o app continua funcionando (o onboarding
// simplesmente não dispara depois da confirmação de e-mail).

export function marcarOnboarding(caminho: CaminhoCadastro): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CHAVE_ONBOARDING, serializarMarca(caminho));
  } catch {
    /* ver comentário acima */
  }
}

export function lerMarcaOnboarding(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(CHAVE_ONBOARDING);
  } catch {
    return null;
  }
}

export function limparOnboarding(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CHAVE_ONBOARDING);
  } catch {
    /* ver comentário acima */
  }
}

// ── Formulário ──────────────────────────────────────────────────────────────

/** Os campos do onboarding, todos como string (é o que um `<input>` entrega). */
export interface CamposOnboarding {
  /** Nome da pessoa. */
  nome: string;
  /** CPF da pessoa, como digitado (com máscara). */
  cpf: string;
  /** Nascimento em `YYYY-MM-DD` (formato do `<input type="date">`). */
  nascimento: string;
  /** Nome da empresa — pode ser informal ("Padaria do João"). */
  empresa: string;
  /** CNPJ da empresa, como digitado. Alfanumérico desde 31/07/2026. */
  cnpj: string;
}

export const CAMPOS_VAZIOS: CamposOnboarding = {
  nome: '',
  cpf: '',
  nascimento: '',
  empresa: '',
  cnpj: '',
};

export type CampoOnboarding = keyof CamposOnboarding;
export type ErrosOnboarding = Partial<Record<CampoOnboarding, string>>;

/**
 * Texto do erro de dígito verificador. Literal da spec — o "não consulta
 * nenhum órgão" existe porque a pergunta seguinte de quem vê "número não
 * confere" é sempre "então vocês checaram na Receita?".
 */
export const MSG_DV_INVALIDO =
  'Esse número não confere. Confira se digitou certo — a gente valida pelo cálculo do próprio documento, não consulta nenhum órgão.';

/** Texto fixo ao lado do CPF na criação de empresa (literal da spec). */
export const AJUDA_CPF_EMPRESA =
  'Cada pessoa da empresa tem o próprio CPF. O CNPJ é da empresa, informado uma vez só.';

const MSG_CPF_OBRIGATORIO = 'Informe seu CPF.';
const MSG_EMPRESA_OBRIGATORIA = 'Informe o nome da empresa.';
const MSG_NASCIMENTO_INVALIDO = 'Data de nascimento inválida.';
const MSG_NASCIMENTO_FUTURO = 'A data de nascimento não pode estar no futuro.';
/**
 * Literal IDÊNTICO ao que `criar_espaco_empresa` (0029) devolve para CNPJ
 * ausente — não por acaso: o cliente bloqueia ANTES da rede (achado da
 * re-revisão da T6b, CRÍTICO), então quem vê esta mensagem no formulário e
 * quem eventualmente veria a mensagem crua do banco leem o mesmo texto.
 */
export const MSG_CNPJ_OBRIGATORIO = 'Informe o CNPJ da empresa.';

/** Limite estático do CHECK da 0021 — o mesmo número, para o erro chegar antes do servidor. */
const NASCIMENTO_MINIMO = '1900-01-01';

/** Hoje em `YYYY-MM-DD`, horário LOCAL (evita o −1 dia por UTC). */
export function hojeISO(agora: Date = new Date()): string {
  const mes = String(agora.getMonth() + 1).padStart(2, '0');
  const dia = String(agora.getDate()).padStart(2, '0');
  return `${agora.getFullYear()}-${mes}-${dia}`;
}

function erroDeNascimento(valor: string, hoje: string): string | null {
  if (valor === '') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return MSG_NASCIMENTO_INVALIDO;
  // Comparação de string funciona porque `YYYY-MM-DD` é ordenável lexicalmente.
  if (valor < NASCIMENTO_MINIMO) return MSG_NASCIMENTO_INVALIDO;
  if (valor > hoje) return MSG_NASCIMENTO_FUTURO;
  return null;
}

/**
 * Valida o formulário do caminho escolhido. Devolve um mapa campo → mensagem;
 * mapa vazio quer dizer "pode enviar".
 *
 * Regra de bloqueio (spec §7): dígito verificador inválido BLOQUEIA — é erro de
 * digitação, e avisar na hora poupa suporte. Consulta à Receita/CPF nunca
 * bloqueia (e não acontece aqui: este módulo é offline por construção).
 */
export function validarOnboarding(
  caminho: CaminhoCadastro,
  campos: CamposOnboarding,
  hoje: string = hojeISO(),
): ErrosOnboarding {
  const erros: ErrosOnboarding = {};
  // `normalizarDocumento`, não `.trim()` — mesma checagem que `CriarEmpresaDialog`
  // usa (rodada de correção 2, achado do revisor): uma entrada só de pontuação
  // ("..", "--") sobrevive ao `.trim()` (não é whitespace) e cairia na mensagem
  // de DV inválido em vez da de "obrigatório". `normalizarDocumento` remove
  // tudo que não for alfanumérico, então essa entrada vira `''` de verdade.
  const cpf = normalizarDocumento(campos.cpf);
  const cnpj = normalizarDocumento(campos.cnpj);

  const exigeCpf = caminho !== 'pessoal';

  if (cpf === '') {
    if (exigeCpf) erros.cpf = MSG_CPF_OBRIGATORIO;
  } else if (!validarCPF(cpf)) {
    erros.cpf = MSG_DV_INVALIDO;
  }

  const erroNascimento = erroDeNascimento(campos.nascimento.trim(), hoje);
  if (erroNascimento) erros.nascimento = erroNascimento;

  if (caminho === 'criar-empresa') {
    if (campos.empresa.trim() === '') erros.empresa = MSG_EMPRESA_OBRIGATORIA;
    // CNPJ agora é OBRIGATÓRIO (decisão do dono, task 6b / migration 0029):
    // MEI sem CNPJ e empresa em abertura ficam fora por ora. Bloquear AQUI,
    // antes da rede, é o que a re-revisão da T6b cobrou (CRÍTICO) — sem
    // isso, a tela convidava a deixar em branco e o banco recusava DEPOIS de
    // o CPF já ter sido gravado.
    if (cnpj === '') erros.cnpj = MSG_CNPJ_OBRIGATORIO;
    else if (!validarCNPJ(cnpj)) erros.cnpj = MSG_DV_INVALIDO;
  }

  return erros;
}

/** O que de fato vai ao servidor: cru, normalizado e sem máscara. */
export interface EnvioOnboarding {
  nome: string | null;
  cpf: string | null;
  dataNascimento: string | null;
  empresa: string | null;
  cnpj: string | null;
}

/**
 * Converte os campos da tela no payload das RPCs. Documento sai SEM máscara
 * (`normalizarDocumento`) — a formatação é só visual; o índice único do banco
 * é sobre o valor cru, e "11.222.333/0001-81" e "11222333000181" seriam duas
 * empresas diferentes se a máscara vazasse.
 *
 * Campos que não pertencem ao caminho saem `null`, para nenhuma RPC receber
 * sobra de um caminho abandonado.
 */
export function dadosParaEnvio(caminho: CaminhoCadastro, campos: CamposOnboarding): EnvioOnboarding {
  const nome = campos.nome.trim();
  const cpf = normalizarDocumento(campos.cpf);
  const cnpj = normalizarDocumento(campos.cnpj);
  const nascimento = campos.nascimento.trim();

  return {
    nome: nome === '' ? null : nome,
    cpf: cpf === '' ? null : cpf,
    dataNascimento: nascimento === '' ? null : nascimento,
    empresa: caminho === 'criar-empresa' && campos.empresa.trim() !== '' ? campos.empresa.trim() : null,
    cnpj: caminho === 'criar-empresa' && cnpj !== '' ? cnpj : null,
  };
}

/**
 * Traduz o erro de uma RPC para o que a tela mostra.
 *
 * REGRA: as mensagens das RPCs da 0021/0022/0024 JÁ foram escritas para o
 * usuário — inclusive as genéricas de colisão, que são genéricas de propósito
 * (matam o oráculo de enumeração). Reescrevê-las aqui desfaria esse trabalho.
 * Então o padrão é EXIBIR a mensagem do banco; só dois casos são substituídos:
 * o "não autenticado" (mensagem de programador, o usuário só precisa saber que
 * a sessão caiu) e a falha de rede (que nem chega ao banco).
 */
export function mensagemDoBanco(erro: unknown): string {
  const codigo =
    typeof erro === 'object' && erro !== null && 'code' in erro
      ? String((erro as { code: unknown }).code ?? '')
      : '';
  // `P0002` (Task 5, RPCs de autoridade — `definir_cargo_do_membro`,
  // `definir_ativo_do_membro`, `remover_membro_do_espaco`, todas em
  // `supabase/migrations/0039_autoridade_de_pessoas.sql`) levanta a mensagem
  // ASCII "membro nao encontrado neste espaco" (as migrations deste repo só
  // acentuam texto via `U&'...'`, e este erro não usa isso) — o texto cru não
  // explica NADA a quem clicou: a pessoa que ele tentava trocar/desligar/
  // remover já não está mais no espaço (outro admin chegou primeiro, ou o
  // dado ficou velho na tela). Substituído aqui, na fonte única de tradução,
  // para as TRÊS RPCs ao mesmo tempo — não só `removerMembro`.
  if (codigo === 'P0002') {
    return 'essa pessoa não está mais nesta empresa; recarregue a página';
  }
  // `PGRST116` ("Cannot coerce the result to a single JSON object") é o que o
  // PostgREST devolve quando um `.update(...).select().single()` afeta ZERO
  // linhas — e o Postgres afeta zero linhas, sem erro, exatamente quando a
  // policy de UPDATE recusa. Medido em produção em 02/09 (ajustes pós-teste):
  // funcionário conferindo o lançamento do colega via o inglês cru
  // (`transacoes_update`, 0032: dono, `editar_alheio`, ou autor com
  // `editar_proprio`). A causa é permissão; a frase tem de dizer isso.
  //
  // Frase NEUTRA desde 03/09: `atualizarProjeto` (`services/projetos.ts`)
  // também usa `.single()` e cai no MESMO código quando a policy de UPDATE de
  // `projetos` recusa (só o dono escreve) — "este lançamento" mentiria para
  // quem estava editando um projeto. `mensagemDoBanco` é a fonte única de
  // tradução; não dá para diferenciar a entidade aqui sem contexto que o erro
  // do PostgREST não carrega.
  if (codigo === 'PGRST116') {
    return 'Você não tem permissão para alterar este registro.';
  }

  const bruta =
    typeof erro === 'object' && erro !== null && 'message' in erro
      ? String((erro as { message: unknown }).message ?? '')
      : '';
  const minuscula = bruta.toLowerCase();

  // A FK do cliente (fase Comercial, 03/09, migration 0052). `on delete
  // restrict` levanta `23001` (restrict_violation) -- NAO `23503`, que e
  // `foreign_key_violation`, o que um NO ACTION postergado da. Medido em
  // PGlite pelo conselho de 03/09; a `0049:25` afirma `23503` para `restrict`
  // descrevendo o cenario DELA (FKs preexistentes), nao este.
  //
  // ATENCAO: a condicao e o codigo E O NOME DA CONSTRAINT, e isso nao e zelo:
  // esta funcao serve SETE telas, e `23503` ja e produzido por outras FKs (a
  // composta da 0031 no vinculo de funcionario, com tripwire em
  // `criar-funcionario.spec.ts:781-789`; e `espacos.ts:52`). Sem a guarda, a
  // tela de cargos passaria a falar em "oportunidades".
  if ((codigo === '23001' || codigo === '23503') && bruta.includes('fk_oportunidade_cliente')) {
    return 'Este cliente tem oportunidades registradas — encerre-as antes de apagar.';
  }

  if (minuscula.includes('não autenticado') || minuscula.includes('jwt')) {
    return 'Sua sessão expirou. Entre de novo para continuar.';
  }
  if (minuscula.includes('failed to fetch') || minuscula.includes('networkerror') || minuscula.includes('network')) {
    return 'Sem conexão com o servidor. Verifique sua internet.';
  }
  if (bruta.trim() !== '') return bruta;

  return 'Não foi possível salvar agora. Tente de novo.';
}
