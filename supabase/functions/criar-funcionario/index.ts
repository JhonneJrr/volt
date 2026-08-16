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
// 401 sem sessão · 403 não é dono do espaço · 409 e-mail já existe
// 400 corpo inválido / DV de CPF errado · 405 método errado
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
// O veredito em si é `ehDonoDoEspaco()` (`autorizacao.ts`) — extraído para ser
// testável sem Deno e sem rede; ver `app/tests/criar-funcionario.spec.ts`.
//
// ── COMPENSAÇÃO (passo 4) ──
// Se o vínculo falhar depois do usuário criado, o usuário é APAGADO. Um
// `auth.users` órfão bloqueia aquele e-mail PARA SEMPRE (e-mail é único no
// projeto inteiro): o admin veria "e-mail já existe" para alguém que nunca
// entrou, sem jeito de consertar pela interface.
//
// A senha NUNCA vai para log — nem em erro, nem em depuração. Nenhuma das
// branches abaixo loga `senha` nem `corpo` (que carrega CPF e e-mail).
// ============================================================================

import { createClient } from 'npm:@supabase/supabase-js@2';
import { json, respostaPreflight } from '../_shared/cors.ts';
import { ehDonoDoEspaco } from './autorizacao.ts';
import { validarCorpo } from './validacao.ts';
import { gerarSenhaProvisoria } from './senha.ts';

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

  // 1) Quem está chamando? Cliente com o JWT do usuário — RLS valendo.
  const sbUsuario = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: auth, error: authErro } = await sbUsuario.auth.getUser(
    authHeader.replace(/^Bearer\s+/i, ''),
  );
  if (authErro || !auth?.user) return json({ erro: 'Sessão inválida ou expirada.' }, 401);

  // 2) AUTORIZAÇÃO — só o dono daquele espaço. Consulta feita com o cliente do
  //    USUÁRIO (RLS valendo): se ele não enxerga a linha, não é dono. Ver o
  //    comentário no topo do arquivo — isto NUNCA pode virar `sbAdmin`.
  const { data: vinculo } = await sbUsuario
    .from('espaco_membros')
    .select('papel')
    .eq('espaco_id', espacoId)
    .eq('usuario_id', auth.user.id)
    .maybeSingle();

  if (!ehDonoDoEspaco(vinculo)) {
    return json({ erro: 'Só o administrador da empresa pode criar contas.' }, 403);
  }

  // 3) Criar o usuário — sem e-mail nenhum (`email_confirm: true`).
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!serviceRoleKey) return json({ erro: 'Configuração ausente.' }, 500);
  const sbAdmin = createClient(supabaseUrl, serviceRoleKey);

  const senha = gerarSenhaProvisoria();

  const { data: criado, error: erroCriar } = await sbAdmin.auth.admin.createUser({
    email,
    password: senha,
    email_confirm: true,
    user_metadata: { nome },
    app_metadata: { tipo_conta: 'trabalho' },
  });

  if (erroCriar || !criado?.user) {
    const jaExiste = /already|registered|exists/i.test(erroCriar?.message ?? '');
    return json(
      { erro: jaExiste ? 'Já existe uma conta com este e-mail.' : 'Não foi possível criar a conta.' },
      jaExiste ? 409 : 400,
    );
  }

  const novoId = criado.user.id;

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
    await sbAdmin.auth.admin.deleteUser(novoId);
    return json({ erro: 'Não foi possível concluir o cadastro. Tente de novo.' }, 500);
  }

  return json({ usuario_id: novoId, senha_provisoria: senha }, 200);
});
