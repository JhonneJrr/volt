// ============================================================================
// criar-funcionario — Edge Function (Deno) da fase Empresa 2A
// ----------------------------------------------------------------------------
// O admin master cria a conta de um funcionário. NENHUM E-MAIL É ENVIADO
// (`email_confirm: true`): a senha volta na resposta e o admin a entrega fora da
// banda. É isto que tira o SMTP de 2 e-mails/hora do caminho do piloto.
//
// ── CONTRATO ──
// POST { espaco_id, nome, email, cpf, data_nascimento, setor_id?, cargo_id? }
//      (Bearer JWT do admin; setor e cargo são OPCIONAIS — spec D7)
// 200  { usuario_id, senha_provisoria }
// 401 sem sessão · 403 não é dono nem tem `gerir_pessoas` num espaço de EMPRESA
// 409 e-mail já existe OU CPF já cadastrado (mensagens distintas)
// 400 corpo inválido / e-mail malformado / DV de CPF errado / setor ou cargo
//     que não é desta empresa / setor que não é o do próprio vínculo do
//     chamador, ou cargo maior que o dele, quando quem chama NÃO é dono
//     (passo 2.2) · 405 método errado
// 429 teto de 20 contas por espaço, por hora, estourado (migration 0029)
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
// raciocínio completo. O veredito em si é `podeCriarFuncionario()` — extraído
// para ser testável sem Deno e sem rede; ver `app/tests/criar-funcionario.spec.ts`.
//
// ── DONO **OU** `gerir_pessoas` (Task 5, Empresa 2B) ──
// Desde a 0030 o cargo pode carregar o verbo `gerir_pessoas`, e quem o tem
// cria conta sem ser dono. Quem responde "ela tem o verbo?" é o BANCO —
// `espacos_onde_posso('gerir_pessoas')` (0032), chamada com o cliente do
// USUÁRIO —, nunca uma reimplementação do motor aqui. Passo 2.1 abaixo.
//
// ── CADASTRAR ≠ OUTORGAR (passo 2.2, achado Crítico da revisão da Task 5) ──
// `gerir_pessoas` deixa um não-dono CADASTRAR — outorgar cargo/setor é outra
// pergunta. Versão RATIFICADA pelo dono em 2026-08-22: o não-dono com
// `gerir_pessoas` outorga sim, mas só DENTRO DO QUE ELE JÁ TEM — setor nulo ou
// igual ao dele; cargo nulo ou um cargo cujas `permissoes` são subconjunto das
// dele E cujo `escopo` não é maior que o dele (`proprios < setor < tudo`). Sem
// isso, o insert do passo 5 (sob `service_role`, RLS desligada) deixaria
// qualquer portador do verbo gravar QUALQUER cargo do espaço — inclusive um
// de escopo `tudo` — na conta que ele mesmo está criando, cuja senha ele
// mesmo recebe na resposta 200: escalada de privilégio completa. O dono
// continua outorgando o que quiser. Ver `podeOutorgarCargoOuSetor` em
// `autorizacao.ts`.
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
// `compensar()` devolve se a apagada teve sucesso. Depois de um sucesso,
// `novoId` é ZERADO — achado da re-revisão da T6 (Parte 3.2): sem isso, se
// qualquer coisa lançar DEPOIS da compensação bem-sucedida (mesmo algo tão
// bobo quanto o `json()` da resposta), o `catch` externo via `novoId` ainda
// preenchido, tentaria apagar de novo um usuário que já não existe, e
// registraria "ficou ÓRFÃO" para ninguém — um falso alarme no log.
//
// A senha NUNCA vai para log — nem em erro, nem em depuração. Nenhuma das
// branches abaixo loga `senha`, nem `corpo`, nem a exceção crua (que pode
// carregar CPF/e-mail dentro da mensagem) — mas o `catch` externo agora loga
// `err?.name`/`err?.code` (Parte 3.3): nenhum dos dois carrega PII, e sem
// eles um 500 aqui era mudo por completo.
//
// ── TETO DE CONTAS (passo 2.5, migration 0029) ──
// No máximo 20 contas por espaço, por hora — checado e incrementado pela RPC
// `security definer` `registrar_provisionamento_funcionario` (tabela selada
// `funcionarios_provisionados`, mesmo desenho de `tentativas_cpf` da 0021).
// Roda com `sbAdmin` (só possível depois da autorização) ANTES de
// `auth.admin.createUser`: diferente do teto de ESPAÇOS (dentro da própria
// `criar_espaco_empresa`, que só conta tentativa bem-sucedida porque tudo
// roda numa transação só), esta chamada é uma transação PRÓPRIA que COMMITA
// antes de a function tentar criar o usuário — por isso ela conta toda
// tentativa autorizada, sucesso ou falha do passo seguinte. Efeito colateral
// bem-vindo: isso também estreita (não elimina) a dívida já registrada no
// README sobre a colisão de CPF não ter rate limit dedicado.
// ============================================================================

import { createClient } from 'npm:@supabase/supabase-js@2';
import { json, respostaPreflight } from '../_shared/cors.ts';
import {
  podeCriarFuncionario,
  podeOutorgarCargoOuSetor,
  vereditoDoVerbo,
  type CargoParaOutorga,
} from './autorizacao.ts';
import { validarCorpo } from './validacao.ts';
import { gerarSenhaProvisoria } from './senha.ts';

/**
 * Apaga o usuário órfão e REGISTRA se a própria compensação falhar. Sem esse
 * log, um órfão fica indetectável — ninguém audita "sobrou um `auth.users` a
 * mais" por conta própria. Só `usuario_id` (uuid) e o código do erro vão para
 * o log: nunca senha, nunca e-mail, nunca CPF.
 *
 * @returns `true` se a apagada teve sucesso (quem chama zera `novoId` nesse
 * caso — ver "COMPENSAÇÃO" no topo do arquivo); `false` se falhou ou lançou.
 */
async function compensar(
  sbAdmin: ReturnType<typeof createClient>,
  usuarioId: string,
): Promise<boolean> {
  try {
    const { error } = await sbAdmin.auth.admin.deleteUser(usuarioId);
    if (error) {
      console.error(
        `criar-funcionario: compensação FALHOU — usuario_id=${usuarioId} ficou ÓRFÃO, ` +
          `codigo=${error.code ?? error.status ?? 'desconhecido'}`,
      );
      return false;
    }
    return true;
  } catch {
    console.error(
      `criar-funcionario: compensação lançou exceção — usuario_id=${usuarioId} ficou ÓRFÃO`,
    );
    return false;
  }
}

/**
 * Extrai `name`/`code` de um erro desconhecido, sem lançar e sem tocar em
 * `message` (que pode carregar CPF/e-mail — ver "COMPENSAÇÃO" no topo do
 * arquivo). `'desconhecido'` quando o campo não existe ou não é string/number.
 */
function discriminantesDeErro(err: unknown): { nome: string; codigo: string | number } {
  const obj = typeof err === 'object' && err !== null ? (err as Record<string, unknown>) : {};
  const nome = typeof obj.name === 'string' ? obj.name : 'desconhecido';
  const codigo = typeof obj.code === 'string' || typeof obj.code === 'number' ? obj.code : 'desconhecido';
  return { nome, codigo };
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
  const { espacoId, nome, email, cpfLimpo, dataNascimento, setorId, cargoId } = validado.valor;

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
      .select('papel, ativo, cargo_id, setor_id, espaco:espacos!inner(pessoal)')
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

    // 2.1) O VERBO `gerir_pessoas` — só consultado quando o papel NÃO basta.
    //      `espacos_onde_posso` curto-circuita em `papel = 'dono'` (0032), então
    //      para um dono esta chamada é uma ida ao banco que não muda veredito
    //      nenhum. Continua com o cliente do USUÁRIO: a função é `security
    //      definer` mas lê `auth.uid()`, e com `service_role` não há `uid`
    //      nenhum — a consulta voltaria vazia e todo não-dono levaria 403.
    let temGerirPessoas = false;
    if (vinculo?.papel !== 'dono') {
      const { data: espacosComVerbo, error: erroVerbo } = await sbUsuario.rpc(
        'espacos_onde_posso',
        { p_permissao: 'gerir_pessoas' },
      );
      if (erroVerbo) {
        // Sem PII, mesmo padrão de `erroConsultaVinculo`: sem este log, uma
        // função ausente (rollback da 0032 sem a function revertida junto)
        // viraria "403 para todo não-dono" sem diagnóstico nenhum.
        console.warn(
          `criar-funcionario: falha ao consultar espacos_onde_posso codigo=${erroVerbo.code ?? 'desconhecido'}`,
        );
      }
      temGerirPessoas = vereditoDoVerbo(espacosComVerbo, espacoId);
    }

    if (!podeCriarFuncionario(vinculo, temGerirPessoas)) {
      // A mensagem NÃO diz mais "só o administrador": desde a Task 5 quem tem o
      // verbo `gerir_pessoas` também cria conta, e mandar um gerente de volta
      // com "só o administrador pode" seria descrever uma regra que já não é a
      // que roda aqui.
      return json({ erro: 'Você não tem permissão para criar contas nesta empresa.' }, 403);
    }

    // 2.2) OUTORGAR não é CADASTRAR — achado Crítico da revisão da Task 5,
    //      versão RATIFICADA pelo dono em 2026-08-22. O insert do passo 5 roda
    //      sob `service_role` (RLS desligada); sem esta guarda, um portador de
    //      `gerir_pessoas` que NÃO é dono chegaria lá e gravaria QUALQUER
    //      cargo_id/setor_id do espaço na conta que ele MESMO está criando —
    //      cuja senha provisória ele MESMO recebe na resposta 200. A regra:
    //      não-dono outorga só DENTRO DO QUE ELE JÁ TEM (setor igual ao do
    //      vínculo dele; cargo com permissões ⊆ e escopo ≤ o dele). A leitura
    //      dos cargos é com o cliente do USUÁRIO — nunca sbAdmin, que ainda
    //      não existe neste ponto (nasce só no passo 3, depois desta guarda).
    //      Ver `podeOutorgarCargoOuSetor` em `autorizacao.ts`.
    let cargoDoChamador: CargoParaOutorga | null = null;
    let cargoAlvo: CargoParaOutorga | null = null;

    if (vinculo?.papel !== 'dono' && cargoId !== null) {
      const idsParaLer = vinculo?.cargo_id ? [vinculo.cargo_id, cargoId] : [cargoId];
      const { data: cargosLidos, error: erroCargos } = await sbUsuario
        .from('cargos')
        .select('id, permissoes, escopo')
        .eq('espaco_id', espacoId)
        .in('id', idsParaLer);
      if (erroCargos) {
        // Sem PII, mesmo padrão dos outros `console.warn` deste arquivo: sem
        // isto, uma consulta quebrada vira "400 para todo mundo que outorga"
        // sem diagnóstico nenhum.
        console.warn(
          `criar-funcionario: falha ao consultar cargos codigo=${erroCargos.code ?? 'desconhecido'}`,
        );
      }
      const linhas = cargosLidos ?? [];
      cargoDoChamador = linhas.find((c) => c.id === vinculo?.cargo_id) ?? null;
      cargoAlvo = linhas.find((c) => c.id === cargoId) ?? null;
    }

    const erroOutorga = podeOutorgarCargoOuSetor({
      papel: vinculo?.papel,
      cargoIdAlvo: cargoId,
      setorIdAlvo: setorId,
      setorIdVinculo: vinculo?.setor_id ?? null,
      cargoDoChamador,
      cargoAlvo,
    });
    if (erroOutorga) {
      return json({ erro: erroOutorga }, 400);
    }

    // 3) O cliente admin (`service_role`) só nasce AGORA, depois da
    //    autorização — tripwire dedicado em `app/tests/criar-funcionario.spec.ts`
    //    confere que a leitura de `SUPABASE_SERVICE_ROLE_KEY` vem depois do
    //    retorno 403.
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!serviceRoleKey) return json({ erro: 'Configuração ausente.' }, 500);
    sbAdmin = createClient(supabaseUrl, serviceRoleKey);

    // 3.5) TETO de contas: no máximo 20 por espaço, por hora (migration
    //      0029). ANTES de criar o usuário — ver "TETO DE CONTAS" no topo do
    //      arquivo. Sem expor contagem alheia: a mensagem só diz que passou
    //      do limite e para tentar depois.
    const { error: erroTeto } = await sbAdmin.rpc('registrar_provisionamento_funcionario', {
      p_espaco_id: espacoId,
    });
    if (erroTeto) {
      // `54000` (program_limit_exceeded) é o código que a RPC usa SÓ para o
      // teto de verdade (`c_limite`, migration 0029). Achado da re-revisão da
      // T6b (Importante 1, mesma classe do achado do 422 na Parte 3.1): tratar
      // QUALQUER erro desta chamada como "teto estourado" é ativamente errado
      // — função inexistente depois de um rollback sem a Edge Function
      // revertida junto (ver o cabeçalho de `rollback/0029_down.sql`), erro de
      // rede, RLS quebrado — nenhum desses é "muitas contas criadas", e a
      // mensagem do teto mentiria. O código é o critério; nunca "deu erro,
      // deve ser o teto". A causa é logada (só o código do PostgREST, sem PII —
      // mesmo padrão de `erroConsultaVinculo` acima) quando NÃO é o teto, para
      // um "function does not exist" não virar um 500 mudo.
      const tetoEstourado = erroTeto.code === '54000';
      if (!tetoEstourado) {
        console.warn(
          `criar-funcionario: falha ao checar teto de contas codigo=${erroTeto.code ?? 'desconhecido'}`,
        );
      }
      return json(
        {
          erro: tetoEstourado
            ? 'Muitas contas criadas para este espaço na última hora. Tente novamente daqui a pouco.'
            : 'Não foi possível concluir o cadastro. Tente de novo.',
        },
        tetoEstourado ? 429 : 500,
      );
    }

    // 4) Criar o usuário — sem e-mail nenhum (`email_confirm: true`).
    const senha = gerarSenhaProvisoria();

    const { data: criado, error: erroCriar } = await sbAdmin.auth.admin.createUser({
      email,
      password: senha,
      email_confirm: true,
      user_metadata: { nome },
      // `app_metadata` aqui é só INTENÇÃO -- ninguém lê este canal.
      // `handle_new_user()` lê `raw_user_meta_data`, não `app_metadata`, e
      // aplica o default 'pessoal' quando não acha `tipo_conta` lá. Quem
      // VALE é a coluna `perfis.tipo_conta`, gravada explicitamente no
      // UPDATE do passo 5 abaixo -- essa gravação é a correção do bug medido
      // em produção em 24/08, em que todo funcionário provisionado nascia
      // 'pessoal' e era expulso da porta da empresa.
      app_metadata: { tipo_conta: 'trabalho' },
    });

    if (erroCriar || !criado?.user) {
      // Preferimos o código/status do GoTrue; o regex é só o SEGUNDO
      // critério. Documentado no README: se a redação da mensagem mudar numa
      // atualização do GoTrue, o regex sozinho degradaria o 409 em silêncio
      // para 400 genérico — o código/status não depende de texto.
      //
      // `status === 422` SOZINHO é largo demais (achado da re-revisão da T6,
      // Parte 3.1): o GoTrue usa 422 também para senha fraca e e-mail
      // malformado, e sem o regex junto um e-mail recusado por outro motivo
      // mostrava "Já existe uma conta com este e-mail" — ativamente errado.
      // Por isso o 422 só conta EM CONJUNTO com o regex; os dois `code`
      // continuam bastando sozinhos, porque são específicos por construção.
      const jaExiste =
        erroCriar?.code === 'email_exists' ||
        erroCriar?.code === 'user_already_exists' ||
        (erroCriar?.status === 422 && /already|registered|exists/i.test(erroCriar?.message ?? ''));
      return json(
        { erro: jaExiste ? 'Já existe uma conta com este e-mail.' : 'Não foi possível criar a conta.' },
        jaExiste ? 409 : 400,
      );
    }

    novoId = criado.user.id;

    // 5) Perfil e vínculo. Qualquer falha aqui APAGA o usuário recém-criado —
    //    ver "COMPENSAÇÃO" no topo do arquivo.
    const { error: erroPerfil } = await sbAdmin
      .from('perfis')
      .update({
        cpf: cpfLimpo,
        data_nascimento: dataNascimento,
        senha_provisoria: true,
        // Achado 24/08: sem esta linha o funcionário nascia 'pessoal' (o
        // default do trigger `handle_new_user()`, que lê `raw_user_meta_data`
        // e nunca vê o `app_metadata` gravado no passo 4 acima) e a porta da
        // empresa o expulsava ("esta conta é pessoal"). Esta é a COLUNA de
        // verdade -- quem decide o tipo de conta é ela, não `app_metadata`.
        tipo_conta: 'trabalho',
      })
      .eq('id', novoId);

    const { error: erroVinculo } = erroPerfil
      ? { error: erroPerfil }
      : await sbAdmin.from('espaco_membros').insert({
          espaco_id: espacoId,
          usuario_id: novoId,
          papel: 'membro',
          // Setor e cargo são OPCIONAIS: a spec (D7) manda que todo passo da
          // entrevista seja pulável, e quem pula fica com um setor só e todo
          // mundo vendo tudo. Cargo nulo => `espacos_onde_posso` não devolve
          // o espaço para nenhum verbo: a pessoa entra sem poder nada até o
          // admin dar um cargo. Menor privilégio — e, desde o passo 2.2
          // acima, LIMITADO para quem não é dono: a guarda
          // `podeOutorgarCargoOuSetor` já recusou com 400 se `setorId` não
          // fosse o do vínculo do chamador, ou `cargoId` apontasse para um
          // cargo maior que o dele (permissões ou escopo). O dono outorga
          // qualquer um dos dois, sem essa restrição.
          setor_id: setorId,
          cargo_id: cargoId,
        });

    if (erroPerfil || erroVinculo) {
      const compensou = await compensar(sbAdmin, novoId);
      // Zera novoId só quando a compensação teve sucesso — do contrário o
      // catch externo (se algo lançar daqui até o fim deste bloco) apagaria
      // de novo um usuário que já não existe, e registraria "ficou ÓRFÃO"
      // para ninguém (Parte 3.2 da re-revisão da T6).
      if (compensou) novoId = null;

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

      // 23503 (foreign_key_violation) no vínculo é, na prática, SÓ setor ou
      // cargo de outra empresa: as FKs compostas da 0031
      // (`fk_membro_setor`/`fk_membro_cargo`) recusam `(espaco_id, setor_id)`
      // que não exista junto. As outras duas FKs da linha já foram provadas
      // antes de chegar aqui — o espaço, pela autorização; o usuário, porque
      // acabou de ser criado. A checagem NÃO é duplicada do lado da function
      // de propósito (o banco é a barreira, e duas fontes de verdade
      // divergem); o que falta é só TRADUZIR o código para o admin, senão
      // isto vira um 500 genérico que não diz o que consertar.
      if (erroVinculo?.code === '23503') {
        return json({ erro: 'Esse setor ou cargo não é desta empresa.' }, 400);
      }

      return json({ erro: 'Não foi possível concluir o cadastro. Tente de novo.' }, 500);
    }

    return json({ usuario_id: novoId, senha_provisoria: senha }, 200);
  } catch (err) {
    // Exceção entre a criação do usuário e o vínculo (rede, driver, o que
    // for): compensa se `novoId` já existir (e ainda não tiver sido zerado
    // por uma compensação anterior bem-sucedida — ver "COMPENSAÇÃO" no topo
    // do arquivo). A exceção em si NUNCA é logada crua — pode carregar o
    // corpo da requisição (CPF, e-mail) na mensagem.
    if (novoId && sbAdmin) {
      const compensou = await compensar(sbAdmin, novoId);
      if (compensou) novoId = null;
    }
    // `name`/`code` são discriminantes SEM PII (Parte 3.3 da re-revisão da
    // T6): antes disto um 500 aqui era completamente mudo no log — nenhuma
    // pista do que lançou. Continua sem registrar senha, e-mail ou CPF.
    // Nomeado `erroNome`/`erroCodigo` (não `nome`/`codigo`) para não
    // sombrear o `nome` da pessoa desestruturado do corpo, lá em cima.
    const { nome: erroNome, codigo: erroCodigo } = discriminantesDeErro(err);
    console.error(
      `criar-funcionario: exceção não tratada${novoId ? ` (usuario_id=${novoId})` : ''} ` +
        `name=${erroNome} code=${erroCodigo}`,
    );
    return json({ erro: 'Não foi possível concluir o cadastro. Tente de novo.' }, 500);
  }
});
