import { normalizarDocumento, validarCNPJ, validarCPF } from './documento';

/**
 * O cadastro da empresa atravessando a confirmação de e-mail.
 *
 * ── Módulo PURO de propósito ────────────────────────────────────────────────
 * Sem React, sem Supabase, sem DOM — mesma decisão (e mesmo motivo) de
 * `lib/onboarding.ts`: é o que permite provar o contrato deste arquivo em Node,
 * no projeto `unit`. A sequência que fala com o banco mora em
 * `services/identidade.ts` (`concluirCadastroEmpresa`), junto das três RPCs que
 * ela ordena. Um `import` de `./services` aqui arrastaria `lib/supabase.ts` —
 * que lê `import.meta.env` — e o teste puro morreria na importação.
 *
 * ── O problema que este arquivo resolve ─────────────────────────────────────
 * A Recepção (`CadastroEmpresaPage`) coleta CNPJ, razão social, apelido, nome,
 * CPF e nascimento. Com confirmação de e-mail ATIVA — o estado de produção —
 * o `signUp` volta **sem sessão**, e sem `auth.uid()` a RPC
 * `criar_espaco_empresa` não pode ser chamada. Até 2026-08-21 o app jogava
 * tudo fora, gravava só uma marca em `localStorage` e **repetia os cinco
 * campos** depois do login. O dono testou e apontou: *"fica redundante"*. Era
 * pior que redundante — era 100% do formulário, digitado duas vezes.
 *
 * ── Por que `user_metadata`, e não `localStorage` ───────────────────────────
 * A marca de `localStorage` é presa à ORIGEM que a gravou e vale 24h. O link
 * de confirmação do Supabase aterrissa sempre em `gastoss-pi.vercel.app`
 * (`DEPLOY.md`: o Site URL é fixo), e é normal a pessoa confirmar no celular e
 * entrar no computador. Nesses casos a marca simplesmente não é lida.
 *
 * `options.data` do `signUp` vira `raw_user_meta_data` **no servidor**, preso
 * à conta: sobrevive a troca de aparelho, de navegador e de aba anônima. E é o
 * MESMO canal que a 0026 já usa para `tipo_conta` e `nome` — não é mecanismo
 * novo, é o que já estava lá carregando mais dois campos. De quebra, o CPF
 * deixa de ficar gravado no disco de quem se cadastrou.
 *
 * ── A ressalva de segurança, que não se move ────────────────────────────────
 * `user_metadata` é **escrito pelo cliente**. Ele NUNCA pode ser autoridade
 * para permissão — quem decide continua sendo o banco. Aqui ele só carrega os
 * dados da própria pessoa até as RPCs, e elas seguem validando tudo: dígito do
 * CPF (0021), CNPJ único e teto de contas (0029). Se alguém forjar o metadado,
 * o pior que consegue é falhar a validação do servidor com os próprios dados.
 */

/**
 * O que a Recepção manda no `signUp` para atravessar a confirmação de e-mail.
 *
 * `type` e não `interface` de propósito: interface não ganha índice implícito
 * em TypeScript, e `CredenciaisEmail.metadados` declara um. Com `interface`
 * isto não compila.
 */
export type MetadadosCadastroEmpresa = {
  tipo_conta: 'trabalho';
  nome: string;
  cpf: string;
  nascimento: string;
  cnpj: string;
  nome_empresa: string;
};

/** Os mesmos dados já validados, prontos para concluir o cadastro. */
export interface DadosEmpresaPendente {
  nome: string;
  /** Só dígitos/caracteres normalizados — nunca a máscara. */
  cpf: string;
  nascimento: string;
  cnpj: string;
  nomeEmpresa: string;
}

export function metadadosDoCadastro(dados: DadosEmpresaPendente): MetadadosCadastroEmpresa {
  return {
    tipo_conta: 'trabalho',
    nome: dados.nome,
    cpf: dados.cpf,
    nascimento: dados.nascimento,
    cnpj: dados.cnpj,
    nome_empresa: dados.nomeEmpresa,
  };
}

function texto(valor: unknown): string {
  return typeof valor === 'string' ? valor.trim() : '';
}

/**
 * Lê os dados pendentes do `user_metadata`, ou `null` se não der para confiar.
 *
 * Devolve `null` — e o app cai no caminho manual — sempre que faltar campo ou
 * um documento não passar no dígito verificador. **Falha FECHADO de propósito:**
 * completar um cadastro pela metade criaria uma empresa com dado torto e sem
 * ninguém para consertar. O formulário manual (`EstadoEmpresaPorCriar`) existe
 * exatamente para esse caso e continua sendo a rede.
 */
export function lerDadosPendentes(metadata: unknown): DadosEmpresaPendente | null {
  if (metadata === null || typeof metadata !== 'object') return null;
  const m = metadata as Record<string, unknown>;

  if (texto(m.tipo_conta) !== 'trabalho') return null;

  const nome = texto(m.nome);
  const nascimento = texto(m.nascimento);
  const nomeEmpresa = texto(m.nome_empresa);
  const cpf = normalizarDocumento(texto(m.cpf));
  const cnpj = normalizarDocumento(texto(m.cnpj));

  if (nome === '' || nascimento === '' || nomeEmpresa === '') return null;
  if (!validarCPF(cpf)) return null;
  if (!validarCNPJ(cnpj)) return null;

  return { nome, cpf, nascimento, cnpj, nomeEmpresa };
}
