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

// ── O gate da porta e da senha provisória (Task 8, migration 0026) ──────────

/** O que `ProtectedRoute` precisa de cada perfil para decidir a porta e o gate de senha. */
export interface PerfilAcesso {
  /**
   * `null` quando a leitura NÃO devolveu um valor reconhecido (corpo vazio, o
   * array `[]` que mocks genéricos de outras tarefas devolvem, ou um enum
   * novo que este cliente ainda não conhece). Achado da revisão (Importante
   * 2, rodada de correção 1): um default fixo em `'pessoal'` erra para o lado
   * de menos restrição SÓ na porta pessoal — na porta de EMPRESA ele faz o
   * oposto, expulsando com uma frase FALSA ("esta conta é pessoal") sobre uma
   * conta que pode muito bem ser de trabalho. `null` deixa o gate (em
   * `ProtectedRoute.tsx`) sem opinião: sem certeza, ele não expulsa em
   * NENHUMA porta — e loga, porque um valor não reconhecido é sempre uma
   * pista de bug ou de enum novo, nunca esperado em regime normal.
   */
  tipoConta: 'pessoal' | 'trabalho' | null;
  senhaProvisoria: boolean;
}

/**
 * Lê `tipo_conta` e `senha_provisoria` do PRÓPRIO perfil (RLS `perfis_select`:
 * `id = auth.uid()`, ver 0020).
 *
 * DEFENSIVO de propósito, mas SEM default fixo de `tipoConta` (ver o
 * comentário de `PerfilAcesso.tipoConta` acima — corrigido na revisão): um
 * corpo que não bate com o esperado vira `tipoConta: null`, não `'pessoal'`.
 * `senhaProvisoria` continua defensiva para o lado de MENOS restrição
 * (`false` por default) de propósito — é assimétrico com `tipoConta` porque
 * os dois gates que consomem isto são assimétricos: a porta (`podeEntrar`,
 * `lib/modo.ts`) é só MENSAGEM (quem protege é o banco — conta de trabalho
 * não tem espaço pessoal, 0026), mas o gate de senha provisória NÃO tem esse
 * backstop — é o único mecanismo que cumpre a promessa que
 * `DialogoCriarFuncionario` faz ao admin. Por isso `ProtectedRoute` trata os
 * dois erros de leitura de formas diferentes: sem `tipoConta` reconhecido,
 * fail-OPEN (deixa passar); com a leitura inteira falhando (`isError`),
 * fail-CLOSED (manda para `/trocar-senha`) — ver o cabeçalho de lá.
 */
export async function obterPerfilAcesso(usuarioId: UUID): Promise<PerfilAcesso> {
  const { data, error } = await supabase
    .from('perfis')
    .select('tipo_conta, senha_provisoria')
    .eq('id', usuarioId)
    .maybeSingle();
  if (error) throw error;

  const bruto = data as { tipo_conta?: unknown; senha_provisoria?: unknown } | null;
  let tipoConta: PerfilAcesso['tipoConta'];
  if (bruto?.tipo_conta === 'trabalho') tipoConta = 'trabalho';
  else if (bruto?.tipo_conta === 'pessoal') tipoConta = 'pessoal';
  else {
    tipoConta = null;
    // eslint-disable-next-line no-console
    console.error('[obterPerfilAcesso] tipo_conta não reconhecido:', bruto?.tipo_conta, '— usuário', usuarioId);
  }

  return {
    tipoConta,
    senhaProvisoria: bruto?.senha_provisoria === true,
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
