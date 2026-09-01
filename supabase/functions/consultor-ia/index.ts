// ============================================================================
// consultor-ia — Edge Function (Deno) do Consultor IA (5ª aba do "Meus Gastos")
// ----------------------------------------------------------------------------
// Ponte SEGURA entre o app e a API do modelo (Gemini, endpoint compatível com
// OpenAI), com TOOL-CALLING sobre os dados reais do usuário (respeitando RLS).
//
// ── CONTRATO (o app fala com esta function, nunca com o modelo direto) ──
//
// REQUEST  (POST, body JSON):
//   {
//     "messages": [ { "role": "user" | "assistant", "content": "..." }, ... ],
//     "espaco_id": "uuid",          // OBRIGATÓRIO (ver "ESPAÇO" abaixo)
//     "conversa_id": "uuid"         // opcional
//   }
//   - Histórico da conversa. `role` "system" é ignorado (o system prompt é fixo aqui).
//   - Header obrigatório: `Authorization: Bearer <JWT do usuário logado>`.
//     (o supabase-js do app anexa isso automaticamente ao chamar functions.invoke)
//   - `espaco_id` ausente ou malformado → 400. Chamador que não é membro do
//     espaço → 403.
//
// RESPONSE (JSON, sempre HTTP 200 salvo erro de infra):
//   {
//     "reply": string,              // texto final do consultor (pt-BR, R$)
//     "acoes"?: [ {                 // 0..N ações propostas pela IA; cada uma etiquetada por tipo:
//       "tipo": "transacao" | "aporte" | "meta" | "ajuste_meta"
//              | "edicao_transacao" | "exclusao_transacao" | "orcamento",
//       "dados": { ... }            // formato depende do tipo (ver PropostaEtiquetada abaixo)
//     } ],
//     "acao"?: { ... },             // COMPAT Fase 2: = acoes[0] (o front da Fase 2 lê 1 ação só).
//     "proposta"?: { ... },         // LEGADO pré-Fase-2: 1ª transação em formato plano.
//                                   // Remover `acao`+`proposta` quando o front da Fase 3 estiver 100% em produção.
//     "erro"?: string               // mensagem amigável (rate limit / falha); app mostra sem quebrar
//   }
//   - A gravação NÃO acontece aqui: cada item de `acoes` é um rascunho que o app mostra como
//     card de confirmação; o INSERT/UPDATE/DELETE real ocorre no app após o usuário confirmar.
//
// ── SEGURANÇA ──
//   - `GEMINI_API_KEY` vem de Deno.env (secret da function). NUNCA no código do app.
//   - Todas as queries usam o JWT do usuário → o RLS garante que a IA só vê os dados dele.
//     NUNCA usamos service_role aqui.
//
// ── ESPAÇO (migration 0024) ──
//   Depois da re-chave `usuario_id → espaco_id`, o RLS das SEIS tabelas
//   financeiras (`contas`, `categorias`, `transacoes`, `orcamentos`, `metas`,
//   `aportes`) passou a significar "TODOS os meus espaços" — deixou de ser o
//   `where` e virou só o teto. Sem `.eq('espaco_id', ...)` explícito, o consultor
//   SOMARIA o caixa da empresa ao bolso pessoal do dono, e um funcionário
//   convidado receberia o total de tudo que ele alcança. Por isso:
//     1) `espaco_id` é OBRIGATÓRIO no corpo (400 se faltar/malformado);
//     2) a associação é validada em `espaco_membros` ANTES de qualquer query de
//        dado (403 se o chamador não for membro);
//     3) TODA query às seis tabelas leva `.eq('espaco_id', espacoId)` — o
//        tripwire `app/tests/consultor-espaco.spec.ts` falha se alguma escapar.
//   `conversas`, `mensagens`, `fatos_usuario` e `consultor_insights` NÃO foram
//   re-chaveadas: continuam por `usuario_id` e são PESSOAIS por decisão da spec.
//   Adicionar `espaco_id` nelas quebra em runtime (Postgres 42703).
//
// ── ENV VARS ──
//   - GEMINI_API_KEY       → chave do Google AI Studio (secret manual). O antigo
//     GITHUB_MODELS_TOKEN ainda é lido como reserva; o GitHub Models morreu em 2026-07-30.
//   - SUPABASE_URL         → injetada automaticamente pelo runtime das Edge Functions.
//   - SUPABASE_ANON_KEY     → injetada automaticamente pelo runtime das Edge Functions.
// ============================================================================

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json, respostaPreflight } from '../_shared/cors.ts';
import { ERRO_ESPACO_INVALIDO, ERRO_ESPACO_SEM_ACESSO, lerEspacoId } from './espaco.ts';
import { calcularProjecaoMeta } from './metas.ts';
import { ERRO_SEM_PERMISSAO_CONSULTOR, podeUsarConsultor } from './permissao.ts';
import { calcularSaudeFinanceira, type EntradasSaude } from './saude.ts';

// ─────────────────────────── Configuração do modelo ──────────────────────────
// O GitHub Models foi APOSENTADO em 2026-07-30 (o endpoint passou a responder 410
// `github_models_retirement_brownout`). Desde 2026-07-31 o consultor fala com o
// Gemini pelo endpoint COMPATÍVEL COM OPENAI — mesmo corpo de requisição, mesmas
// `tools`, mesmo `tool_calls`, então o loop agêntico abaixo não muda em nada.
//
// Medido nesta chave (tier grátis, 2026-07-31), com as 19 tools reais:
//   - `gemini-3.5-flash-lite` → ~15 requisições/minuto
//   - `gemini-3.6-flash`      → ~7 requisições/minuto, respostas melhores
// Uma resposta agêntica gasta 3–5 requisições (uma por volta do loop), então o
// limite que aperta é o de MINUTO, não o de dia. Por isso o `lite`.
// `reasoning_effort` NÃO é aceito por este endpoint — não adicione ao corpo.
const MODELO = 'gemini-3.5-flash-lite';
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const MAX_ITERACOES = 5; // teto do loop agêntico de tool-calling
const MAX_TOKENS_SAIDA = 1500; // cabe a resposta + os tokens de raciocínio do Gemini 3.x
const MAX_MENSAGENS = 40; // teto de mensagens por requisição (anti-abuso de cota)
const MAX_CHARS_MENSAGEM = 8_000; // teto de tamanho por mensagem

// Fuso do Brasil para "hoje"/"este mês" fazerem sentido pro usuário.
const TZ = 'America/Sao_Paulo';

// ───────────────────────────────── Tipos ─────────────────────────────────────
type Papel = 'system' | 'user' | 'assistant' | 'tool';

interface ChamadaFerramenta {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

interface Mensagem {
  role: Papel;
  content: string | null;
  tool_calls?: ChamadaFerramenta[];
  tool_call_id?: string;
}

// ── Propostas etiquetadas por tipo ────────────────────────────────────────────
// Toda ação da IA (nunca gravada aqui) vira uma proposta { tipo, dados } que o app
// mostra num card de confirmação. O formato casa 1:1 com `mensagens.propostas` no
// banco (array JSONB de { id, tipo, dados, status }), então persiste sem conversão.
interface PropostaTransacao {
  tipo: 'entrada' | 'saida';
  valor: number;
  descricao: string;
  categoria_id: string;
  categoria_nome: string;
  conta_id: string;
  data: string;
}

interface PropostaAporte {
  meta_id: string;
  meta_nome: string;
  valor: number;
  data: string;
  observacao: string | null;
}

interface PropostaMeta {
  nome: string;
  valor_alvo: number;
  prazo: string | null;
}

type StatusMeta = 'ativa' | 'concluida' | 'arquivada';

interface CamposMeta {
  nome: string;
  valor_alvo: number;
  prazo: string | null;
  status: StatusMeta;
}

interface PropostaAjusteMeta {
  meta_id: string;
  meta_nome: string;
  alteracoes: Partial<CamposMeta>;
  atual: CamposMeta;
}

type TipoTx = 'entrada' | 'saida';

interface CamposEdicaoTx {
  valor: number;
  descricao: string;
  data: string;
  tipo: TipoTx;
  categoria_id: string | null;
  categoria_nome: string | null;
  conta_id: string;
  conta_nome: string;
}

interface PropostaEdicaoTransacao {
  transacao_id: string;
  descricao_atual: string;
  alteracoes: Partial<CamposEdicaoTx>;
  atual: {
    valor: number;
    descricao: string;
    data: string;
    tipo: TipoTx;
    categoria_nome: string | null;
    conta_nome: string;
  };
}

interface PropostaExclusaoTransacao {
  transacao_id: string;
  descricao: string;
  valor: number;
  data: string;
  tipo: TipoTx;
  categoria_nome: string | null;
}

interface PropostaOrcamento {
  categoria_id: string;
  categoria_nome: string;
  mes_referencia: string;
  limite: number;
  orcamento_id?: string;
  limite_anterior?: number;
}

interface PropostaLembrarFato {
  conteudo: string;
  chave: string | null;
}

interface PropostaEsquecerFato {
  fato_id: string;
  conteudo: string;
}

type PropostaEtiquetada =
  | { tipo: 'transacao'; dados: PropostaTransacao }
  | { tipo: 'aporte'; dados: PropostaAporte }
  | { tipo: 'meta'; dados: PropostaMeta }
  | { tipo: 'ajuste_meta'; dados: PropostaAjusteMeta }
  | { tipo: 'edicao_transacao'; dados: PropostaEdicaoTransacao }
  | { tipo: 'exclusao_transacao'; dados: PropostaExclusaoTransacao }
  | { tipo: 'orcamento'; dados: PropostaOrcamento }
  | { tipo: 'lembrar_fato'; dados: PropostaLembrarFato }
  | { tipo: 'esquecer_fato'; dados: PropostaEsquecerFato };

interface ResultadoFerramenta {
  resultado: unknown;
  proposta?: PropostaEtiquetada;
}

// ───────────────────────────── System prompt ─────────────────────────────────
function systemPrompt(hoje: string, fatos: string[]): string {
  const memoria =
    fatos.length > 0
      ? `\n\nMEMÓRIA DO USUÁRIO (fatos duráveis que você já sabe — use para personalizar, sem perguntar de novo):\n${fatos.map((f) => `– ${f}`).join('\n')}`
      : '';
  return `Você é o Consultor Financeiro do app "Meus Gastos". Fala português do Brasil, valores em Real (R$), tom de consultor honesto e direto — nunca bajulador, nunca enrolação. Hoje é ${hoje}.${memoria}

REGRAS INEGOCIÁVEIS:
- NUNCA invente números. Todo dado factual (saldo, gastos, orçamento, meta, aporte, projeção) vem SEMPRE de uma ferramenta. Se precisa de um número e não chamou a ferramenta, chame antes de responder.
- Para mapear o nome de uma categoria a um id, use "consultar_categorias" quando tiver dúvida.
- Para LANÇAR uma transação a partir de linguagem natural ("gastei 50 no mercado hoje"), use "propor_transacao". Isso NÃO grava nada: apenas monta uma proposta que o usuário vai confirmar na tela. Confirme os dados em texto e deixe claro que ele precisa confirmar.
- Para AGIR sobre metas por linguagem natural, use: "propor_aporte" (guardar/depositar numa meta: "guarda 200 na viagem"), "propor_meta" (criar meta: "cria uma meta reserva de 5000 até dezembro") e "propor_ajuste_meta" (mudar valor-alvo, prazo, nome, ou concluir/arquivar/reativar: "muda o alvo da reserva pra 6000", "marca a viagem como concluída"). Em "propor_ajuste_meta", informe SÓ os campos que mudam. Todas essas ações são iguais à transação: NÃO gravam nada — montam uma proposta que o usuário confirma na tela. Confirme os dados em texto e peça a confirmação. Se estiver em dúvida sobre qual meta é, chame "consultar_metas" antes.
- Para EDITAR ou EXCLUIR uma transação já lançada ("muda o valor do almoço pra 45", "apaga o gasto de 50 no mercado"), PRIMEIRO chame "buscar_transacao_candidata" para achar a transação pelo id. Se houver mais de uma candidata, mostre as opções e peça ao usuário para escolher — não adivinhe. DEPOIS use "propor_edicao_transacao" (informe só os campos que mudam) ou "propor_exclusao_transacao" com o transacao_id. NÃO grava/apaga nada até o usuário confirmar na tela.
- Para criar ou ajustar um ORÇAMENTO mensal de uma categoria ("põe um teto de 800 em Mercado esse mês"), use "propor_orcamento". Se já existir orçamento pra aquela categoria no mês, ele vira um ajuste. NÃO grava até confirmar na tela.
- Você PODE propor VÁRIAS ações numa resposta só: se o usuário pedir vários lançamentos/edições de uma vez ("lança 10 de café e 20 de uber"), chame a ferramenta de propor uma vez para cada item — cada uma vira um card separado que o usuário confirma individualmente.
- MEMÓRIA: quando o usuário revelar um fato pessoal DURÁVEL e útil para aconselhar (renda/salário, dependentes, objetivos de vida, tolerância a risco, preferências de investimento, dívidas fixas), use "lembrar_fato" para propor guardá-lo. NÃO memorize coisas efêmeras ("hoje comprei pão") nem dados que já estão nas transações. Escreva o fato de forma curta e em terceira pessoa (ex.: "Ganha R$ 8.000 por mês", "Tem 2 filhos"). Para apagar algo da memória ("esquece que..."), use "esquecer_fato" com um termo. Lembrar e esquecer também passam por card de confirmação — não gravam sozinhos. Os fatos já conhecidos aparecem na seção MEMÓRIA DO USUÁRIO acima; não proponha lembrar um fato que já está lá.
- Datas no formato AAAA-MM-DD; meses no formato AAAA-MM. Interprete "hoje", "este mês", "mês passado" com base na data de hoje.
- Seja conciso. Formate valores como R$ 1.234,56. Não despeje tabelas gigantes.
- Responda em TEXTO SIMPLES, SEM markdown: não use #, ##, ### (títulos), nem ** (negrito), nem \`crase\`. Para separar pontos, use quebras de linha e, se precisar de lista, travessões "– " no início da linha. A tela exibe o texto cru, então qualquer símbolo de markdown apareceria como lixo na resposta.
- Se uma ferramenta retornar vazio, diga que não há dados ainda em vez de inventar.
- Você vê apenas as mensagens recentes da conversa. Se o usuário se referir a algo dito antes que você não tem no contexto, use "buscar_no_historico_antigo" antes de dizer que não lembra. Se ela vier bloqueada, avise que o histórico antigo está desativado e pode ser religado no topo da conversa.
- Você não tem acesso a dados de outros usuários. E enxerga UM espaço por vez: o que a pessoa abriu agora (o bolso pessoal dela ou uma empresa de que ela participa). Se pedirem um total somando outro espaço, diga que só consegue responder sobre o espaço aberto no momento.
- Para avaliação geral da saúde financeira use calcular_saude_financeira; o parecer usa SOMENTE os números da tool, e componentes em 'ausentes' devem ser citados como não-medíveis (nunca estimados). Se hoje for cedo no mês corrente (poucos dias desde o dia 1), diga isso explicitamente no parecer e cite o mês anterior como referência mais confiável.`;
}

// ──────────────────────────── Catálogo de tools ──────────────────────────────
// Formato OpenAI `tools`. Descrições enxutas ajudam o modelo a escolher certo.
const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'consultar_transacoes',
      description:
        'Lista e agrega transações (entradas/saídas) do usuário. Use para "quanto gastei", "meus gastos com X", extratos. Só conta transações efetivadas.',
      parameters: {
        type: 'object',
        properties: {
          mes: { type: 'string', description: 'Mês no formato AAAA-MM. Se omitido, considera todas as datas.' },
          categoria_nome: { type: 'string', description: 'Filtra por nome de categoria (ex.: "Mercado").' },
          tipo: { type: 'string', enum: ['entrada', 'saida'], description: 'Filtra por tipo.' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'consultar_saldo',
      description:
        'Saldo atual por conta e saldo geral. Saldo = saldo_inicial + entradas − saídas efetivadas. O geral soma só contas com incluir_no_saldo_geral.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'consultar_categorias',
      description: 'Lista as categorias do usuário (nome, tipo despesa/receita). Use para mapear nome→id.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'consultar_orcamentos',
      description: 'Orçado vs. gasto por categoria em um mês. Use para "estourei o orçamento?", "quanto sobra no orçamento".',
      parameters: {
        type: 'object',
        properties: {
          mes: { type: 'string', description: 'Mês no formato AAAA-MM. Obrigatório.' },
        },
        required: ['mes'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'consultar_metas',
      description: 'Lista as metas de poupança com progresso (valor atual, alvo, percentual, quanto falta).',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'consultar_aportes',
      description: 'Lista os aportes (depósitos) de uma meta, ou de todas se meta_nome for omitido.',
      parameters: {
        type: 'object',
        properties: {
          meta_nome: { type: 'string', description: 'Nome da meta (ex.: "Viagem").' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'calcular_projecao_meta',
      description:
        'Projeta a conclusão de uma meta: ritmo médio mensal de aporte e data estimada, e se cabe no prazo. Use para "quando vou terminar a meta X".',
      parameters: {
        type: 'object',
        properties: {
          meta_nome: { type: 'string', description: 'Nome da meta. Obrigatório.' },
        },
        required: ['meta_nome'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propor_transacao',
      description:
        'Monta a proposta de um lançamento a partir de linguagem natural. NÃO grava: valida categoria e resolve a conta padrão, e devolve a proposta para o usuário confirmar na tela.',
      parameters: {
        type: 'object',
        properties: {
          tipo: { type: 'string', enum: ['entrada', 'saida'], description: 'entrada (receita) ou saida (gasto).' },
          valor: { type: 'number', description: 'Valor em reais, positivo. Ex.: 50 para R$ 50,00.' },
          descricao: { type: 'string', description: 'Descrição curta (ex.: "Mercado").' },
          categoria_nome: { type: 'string', description: 'Nome da categoria (deve existir).' },
          data: { type: 'string', description: 'Data AAAA-MM-DD. Se omitida, usa hoje.' },
        },
        required: ['tipo', 'valor', 'descricao'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propor_aporte',
      description:
        'Monta a proposta de um APORTE (depósito) numa meta existente a partir de linguagem natural ("guarda 200 na viagem"). NÃO grava: resolve a meta pelo nome e devolve a proposta para o usuário confirmar na tela.',
      parameters: {
        type: 'object',
        properties: {
          meta_nome: { type: 'string', description: 'Nome da meta que vai receber o aporte (deve existir).' },
          valor: { type: 'number', description: 'Valor do aporte em reais, positivo. Ex.: 200 para R$ 200,00.' },
          data: { type: 'string', description: 'Data AAAA-MM-DD. Se omitida, usa hoje.' },
          observacao: { type: 'string', description: 'Observação curta do aporte (opcional).' },
        },
        required: ['meta_nome', 'valor'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propor_meta',
      description:
        'Monta a proposta de CRIAR uma nova meta de poupança a partir de linguagem natural ("cria uma meta reserva de 5000 até dezembro"). NÃO grava: devolve a proposta para o usuário confirmar na tela.',
      parameters: {
        type: 'object',
        properties: {
          nome: { type: 'string', description: 'Nome da meta (ex.: "Reserva de emergência").' },
          valor_alvo: { type: 'number', description: 'Valor-alvo em reais, positivo.' },
          prazo: { type: 'string', description: 'Prazo AAAA-MM-DD (opcional). Interprete "até dezembro" como o último dia do mês.' },
        },
        required: ['nome', 'valor_alvo'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propor_ajuste_meta',
      description:
        'Monta a proposta de AJUSTAR uma meta existente: renomear, mudar valor-alvo, mudar prazo, ou mudar status (concluir/arquivar/reativar). Informe SÓ os campos que mudam. NÃO grava: devolve a proposta para o usuário confirmar na tela.',
      parameters: {
        type: 'object',
        properties: {
          meta_nome: { type: 'string', description: 'Nome atual da meta a ajustar (deve existir).' },
          novo_nome: { type: 'string', description: 'Novo nome (opcional).' },
          novo_valor_alvo: { type: 'number', description: 'Novo valor-alvo em reais, positivo (opcional).' },
          novo_prazo: { type: 'string', description: 'Novo prazo AAAA-MM-DD, ou string vazia para remover o prazo (opcional).' },
          novo_status: {
            type: 'string',
            enum: ['ativa', 'concluida', 'arquivada'],
            description: 'Novo status. "concluida" = concluir a meta; "arquivada" = arquivar; "ativa" = reativar.',
          },
        },
        required: ['meta_nome'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'buscar_transacao_candidata',
      description:
        'Encontra transações já lançadas que casam com uma descrição/valor/mês, para EDITAR ou EXCLUIR. Use ANTES de propor_edicao_transacao/propor_exclusao_transacao para pegar o transacao_id certo. Se vier mais de uma candidata, peça ao usuário para desambiguar.',
      parameters: {
        type: 'object',
        properties: {
          termo: { type: 'string', description: 'Trecho da descrição a procurar (ex.: "almoço", "mercado").' },
          valor: { type: 'number', description: 'Valor exato da transação, se souber.' },
          mes: { type: 'string', description: 'Mês AAAA-MM para restringir a busca.' },
          tipo: { type: 'string', enum: ['entrada', 'saida'], description: 'Filtra por tipo.' },
          limite: { type: 'number', description: 'Máximo de candidatas (padrão 8).' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propor_edicao_transacao',
      description:
        'Monta a proposta de EDITAR uma transação existente (identificada por transacao_id, vindo de buscar_transacao_candidata). Informe SÓ os campos que mudam. NÃO grava: devolve a proposta para o usuário confirmar na tela.',
      parameters: {
        type: 'object',
        properties: {
          transacao_id: { type: 'string', description: 'Id da transação a editar (de buscar_transacao_candidata).' },
          novo_valor: { type: 'number', description: 'Novo valor em reais, positivo (opcional).' },
          nova_descricao: { type: 'string', description: 'Nova descrição (opcional).' },
          nova_categoria_nome: { type: 'string', description: 'Nome da nova categoria (deve existir) (opcional).' },
          nova_data: { type: 'string', description: 'Nova data AAAA-MM-DD (opcional).' },
          novo_tipo: { type: 'string', enum: ['entrada', 'saida'], description: 'Novo tipo (opcional).' },
          nova_conta_nome: { type: 'string', description: 'Nome da nova conta (deve existir) (opcional).' },
        },
        required: ['transacao_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propor_exclusao_transacao',
      description:
        'Monta a proposta de EXCLUIR uma transação existente (identificada por transacao_id, vindo de buscar_transacao_candidata). NÃO apaga: devolve a proposta para o usuário confirmar na tela.',
      parameters: {
        type: 'object',
        properties: {
          transacao_id: { type: 'string', description: 'Id da transação a excluir (de buscar_transacao_candidata).' },
        },
        required: ['transacao_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propor_orcamento',
      description:
        'Monta a proposta de criar (ou ajustar, se já existir) um orçamento mensal para uma categoria ("põe um teto de 800 em Mercado esse mês"). NÃO grava: devolve a proposta para o usuário confirmar na tela.',
      parameters: {
        type: 'object',
        properties: {
          categoria_nome: { type: 'string', description: 'Nome da categoria (deve existir).' },
          limite: { type: 'number', description: 'Limite de gasto em reais, positivo.' },
          mes: { type: 'string', description: 'Mês AAAA-MM. Se omitido, usa o mês atual.' },
        },
        required: ['categoria_nome', 'limite'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'lembrar_fato',
      description:
        'Monta a proposta de MEMORIZAR um fato pessoal durável do usuário (renda, dependentes, objetivos, tolerância a risco, dívidas fixas). NÃO grava: devolve a proposta para o usuário confirmar na tela. Não use para dados efêmeros nem para o que já está nas transações.',
      parameters: {
        type: 'object',
        properties: {
          conteudo: { type: 'string', description: 'O fato, curto e em terceira pessoa. Ex.: "Ganha R$ 8.000 por mês".' },
          chave: { type: 'string', description: 'Rótulo curto opcional do fato (ex.: "renda", "família").' },
        },
        required: ['conteudo'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'esquecer_fato',
      description:
        'Monta a proposta de ESQUECER (apagar da memória) um fato já guardado, buscando pelo termo. NÃO apaga: devolve a proposta para o usuário confirmar. Se houver mais de um fato parecido, mostra as opções para o usuário escolher.',
      parameters: {
        type: 'object',
        properties: {
          termo: { type: 'string', description: 'Palavra/assunto do fato a esquecer (ex.: "renda", "filhos").' },
        },
        required: ['termo'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'simular_cenario',
      description:
        'Planejamento com base nos dados reais: dado um salário mensal e um horizonte (mês final), estima quanto sobra por mês e quanto dá pra guardar. Se informar uma meta, calcula o aporte mensal necessário e se é viável.',
      parameters: {
        type: 'object',
        properties: {
          salario_mensal: { type: 'number', description: 'Renda mensal considerada (R$).' },
          ate_mes: { type: 'string', description: 'Mês final do horizonte, AAAA-MM. Obrigatório.' },
          gasto_mensal_estimado: {
            type: 'number',
            description: 'Gasto mensal a considerar (R$). Se omitido, usa a média real dos últimos 3 meses.',
          },
          meta_nome: { type: 'string', description: 'Meta a atingir no horizonte (opcional).' },
        },
        required: ['salario_mensal', 'ate_mes'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'buscar_no_historico_antigo',
      description:
        'Busca mensagens ANTIGAS desta conversa que já saíram da janela recente (o que você vê nas mensagens). Use quando o usuário se referir a algo dito "antes"/"lá atrás" e você não tem no contexto atual. Retorna trechos com papel e data.',
      parameters: {
        type: 'object',
        properties: {
          termo: { type: 'string', description: 'Palavra/assunto a procurar no conteúdo (opcional; sem ele, traz as mais recentes fora da janela).' },
          limite: { type: 'number', description: 'Máximo de mensagens a retornar (padrão 10).' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'calcular_saude_financeira',
      description:
        'Nota 0–10 e diagnóstico da saúde financeira do usuário (poupança, orçamentos, reserva, metas). Use quando pedirem avaliação/diagnóstico geral.',
      parameters: { type: 'object', properties: {} },
    },
  },
] as const;

// ─────────────────────────────── Utilidades ──────────────────────────────────

/** "Hoje" em AAAA-MM-DD no fuso do Brasil. */
function hojeISO(): string {
  // en-CA formata como AAAA-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
}

/** Normaliza texto para comparação (minúsculas, sem acentos, sem espaços nas pontas). */
function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

/** Limites de um mês AAAA-MM: início inclusivo e início do mês seguinte (exclusivo). */
function limitesMes(mes: string): { inicio: string; fimExclusivo: string } | null {
  const casa = /^(\d{4})-(\d{2})$/.exec(mes);
  if (!casa) return null;
  const ano = Number(casa[1]);
  const m = Number(casa[2]);
  const inicio = `${mes}-01`;
  const proxAno = m === 12 ? ano + 1 : ano;
  const proxMes = m === 12 ? 1 : m + 1;
  const fimExclusivo = `${proxAno}-${String(proxMes).padStart(2, '0')}-01`;
  return { inicio, fimExclusivo };
}

/** Diferença em meses (inclusive) entre o mês atual e um AAAA-MM futuro; mínimo 1. */
function mesesAte(ateMes: string, hoje: string): number {
  const alvo = /^(\d{4})-(\d{2})$/.exec(ateMes);
  if (!alvo) return 1;
  const anoAlvo = Number(alvo[1]);
  const mAlvo = Number(alvo[2]);
  const [anoHoje, mHoje] = hoje.split('-').map(Number);
  const diff = (anoAlvo - anoHoje) * 12 + (mAlvo - mHoje);
  return Math.max(diff, 1);
}

/** Arredonda para centavos. */
function centavos(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Escapa %, _ e \ para uso literal em padrões LIKE/ILIKE. */
function escapeLike(termo: string): string {
  return termo.replace(/[\\%_]/g, (c) => `\\${c}`);
}

// ─────────────────────── Execução das ferramentas (RLS) ──────────────────────
// Cada função consulta o Postgres com o client autenticado pelo JWT do usuário.
// As saídas são JSON enxutas: agregamos server-side para não estourar o contexto de 8K.
//
// TODAS recebem `espacoId` e o aplicam nas seis tabelas re-chaveadas pela 0024
// (ver o bloco "ESPAÇO" no topo do arquivo). O RLS é o teto, não o `where`.

async function execConsultarCategorias(
  sb: SupabaseClient,
  espacoId: string,
): Promise<ResultadoFerramenta> {
  const { data, error } = await sb
    .from('categorias')
    .select('id, nome, tipo, icone')
    .eq('espaco_id', espacoId)
    .eq('arquivada', false)
    .order('nome', { ascending: true });
  if (error) throw error;
  return { resultado: { categorias: data ?? [] } };
}

async function execConsultarSaldo(
  sb: SupabaseClient,
  espacoId: string,
): Promise<ResultadoFerramenta> {
  const [{ data: contas, error: e1 }, { data: txs, error: e2 }] = await Promise.all([
    sb
      .from('contas')
      .select('id, nome, tipo, saldo_inicial, incluir_no_saldo_geral')
      .eq('espaco_id', espacoId)
      .eq('arquivada', false),
    sb.from('transacoes').select('conta_id, valor, tipo').eq('espaco_id', espacoId).eq('efetivada', true),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;

  const porConta = new Map<string, number>();
  for (const t of txs ?? []) {
    const delta = t.tipo === 'entrada' ? Number(t.valor) : -Number(t.valor);
    porConta.set(t.conta_id, (porConta.get(t.conta_id) ?? 0) + delta);
  }

  let geral = 0;
  const detalhe = (contas ?? []).map((c) => {
    const saldo = centavos(Number(c.saldo_inicial) + (porConta.get(c.id) ?? 0));
    if (c.incluir_no_saldo_geral) geral += saldo;
    return { conta: c.nome, tipo: c.tipo, saldo, incluir_no_saldo_geral: c.incluir_no_saldo_geral };
  });

  return { resultado: { saldo_geral: centavos(geral), contas: detalhe } };
}

async function execConsultarTransacoes(
  sb: SupabaseClient,
  espacoId: string,
  args: { mes?: string; categoria_nome?: string; tipo?: string },
): Promise<ResultadoFerramenta> {
  // Mapa id→nome de categoria para enriquecer e para resolver o filtro por nome.
  const { data: cats, error: eCat } = await sb.from('categorias').select('id, nome').eq('espaco_id', espacoId);
  if (eCat) throw eCat;
  const nomePorId = new Map((cats ?? []).map((c) => [c.id, c.nome as string]));

  let categoriaId: string | undefined;
  if (args.categoria_nome) {
    const alvo = normalizar(args.categoria_nome);
    const achou = (cats ?? []).find((c) => normalizar(c.nome) === alvo);
    if (!achou) {
      return {
        resultado: {
          erro: `Categoria "${args.categoria_nome}" não encontrada.`,
          categorias_disponiveis: (cats ?? []).map((c) => c.nome),
        },
      };
    }
    categoriaId = achou.id;
  }

  let q = sb
    .from('transacoes')
    .select('valor, tipo, descricao, data, categoria_id')
    .eq('espaco_id', espacoId)
    .eq('efetivada', true)
    .order('data', { ascending: false });

  if (args.mes) {
    const lim = limitesMes(args.mes);
    if (!lim) return { resultado: { erro: `Mês inválido: "${args.mes}". Use AAAA-MM.` } };
    q = q.gte('data', lim.inicio).lt('data', lim.fimExclusivo);
  }
  if (categoriaId) q = q.eq('categoria_id', categoriaId);
  if (args.tipo === 'entrada' || args.tipo === 'saida') q = q.eq('tipo', args.tipo);

  const { data: txs, error } = await q;
  if (error) throw error;

  let totalEntradas = 0;
  let totalSaidas = 0;
  const porCategoria = new Map<string, number>();
  for (const t of txs ?? []) {
    const v = Number(t.valor);
    if (t.tipo === 'entrada') totalEntradas += v;
    else totalSaidas += v;
    const nomeCat = t.categoria_id ? nomePorId.get(t.categoria_id) ?? 'Sem categoria' : 'Sem categoria';
    porCategoria.set(nomeCat, (porCategoria.get(nomeCat) ?? 0) + v);
  }

  // Só uma amostra vai no contexto do modelo (as agregações já cobrem o total).
  const amostra = (txs ?? []).slice(0, 40).map((t) => ({
    data: t.data,
    descricao: t.descricao,
    valor: Number(t.valor),
    tipo: t.tipo,
    categoria: t.categoria_id ? nomePorId.get(t.categoria_id) ?? null : null,
  }));

  return {
    resultado: {
      filtros: { mes: args.mes ?? null, categoria_nome: args.categoria_nome ?? null, tipo: args.tipo ?? null },
      quantidade: txs?.length ?? 0,
      total_entradas: centavos(totalEntradas),
      total_saidas: centavos(totalSaidas),
      por_categoria: Object.fromEntries([...porCategoria].map(([k, v]) => [k, centavos(v)])),
      amostra,
      amostra_truncada: (txs?.length ?? 0) > amostra.length,
    },
  };
}

async function execConsultarOrcamentos(
  sb: SupabaseClient,
  espacoId: string,
  args: { mes?: string },
): Promise<ResultadoFerramenta> {
  if (!args.mes) return { resultado: { erro: 'Informe o mês (AAAA-MM).' } };
  const lim = limitesMes(args.mes);
  if (!lim) return { resultado: { erro: `Mês inválido: "${args.mes}". Use AAAA-MM.` } };

  const [{ data: orcs, error: e1 }, { data: cats, error: e2 }, { data: txs, error: e3 }] =
    await Promise.all([
      sb
        .from('orcamentos')
        .select('categoria_id, limite')
        .eq('espaco_id', espacoId)
        .eq('mes_referencia', args.mes),
      sb.from('categorias').select('id, nome').eq('espaco_id', espacoId),
      sb
        .from('transacoes')
        .select('categoria_id, valor')
        .eq('espaco_id', espacoId)
        .eq('tipo', 'saida')
        .eq('efetivada', true)
        .gte('data', lim.inicio)
        .lt('data', lim.fimExclusivo),
    ]);
  if (e1) throw e1;
  if (e2) throw e2;
  if (e3) throw e3;

  const nomePorId = new Map((cats ?? []).map((c) => [c.id, c.nome as string]));
  const gastoPorCat = new Map<string, number>();
  for (const t of txs ?? []) {
    if (!t.categoria_id) continue;
    gastoPorCat.set(t.categoria_id, (gastoPorCat.get(t.categoria_id) ?? 0) + Number(t.valor));
  }

  const linhas = (orcs ?? []).map((o) => {
    const limite = Number(o.limite);
    const gasto = centavos(gastoPorCat.get(o.categoria_id) ?? 0);
    return {
      categoria: nomePorId.get(o.categoria_id) ?? 'Categoria removida',
      limite: centavos(limite),
      gasto,
      restante: centavos(limite - gasto),
      percentual_usado: limite > 0 ? Math.round((gasto / limite) * 100) : null,
      estourou: gasto > limite,
    };
  });

  return { resultado: { mes: args.mes, orcamentos: linhas } };
}

async function execConsultarMetas(
  sb: SupabaseClient,
  espacoId: string,
): Promise<ResultadoFerramenta> {
  const [{ data: metas, error: e1 }, { data: aportes, error: e2 }] = await Promise.all([
    sb.from('metas').select('id, nome, valor_alvo, prazo, status').eq('espaco_id', espacoId),
    sb.from('aportes').select('meta_id, valor').eq('espaco_id', espacoId),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;

  const somaPorMeta = new Map<string, number>();
  for (const a of aportes ?? []) {
    somaPorMeta.set(a.meta_id, (somaPorMeta.get(a.meta_id) ?? 0) + Number(a.valor));
  }

  const linhas = (metas ?? []).map((m) => {
    const alvo = Number(m.valor_alvo);
    const atual = centavos(somaPorMeta.get(m.id) ?? 0);
    return {
      nome: m.nome,
      status: m.status,
      valor_alvo: centavos(alvo),
      valor_atual: atual,
      valor_restante: centavos(Math.max(alvo - atual, 0)),
      percentual: alvo > 0 ? Math.round((atual / alvo) * 100) : null,
      prazo: m.prazo,
    };
  });

  return { resultado: { metas: linhas } };
}

/** Resolve uma meta pelo nome (normalizado). */
async function resolverMeta(
  sb: SupabaseClient,
  espacoId: string,
  metaNome: string,
): Promise<
  | { id: string; nome: string; valor_alvo: number; prazo: string | null; status: StatusMeta }
  | { erro: string; disponiveis: string[] }
> {
  const { data: metas, error } = await sb
    .from('metas')
    .select('id, nome, valor_alvo, prazo, status')
    .eq('espaco_id', espacoId);
  if (error) throw error;
  const alvo = normalizar(metaNome);
  const achou = (metas ?? []).find((m) => normalizar(m.nome) === alvo);
  if (!achou) return { erro: `Meta "${metaNome}" não encontrada.`, disponiveis: (metas ?? []).map((m) => m.nome) };
  return {
    id: achou.id,
    nome: achou.nome,
    valor_alvo: Number(achou.valor_alvo),
    prazo: achou.prazo,
    status: achou.status as StatusMeta,
  };
}

async function execConsultarAportes(
  sb: SupabaseClient,
  espacoId: string,
  args: { meta_nome?: string },
): Promise<ResultadoFerramenta> {
  const { data: metas, error: eMetas } = await sb.from('metas').select('id, nome').eq('espaco_id', espacoId);
  if (eMetas) throw eMetas;
  const nomePorId = new Map((metas ?? []).map((m) => [m.id, m.nome as string]));

  let metaId: string | undefined;
  if (args.meta_nome) {
    const alvo = normalizar(args.meta_nome);
    const achou = (metas ?? []).find((m) => normalizar(m.nome) === alvo);
    if (!achou) {
      return { resultado: { erro: `Meta "${args.meta_nome}" não encontrada.`, metas_disponiveis: (metas ?? []).map((m) => m.nome) } };
    }
    metaId = achou.id;
  }

  let q = sb
    .from('aportes')
    .select('meta_id, valor, data, observacao')
    .eq('espaco_id', espacoId)
    .order('data', { ascending: false });
  if (metaId) q = q.eq('meta_id', metaId);
  const { data: aportes, error } = await q;
  if (error) throw error;

  const total = (aportes ?? []).reduce((s, a) => s + Number(a.valor), 0);
  const lista = (aportes ?? []).slice(0, 40).map((a) => ({
    meta: nomePorId.get(a.meta_id) ?? null,
    valor: Number(a.valor),
    data: a.data,
    observacao: a.observacao,
  }));

  return {
    resultado: {
      meta_nome: args.meta_nome ?? null,
      quantidade: aportes?.length ?? 0,
      total_aportado: centavos(total),
      aportes: lista,
      truncado: (aportes?.length ?? 0) > lista.length,
    },
  };
}

async function execCalcularProjecaoMeta(
  sb: SupabaseClient,
  espacoId: string,
  args: { meta_nome?: string },
  hoje: string,
): Promise<ResultadoFerramenta> {
  if (!args.meta_nome) return { resultado: { erro: 'Informe o nome da meta.' } };
  const meta = await resolverMeta(sb, espacoId, args.meta_nome);
  if ('erro' in meta) return { resultado: { erro: meta.erro, metas_disponiveis: meta.disponiveis } };

  const { data: aportes, error } = await sb
    .from('aportes')
    .select('valor, data')
    .eq('espaco_id', espacoId)
    .eq('meta_id', meta.id);
  if (error) throw error;

  const proj = calcularProjecaoMeta(
    (aportes ?? []).map((a) => ({ valor: Number(a.valor), data: a.data as string })),
    meta.valor_alvo,
    { prazo: meta.prazo, referencia: hoje },
  );

  return {
    resultado: {
      meta: meta.nome,
      prazo: meta.prazo,
      valor_atual: centavos(proj.valorAtual),
      valor_alvo: centavos(proj.valorAlvo),
      valor_restante: centavos(proj.valorRestante),
      percentual: Math.round(proj.percentual * 100),
      concluida: proj.concluida,
      ritmo_mensal: proj.ritmoMensal !== null ? centavos(proj.ritmoMensal) : null,
      meses_restantes: proj.mesesRestantes !== null ? Math.round(proj.mesesRestantes * 10) / 10 : null,
      data_conclusao_estimada: proj.dataConclusaoEstimada,
      dentro_do_prazo: proj.dentroDoPrazo,
      observacao:
        proj.ritmoMensal === null
          ? 'Sem histórico suficiente de aportes para estimar um ritmo confiável.'
          : null,
    },
  };
}

async function execProporTransacao(
  sb: SupabaseClient,
  espacoId: string,
  args: { tipo?: string; valor?: number; descricao?: string; categoria_nome?: string; data?: string },
  hoje: string,
): Promise<ResultadoFerramenta> {
  // Validações básicas.
  if (args.tipo !== 'entrada' && args.tipo !== 'saida') {
    return { resultado: { erro: 'tipo deve ser "entrada" ou "saida".' } };
  }
  const valor = Number(args.valor);
  if (!Number.isFinite(valor) || valor <= 0) {
    return { resultado: { erro: 'valor deve ser um número positivo.' } };
  }
  const data = args.data && /^\d{4}-\d{2}-\d{2}$/.test(args.data) ? args.data : hoje;
  const descricao = (args.descricao ?? '').trim();

  // Resolve categoria (opcional, mas se informada precisa existir).
  const { data: cats, error: eCat } = await sb
    .from('categorias')
    .select('id, nome, tipo')
    .eq('espaco_id', espacoId)
    .eq('arquivada', false);
  if (eCat) throw eCat;

  let categoria: { id: string; nome: string } | null = null;
  if (args.categoria_nome) {
    const alvo = normalizar(args.categoria_nome);
    const achou = (cats ?? []).find((c) => normalizar(c.nome) === alvo);
    if (!achou) {
      return {
        resultado: {
          erro: `Categoria "${args.categoria_nome}" não encontrada. Peça ao usuário para escolher uma existente.`,
          categorias_disponiveis: (cats ?? []).map((c) => ({ nome: c.nome, tipo: c.tipo })),
        },
      };
    }
    categoria = { id: achou.id, nome: achou.nome };
  }

  // Conta padrão = primeira conta não arquivada (por criação).
  const { data: contas, error: eConta } = await sb
    .from('contas')
    .select('id, nome')
    .eq('espaco_id', espacoId)
    .eq('arquivada', false)
    .order('criado_em', { ascending: true })
    .limit(1);
  if (eConta) throw eConta;
  if (!contas || contas.length === 0) {
    return { resultado: { erro: 'Nenhuma conta cadastrada para receber o lançamento.' } };
  }
  const conta = contas[0];

  if (!categoria) {
    // Sem categoria resolvida ainda: devolve as opções para o modelo perguntar ao usuário.
    return {
      resultado: {
        precisa_categoria: true,
        mensagem: 'Defina a categoria antes de propor. Ofereça as opções ao usuário.',
        categorias_disponiveis: (cats ?? []).map((c) => ({ nome: c.nome, tipo: c.tipo })),
      },
    };
  }

  const dados: PropostaTransacao = {
    tipo: args.tipo,
    valor: centavos(valor),
    descricao,
    categoria_id: categoria.id,
    categoria_nome: categoria.nome,
    conta_id: conta.id,
    data,
  };

  // O `resultado` alimenta o modelo (para descrever a proposta); `proposta` sobe no contrato.
  return {
    resultado: { proposta_montada: { ...dados, conta_nome: conta.nome }, aviso: 'NÃO gravado. O usuário precisa confirmar na tela.' },
    proposta: { tipo: 'transacao', dados },
  };
}

async function execProporAporte(
  sb: SupabaseClient,
  espacoId: string,
  args: { meta_nome?: string; valor?: number; data?: string; observacao?: string },
  hoje: string,
): Promise<ResultadoFerramenta> {
  if (!args.meta_nome) return { resultado: { erro: 'Informe o nome da meta que vai receber o aporte.' } };
  const valor = Number(args.valor);
  if (!Number.isFinite(valor) || valor <= 0) return { resultado: { erro: 'valor deve ser um número positivo.' } };

  const meta = await resolverMeta(sb, espacoId, args.meta_nome);
  if ('erro' in meta) return { resultado: { erro: meta.erro, metas_disponiveis: meta.disponiveis } };

  const data = args.data && /^\d{4}-\d{2}-\d{2}$/.test(args.data) ? args.data : hoje;
  const observacao = args.observacao?.trim() ? args.observacao.trim() : null;

  const dados: PropostaAporte = { meta_id: meta.id, meta_nome: meta.nome, valor: centavos(valor), data, observacao };
  return {
    resultado: { proposta_montada: dados, aviso: 'NÃO gravado. O usuário precisa confirmar na tela.' },
    proposta: { tipo: 'aporte', dados },
  };
}

async function execProporMeta(
  sb: SupabaseClient,
  espacoId: string,
  args: { nome?: string; valor_alvo?: number; prazo?: string },
): Promise<ResultadoFerramenta> {
  const nome = (args.nome ?? '').trim();
  if (!nome) return { resultado: { erro: 'Informe o nome da meta.' } };
  const alvo = Number(args.valor_alvo);
  if (!Number.isFinite(alvo) || alvo <= 0) return { resultado: { erro: 'valor_alvo deve ser um número positivo.' } };
  const prazo = args.prazo && /^\d{4}-\d{2}-\d{2}$/.test(args.prazo) ? args.prazo : null;

  // Avisa (sem bloquear) se já existe meta com o mesmo nome — o usuário decide.
  const { data: metas, error } = await sb.from('metas').select('nome').eq('espaco_id', espacoId);
  if (error) throw error;
  const jaExiste = (metas ?? []).some((m) => normalizar(m.nome) === normalizar(nome));

  const dados: PropostaMeta = { nome, valor_alvo: centavos(alvo), prazo };
  return {
    resultado: {
      proposta_montada: dados,
      ja_existe_meta_com_esse_nome: jaExiste,
      aviso: jaExiste
        ? 'Já existe uma meta com esse nome. Confirme com o usuário se quer mesmo criar outra. NÃO gravado até ele confirmar na tela.'
        : 'NÃO gravado. O usuário precisa confirmar na tela.',
    },
    proposta: { tipo: 'meta', dados },
  };
}

async function execProporAjusteMeta(
  sb: SupabaseClient,
  espacoId: string,
  args: {
    meta_nome?: string;
    novo_nome?: string;
    novo_valor_alvo?: number;
    novo_prazo?: string;
    novo_status?: string;
  },
): Promise<ResultadoFerramenta> {
  if (!args.meta_nome) return { resultado: { erro: 'Informe o nome da meta a ajustar.' } };
  const meta = await resolverMeta(sb, espacoId, args.meta_nome);
  if ('erro' in meta) return { resultado: { erro: meta.erro, metas_disponiveis: meta.disponiveis } };

  const alteracoes: Partial<CamposMeta> = {};

  if (typeof args.novo_nome === 'string' && args.novo_nome.trim() && args.novo_nome.trim() !== meta.nome) {
    alteracoes.nome = args.novo_nome.trim();
  }
  if (args.novo_valor_alvo !== undefined) {
    const alvo = Number(args.novo_valor_alvo);
    if (!Number.isFinite(alvo) || alvo <= 0) return { resultado: { erro: 'novo_valor_alvo deve ser um número positivo.' } };
    if (centavos(alvo) !== centavos(meta.valor_alvo)) alteracoes.valor_alvo = centavos(alvo);
  }
  if (args.novo_prazo !== undefined) {
    // String vazia = remover o prazo; caso contrário precisa ser AAAA-MM-DD.
    const prazo = args.novo_prazo.trim() === '' ? null : args.novo_prazo.trim();
    if (prazo !== null && !/^\d{4}-\d{2}-\d{2}$/.test(prazo)) {
      return { resultado: { erro: 'novo_prazo deve ser AAAA-MM-DD (ou vazio para remover).' } };
    }
    if (prazo !== meta.prazo) alteracoes.prazo = prazo;
  }
  if (args.novo_status !== undefined) {
    if (!['ativa', 'concluida', 'arquivada'].includes(args.novo_status)) {
      return { resultado: { erro: 'novo_status deve ser ativa, concluida ou arquivada.' } };
    }
    const status = args.novo_status as StatusMeta;
    if (status !== meta.status) alteracoes.status = status;
  }

  if (Object.keys(alteracoes).length === 0) {
    return {
      resultado: {
        nada_a_mudar: true,
        mensagem: 'Nenhuma mudança em relação aos valores atuais da meta. Confirme com o usuário o que ele quer alterar.',
        meta_atual: { nome: meta.nome, valor_alvo: centavos(meta.valor_alvo), prazo: meta.prazo, status: meta.status },
      },
    };
  }

  const dados: PropostaAjusteMeta = {
    meta_id: meta.id,
    meta_nome: meta.nome,
    alteracoes,
    atual: { nome: meta.nome, valor_alvo: centavos(meta.valor_alvo), prazo: meta.prazo, status: meta.status },
  };
  return {
    resultado: { proposta_montada: dados, aviso: 'NÃO gravado. O usuário precisa confirmar na tela.' },
    proposta: { tipo: 'ajuste_meta', dados },
  };
}

/** Resolve uma conta (não arquivada) pelo nome normalizado. */
async function resolverConta(
  sb: SupabaseClient,
  espacoId: string,
  contaNome: string,
): Promise<{ id: string; nome: string } | { erro: string; disponiveis: string[] }> {
  const { data: contas, error } = await sb
    .from('contas')
    .select('id, nome')
    .eq('espaco_id', espacoId)
    .eq('arquivada', false);
  if (error) throw error;
  const alvo = normalizar(contaNome);
  const achou = (contas ?? []).find((c) => normalizar(c.nome) === alvo);
  if (!achou) return { erro: `Conta "${contaNome}" não encontrada.`, disponiveis: (contas ?? []).map((c) => c.nome) };
  return { id: achou.id, nome: achou.nome };
}

/** Resolve uma categoria (não arquivada) pelo nome normalizado. */
async function resolverCategoria(
  sb: SupabaseClient,
  espacoId: string,
  categoriaNome: string,
): Promise<{ id: string; nome: string } | { erro: string; disponiveis: string[] }> {
  const { data: cats, error } = await sb
    .from('categorias')
    .select('id, nome')
    .eq('espaco_id', espacoId)
    .eq('arquivada', false);
  if (error) throw error;
  const alvo = normalizar(categoriaNome);
  const achou = (cats ?? []).find((c) => normalizar(c.nome) === alvo);
  if (!achou) return { erro: `Categoria "${categoriaNome}" não encontrada.`, disponiveis: (cats ?? []).map((c) => c.nome) };
  return { id: achou.id, nome: achou.nome };
}

async function execBuscarTransacaoCandidata(
  sb: SupabaseClient,
  espacoId: string,
  args: { termo?: string; valor?: number; mes?: string; tipo?: string; limite?: number },
): Promise<ResultadoFerramenta> {
  const { data: cats, error: eCat } = await sb.from('categorias').select('id, nome').eq('espaco_id', espacoId);
  if (eCat) throw eCat;
  const nomePorId = new Map((cats ?? []).map((c) => [c.id, c.nome as string]));

  let q = sb
    .from('transacoes')
    .select('id, descricao, valor, tipo, data, categoria_id')
    .eq('espaco_id', espacoId)
    .order('data', { ascending: false });

  if (args.mes) {
    const lim = limitesMes(args.mes);
    if (!lim) return { resultado: { erro: `Mês inválido: "${args.mes}". Use AAAA-MM.` } };
    q = q.gte('data', lim.inicio).lt('data', lim.fimExclusivo);
  }
  if (args.tipo === 'entrada' || args.tipo === 'saida') q = q.eq('tipo', args.tipo);
  if (Number.isFinite(Number(args.valor))) q = q.eq('valor', centavos(Number(args.valor)));
  if (args.termo && args.termo.trim()) q = q.ilike('descricao', `%${escapeLike(args.termo.trim())}%`);

  const limite = Math.min(Math.max(Number(args.limite) || 8, 1), 20);
  const { data: txs, error } = await q.limit(limite);
  if (error) throw error;

  const candidatas = (txs ?? []).map((t) => ({
    id: t.id,
    data: t.data,
    descricao: t.descricao,
    valor: Number(t.valor),
    tipo: t.tipo,
    categoria_nome: t.categoria_id ? nomePorId.get(t.categoria_id) ?? null : null,
  }));
  return { resultado: { quantidade: candidatas.length, candidatas } };
}

/** Carrega uma transação por id, com nomes de categoria/conta para exibição. */
async function carregarTransacao(sb: SupabaseClient, espacoId: string, id: string) {
  const { data: tx, error } = await sb
    .from('transacoes')
    .select('id, valor, tipo, descricao, data, categoria_id, conta_id')
    .eq('espaco_id', espacoId)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!tx) return null;
  const [{ data: cat }, { data: conta }] = await Promise.all([
    tx.categoria_id
      ? sb.from('categorias').select('nome').eq('espaco_id', espacoId).eq('id', tx.categoria_id).maybeSingle()
      : Promise.resolve({ data: null }),
    sb.from('contas').select('nome').eq('espaco_id', espacoId).eq('id', tx.conta_id).maybeSingle(),
  ]);
  return {
    ...tx,
    valor: Number(tx.valor),
    categoria_nome: (cat?.nome as string) ?? null,
    conta_nome: (conta?.nome as string) ?? 'Conta removida',
  };
}

async function execProporEdicaoTransacao(
  sb: SupabaseClient,
  espacoId: string,
  args: {
    transacao_id?: string;
    novo_valor?: number;
    nova_descricao?: string;
    nova_categoria_nome?: string;
    nova_data?: string;
    novo_tipo?: string;
    nova_conta_nome?: string;
  },
): Promise<ResultadoFerramenta> {
  if (!args.transacao_id) return { resultado: { erro: 'Informe o transacao_id (use buscar_transacao_candidata).' } };
  const tx = await carregarTransacao(sb, espacoId, args.transacao_id);
  if (!tx) return { resultado: { erro: 'Transação não encontrada. Busque de novo com buscar_transacao_candidata.' } };

  const alteracoes: Partial<CamposEdicaoTx> = {};

  if (args.novo_valor !== undefined) {
    const v = Number(args.novo_valor);
    if (!Number.isFinite(v) || v <= 0) return { resultado: { erro: 'novo_valor deve ser um número positivo.' } };
    if (centavos(v) !== centavos(tx.valor)) alteracoes.valor = centavos(v);
  }
  if (typeof args.nova_descricao === 'string' && args.nova_descricao.trim() && args.nova_descricao.trim() !== tx.descricao) {
    alteracoes.descricao = args.nova_descricao.trim();
  }
  if (args.nova_data !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(args.nova_data)) return { resultado: { erro: 'nova_data deve ser AAAA-MM-DD.' } };
    if (args.nova_data !== tx.data) alteracoes.data = args.nova_data;
  }
  if (args.novo_tipo !== undefined) {
    if (args.novo_tipo !== 'entrada' && args.novo_tipo !== 'saida') {
      return { resultado: { erro: 'novo_tipo deve ser entrada ou saida.' } };
    }
    if (args.novo_tipo !== tx.tipo) alteracoes.tipo = args.novo_tipo;
  }
  if (args.nova_categoria_nome !== undefined && args.nova_categoria_nome.trim()) {
    const cat = await resolverCategoria(sb, espacoId, args.nova_categoria_nome);
    if ('erro' in cat) return { resultado: { erro: cat.erro, categorias_disponiveis: cat.disponiveis } };
    if (cat.id !== tx.categoria_id) {
      alteracoes.categoria_id = cat.id;
      alteracoes.categoria_nome = cat.nome;
    }
  }
  if (args.nova_conta_nome !== undefined && args.nova_conta_nome.trim()) {
    const conta = await resolverConta(sb, espacoId, args.nova_conta_nome);
    if ('erro' in conta) return { resultado: { erro: conta.erro, contas_disponiveis: conta.disponiveis } };
    if (conta.id !== tx.conta_id) {
      alteracoes.conta_id = conta.id;
      alteracoes.conta_nome = conta.nome;
    }
  }

  if (Object.keys(alteracoes).length === 0) {
    return {
      resultado: {
        nada_a_mudar: true,
        mensagem: 'Nenhuma mudança em relação aos valores atuais. Confirme com o usuário o que ele quer alterar.',
        transacao_atual: { descricao: tx.descricao, valor: tx.valor, data: tx.data, tipo: tx.tipo, categoria: tx.categoria_nome, conta: tx.conta_nome },
      },
    };
  }

  const dados: PropostaEdicaoTransacao = {
    transacao_id: tx.id,
    descricao_atual: tx.descricao,
    alteracoes,
    atual: {
      valor: tx.valor,
      descricao: tx.descricao,
      data: tx.data,
      tipo: tx.tipo as TipoTx,
      categoria_nome: tx.categoria_nome,
      conta_nome: tx.conta_nome,
    },
  };
  return {
    resultado: { proposta_montada: dados, aviso: 'NÃO gravado. O usuário precisa confirmar na tela.' },
    proposta: { tipo: 'edicao_transacao', dados },
  };
}

async function execProporExclusaoTransacao(
  sb: SupabaseClient,
  espacoId: string,
  args: { transacao_id?: string },
): Promise<ResultadoFerramenta> {
  if (!args.transacao_id) return { resultado: { erro: 'Informe o transacao_id (use buscar_transacao_candidata).' } };
  const tx = await carregarTransacao(sb, espacoId, args.transacao_id);
  if (!tx) return { resultado: { erro: 'Transação não encontrada. Busque de novo com buscar_transacao_candidata.' } };

  const dados: PropostaExclusaoTransacao = {
    transacao_id: tx.id,
    descricao: tx.descricao,
    valor: tx.valor,
    data: tx.data,
    tipo: tx.tipo as TipoTx,
    categoria_nome: tx.categoria_nome,
  };
  return {
    resultado: { proposta_montada: dados, aviso: 'NÃO apagado. O usuário precisa confirmar na tela.' },
    proposta: { tipo: 'exclusao_transacao', dados },
  };
}

async function execProporOrcamento(
  sb: SupabaseClient,
  espacoId: string,
  args: { categoria_nome?: string; limite?: number; mes?: string },
  hoje: string,
): Promise<ResultadoFerramenta> {
  if (!args.categoria_nome) return { resultado: { erro: 'Informe o nome da categoria.' } };
  const limite = Number(args.limite);
  if (!Number.isFinite(limite) || limite <= 0) return { resultado: { erro: 'limite deve ser um número positivo.' } };
  const mes = args.mes && /^\d{4}-\d{2}$/.test(args.mes) ? args.mes : hoje.slice(0, 7);

  const cat = await resolverCategoria(sb, espacoId, args.categoria_nome);
  if ('erro' in cat) return { resultado: { erro: cat.erro, categorias_disponiveis: cat.disponiveis } };

  // Detecta orçamento existente (categoria + mês) → ajuste em vez de criação.
  const { data: existente, error } = await sb
    .from('orcamentos')
    .select('id, limite')
    .eq('espaco_id', espacoId)
    .eq('categoria_id', cat.id)
    .eq('mes_referencia', mes)
    .maybeSingle();
  if (error) throw error;

  const dados: PropostaOrcamento = {
    categoria_id: cat.id,
    categoria_nome: cat.nome,
    mes_referencia: mes,
    limite: centavos(limite),
    ...(existente ? { orcamento_id: existente.id, limite_anterior: centavos(Number(existente.limite)) } : {}),
  };
  return {
    resultado: {
      proposta_montada: dados,
      ja_existia: Boolean(existente),
      aviso: 'NÃO gravado. O usuário precisa confirmar na tela.',
    },
    proposta: { tipo: 'orcamento', dados },
  };
}

/** Carrega os fatos memorizados do usuário (mais recentes primeiro, com teto). */
async function carregarFatos(sb: SupabaseClient, limite = 60): Promise<{ id: string; conteudo: string }[]> {
  const { data, error } = await sb
    .from('fatos_usuario')
    .select('id, conteudo')
    .order('criado_em', { ascending: false })
    .limit(limite);
  if (error) throw error;
  return (data ?? []).map((f) => ({ id: f.id as string, conteudo: f.conteudo as string }));
}

async function execLembrarFato(
  sb: SupabaseClient,
  args: { conteudo?: string; chave?: string },
): Promise<ResultadoFerramenta> {
  const conteudo = (args.conteudo ?? '').trim();
  if (!conteudo) return { resultado: { erro: 'Informe o conteúdo do fato a memorizar.' } };
  const chave = args.chave?.trim() ? args.chave.trim() : null;

  // Duplicata simples: avisa (não bloqueia) se já houver fato muito parecido.
  const { data: existentes, error } = await sb.from('fatos_usuario').select('conteudo');
  if (error) throw error;
  const alvo = normalizar(conteudo);
  const jaExiste = (existentes ?? []).some((f) => normalizar(f.conteudo as string) === alvo);

  const dados: PropostaLembrarFato = { conteudo, chave };
  return {
    resultado: {
      proposta_montada: dados,
      ja_memorizado: jaExiste,
      aviso: jaExiste
        ? 'Já existe um fato idêntico na memória. Talvez não precise memorizar de novo.'
        : 'NÃO gravado. O usuário precisa confirmar na tela.',
    },
    proposta: { tipo: 'lembrar_fato', dados },
  };
}

async function execEsquecerFato(
  sb: SupabaseClient,
  args: { termo?: string },
): Promise<ResultadoFerramenta> {
  const termo = (args.termo ?? '').trim();
  if (!termo) return { resultado: { erro: 'Informe um termo do fato a esquecer.' } };

  const { data: fatos, error } = await sb
    .from('fatos_usuario')
    .select('id, conteudo')
    .ilike('conteudo', `%${escapeLike(termo)}%`)
    .order('criado_em', { ascending: false })
    .limit(10);
  if (error) throw error;

  if (!fatos || fatos.length === 0) {
    return { resultado: { erro: `Nenhum fato memorizado casa com "${termo}".` } };
  }
  if (fatos.length > 1) {
    // Ambíguo: deixa o modelo mostrar as opções e pedir para o usuário escolher.
    return {
      resultado: {
        ambiguo: true,
        mensagem: 'Mais de um fato casou. Peça ao usuário para escolher qual esquecer.',
        candidatos: fatos.map((f) => f.conteudo),
      },
    };
  }

  const dados: PropostaEsquecerFato = { fato_id: fatos[0].id as string, conteudo: fatos[0].conteudo as string };
  return {
    resultado: { proposta_montada: dados, aviso: 'NÃO apagado. O usuário precisa confirmar na tela.' },
    proposta: { tipo: 'esquecer_fato', dados },
  };
}

async function execSimularCenario(
  sb: SupabaseClient,
  espacoId: string,
  args: { salario_mensal?: number; ate_mes?: string; gasto_mensal_estimado?: number; meta_nome?: string },
  hoje: string,
): Promise<ResultadoFerramenta> {
  const salario = Number(args.salario_mensal);
  if (!Number.isFinite(salario) || salario < 0) return { resultado: { erro: 'Informe um salário mensal válido.' } };
  if (!args.ate_mes || !/^\d{4}-\d{2}$/.test(args.ate_mes)) return { resultado: { erro: 'Informe ate_mes no formato AAAA-MM.' } };

  const meses = mesesAte(args.ate_mes, hoje);

  // Gasto mensal: override do usuário OU média real das saídas dos últimos 3 meses.
  let gastoMensal = Number(args.gasto_mensal_estimado);
  let fonteGasto = 'informado pelo usuário';
  if (!Number.isFinite(gastoMensal) || gastoMensal < 0) {
    // Janela dos últimos 3 meses a partir de hoje.
    const [ano, mes] = hoje.split('-').map(Number);
    const inicioMes = mes - 2 <= 0 ? 12 + (mes - 2) : mes - 2;
    const inicioAno = mes - 2 <= 0 ? ano - 1 : ano;
    const inicio = `${inicioAno}-${String(inicioMes).padStart(2, '0')}-01`;
    const { data: txs, error } = await sb
      .from('transacoes')
      .select('valor')
      .eq('espaco_id', espacoId)
      .eq('tipo', 'saida')
      .eq('efetivada', true)
      .gte('data', inicio);
    if (error) throw error;
    const total = (txs ?? []).reduce((s, t) => s + Number(t.valor), 0);
    gastoMensal = centavos(total / 3);
    fonteGasto = 'média real das saídas dos últimos 3 meses';
  }

  const sobraMensal = centavos(salario - gastoMensal);
  const totalPossivelGuardar = centavos(sobraMensal * meses);

  const resultado: Record<string, unknown> = {
    salario_mensal: centavos(salario),
    gasto_mensal_considerado: centavos(gastoMensal),
    fonte_do_gasto: fonteGasto,
    horizonte_meses: meses,
    ate_mes: args.ate_mes,
    sobra_mensal: sobraMensal,
    total_possivel_guardar: totalPossivelGuardar,
  };

  if (args.meta_nome) {
    const meta = await resolverMeta(sb, espacoId, args.meta_nome);
    if ('erro' in meta) {
      resultado.meta_erro = meta.erro;
      resultado.metas_disponiveis = meta.disponiveis;
    } else {
      const { data: aportes, error } = await sb
        .from('aportes')
        .select('valor')
        .eq('espaco_id', espacoId)
        .eq('meta_id', meta.id);
      if (error) throw error;
      const atual = (aportes ?? []).reduce((s, a) => s + Number(a.valor), 0);
      const restante = Math.max(meta.valor_alvo - atual, 0);
      const aporteMensalNecessario = centavos(restante / meses);
      resultado.meta = {
        nome: meta.nome,
        valor_alvo: centavos(meta.valor_alvo),
        valor_atual: centavos(atual),
        valor_restante: centavos(restante),
        aporte_mensal_necessario: aporteMensalNecessario,
        viavel_com_a_sobra: sobraMensal >= aporteMensalNecessario,
        prazo: meta.prazo,
      };
    }
  }

  return { resultado };
}

async function execBuscarHistorico(
  sb: SupabaseClient,
  args: { termo?: string; limite?: number },
  conversaId: string | null,
): Promise<ResultadoFerramenta> {
  if (!conversaId) {
    return { resultado: { erro: 'Não há uma conversa em andamento para consultar.' } };
  }

  // Respeita o toggle do usuário: a checagem é feita no banco (RLS garante que
  // só a conversa do próprio usuário seja lida), nunca confiando no front.
  const { data: conversa, error: eConv } = await sb
    .from('conversas')
    .select('permite_historico_antigo')
    .eq('id', conversaId)
    .maybeSingle();
  if (eConv) throw eConv;
  if (!conversa) return { resultado: { erro: 'Conversa não encontrada.' } };
  if (!conversa.permite_historico_antigo) {
    return {
      resultado: {
        bloqueado: true,
        mensagem:
          'O usuário desativou a consulta ao histórico antigo. Explique que dá pra reativar no botão de histórico, no topo da conversa.',
      },
    };
  }

  const limite = Math.min(Math.max(Number(args.limite) || 10, 1), 30);
  let q = sb
    .from('mensagens')
    .select('papel, conteudo, criado_em')
    .eq('conversa_id', conversaId)
    .order('criado_em', { ascending: false })
    .limit(limite);
  if (args.termo && args.termo.trim()) {
    q = q.ilike('conteudo', `%${escapeLike(args.termo.trim())}%`);
  }
  const { data, error } = await q;
  if (error) throw error;

  const encontrados = (data ?? []).map((m) => ({
    papel: m.papel,
    data: m.criado_em,
    conteudo: m.conteudo,
  }));
  return { resultado: { termo: args.termo ?? null, quantidade: encontrados.length, encontrados } };
}

/**
 * Monta as entradas de `calcularSaudeFinanceira` reusando os MESMOS handlers de
 * consultar_saldo, consultar_transacoes (mês corrente) e consultar_orcamentos.
 *
 * A janela dos "últimos 3 meses" para `mediaSaidas3m` é DELIBERADAMENTE
 * DIFERENTE da de `execSimularCenario` (não mexa lá): aqui são os 3 MESES
 * COMPLETOS anteriores ao corrente (`[mesCorrente-3, mesCorrente)`), sem o mês
 * em andamento. Incluir o mês corrente (como `execSimularCenario` faz, com um
 * `gte` solto e divisor fixo 3) infla a reserva logo no início do mês: no dia
 * 1º a soma cobria só ~2 meses completos e ainda dividia por 3, o que fazia a
 * nota subir de forma artificial de um dia pro outro por pura virada de
 * calendário (medido pelo revisor: nota 5.0 em 31/jul → 7.1 em 01/ago, mesmo
 * usuário, dado real igual).
 *
 * AUDITORIA: esses handlers já devolvem valores em REAIS (`centavos()` só
 * arredonda a 2 casas) — nenhuma conversão ×100 acontece aqui. As metas de
 * `execConsultarMetas` vêm todas (ativa/concluída/arquivada); só as `ativa`
 * entram na nota, senão metas encerradas inflariam o componente. Antes de
 * calcular, valida com `Number.isFinite` — se um campo renomeado num handler
 * vizinho no futuro virar `undefined`, isso vira erro explícito aqui em vez de
 * um `NaN` que a fórmula transformaria silenciosamente em "nota crítica".
 */
async function execCalcularSaudeFinanceira(
  sb: SupabaseClient,
  espacoId: string,
  hoje: string,
): Promise<ResultadoFerramenta> {
  const mesCorrente = hoje.slice(0, 7);

  // 3 meses COMPLETOS anteriores ao corrente: gte (mesCorrente-3)-01, lt mesCorrente-01.
  // Ex.: hoje = 2026-08-01 → mesCorrente = '2026-08' → gte 2026-05-01, lt 2026-08-01.
  const [ano, mes] = hoje.split('-').map(Number);
  const inicioMes3 = mes - 3 <= 0 ? 12 + (mes - 3) : mes - 3;
  const inicioAno3 = mes - 3 <= 0 ? ano - 1 : ano;
  const inicio3m = `${inicioAno3}-${String(inicioMes3).padStart(2, '0')}-01`;
  const fim3m = `${mesCorrente}-01`;

  const [saldoR, mesR, orcR, metasR, txs3m] = await Promise.all([
    execConsultarSaldo(sb, espacoId),
    execConsultarTransacoes(sb, espacoId, { mes: mesCorrente }),
    execConsultarOrcamentos(sb, espacoId, { mes: mesCorrente }),
    execConsultarMetas(sb, espacoId),
    sb
      .from('transacoes')
      .select('valor')
      .eq('espaco_id', espacoId)
      .eq('tipo', 'saida')
      .eq('efetivada', true)
      .gte('data', inicio3m)
      .lt('data', fim3m),
  ]);
  if (txs3m.error) throw txs3m.error;

  const { saldo_geral: saldoGeral } = saldoR.resultado as { saldo_geral: number };
  const { total_entradas: entradasMes, total_saidas: saidasMes } = mesR.resultado as {
    total_entradas: number;
    total_saidas: number;
  };
  const { orcamentos } = orcR.resultado as { orcamentos: { limite: number; gasto: number }[] };
  const { metas } = metasR.resultado as {
    metas: { status: StatusMeta; valor_atual: number; valor_alvo: number }[];
  };

  const somaSaidas3m = (txs3m.data ?? []).reduce((s, t) => s + Number(t.valor), 0);
  const mediaSaidas3m = centavos(somaSaidas3m / 3);

  // AUDITORIA: só metas ativas contam — concluídas/arquivadas não devem inflar a nota.
  const metasAtivas = metas
    .filter((m) => m.status === 'ativa')
    .map((m) => ({ guardado: m.valor_atual, alvo: m.valor_alvo }));

  const orcamentosSaneados = orcamentos.map((o) => ({ gasto: o.gasto, limite: o.limite }));

  // Borda de segurança: se um campo vier ausente/renomeado num handler vizinho,
  // falha em erro explícito em vez de deixar a fórmula virar NaN em "crítico".
  const numeros = [
    entradasMes,
    saidasMes,
    saldoGeral,
    mediaSaidas3m,
    ...orcamentosSaneados.flatMap((o) => [o.gasto, o.limite]),
    ...metasAtivas.flatMap((m) => [m.guardado, m.alvo]),
  ];
  if (!numeros.every((n) => Number.isFinite(n))) {
    return { resultado: { erro: 'Dados insuficientes para calcular a saúde financeira.' } };
  }

  const entradas: EntradasSaude = {
    entradasMes,
    saidasMes,
    orcamentos: orcamentosSaneados,
    saldoGeral,
    mediaSaidas3m,
    metas: metasAtivas,
  };

  return { resultado: calcularSaudeFinanceira(entradas) };
}

/** Despacha uma tool_call para a função correspondente. */
async function executarFerramenta(
  nome: string,
  args: Record<string, unknown>,
  sb: SupabaseClient,
  espacoId: string,
  hoje: string,
  conversaId: string | null,
): Promise<ResultadoFerramenta> {
  switch (nome) {
    case 'consultar_categorias':
      return execConsultarCategorias(sb, espacoId);
    case 'consultar_saldo':
      return execConsultarSaldo(sb, espacoId);
    case 'consultar_transacoes':
      return execConsultarTransacoes(sb, espacoId, args);
    case 'consultar_orcamentos':
      return execConsultarOrcamentos(sb, espacoId, args);
    case 'consultar_metas':
      return execConsultarMetas(sb, espacoId);
    case 'consultar_aportes':
      return execConsultarAportes(sb, espacoId, args);
    case 'calcular_projecao_meta':
      return execCalcularProjecaoMeta(sb, espacoId, args, hoje);
    case 'propor_transacao':
      return execProporTransacao(sb, espacoId, args, hoje);
    case 'propor_aporte':
      return execProporAporte(sb, espacoId, args, hoje);
    case 'propor_meta':
      return execProporMeta(sb, espacoId, args);
    case 'propor_ajuste_meta':
      return execProporAjusteMeta(sb, espacoId, args);
    case 'buscar_transacao_candidata':
      return execBuscarTransacaoCandidata(sb, espacoId, args);
    case 'propor_edicao_transacao':
      return execProporEdicaoTransacao(sb, espacoId, args);
    case 'propor_exclusao_transacao':
      return execProporExclusaoTransacao(sb, espacoId, args);
    case 'propor_orcamento':
      return execProporOrcamento(sb, espacoId, args, hoje);
    // `lembrar_fato`, `esquecer_fato` e `buscar_no_historico_antigo` NÃO
    // recebem `espacoId`: `fatos_usuario`, `conversas` e `mensagens` continuam
    // por `usuario_id` (não foram re-chaveadas pela 0024) e são PESSOAIS.
    case 'lembrar_fato':
      return execLembrarFato(sb, args);
    case 'esquecer_fato':
      return execEsquecerFato(sb, args);
    case 'simular_cenario':
      return execSimularCenario(sb, espacoId, args, hoje);
    case 'buscar_no_historico_antigo':
      return execBuscarHistorico(sb, args, conversaId);
    case 'calcular_saude_financeira':
      return execCalcularSaudeFinanceira(sb, espacoId, hoje);
    default:
      return { resultado: { erro: `Ferramenta desconhecida: ${nome}` } };
  }
}

// ─────────────────────── Contrato de resposta (triplo field) ─────────────────
// `acoes` (array) é o formato da Fase 3: N propostas por resposta. `acao` (única =
// acoes[0]) mantém compat com o frontend da Fase 2 já em produção; `proposta` (plano,
// só transação) mantém compat com o frontend pré-Fase-2. Isso deixa o deploy da
// function seguro em qualquer ordem. Remover `acao`+`proposta` depois do rollout da Fase 3.
function contratoResposta(reply: string, acoes: PropostaEtiquetada[]) {
  const acao = acoes[0];
  const primeiraTransacao = acoes.find((a) => a.tipo === 'transacao');
  const proposta = primeiraTransacao?.tipo === 'transacao' ? primeiraTransacao.dados : undefined;
  return { reply, acoes, acao, proposta };
}

// ─────────────────── Chamada ao modelo (Gemini, API compatível OpenAI) ───────
async function chamarModelo(messages: Mensagem[], token: string): Promise<Response> {
  return fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: MODELO,
      messages,
      tools: TOOLS,
      tool_choice: 'auto',
      temperature: 0.2,
      max_tokens: MAX_TOKENS_SAIDA,
    }),
  });
}

// ────────────────────────────── Handler HTTP ─────────────────────────────────
Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return respostaPreflight();
  if (req.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405);

  // `GITHUB_MODELS_TOKEN` continua sendo lido como reserva para o caso de o
  // secret novo não ter sido cadastrado ainda — o provedor mudou, o nome do
  // secret pode demorar um deploy para acompanhar.
  const token = Deno.env.get('GEMINI_API_KEY') ?? Deno.env.get('GITHUB_MODELS_TOKEN');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const authHeader = req.headers.get('Authorization');

  if (!token) return json({ erro: 'Configuração ausente: o consultor está indisponível no momento.' }, 500);
  if (!supabaseUrl || !anonKey) return json({ erro: 'Configuração do Supabase ausente.' }, 500);
  if (!authHeader) return json({ erro: 'Você precisa estar logado para usar o consultor.' }, 401);

  // Client autenticado com o JWT do usuário → toda query respeita o RLS.
  const sb = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });

  // Valida a identidade de verdade: o Bearer precisa ser o JWT de um usuário real
  // (a anon key pública sozinha passa no gateway, mas não tem `sub` → 401 aqui).
  const jwt = authHeader.replace(/^Bearer\s+/i, '');
  const { data: auth, error: authErro } = await sb.auth.getUser(jwt);
  if (authErro || !auth?.user) {
    return json({ erro: 'Sessão inválida ou expirada. Faça login novamente.' }, 401);
  }
  const usuarioId = auth.user.id;

  let corpo: { messages?: Mensagem[]; conversa_id?: string; espaco_id?: string };
  try {
    corpo = await req.json();
  } catch {
    return json({ erro: 'Corpo inválido: envie JSON com { messages, espaco_id }.' }, 400);
  }

  // OBRIGATÓRIO desde a 0024 (ver o bloco "ESPAÇO" no topo). Sem espaço não há
  // resposta possível: o RLS sozinho somaria empresa + pessoal.
  const espacoId = lerEspacoId(corpo);
  if (espacoId === null) return json({ erro: ERRO_ESPACO_INVALIDO }, 400);

  const conversaId = typeof corpo.conversa_id === 'string' ? corpo.conversa_id : null;
  const historico = Array.isArray(corpo.messages) ? corpo.messages : [];
  // Só aceitamos user/assistant do app; o system prompt é fixado aqui.
  const limpas: Mensagem[] = historico
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map((m) => ({ role: m.role, content: m.content }));

  if (limpas.length === 0) return json({ erro: 'Envie ao menos uma mensagem.' }, 400);
  if (limpas.some((m) => m.content.length > MAX_CHARS_MENSAGEM)) {
    return json({ erro: 'Mensagem longa demais. Encurte e tente de novo.' }, 400);
  }
  // Anti-abuso de cota: só as N mensagens mais recentes seguem para o modelo
  // (o app já poda o contexto por orçamento de tokens muito antes disso).
  const recentes = limpas.length > MAX_MENSAGENS ? limpas.slice(-MAX_MENSAGENS) : limpas;

  // ── Associação ao espaço, ANTES de qualquer query de dado ──────────────────
  // O client roda com o JWT do usuário, então o RLS de `espaco_membros` já
  // esconde espaços de que ele não participa (`espaco_id in espacos_meus()`).
  // O `usuario_id` explícito não é redundância decorativa: a policy libera a
  // linha de TODOS os membros do espaço, então sem ele "voltou linha" provaria
  // apenas que o espaço tem algum membro visível — e um dia, se a policy
  // afrouxar, o filtro daqui continua sendo a resposta certa à pergunta
  // "EU sou membro?".
  const { data: vinculo, error: eVinculo } = await sb
    .from('espaco_membros')
    .select('papel')
    .eq('espaco_id', espacoId)
    .eq('usuario_id', usuarioId)
    .maybeSingle();
  if (eVinculo) {
    console.error('Falha ao validar o vínculo com o espaço', eVinculo);
    return json({ erro: 'Não consegui validar seu acesso a este espaço. Tente de novo.' }, 500);
  }
  // Mensagem genérica de propósito: não distingue "espaço não existe" de "existe
  // e você não entra" — a diferença é um oráculo de enumeração.
  if (!vinculo) return json({ erro: ERRO_ESPACO_SEM_ACESSO }, 403);

  // ── O verbo `usar_consultor`, DEPOIS do vínculo ───────────────────────────
  // Ordem deliberada: quem não é membro leva 403 genérico (não vaza se o espaço
  // existe); só quem é membro chega a saber que o problema é o cargo.
  const { data: espacosComOVerbo, error: eVerbo } = await sb.rpc('espacos_onde_posso', {
    p_permissao: 'usar_consultor',
  });
  if (eVerbo) {
    console.error('Falha ao consultar espacos_onde_posso(usar_consultor)', eVerbo);
    return json({ erro: 'Não consegui validar sua permissão agora. Tente de novo.' }, 500);
  }
  if (!podeUsarConsultor(vinculo.papel, espacosComOVerbo, espacoId)) {
    // Achado 5 da revisão final: `supabase-js` DESCARTA o corpo JSON em toda
    // resposta não-2xx -- um 403 aqui nunca chegava ao cliente com a mensagem
    // específica, só um erro genérico. Mesmo padrão que o caso do rate limit
    // (429) já usa logo abaixo: 200 com `erro` no corpo.
    return json({ erro: ERRO_SEM_PERMISSAO_CONSULTOR, reply: '' }, 200);
  }

  const hoje = hojeISO();
  // Memória de longo prazo: injeta os fatos do usuário no system prompt (best-effort —
  // se falhar, segue sem memória em vez de derrubar a conversa).
  let fatos: string[] = [];
  try {
    fatos = (await carregarFatos(sb)).map((f) => f.conteudo);
  } catch (e) {
    console.error('Falha ao carregar fatos do usuário', e);
  }
  const messages: Mensagem[] = [{ role: 'system', content: systemPrompt(hoje, fatos) }, ...recentes];

  const acoes: PropostaEtiquetada[] = [];

  try {
    for (let iter = 0; iter < MAX_ITERACOES; iter++) {
      const resp = await chamarModelo(messages, token);

      if (resp.status === 429) {
        // O limite do tier grátis do Gemini é por MINUTO (medido: ~15 req/min no
        // `flash-lite`), e uma resposta agêntica gasta 3–5. Dizer "limite do dia"
        // seria mentira e faria a pessoa desistir de uma espera de 30 segundos.
        return json({
          erro: 'Muitas perguntas em pouco tempo. Espere alguns segundos e pergunte de novo.',
          reply: '',
        });
      }
      if (!resp.ok) {
        const texto = await resp.text().catch(() => '');
        console.error('Falha na API do modelo', resp.status, texto);
        return json({ erro: 'O consultor está com dificuldade para responder agora. Tente de novo em instantes.', reply: '' });
      }

      const dados = await resp.json();
      const escolha = dados?.choices?.[0]?.message as Mensagem | undefined;
      if (!escolha) {
        return json({ erro: 'Resposta inesperada do modelo.', reply: '' });
      }

      // Anexa a resposta do assistant (com ou sem tool_calls) ao histórico.
      messages.push({
        role: 'assistant',
        content: escolha.content ?? '',
        tool_calls: escolha.tool_calls,
      });

      const chamadas = escolha.tool_calls ?? [];
      if (chamadas.length === 0) {
        // Resposta final em texto.
        return json(contratoResposta(escolha.content ?? '', acoes));
      }

      // Executa cada ferramenta pedida e devolve o resultado como mensagem role "tool".
      for (const tc of chamadas) {
        let args: Record<string, unknown> = {};
        try {
          args = tc.function.arguments ? JSON.parse(tc.function.arguments) : {};
        } catch {
          args = {};
        }

        let saida: ResultadoFerramenta;
        try {
          saida = await executarFerramenta(tc.function.name, args, sb, espacoId, hoje, conversaId);
        } catch (e) {
          console.error('Erro na ferramenta', tc.function.name, e);
          saida = { resultado: { erro: 'Falha ao consultar os dados. Tente reformular.' } };
        }

        if (saida.proposta) acoes.push(saida.proposta);

        messages.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: JSON.stringify(saida.resultado),
        });
      }
      // Volta ao topo do loop para o modelo processar os resultados.
    }

    // Estourou o teto de iterações sem resposta final.
    return json(
      contratoResposta(
        'Precisei de muitos passos para responder e parei por segurança. Pode reformular a pergunta de forma mais direta?',
        acoes,
      ),
    );
  } catch (e) {
    console.error('Erro inesperado no consultor-ia', e);
    return json({ erro: 'Algo deu errado no consultor. Tente novamente.', reply: '' });
  }
});
