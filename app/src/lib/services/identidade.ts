/**
 * Identidade e tenancy — a porta para as RPCs da fase Empresa.
 *
 * `lib/` é a única porta ao backend: nenhuma tela importa `@supabase/supabase-js`.
 * Estas três funções são tudo o que o onboarding (T7) e as telas de espaço
 * (T8) precisam do banco.
 *
 * As mensagens de erro das RPCs (0021/0022/0024) já foram escritas para o
 * usuário — inclusive as genéricas de colisão, que são genéricas de propósito.
 * Este módulo NÃO as reescreve: propaga o erro como veio, e quem mostra usa
 * `mensagemDoBanco` de `lib/onboarding.ts`.
 */

import { supabase } from '../supabase';
import { marcarPrimeiraPessoa } from '../primeiraPessoa';
import type { DadosEmpresaPendente } from '../cadastroEmpresa';
import type { UUID } from '../../types';

/**
 * Grava `perfis.cpf` (e a data de nascimento) pela RPC `definir_cpf`.
 *
 * Escrever direto na coluna não funciona e não é descuido: a 0021 revogou
 * `update` de `cpf`/`email_login`/`cpf_verificado_em` de `authenticated`. A RPC
 * valida sessão, aplica rate limit de 5 chamadas/hora, confere o dígito
 * verificador no servidor e devolve mensagem genérica em colisão.
 *
 * @param cpf CPF já NORMALIZADO (11 dígitos, sem máscara).
 * @param dataNascimento `YYYY-MM-DD` ou `null`.
 * @returns o CPF como o banco o gravou.
 */
export async function definirCpf(cpf: string, dataNascimento: string | null): Promise<string> {
  const { data, error } = await supabase.rpc('definir_cpf', {
    p_cpf: cpf,
    p_data_nascimento: dataNascimento,
  });
  if (error) throw error;
  return data;
}

/**
 * Cria o espaço de empresa e torna quem chama o `dono` (RPC `criar_espaco_empresa`).
 *
 * O `cnpj` é OBRIGATÓRIO (decisão do dono, task 6b / migration `0029`): MEI
 * sem CNPJ e empresa em abertura ficam fora por ora. O servidor recusa nulo
 * ou vazio — mas quem chama nunca deveria depender disso: `lib/onboarding.ts`
 * (`validarOnboarding`) e `CriarEmpresaDialog` bloqueiam ANTES da rede.
 *
 * @param nome nome da empresa; pode ser informal ("Padaria do João").
 * @param cnpj CNPJ NORMALIZADO (14 alfanuméricos maiúsculos), sem máscara.
 * @returns o id do espaço criado.
 */
export async function criarEspacoEmpresa(nome: string, cnpj: string): Promise<UUID> {
  const { data, error } = await supabase.rpc('criar_espaco_empresa', {
    p_nome: nome,
    p_cnpj: cnpj,
  });
  if (error) throw error;
  return data;
}

/**
 * Grava o nome de exibição em `perfis`. Update direto mesmo — `nome` está entre
 * as colunas que a 0021 manteve com `grant update` para `authenticated`
 * (diferente de `cpf`, que só a RPC escreve).
 */
export async function salvarNome(usuarioId: UUID, nome: string): Promise<void> {
  const { error } = await supabase.from('perfis').update({ nome }).eq('id', usuarioId);
  if (error) throw error;
}

/**
 * Conclui o cadastro da empresa: nome no perfil, CPF/nascimento, e a empresa.
 *
 * É a MESMA sequência nos dois caminhos (o com sessão, direto na Recepção, e o
 * automático do primeiro login — `lib/hooks/useCadastroPendente.ts`) de
 * propósito: duas cópias divergiriam. A ordem NÃO é livre —
 * `criar_espaco_empresa` é a última porque é ela que promove `tipo_conta`
 * (0033) e a que pode bater no teto de contas (0029).
 *
 * Mora aqui, e não em `lib/cadastroEmpresa.ts` junto do resto do assunto,
 * porque aquele módulo é PURO de propósito (ver o cabeçalho dele): é o que
 * deixa o contrato de metadados ser provado em Node, no projeto `unit`. O que
 * esta função sabe — a ordem das três RPCs — é conhecimento de serviço, e as
 * três moram neste arquivo.
 */
export async function concluirCadastroEmpresa(
  usuarioId: UUID,
  dados: DadosEmpresaPendente,
): Promise<UUID> {
  await salvarNome(usuarioId, dados.nome);
  await definirCpf(dados.cpf, dados.nascimento || null);
  const espacoId = await criarEspacoEmpresa(dados.nomeEmpresa, dados.cnpj);

  // A marca do primeiro acesso nasce AQUI, e só aqui: esta função é o único
  // ponto por onde os dois caminhos de criação passam (o com sessão, direto na
  // Recepção, e o automático do primeiro login). Marcar em cada chamador seria
  // duas cópias da mesma decisão — e a que ficasse para trás viraria uma
  // cerimônia que nunca aparece.
  marcarPrimeiraPessoa(espacoId);
  return espacoId;
}

// ── O gate da porta e da senha provisória (Task 8, migration 0026) ──────────

/** O que `ProtectedRoute` precisa de cada perfil para decidir a porta e o gate de senha. */
export interface PerfilAcesso {
  /**
   * `null` = **a leitura não veio confiável**. Cobre corpo vazio, linha
   * AUSENTE (`maybeSingle` devolve `null` quando a RLS filtra ou o perfil não
   * existe), o array `[]` de mocks genéricos, e um enum novo que este cliente
   * ainda não conhece.
   *
   * Nasceu no achado I2 (rodada 1) como conserto da PORTA: um default fixo em
   * `'pessoal'` erra para o lado de menos restrição só na porta pessoal — na
   * de EMPRESA ele expulsa com uma frase FALSA ("esta conta é pessoal") sobre
   * uma conta que pode muito bem ser de trabalho.
   *
   * Desde o achado N2 (rodada 2) ele é o sinal de incerteza de TODO o gate,
   * não só da porta: `senhaProvisoria` vem da MESMA linha, então uma leitura
   * que não confirmou `tipo_conta` também não confirmou a marca de senha. Ver
   * `ProtectedRoute.tsx` para o que cada portão faz com esse sinal (porta
   * abre, senha fecha) e por que eles diferem.
   */
  tipoConta: 'pessoal' | 'trabalho' | null;
  /**
   * SÓ é digna de fé quando `tipoConta !== null`. Ela é `false` por default,
   * então sozinha ela não distingue "confirmei que não é provisória" de "não
   * consegui ler nada" — quem faz essa distinção é `tipoConta`, e é por isso
   * que o gate consulta os dois. Nunca decida por este campo isolado.
   */
  senhaProvisoria: boolean;
  /**
   * `perfis.nome` (fase Perfil, 02/09/2026) — carona na MESMA leitura que o
   * gate já faz em toda rota protegida, para o avatar da topbar mostrar as
   * iniciais SEM query nova (a RPC `membros_do_espaco` continua sendo só da
   * Hierarquia e da página de Perfil — `nav-por-permissao.spec.ts` usa essa
   * exclusividade como prova de que a Hierarquia não montou). `null` quando
   * não veio.
   */
  nome: string | null;
}

/**
 * Lê `tipo_conta`, `senha_provisoria` e `nome` do PRÓPRIO perfil (RLS
 * `perfis_select`: `id = auth.uid()`, ver 0020).
 *
 * DEFENSIVO de propósito, e SEM default fixo de `tipoConta`: um corpo que não
 * bate com o esperado — ou a AUSÊNCIA de linha — vira `tipoConta: null`, o
 * sinal de "não confirmei" que rege o gate inteiro (ver os dois campos de
 * `PerfilAcesso` acima e o cabeçalho de `ProtectedRoute.tsx`).
 *
 * Note que esta função **não lança** quando a linha não vem: `maybeSingle`
 * trata "zero linhas" como sucesso com `data: null`. Isso é de propósito — o
 * caso "não achei o perfil" não é um erro de rede, e quem decide o que fazer
 * com a incerteza é o gate, não o service. O que o service garante é que os
 * dois casos chegam lá com a MESMA cara (`tipoConta: null`), justamente para
 * que ninguém possa tratá-los de formas opostas outra vez (achado N2).
 */
export async function obterPerfilAcesso(usuarioId: UUID): Promise<PerfilAcesso> {
  const { data, error } = await supabase
    .from('perfis')
    .select('tipo_conta, senha_provisoria, nome')
    .eq('id', usuarioId)
    .maybeSingle();
  if (error) throw error;

  const bruto = data as { tipo_conta?: unknown; senha_provisoria?: unknown; nome?: unknown } | null;
  let tipoConta: PerfilAcesso['tipoConta'];
  if (bruto?.tipo_conta === 'trabalho') tipoConta = 'trabalho';
  else if (bruto?.tipo_conta === 'pessoal') tipoConta = 'pessoal';
  else {
    tipoConta = null;
    // Vale um `error`, não um `warn`: desde a unificação do N2 isto FECHA o
    // portão de senha (a pessoa vai parar em `/trocar-senha` sem conseguir
    // sair de lá até a leitura voltar), então é um evento que alguém precisa
    // ver. Em regime normal não acontece: um usuário autenticado sempre tem
    // linha em `perfis` (o trigger `handle_new_user` a cria no cadastro).
    // eslint-disable-next-line no-console
    console.error(
      '[obterPerfilAcesso] perfil não confirmado (tipo_conta:',
      bruto?.tipo_conta,
      ') — usuário',
      usuarioId,
      '— o gate de senha vai fechar até isto resolver',
    );
  }

  return {
    tipoConta,
    senhaProvisoria: bruto?.senha_provisoria === true,
    nome: typeof bruto?.nome === 'string' && bruto.nome.trim() !== '' ? bruto.nome : null,
  };
}

// ── Verificação de documento — as duas Edge Functions da T9 ─────────────────
//
// As duas funções abaixo compartilham um invariante que vale a pena dizer em
// voz alta: **elas nunca lançam.** Verificar documento é enfeite do onboarding
// — informa e avisa, jamais impede alguém de criar a empresa ou terminar o
// cadastro. Um `throw` aqui viraria uma tela de erro por causa de uma API de
// terceiro fora do ar, então todo caminho de falha (rede, 4xx, 5xx, sessão
// expirada) desemboca no mesmo lugar: "não verificado" / "indisponível".
//
// Nenhuma das duas grava nada. O que fazer com o resultado é decisão da tela.

/** Situação cadastral do CNPJ na Receita, como a function a devolve. */
export type SituacaoCnpj = 'ativa' | 'baixada' | 'inapta' | 'suspensa' | 'nula' | 'desconhecida';

/** O que a consulta de CNPJ devolve. Nunca bloqueia o cadastro (spec §7). */
export type ResultadoCnpj =
  | { situacao: 'nao-verificado'; motivo: string | null }
  | {
      situacao: SituacaoCnpj;
      razaoSocial: string | null;
      /**
       * Nome para a tela sugerir — e **não** o `nome_fantasia` cru: medido em
       * 01/08/2026, o do Carrefour vem vazio e o do Banco do Brasil vem
       * "DIRECAO GERAL". A function aplica a heurística (fantasia se prestar,
       * senão a razão social sem LTDA/S.A./ME/EPP/EIRELI/MEI). Sempre editável.
       */
      nomeSugerido: string | null;
      uf: string | null;
      municipio: string | null;
      /** Apelido da API que respondeu (`brasilapi`, `opencnpj`, …). Só diagnóstico. */
      fonte: string | null;
    };

/** Como a Edge Function `consultar-cnpj` responde no fio. */
type RespostaCnpj = {
  situacao?: string;
  motivo?: string;
  razao_social?: string;
  nome_sugerido?: string;
  uf?: string;
  municipio?: string;
  fonte?: string;
};

const SITUACOES: readonly SituacaoCnpj[] = [
  'ativa',
  'baixada',
  'inapta',
  'suspensa',
  'nula',
  'desconhecida',
];

/** `nao-verificado` com motivo opcional — o único desfecho de qualquer falha. */
function cnpjNaoVerificado(motivo: string | null = null): ResultadoCnpj {
  return { situacao: 'nao-verificado', motivo };
}

/**
 * Consulta um CNPJ na Edge Function `consultar-cnpj`, que faz a cascata de APIs
 * públicas no servidor (BrasilAPI → OpenCNPJ → CNPJá → CNPJ.ws → ReceitaWS).
 *
 * A cascata mora no servidor por dois motivos: o `connect-src` do CSP só libera
 * o Supabase, e o rate limit dessas APIs é por IP — o IP do usuário não pode
 * ser queimado.
 *
 * Não lança nunca. `BAIXADA`/`INAPTA` AVISAM, não bloqueiam; API fora do ar,
 * CNPJ ausente das bases e sessão expirada viram `nao-verificado`.
 *
 * @param cnpj CNPJ com ou sem máscara (a function normaliza e revalida o DV).
 */
export async function consultarCnpj(cnpj: string): Promise<ResultadoCnpj> {
  try {
    const { data, error } = await supabase.functions.invoke<RespostaCnpj>('consultar-cnpj', {
      body: { cnpj },
    });
    // Erro HTTP não vira exceção: um CNPJ que a function recusa (400) é tão
    // "não verificado" quanto uma fonte fora do ar. A tela é a mesma.
    if (error || !data) return cnpjNaoVerificado();

    const situacao = SITUACOES.find((s) => s === data.situacao);
    if (situacao === undefined) return cnpjNaoVerificado(data.motivo ?? null);

    return {
      situacao,
      razaoSocial: data.razao_social ?? null,
      nomeSugerido: data.nome_sugerido ?? null,
      uf: data.uf ?? null,
      municipio: data.municipio ?? null,
      fonte: data.fonte ?? null,
    };
  } catch {
    return cnpjNaoVerificado();
  }
}

/**
 * Veredito da verificação de CPF. **Só o veredito**: os dados que a base de
 * terceiro devolveu não chegam até aqui, de propósito — guardar (ou sequer
 * transportar) base de terceiro é herdar o passivo dela.
 *
 * · `confere`       — nome e/ou nascimento batem.
 * · `diverge`       — não batem. **Aviso, não bloqueio.**
 * · `nao-encontrado`— o CPF não está na base consultada.
 * · `indisponivel`  — sem verificação (é o estado de HOJE: o secret
 *   `CPF_API_KEY` ainda não existe). A tela segue igual.
 */
export type ResultadoCpf = {
  status: 'confere' | 'diverge' | 'nao-encontrado' | 'indisponivel';
  /** Frase pronta para a tela, ou `null` quando confere. */
  motivo: string | null;
};

/** Como a Edge Function `verificar-cpf` responde no fio. */
type RespostaCpf = { status?: string; motivo?: string };

const STATUS_CPF: readonly ResultadoCpf['status'][] = [
  'confere',
  'diverge',
  'nao-encontrado',
  'indisponivel',
];

/**
 * Pede à Edge Function `verificar-cpf` que compare o CPF informado com a base
 * oficial. Não lança nunca: qualquer falha vira `indisponivel`.
 *
 * @param cpf CPF com ou sem máscara.
 * @param nome nome como a pessoa digitou (`null` se ela ainda não informou).
 * @param dataNascimento `YYYY-MM-DD` ou `null`.
 */
export async function verificarCpf(
  cpf: string,
  nome: string | null,
  dataNascimento: string | null,
): Promise<ResultadoCpf> {
  const indisponivel: ResultadoCpf = { status: 'indisponivel', motivo: null };
  try {
    const { data, error } = await supabase.functions.invoke<RespostaCpf>('verificar-cpf', {
      body: { cpf, nome, data_nascimento: dataNascimento },
    });
    if (error || !data) return indisponivel;

    const status = STATUS_CPF.find((s) => s === data.status);
    if (status === undefined) return indisponivel;
    return { status, motivo: data.motivo ?? null };
  } catch {
    return indisponivel;
  }
}
