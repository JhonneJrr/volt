// ============================================================================
// criar-funcionario — Edge Function (Deno) da fase Empresa 2A
// ----------------------------------------------------------------------------
// O admin master cria a conta de um funcionário. NENHUM E-MAIL É ENVIADO
// (`email_confirm: true`): a senha volta na resposta e o admin a entrega fora da
// banda. É isto que tira o SMTP de 2 e-mails/hora do caminho do piloto.
//
// ── CONTRATO ──
// POST { espaco_id, nome, email, cpf, data_nascimento }  (Bearer JWT do admin)
// 200  { usuario_id, senha_provisoria }
// 401 sem sessão · 403 não é dono de um espaço de EMPRESA
// 409 e-mail já existe OU CPF já cadastrado (mensagens distintas)
// 400 corpo inválido / e-mail malformado / DV de CPF errado · 405 método errado
//
// ⚠️ ESTA É A FUNCTION MAIS PERIGOSA DO PLANO. Ela usa `service_role` e
// portanto IGNORA RLS POR CONSTRUÇÃO — toda política por espaço que as
// migrations construíram não vale nada aqui dentro. A autorização é feita à
// mão, no passo 2 abaixo. Sem ele, qualquer usuário logado cria conta de
// funcionário em empresa alheia — e recebe a senha dela de volta na resposta.
//
// ── A REGRA QUE MANDA NO DESENHO (passo 2) ──
// A consulta a `espaco_membros` usa o cliente do USUÁRIO (`sbUsuario`, com o
// JWT dele — RLS valendo), NUNCA `service_role`. Se ele não enxerga a linha,
// não é dono. Fazer essa consulta com `service_role` tornaria a checagem
// inútil, porque `service_role` enxerga TODAS as linhas de TODOS os espaços.
//
// Ela também confere `espacos.pessoal = false` — não basta ser "dono DESTE
// espaço": todo usuário do Volt pessoal é dono do PRÓPRIO espaço pessoal
// (`handle_new_user()` v5 + backfill da 0022 inserem esse vínculo para toda
// conta pessoal). Sem essa checagem extra, qualquer usuário comum passaria
// `espaco_id: <o próprio uid>` e a autorização aprovaria de verdade — achado
// da revisão adversarial, rodada de correção 1. Ver `autorizacao.ts` para o
// raciocínio completo. O veredito em si é `ehDonoDoEspaco()` — extraído para
// ser testável sem Deno e sem rede; ver `app/tests/criar-funcionario.spec.ts`.
//
// ── COMPENSAÇÃO (passo 4) ──
// Se o vínculo falhar depois do usuário criado, o usuário é APAGADO — dentro
// de um `try/catch` que cobre TODO o trecho entre a criação e a resposta, e
// que também compensa se uma EXCEÇÃO (não só um `error` de retorno) acontecer
// nesse meio. O retorno de `deleteUser` é conferido: se a própria compensação
// falhar, isso vai para o log (`usuario_id` + código do erro — nunca senha,
// nunca e-mail, nunca CPF), porque sem esse log um órfão é indetectável. Um
// `auth.users` órfão bloqueia aquele e-mail PARA SEMPRE (e-mail é único no
// projeto inteiro): o admin veria "e-mail já existe" para alguém que nunca
// entrou, sem jeito de consertar pela interface.
//
// A senha NUNCA vai para log — nem em erro, nem em depuração. Nenhuma das
// branches abaixo loga `senha`, nem `corpo`, nem a exceção crua (que pode
// carregar CPF/e-mail dentro da mensagem).
// ============================================================================

import { createClient } from 'npm:@supabase/supabase-js@2';
import { json, respostaPreflight } from '../_shared/cors.ts';
import { ehDonoDoEspaco } from './autorizacao.ts';
import { validarCorpo } from './validacao.ts';
import { gerarSenhaProvisoria } from './senha.ts';

/**
 * Apaga o usuário órfão e REGISTRA se a própria compensação falhar. Sem esse
 * log, um órfão fica indetectável — ninguém audita "sobrou um `auth.users` a
 * mais" por conta própria. Só `usuario_id` (uuid) e o código do erro vão para
 * o log: nunca senha, nunca e-mail, nunca CPF.
 */
async function compensar(
  sbAdmin: ReturnType<typeof createClient>,
  usuarioId: string,
): Promise<void> {
  try {
    const { error } = await sbAdmin.auth.admin.deleteUser(usuarioId);
    if (error) {
      console.error(
        `criar-funcionario: compensação FALHOU — usuario_id=${usuarioId} ficou ÓRFÃO, ` +
          `codigo=${error.code ?? error.status ?? 'desconhecido'}`,
      );
    }
  } catch {
    console.error(
      `criar-funcionario: compensação lançou exceção — usuario_id=${usuarioId} ficou ÓRFÃO`,
    );
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return respostaPreflight();
  if (req.method !== 'POST') return json({ erro: 'Método não suportado.' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const authHeader = req.headers.get('Authorization');
  if (!supabaseUrl || !anonKey) return json({ erro: 'Configuração ausente.' }, 500);
  if (!authHeader) return json({ erro: 'Você precisa estar logado.' }, 401);

  let corpoBruto: unknown;
  try {
    corpoBruto = await req.json();
  } catch {
    return json({ erro: 'Corpo inválido.' }, 400);
  }

  const validado = validarCorpo(corpoBruto);
  if (!validado.ok) return json({ erro: validado.erro }, 400);
  const { espacoId, nome, email, cpfLimpo, dataNascimento } = validado.valor;

  // Só ganham valor depois que o usuário existe de verdade — é o que permite
  // ao `catch` (lá embaixo) compensar mesmo se uma EXCEÇÃO interromper o
  // fluxo no meio do caminho, não só um `error` de retorno.
  let novoId: string | null = null;
  let sbAdmin: ReturnType<typeof createClient> | null = null;

  try {
    // 1) Quem está chamando? Cliente com o JWT do usuário — RLS valendo.
    const sbUsuario = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });
    const { data: auth, error: authErro } = await sbUsuario.auth.getUser(
      authHeader.replace(/^Bearer\s+/i, ''),
    );
    if (authErro || !auth?.user) return json({ erro: 'Sessão inválida ou expirada.' }, 401);

    // 2) AUTORIZAÇÃO — dono de um espaço de EMPRESA (não de um espaço
    //    pessoal; ver o comentário no topo do arquivo e o raciocínio completo
    //    em `autorizacao.ts`). Consulta feita com o cliente do USUÁRIO (RLS
    //    valendo): se ele não enxerga a linha, não é dono. Isto NUNCA pode
    //    virar `sbAdmin` — faria a checagem enxergar TODOS os espaços.
    const { data: vinculo, error: erroConsultaVinculo } = await sbUsuario
      .from('espaco_membros')
      .select('papel, espaco:espacos!inner(pessoal)')
      .eq('espaco_id', espacoId)
      .eq('usuario_id', auth.user.id)
      .maybeSingle();

    if (erroConsultaVinculo) {
      // Sem PII: só o código do PostgREST. Sem isto, um GRANT quebrado vira
      // "403 para todo mundo" sem diagnóstico nenhum — mesmo padrão de
      // `consultar-cnpj/index.ts` (`console.warn` sem dado do usuário).
      console.warn(
        `criar-funcionario: falha ao consultar espaco_membros codigo=${erroConsultaVinculo.code ?? 'desconhecido'}`,
      );
    }

    if (!ehDonoDoEspaco(vinculo)) {
      return json({ erro: 'Só o administrador da empresa pode criar contas.' }, 403);
    }

    // 3) Criar o usuário — sem e-mail nenhum (`email_confirm: true`).
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!serviceRoleKey) return json({ erro: 'Configuração ausente.' }, 500);
    sbAdmin = createClient(supabaseUrl, serviceRoleKey);

    const senha = gerarSenhaProvisoria();

    const { data: criado, error: erroCriar } = await sbAdmin.auth.admin.createUser({
      email,
      password: senha,
      email_confirm: true,
      user_metadata: { nome },
      app_metadata: { tipo_conta: 'trabalho' },
    });

    if (erroCriar || !criado?.user) {
      // Preferimos o código/status do GoTrue; o regex é só o SEGUNDO
      // critério. Documentado no README: se a redação da mensagem mudar numa
      // atualização do GoTrue, o regex sozinho degradaria o 409 em silêncio
      // para 400 genérico — o código/status não depende de texto.
      const jaExiste =
        erroCriar?.code === 'email_exists' ||
        erroCriar?.code === 'user_already_exists' ||
        erroCriar?.status === 422 ||
        /already|registered|exists/i.test(erroCriar?.message ?? '');
      return json(
        { erro: jaExiste ? 'Já existe uma conta com este e-mail.' : 'Não foi possível criar a conta.' },
        jaExiste ? 409 : 400,
      );
    }

    novoId = criado.user.id;

    // 4) Perfil e vínculo. Qualquer falha aqui APAGA o usuário recém-criado —
    //    ver "COMPENSAÇÃO" no topo do arquivo.
    const { error: erroPerfil } = await sbAdmin
      .from('perfis')
      .update({ cpf: cpfLimpo, data_nascimento: dataNascimento, senha_provisoria: true })
      .eq('id', novoId);

    const { error: erroVinculo } = erroPerfil
      ? { error: erroPerfil }
      : await sbAdmin
          .from('espaco_membros')
          .insert({ espaco_id: espacoId, usuario_id: novoId, papel: 'membro' });

    if (erroPerfil || erroVinculo) {
      await compensar(sbAdmin, novoId);

      // 23505 em `perfis.cpf` (índice único parcial `uq_perfis_cpf`, 0021) é
      // o ÚNICO caso com mensagem específica. Depois da correção do Crítico
      // acima, quem chama é um admin de empresa cadastrando um funcionário
      // real cujo CPF ele legitimamente possui — esconder a causa tornaria o
      // cadastro legítimo indiagnosticável. Sem limite de tentativas aqui
      // ainda (dívida registrada no README: um admin identificado pode sondar
      // CPFs até essa proteção existir).
      if (erroPerfil?.code === '23505') {
        return json(
          { erro: 'Este CPF já está cadastrado no Volt. Confira o número ou fale com o suporte.' },
          409,
        );
      }
      return json({ erro: 'Não foi possível concluir o cadastro. Tente de novo.' }, 500);
    }

    return json({ usuario_id: novoId, senha_provisoria: senha }, 200);
  } catch {
    // Exceção entre a criação do usuário e o vínculo (rede, driver, o que
    // for): compensa se `novoId` já existir. A exceção em si NUNCA é logada
    // crua — pode carregar o corpo da requisição (CPF, e-mail) na mensagem.
    if (novoId && sbAdmin) {
      await compensar(sbAdmin, novoId);
    }
    console.error(
      `criar-funcionario: exceção não tratada${novoId ? ` (usuario_id=${novoId})` : ''}`,
    );
    return json({ erro: 'Não foi possível concluir o cadastro. Tente de novo.' }, 500);
  }
});
