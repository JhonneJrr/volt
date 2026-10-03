import type { AtualizarAporte, Aporte, NovoAporte } from './aporte';
import type { AtualizarAtivo, Ativo, NovoAtivo } from './ativo';
import type { AtualizarCategoria, Categoria, NovaCategoria } from './categoria';
import type { DataHoraISO, DataISO, UUID } from './common';
import type { AtualizarConta, Conta, NovaConta } from './conta';
import type { AtualizarConversa, Conversa, NovaConversa } from './conversa';
import type {
  AtualizarEspaco,
  Espaco,
  EspacoMembro,
  MembroDoEspaco,
  PapelEspaco,
} from './espaco';
import type { AtualizarFato, Fato, NovoFato } from './fato';
import type {
  AtualizarInsightProativo,
  InsightProativoRow,
  NovoInsightProativo,
} from './insightProativo';
import type { AtualizarMensagem, Mensagem, NovaMensagem } from './mensagem';
import type { AtualizarMeta, Meta, NovaMeta } from './meta';
import type { AtualizarOrcamento, NovoOrcamento, Orcamento } from './orcamento';
import type { AtualizarPerfil, Perfil } from './perfil';
import type { AtualizarTransacao, NovaTransacao, Transacao } from './transacao';
import type { LinhaBaixa, LinhaConciliacao, LinhaTituloEmAberto } from './titulo';
import type { Fornecedor, FornecedorInput } from './fornecedor';
import type { LinhaFaturaDeCartao } from './faturaDeCartao';
import type { ClienteParaEscolha, ContaParaEscolha, ContratoParaEscolha } from './escolha';
// A união dos verbos e a dos escopos vêm de `lib/permissoes.ts` — a MESMA lista
// que a tela lê. Repetir os literais aqui criaria uma segunda declaração do
// vocabulário, e `app/tests/permissoes.spec.ts` deixaria de saber distinguir
// "verbo declarado" de "verbo aplicado". `permissoes.ts` não importa nada, então
// não há ciclo.
import type { Escopo, Permissao } from '../lib/permissoes';
// `EstagioOportunidade` vem de `lib/comercial.ts` porque é lá que mora a ORDEM
// dos estágios, que é contrato de apresentação (`agruparPorEstagio`). O módulo
// não importa nada, então não há ciclo.
import type { EstagioOportunidade } from '../lib/comercial';
// `StatusPedido` vem de `lib/vendas.ts` pelo mesmo motivo de `EstagioOportunidade`
// — é lá que mora a ORDEM (contrato de apresentação com o enum do banco,
// migration 0054). O módulo não importa nada, então não há ciclo.
// `LinhaDeComissao` (fase Vendas 2, migration 0055) também vem de lá — é o
// retorno tabular da RPC `comissoes_do_espaco`, e duas declarações do mesmo
// retorno divergiriam na primeira coluna que mudasse.
import type { LinhaDeComissao, StatusPedido } from '../lib/vendas';
// `StatusContrato` vem de `lib/contratos.ts` (fase Contratos 1, migration
// 0057) pelo mesmo motivo de `StatusPedido` — é lá que mora a ORDEM que
// espelha o enum `status_contrato` do banco. O módulo não importa nada, então
// não há ciclo.
import type { StatusContrato } from '../lib/contratos';
// `EstadoDeSla`, `JanelasDeExpediente`, `ModoContagemSla`, `NivelAtendimento`,
// `OrigemChamado`, `PrioridadeChamado` e `StatusChamado` vem de `lib/suporte.ts`
// (fase Suporte, T1, migration 0064) pelo mesmo motivo de `StatusContrato` --
// e la que mora a ORDEM que espelha os sete enums novos do banco. O modulo
// nao importa nada, entao nao ha ciclo.
import type {
  EstadoDeSla,
  JanelasDeExpediente,
  ModoContagemSla,
  NivelAtendimento,
  OrigemChamado,
  PrioridadeChamado,
  StatusChamado,
} from '../lib/suporte';

/**
 * `public.setores` (migration 0030) — a área da empresa, criada pelo admin
 * master. Pertence a UM espaço e nunca é compartilhada entre espaços.
 *
 * `cor`/`icone` (migration 0048): `text` nullable, sem default — `null` até o
 * painel de setor escrever algo, e é assim que o PostgREST devolve coluna
 * nula (`null`, não ausência da chave). Ver o docblock de `Setor` em
 * `lib/services/hierarquia.ts` para a semântica de "sem cor ainda".
 */
type LinhaSetor = {
  id: UUID;
  espaco_id: UUID;
  nome: string;
  cor: string | null;
  icone: string | null;
  criado_em: DataHoraISO;
};

/** `id` e `criado_em` têm default no banco; espaço e nome são de quem escreve. */
type NovoSetor = Pick<LinhaSetor, 'espaco_id' | 'nome'> & Partial<LinhaSetor>;

/**
 * `nome`, `cor` e `icone`: mover um setor de espaço não existe — e a FK
 * composta da 0031 (`(espaco_id, setor_id) → setores(espaco_id, id)`)
 * impediria de qualquer jeito.
 */
type AtualizarSetor = Partial<Pick<LinhaSetor, 'nome' | 'cor' | 'icone'>>;

/**
 * `public.projetos` (migration 0051) — a ficha de investimento x retorno
 * (fase 1 de Projetos, microprocessos `1.6` e `7.7`). Tabela transversal ao
 * espaço, sem `setor_id` — decisão do dono em 03/09. Ler é de qualquer
 * membro; escrever é só do dono (`lib/services/projetos.ts`).
 */
type LinhaProjeto = {
  id: UUID;
  espaco_id: UUID;
  nome: string;
  valor_investido: number;
  receita_prevista: number;
  data_inicio: DataISO | null;
  data_fim: DataISO | null;
  criado_em: DataHoraISO;
};

/** `id` e `criado_em` têm default no banco; `espaco_id` e `nome` são de quem escreve. */
type NovoProjeto = Pick<LinhaProjeto, 'espaco_id' | 'nome'> & Partial<LinhaProjeto>;

/** Update parcial — campo omitido não mexe na coluna (ver `EntradaDeProjeto`). */
type AtualizarProjeto = Partial<
  Pick<LinhaProjeto, 'nome' | 'valor_investido' | 'receita_prevista' | 'data_inicio' | 'data_fim'>
>;

/**
 * `public.clientes` e `public.oportunidades` (migration 0052) — a carteira e o
 * funil (fase 1 de Comercial, setor 4 do mapa). Tabelas transversais ao
 * espaço, sem `setor_id`. Ler é de qualquer membro; escrever é só do dono.
 *
 * `EstagioOportunidade` vem de `lib/comercial.ts` porque é lá que mora a ORDEM
 * dos estágios, que é contrato de apresentação (`agruparPorEstagio`). O módulo
 * não importa nada, então não há ciclo.
 *
 * `documento` e `endereco`/`municipio` chegaram na fase 2 de Vendas (0055,
 * Bloco H, microprocesso `5.5`): sete colunas de endereço mais a marca
 * `tem_documento` (mantida pelo gatilho `trg_cliente_documento_marca`, sem
 * grant de escrita para `authenticated` — nunca sai daqui em `Insert`/
 * `Update`). O documento em si mora em `cliente_documentos` (tabela irmã,
 * RLS recortada), não em `clientes`.
 *
 * `municipio_ibge`/`retencao_federal`/`iss_retido` chegaram na fase Fiscal
 * (migration 0062, Bloco D, `4.5`) -- são POLÍTICA do tomador, não dado
 * pessoal: `municipio_ibge` é o código IBGE de 7 dígitos usado pelas 22
 * exceções do art. 3º da LC 116 (ISS), e os outros dois são a política de
 * retenção deste cliente (`automatico` | `nunca` | `sempre`). As TRÊS são
 * nuláveis, sem default -- nulo é dado legítimo (`retencao_federal` nulo é
 * lido como `automatico` pelo `coalesce` da função de cálculo, nunca por
 * default no schema). `documento`/`tipo_pessoa` NÃO entram aqui -- o
 * documento mora em `cliente_documentos`, com porta própria neste arquivo.
 */
type LinhaCliente = {
  id: UUID;
  espaco_id: UUID;
  nome: string;
  email: string | null;
  telefone: string | null;
  observacoes: string | null;
  /** `numero` é TEXTO, não integer: "s/n" e "123-A" são endereços reais. */
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  municipio: string | null;
  uf: string | null;
  cep: string | null;
  tem_documento: boolean;
  /** Código IBGE de 7 dígitos do município do TOMADOR (0062) -- política de ISS, não endereço. */
  municipio_ibge: string | null;
  retencao_federal: 'automatico' | 'nunca' | 'sempre' | null;
  iss_retido: 'automatico' | 'nunca' | 'sempre' | null;
  criado_em: DataHoraISO;
};

/**
 * `id` e `criado_em` têm default no banco; `espaco_id` e `nome` são de quem
 * escreve. `tem_documento` fica de fora — `authenticated` não tem grant de
 * escrita nessa coluna (0055).
 */
type NovoCliente = Pick<LinhaCliente, 'espaco_id' | 'nome'> &
  Partial<Omit<LinhaCliente, 'espaco_id' | 'nome' | 'tem_documento'>>;

/** Update parcial — campo omitido não mexe na coluna. `tem_documento` não é escrivel pelo app. */
type AtualizarCliente = Partial<
  Pick<
    LinhaCliente,
    | 'nome'
    | 'email'
    | 'telefone'
    | 'observacoes'
    | 'logradouro'
    | 'numero'
    | 'complemento'
    | 'bairro'
    | 'municipio'
    | 'uf'
    | 'cep'
    | 'municipio_ibge'
    | 'retencao_federal'
    | 'iss_retido'
  >
>;

type LinhaOportunidade = {
  id: UUID;
  espaco_id: UUID;
  cliente_id: UUID;
  titulo: string;
  estagio: EstagioOportunidade;
  valor_estimado: number;
  data_prevista: DataISO | null;
  data_fechamento: DataISO | null;
  responsavel_id: UUID | null;
  observacoes: string | null;
  motivo_perda: string | null;
  criado_em: DataHoraISO;
};

/** `estagio` e `valor_estimado` têm default no banco (`'lead'` e `0`). */
type NovaOportunidade = Pick<LinhaOportunidade, 'espaco_id' | 'cliente_id' | 'titulo'> &
  Partial<LinhaOportunidade>;

type AtualizarOportunidade = Partial<
  Pick<
    LinhaOportunidade,
    | 'cliente_id'
    | 'titulo'
    | 'estagio'
    | 'valor_estimado'
    | 'data_prevista'
    | 'data_fechamento'
    | 'responsavel_id'
    | 'observacoes'
    | 'motivo_perda'
  >
>;

/**
 * `public.pedidos`, `public.pedido_itens` e `public.pedido_parcelas`
 * (migration 0054) — o pedido de venda (fase 1 de Vendas, setor 5 do mapa,
 * microprocessos `5.1`/`5.3`/`5.4`). Tabelas TRANSVERSAIS ao setor: `pedidos`
 * tem `setor_id` PRÓPRIO (D5), escolhido por quem cria o rascunho — não o do
 * autor. Ler é de qualquer membro; escrever rascunho é de qualquer membro
 * (autoria travada); `status` só muda pelas RPCs `aprovar_pedido`/
 * `cancelar_pedido` (§4.5/§4.6 da spec), nunca por UPDATE direto.
 *
 * `pedido_itens`/`pedido_parcelas` NÃO têm `Update` client-side: itens se
 * reescrevem por `delete` + `insert` (§7.4, sem diff por id) e parcelas só as
 * duas RPCs `security definer` tocam (`pedido_parcelas` não tem policy de
 * escrita nenhuma).
 */
type LinhaPedido = {
  id: UUID;
  espaco_id: UUID;
  cliente_id: UUID;
  oportunidade_id: UUID;
  conta_id: UUID;
  /** D5: o setor da VENDA. `null` é estado legítimo (autor sem setor). */
  setor_id: UUID | null;
  /** Nulo em rascunho; carimbado por `aprovar_pedido`. */
  numero: number | null;
  status: StatusPedido;
  desconto_pct: number;
  observacoes: string | null;
  /** `'30/60'` → `{30,60}`. `interpretarCondicao` (`lib/vendas.ts`) faz o texto ↔ array. */
  condicao_dias: number[];
  criado_por: UUID | null;
  aprovado_por: UUID | null;
  aprovado_em: DataHoraISO | null;
  cancelado_em: DataHoraISO | null;
  criado_em: DataHoraISO;
};

/** `status`/`numero`/`aprovado_*`/`cancelado_*` nunca vêm do cliente — default/RPC cuidam disso. */
type NovoPedido = Pick<LinhaPedido, 'espaco_id' | 'cliente_id' | 'oportunidade_id' | 'conta_id'> &
  Partial<Pick<LinhaPedido, 'setor_id' | 'desconto_pct' | 'observacoes' | 'condicao_dias'>>;

/**
 * `oportunidade_id` NÃO é editável (o vínculo com a oportunidade que originou
 * o pedido é fixo); `status`/`numero`/`aprovado_*`/`cancelado_*` só mudam
 * pelas RPCs. Update parcial — campo omitido não mexe na coluna.
 */
type AtualizarPedido = Partial<
  Pick<LinhaPedido, 'cliente_id' | 'conta_id' | 'setor_id' | 'desconto_pct' | 'condicao_dias' | 'observacoes'>
>;

type LinhaPedidoItem = {
  id: UUID;
  espaco_id: UUID;
  pedido_id: UUID;
  ordem: number;
  descricao: string;
  quantidade: number;
  valor_unitario: number;
  criado_em: DataHoraISO;
};

type NovoPedidoItem = Pick<
  LinhaPedidoItem,
  'espaco_id' | 'pedido_id' | 'ordem' | 'descricao' | 'quantidade' | 'valor_unitario'
>;

type LinhaPedidoParcela = {
  id: UUID;
  espaco_id: UUID;
  pedido_id: UUID;
  numero: number;
  dias: number;
  vencimento: DataISO;
  valor: number;
  /** FK SIMPLES para `transacoes(id)` — não composta (a composta é impossível, 42830). */
  transacao_id: UUID | null;
  /** Migration 0060, Bloco E -- preenchida por `emitir_fatura` (D3) quando a PRIMEIRA fatura do contrato de origem substituiu esta parcela. Nula é o caso normal. Coluna NULÁVEL, sem `not null` e sem default (tabela viva). */
  substituida_por_fatura_id: UUID | null;
  criado_em: DataHoraISO;
};

/**
 * `public.cargos` (migration 0030) — o cargo REUTILIZÁVEL do espaço. Editar o
 * cargo vale para todos que o têm.
 *
 * `permissoes` é array do enum, não tabela filha: a policy da 0032 lê isto a
 * cada consulta e array evita um join no caminho quente.
 */
type LinhaCargo = {
  id: UUID;
  espaco_id: UUID;
  nome: string;
  escopo: Escopo;
  permissoes: Permissao[];
  /** Grau de autoridade — MENOR = MAIS FORTE (migration 0044). */
  nivel: number;
  /** O peso deste cargo no consumo do pacote de horas (0064, Bloco D) -- `not null default 1`. Membro sem cargo conta como `1` (foto tirada em `apontar`). */
  fator_consumo_horas: number;
  criado_em: DataHoraISO;
};

/**
 * `escopo` e `permissoes` são opcionais porque o banco tem default — e o default
 * é MENOR PRIVILÉGIO com os três verbos que a spec D6 nomeia
 * (`lancar,anexar_nota,editar_proprio`), não `'{}'`. Omiti-los aqui não cria
 * cargo onipotente; cria o cargo de entrada.
 */
type NovoCargo = Pick<LinhaCargo, 'espaco_id' | 'nome'> & Partial<LinhaCargo>;

/** O que o editor de cargo escreve. `espaco_id` fica de fora pelo mesmo motivo dos setores. */
type AtualizarCargo = Partial<Pick<LinhaCargo, 'nome' | 'escopo' | 'permissoes' | 'nivel'>>;

/**
 * `public.vendas_politica` (migration 0055, fase Vendas 2, microprocesso
 * `5.2`) — a política comercial do espaço. PK é `espaco_id`: UMA linha por
 * espaço. `desconto_teto_pct`/`comissao_pct_padrao` são NULLABLE de propósito
 * — nulo é "ninguém configurou", NÃO cai para zero ("nenhum desconto é
 * permitido" é outra coisa). Ler é de qualquer membro; escrever é só do dono.
 */
type LinhaVendasPolitica = {
  espaco_id: UUID;
  desconto_teto_pct: number | null;
  comissao_pct_padrao: number | null;
  criado_em: DataHoraISO;
};

/** `espaco_id` é a PK — sempre presente. Os dois percentuais são opcionais/nulos (upsert). */
type NovaVendasPolitica = Pick<LinhaVendasPolitica, 'espaco_id'> &
  Partial<Pick<LinhaVendasPolitica, 'desconto_teto_pct' | 'comissao_pct_padrao'>>;

/** Update parcial. `null` explícito limpa o campo — ver `percentualDoCampo` (`lib/vendas.ts`). */
type AtualizarVendasPolitica = Partial<Pick<LinhaVendasPolitica, 'desconto_teto_pct' | 'comissao_pct_padrao'>>;

/**
 * `public.vendas_comissionados` (migration 0055, D4) — o percentual de
 * comissão por pessoa, por espaço. PK composta `(espaco_id, usuario_id)`.
 * `percentual` é `not null` — limpar o percentual de alguém é APAGAR a linha
 * (`apagarComissionado`), nunca gravar `null`/`0` aqui.
 */
type LinhaVendasComissionado = {
  espaco_id: UUID;
  usuario_id: UUID;
  percentual: number;
  criado_em: DataHoraISO;
};

type NovoVendasComissionado = Pick<LinhaVendasComissionado, 'espaco_id' | 'usuario_id' | 'percentual'>;

/** `espaco_id`/`usuario_id` não mudam (são a PK) — só o percentual se atualiza. */
type AtualizarVendasComissionado = Pick<LinhaVendasComissionado, 'percentual'>;

/**
 * `public.pedido_comissoes` (migration 0055, microprocesso `5.6`) — a
 * apuração, UMA linha por pedido aprovado. SEM POLICY DE ESCRITA nenhuma: só
 * o gatilho `apurar_pedido_aprovado()` grava aqui. `Insert`/`Update: never` —
 * o cliente nunca escreve nesta tabela pela porta normal, mesma forma de
 * `pedido_parcelas`. `liberado` NÃO mora aqui — é derivado na leitura pela RPC
 * `comissoes_do_espaco` (D3), nunca gravado.
 */
type LinhaPedidoComissao = {
  id: UUID;
  espaco_id: UUID;
  pedido_id: UUID;
  /** `null` quando a conta do beneficiário foi apagada (`on delete set null`). */
  beneficiario_id: UUID | null;
  base: number;
  percentual: number;
  valor: number;
  desconto_pct: number;
  /** Snapshot do teto no instante da aprovação. `null` = não havia política. */
  teto_pct_vigente: number | null;
  acima_da_politica: boolean;
  /** `null` enquanto o pedido não foi cancelado — cancelamento carimba, nunca apaga a linha. */
  cancelada_em: DataHoraISO | null;
  criado_em: DataHoraISO;
};

/**
 * `public.pedido_projetos` (migration 0055, microprocesso `5.7`) — o vínculo
 * do handoff. `Insert`/`Update: never`: escrita SÓ pela RPC
 * `abrir_projeto_do_pedido` (`security definer`). Ler é de qualquer membro do
 * espaço (o vínculo em si não é sensível).
 */
type LinhaPedidoProjeto = {
  espaco_id: UUID;
  pedido_id: UUID;
  projeto_id: UUID;
  criado_por: UUID | null;
  criado_em: DataHoraISO;
};

/**
 * `public.cliente_documentos` (migration 0055, microprocesso `5.5`) — CPF/CNPJ
 * do cliente, em tabela IRMÃ de `clientes` porque RLS é por LINHA, não por
 * coluna (`CLAUDE.md`): só quem tem escopo `tudo` lê. PK composta
 * `(espaco_id, cliente_id)`. `documento` chega normalizado pelo gatilho
 * `cliente_documento_valido()` (só alfanumérico, maiúsculo) — o app normaliza
 * de novo antes de enviar (`normalizarDocumento`), mas quem vale é o banco.
 */
type LinhaClienteDocumento = {
  espaco_id: UUID;
  cliente_id: UUID;
  documento: string;
  tipo: 'cpf' | 'cnpj';
  criado_em: DataHoraISO;
};

type NovoClienteDocumento = Pick<LinhaClienteDocumento, 'espaco_id' | 'cliente_id' | 'documento' | 'tipo'>;

/** Update parcial — na prática o app apaga e recria, mas o tipo permite corrigir sem apagar. */
type AtualizarClienteDocumento = Partial<Pick<LinhaClienteDocumento, 'documento' | 'tipo'>>;

/**
 * `public.contratos` (migration 0057, fase Contratos 1, setor 6 do mapa) — o
 * contrato como entidade: geração pelos dois caminhos (`6.1`), análise e
 * aprovação (`6.2`), assinatura sem provedor (`6.3`), vigência e SLA (`6.4`),
 * encerramento e rescisão (`6.7`). 34 colunas — a trilha (`parecer`,
 * `analisado_*`, `aprovado_*`, `vigente_desde`, `encerrado_*`,
 * `motivo_encerramento`, `obrigacoes_sobreviventes`) e o aviso de
 * encerramento (`aviso_encerramento_*`) só mudam por RPC `security definer`,
 * NUNCA pelo grant de coluna do cliente (Bloco H da 0057).
 *
 * `valor_periodo` é o valor de CADA COBRANÇA, não o total do contrato — ver
 * `Contrato.valor_periodo` em `services/contratos.ts`.
 */
type LinhaContrato = {
  id: UUID;
  espaco_id: UUID;
  /** Nulo em rascunho/em análise; carimbado por `analisar_contrato` na aprovação. */
  numero: number | null;
  cliente_id: UUID;
  /** Nulo = contrato avulso (caminho B). Não-nulo = nasceu de um pedido aprovado (caminho A). */
  pedido_id: UUID | null;
  setor_id: UUID | null;
  titulo: string;
  objeto: string | null;
  status: StatusContrato;
  valor_periodo: number;
  periodicidade: 'unica' | 'mensal' | 'trimestral' | 'semestral' | 'anual';
  dia_vencimento: number;
  data_inicio: DataISO;
  data_fim: DataISO | null;
  renovacao_automatica: boolean;
  aviso_dias: number;
  sla_horas: number | null;
  indice_reajuste: string | null;
  /** O pacote de horas (0064, Bloco D) -- NULÁVEIS E SEM DEFAULT (tabela viva). Franquia nula = sem pacote; ver `contratos_pacote_coerente`. */
  politica_sla_id: UUID | null;
  horas_franquia_periodo: number | null;
  saldo_teto_percentual: number | null;
  saldo_validade_periodos: number | null;
  valor_hora_excedente: number | null;
  parecer: string | null;
  analisado_por: UUID | null;
  analisado_em: DataHoraISO | null;
  aprovado_por: UUID | null;
  aprovado_em: DataHoraISO | null;
  /** Desde quando o contrato vigora DE FATO — pode ficar no futuro. Divída 163. */
  vigente_desde: DataISO | null;
  encerrado_por: UUID | null;
  encerrado_em: DataISO | null;
  motivo_encerramento: 'vencimento' | 'rescisao' | 'distrato' | null;
  obrigacoes_sobreviventes: string | null;
  /** A INTENÇÃO de encerrar numa data futura — não muda `status` nem `encerrado_em`. */
  aviso_encerramento_em: DataISO | null;
  aviso_encerramento_motivo: 'vencimento' | 'rescisao' | 'distrato' | null;
  aviso_encerramento_obrigacoes: string | null;
  aviso_encerramento_por: UUID | null;
  criado_por: UUID | null;
  criado_em: DataHoraISO;
};

/**
 * As VINTE colunas do `grant insert` (Bloco H da 0057 + as cinco do pacote de
 * horas, 0064 Bloco GRANTS-T3) — `espaco_id` entra (criar exige dizer em qual
 * empresa). A trilha, `pedido_id` e `numero` ficam de fora: `pedido_id` só
 * nasce por `criar_contrato_do_pedido`, e incluí-lo aqui seria o buraco de
 * autorização que o comentário do Bloco H descreve. `status` fica de fora do
 * tipo de entrada porque a policy `contratos_insert` só aceita `'rascunho'` —
 * mandar qualquer outro valor é `42501`, nunca um caminho que o app deveria
 * oferecer na criação.
 */
type NovoContrato = Pick<LinhaContrato, 'espaco_id' | 'cliente_id' | 'titulo'> &
  Partial<
    Pick<
      LinhaContrato,
      | 'setor_id'
      | 'objeto'
      | 'valor_periodo'
      | 'periodicidade'
      | 'dia_vencimento'
      | 'data_inicio'
      | 'data_fim'
      | 'renovacao_automatica'
      | 'aviso_dias'
      | 'sla_horas'
      | 'indice_reajuste'
      | 'politica_sla_id'
      | 'horas_franquia_periodo'
      | 'saldo_teto_percentual'
      | 'saldo_validade_periodos'
      | 'valor_hora_excedente'
    >
  >;

/**
 * As DEZENOVE colunas do `grant update` (Bloco H da 0057 + as cinco do
 * pacote de horas, 0064 Bloco GRANTS-T3) — `espaco_id` sai (mover contrato de
 * empresa não existe). `status` ENTRA de propósito: é a única forma de o
 * cliente executar "enviar para análise" sem uma sexta RPC — quem contém a
 * transição é a policy `contratos_update`, não o grant. Update parcial —
 * campo omitido não mexe na coluna.
 */
type AtualizarContrato = Partial<
  Pick<
    LinhaContrato,
    | 'cliente_id'
    | 'setor_id'
    | 'titulo'
    | 'objeto'
    | 'status'
    | 'valor_periodo'
    | 'periodicidade'
    | 'dia_vencimento'
    | 'data_inicio'
    | 'data_fim'
    | 'renovacao_automatica'
    | 'aviso_dias'
    | 'sla_horas'
    | 'indice_reajuste'
    | 'politica_sla_id'
    | 'horas_franquia_periodo'
    | 'saldo_teto_percentual'
    | 'saldo_validade_periodos'
    | 'valor_hora_excedente'
  >
>;

/**
 * `public.contrato_assinaturas` (migration 0057, `6.3`) — UMA linha por
 * parte, PK `(espaco_id, contrato_id, parte)`. SELADA: nenhuma policy de
 * escrita (molde de `pedido_parcelas`) — só `registrar_assinatura_de_contrato`
 * (`security definer`) toca esta tabela. `Insert`/`Update: never`.
 */
type LinhaContratoAssinatura = {
  espaco_id: UUID;
  contrato_id: UUID;
  parte: 'empresa' | 'cliente';
  nome_signatario: string;
  via: 'presencial' | 'email' | 'whatsapp' | 'correios' | 'outro';
  assinado_em: DataHoraISO;
  /** Caminho no bucket privado `contratos`, nunca URL. Nulo até o gate do Storage abrir (dívida 143). */
  arquivo_path: string | null;
  observacao: string | null;
  registrado_por: UUID | null;
  registrado_em: DataHoraISO;
};

/**
 * `public.contrato_aditivos` (migration 0058, fase Contratos 2, `6.5`) — UM
 * aditivo (reajuste/valor/prazo/escopo), PK `(espaco_id, contrato_id, numero)`
 * -- NÃO há coluna `id` aqui (molde de `contrato_assinaturas`, 0057:400). O
 * antes e o depois vêm sempre preenchidos, em TODOS os quatro tipos (snapshot
 * do momento, não do campo). SELADA: nenhuma policy de escrita -- só
 * `registrar_aditivo_de_contrato` (`security definer`) toca esta tabela.
 * `Insert`/`Update: never`.
 */
type LinhaContratoAditivo = {
  espaco_id: UUID;
  contrato_id: UUID;
  numero: number;
  tipo: 'reajuste' | 'valor' | 'prazo' | 'escopo';
  percentual: number | null;
  valor_anterior: number;
  valor_novo: number;
  data_fim_anterior: DataISO | null;
  data_fim_nova: DataISO | null;
  vigencia: DataISO;
  indice: string | null;
  observacao: string | null;
  registrado_por: UUID | null;
  registrado_em: DataHoraISO;
};

/**
 * `public.contrato_cobrancas` (migration 0058, `6.6`) — o plano de cobrança:
 * uma linha por competência, com `id uuid` (a assimetria com os aditivos é
 * deliberada -- `faturas.cobranca_id`, setor 10, vai apontar para cá).
 * `faturada_em` nasce sempre nula e nada nesta fase a escreve. SELADA: só
 * `gerar_plano_de_cobranca` e `encerrar_contrato` escrevem. `Insert`/`Update:
 * never`.
 */
type LinhaContratoCobranca = {
  id: UUID;
  espaco_id: UUID;
  contrato_id: UUID;
  numero: number;
  competencia: DataISO;
  vencimento: DataISO;
  valor: number;
  cancelada_em: DataHoraISO | null;
  cancelada_por: UUID | null;
  faturada_em: DataHoraISO | null;
  gerada_por: UUID | null;
  gerada_em: DataHoraISO;
};

// ── Faturamento (migration 0060, setor 7 do mapa, `10.1` a `10.6`) ─────────
// `faturas`/`fatura_itens`/`fatura_creditos` são SELADAS (Bloco J da 0060) --
// só as quatro RPCs `security definer` escrevem. `Insert`/`Update: never` nas
// três, mesma forma de `contrato_assinaturas`/`contrato_cobrancas`.
/** `status` de `public.faturas` -- 'emitida' | 'cancelada'. NÃO existe 'creditada': crédito é leitura, nunca estado. */
type StatusFatura = 'emitida' | 'cancelada';
/** `efeito` de `public.fatura_creditos` (9.3) -- gravado como FATO, nunca deduzido na leitura. */
type EfeitoDeCreditoDeFatura = 'titulo_reduzido' | 'titulo_removido' | 'devolucao_criada' | 'sem_titulo';

/**
 * `public.faturas` (Bloco A, `10.4`) -- a fatura do CLIENTE (N5): não tem
 * `contrato_id`, `setor_id` nem `transacao_id` -- os três moram em
 * `fatura_itens`. `total`/`primeiro_vencimento` são MATERIALIZADOS no
 * servidor -- nunca derive na leitura (0054:299-302).
 */
type LinhaFatura = {
  id: UUID;
  espaco_id: UUID;
  cliente_id: UUID;
  numero: number;
  emitida_em: DataHoraISO;
  primeiro_vencimento: DataISO;
  total: number;
  status: StatusFatura;
  observacao: string | null;
  cancelada_em: DataHoraISO | null;
  cancelada_por: UUID | null;
  cancelamento_motivo: string | null;
  emitida_por: UUID | null;
  /** De qual ficha de contrato esta fatura saiu (porta A). NULA na porta B (aba Faturamento) -- e o nulo É DADO. TRILHA PURA (não é `contrato_id`: aquela coluna não existe aqui). */
  emitida_do_contrato_id: UUID | null;
};

/**
 * `public.fatura_itens` (Bloco B, `10.2`/`10.3`/`10.4`) -- a linha da fatura:
 * OU uma cobrança do plano (`cobranca_id` não nulo), OU um evento avulso
 * (`10.1`, `cobranca_id` nulo). É AQUI que moram `contrato_id`, `setor_id`,
 * `vencimento` e `transacao_id` (N4/N5) -- a fatura é do cliente, o resto é
 * da linha.
 */
type LinhaFaturaItem = {
  id: UUID;
  espaco_id: UUID;
  fatura_id: UUID;
  /** Nulo é DADO -- item avulso (`10.1`). */
  cobranca_id: UUID | null;
  /** O contrato desta LINHA (N5). Nulo no avulso. */
  contrato_id: UUID | null;
  /** Snapshot do setor do contrato desta linha. Nulo é estado legítimo (avulso, contrato sem setor). */
  setor_id: UUID | null;
  competencia: DataISO | null;
  /** O vencimento DESTA LINHA (N4) -- é ele que agrupa os títulos. */
  vencimento: DataISO;
  descricao: string;
  valor: number;
  /** O que seria cobrado SEM pro rata -- sempre preenchido. */
  valor_integral: number;
  pro_rata_dias: number | null;
  pro_rata_dias_base: number | null;
  /** O título a receber desta linha (D2 + N4) -- `on delete set null`. */
  transacao_id: UUID | null;
  criado_em: DataHoraISO;
};

/**
 * `public.fatura_creditos` (Bloco C, `10.5`) -- nota de crédito sobre UM
 * TÍTULO de uma fatura. PK composta (`espaco_id, fatura_id, numero`) -- NADA
 * aponta para um crédito, por isso a chave de lista do React é
 * `${fatura_id}-${numero}`. `titulo_vencimento`/`titulo_setor_id`/
 * `titulo_valor_antes` são o SNAPSHOT que sobrevive ao apagamento do título.
 */
type LinhaFaturaCredito = {
  espaco_id: UUID;
  fatura_id: UUID;
  numero: number;
  valor: number;
  motivo: string;
  efeito: EfeitoDeCreditoDeFatura;
  titulo_id: UUID | null;
  titulo_vencimento: DataISO | null;
  titulo_setor_id: UUID | null;
  titulo_valor_antes: number | null;
  transacao_id: UUID | null;
  emitido_por: UUID | null;
  emitido_em: DataHoraISO;
};

/** O elemento de `p_itens_avulsos` (`10.1`, jsonb) -- `vencimento` é a chave nova do payload (N4), omitir cai em `p_vencimento`. */
type FaturaItemAvulso = {
  descricao: string;
  valor: number;
  vencimento?: DataISO | null;
};

/** O retorno de `previa_de_fatura` (Bloco H2, N6) -- SÓ LEITURA, as MESMAS guardas e a MESMA conta de `emitir_fatura`. */
type PreviaDeFatura = {
  total: number;
  itens: Array<{
    descricao: string;
    contrato_numero: number | null;
    setor: string | null;
    competencia: DataISO | null;
    vencimento: DataISO;
    valor: number;
    valor_integral: number;
    pro_rata_dias: number | null;
    pro_rata_dias_base: number | null;
  }>;
  titulos: Array<{ vencimento: DataISO; setor: string | null; valor: number }>;
  parcelas_a_substituir: number;
  parcelas: Array<{ pedido_numero: number; parcela_numero: number; vencimento: DataISO; valor: number }>;
  /** Desde a 0062 (T7) -- a MESMA `calcular_tributos_da_fatura` que `emitir_fatura` chama. */
  tributos: TributoApurado[];
  /** Desde a 0062 (T7) -- bruto menos os retidos DEVIDOS (`dispensado_*`/`informativo` não entram). */
  liquido_previsto: number;
};

/** O retorno de `emitir_fatura` (Bloco F, `10.4`) -- as SETE chaves, sempre presentes desde a 0062. */
type ResultadoEmissaoDeFatura = {
  numero: number;
  titulos: number;
  parcelas_neutralizadas: number;
  parcelas_mantidas: number;
  pro_rata: boolean;
  /** Desde a 0062 (T7) -- QUANTO o cliente retém (dinheiro). NÃO é o mesmo número que `titulos_de_retencao`: com o piso de 7.2 os dois divergem de propósito. */
  retencoes: number;
  /** Desde a 0062 (T7) -- QUANTOS lançamentos de retenção nasceram no caixa. */
  titulos_de_retencao: number;
};

/** O retorno de `emitir_credito_de_fatura` (Bloco H, `10.5`) -- `saldo_do_titulo` é NULO só no efeito `sem_titulo`, com a CHAVE presente. */
type ResultadoCreditoDeFatura = {
  numero: number;
  efeito: EfeitoDeCreditoDeFatura;
  saldo_do_titulo: number | null;
  saldo_da_fatura: number;
  /** Desde a 0062 (T7) -- QUANTOS títulos de retenção JÁ EFETIVADOS a reapuração preservou. Sempre presente, inclusive zero. */
  retencoes_mantidas: number;
};

// ── Fiscal (migration 0062, setor 11 do mapa, `11.1` a `11.3`) ─────────────
// `parametros_fiscais`/`fatura_tributos`/`simples_faixas` são SELADAS: só as
// TRÊS RPCs desta fase escrevem (`definir_parametros_fiscais` a primeira,
// `gravar_documento_de_cliente` em `cliente_documentos` -- não aqui --, e o
// resto por dentro das RPCs de Faturamento). `Insert`/`Update: never` nas
// três, mesma forma de `faturas`/`fatura_itens`.

/** `public.regime_tributario` (0062) -- os TRÊS regimes cobertos. MEI fica de fora de propósito: sem CNPJ próprio de tributação, MEI não entra na conta desta fase. */
type RegimeTributario = 'simples_nacional' | 'lucro_presumido' | 'lucro_real';

/** `public.tributo_fiscal` (0062) -- os DEZ valores. `irpj` existe no enum e NÃO é produzido por esta fase (apuração trimestral, `11.5`) -- previsto para o enum não precisar crescer depois. */
type TributoFiscal = 'iss' | 'pis' | 'cofins' | 'csll' | 'irpj' | 'irrf' | 'csrf' | 'cbs' | 'ibs' | 'das';

/**
 * `public.parametros_fiscais` (Bloco B, `11.1`) -- a identidade fiscal do
 * PRESTADOR por vigência. APPEND-ONLY: não há `vigencia_fim`, a linha
 * seguinte encerra a anterior. SELADA: só `definir_parametros_fiscais`
 * escreve. A leitura é só de quem tem `parametrizar_fiscal` (RLS por LINHA,
 * não por coluna -- RBT12 e a folha de 12 meses são da empresa inteira).
 *
 * 🔴 Todas as colunas `numeric` chegam do PostgREST como STRING
 * (`'0.046500'`, nunca `0.0465`) -- `number | string`, nunca `number` puro.
 */
type LinhaParametroFiscal = {
  id: UUID;
  espaco_id: UUID;
  vigencia_inicio: DataISO;
  regime: RegimeTributario;
  iss_municipio_ibge: string | null;
  iss_municipio_nome: string | null;
  iss_item_lc116: string | null;
  iss_aliquota: number | string | null;
  iss_regra_retencao: 'nunca' | 'sempre' | 'pelo_cliente';
  pis_aliquota: number | string | null;
  cofins_aliquota: number | string | null;
  cbs_aliquota: number | string | null;
  ibs_aliquota: number | string | null;
  cbs_ibs_efeito: 'informativo' | 'devido';
  irrf_aliquota: number | string | null;
  csrf_aliquota: number | string | null;
  retencao_valor_minimo: number | string;
  irrf_regra_minimo: 'dispensa' | 'acumula';
  simples_anexo: 'III' | 'IV' | 'V' | null;
  simples_rbt12: number | string | null;
  simples_folha12: number | string | null;
  observacao: string | null;
  criado_em: DataHoraISO;
  criado_por: UUID | null;
};

/**
 * `public.simples_faixas` (Bloco C) -- os Anexos III, IV e V do Simples
 * Nacional (LC 123/2006). Tabela GLOBAL, SEM `espaco_id` -- é texto de lei, e
 * a RLS não tem predicado de espaço. SELADA: `insert`/`update`/`delete`
 * revogados, quem escreve é migration.
 */
type LinhaSimplesFaixa = {
  anexo: 'III' | 'IV' | 'V';
  vigencia_inicio: DataISO;
  faixa: number;
  receita_ate: number | string;
  aliquota_nominal: number | string;
  parcela_deduzir: number | string;
};

/**
 * `public.fatura_tributos` (Bloco E, `11.2` + `11.3`) -- a apuração de UMA
 * fatura, APPEND-ONLY POR GERAÇÃO: o corrente é `max(geracao)`, não há coluna
 * `vigente` (quem recorta é `agruparTributos`, `lib/fiscal.ts`, T1). SELADA:
 * só as RPCs escrevem.
 *
 * `regime`/`parametro_vigencia_inicio`/`explicacao` são o SNAPSHOT que
 * substitui o embed em `parametros_fiscais` (§8.6) -- aquela tabela só libera
 * a linha a quem tem `parametrizar_fiscal`, e `select` sob RLS FILTRA sem
 * levantar: um embed voltaria `null` e a ficha omitiria o regime em silêncio.
 *
 * 🔴 `base`/`aliquota`/`valor`/`retido_a_maior` chegam do PostgREST como
 * STRING (`number | string`, nunca `number` puro). 🔴 `retido_a_maior` é
 * OBRIGATÓRIA aqui (`not null default 0` no banco) -- em `LinhaDeTributo`
 * (T1, `lib/fiscal.ts`) ela é OPCIONAL de propósito, e os dois tipos convivem
 * porque `LinhaDeTributo` é o mais frouxo.
 */
type LinhaFaturaTributo = {
  id: UUID;
  espaco_id: UUID;
  fatura_id: UUID;
  geracao: number;
  tributo: TributoFiscal;
  natureza: 'incidente' | 'retido';
  /** Nulo no incidente (é do DOCUMENTO inteiro); `not null` no retido (é do PAGAMENTO). */
  vencimento: DataISO | null;
  /** Eixo do RATEIO, não do piso (`7.2`). Nulo em todo incidente por constraint. */
  setor_id: UUID | null;
  base: number | string;
  aliquota: number | string;
  valor: number | string;
  retido_a_maior: number | string;
  recolhimento: 'devido' | 'dispensado_minimo' | 'dispensado_regime' | 'informativo';
  fato_gerador: DataISO;
  fato_gerador_regra: 'emissao' | 'credito_ou_pagamento' | 'pagamento';
  parametro_id: UUID;
  regime: RegimeTributario;
  parametro_vigencia_inicio: DataISO;
  explicacao: string;
  /** O título a receber desta retenção (`on delete set null`). Nulo no incidente e na retenção dispensada. */
  transacao_id: UUID | null;
  criado_em: DataHoraISO;
};

/**
 * Um elemento de `tributos` no retorno de `previa_fiscal` E de
 * `previa_de_fatura` -- a MESMA `calcular_tributos_da_fatura` por trás das
 * duas (`4.9.1`/N6). SEM `retido_a_maior`: essa coluna só existe na tabela
 * PERSISTIDA (`fatura_tributos`) -- a simulação não tem geração para
 * reapurar. `parametro_id` é NULO quando `previa_fiscal` simula parâmetros
 * que ainda não foram gravados.
 *
 * `base`/`aliquota`/`valor` chegam de dentro de um `jsonb_build_object`
 * (`to_jsonb` de uma linha da função), NUNCA de um `select` direto do
 * PostgREST -- por isso são `number`, e NÃO `number | string` (molde de
 * `ResultadoCreditoDeFatura.saldo_do_titulo`, que é a mesma via).
 */
type TributoApurado = {
  tributo: TributoFiscal;
  natureza: 'incidente' | 'retido';
  vencimento: DataISO | null;
  setor_id: UUID | null;
  base: number;
  aliquota: number;
  valor: number;
  recolhimento: 'devido' | 'dispensado_minimo' | 'dispensado_regime' | 'informativo';
  fato_gerador: DataISO;
  fato_gerador_regra: 'emissao' | 'credito_ou_pagamento' | 'pagamento';
  parametro_id: UUID | null;
  regime: RegimeTributario;
  parametro_vigencia_inicio: DataISO;
  explicacao: string;
};

/** O retorno de `previa_fiscal` (Bloco H2, `4.9.1`) -- SÓ LEITURA, sete chaves sempre presentes. `parametro_id` é NULO quando `simulado` é verdadeiro. */
type PreviaFiscal = {
  regime: RegimeTributario;
  parametro_id: UUID | null;
  simulado: boolean;
  tomador_ausente: boolean;
  tributos: TributoApurado[];
  bruto: number;
  liquido_previsto: number;
};

/**
 * As DEZENOVE chaves TAXATIVAS de `p_valores` (`definir_parametros_fiscais`)
 * e de `p_parametros` (`previa_fiscal`) -- a MESMA lista nos dois RPCs (a
 * asserção 26 do Bloco M do 0062 compara os dois `pg_get_functiondef` e
 * reprova a migration se divergirem), e por isso o MESMO tipo aqui. Todas
 * opcionais: quem grava valida o domínio no servidor, não aqui. Alíquotas em
 * FRAÇÃO (`0.03` = 3%) como `number` puro -- isto é ESCRITA, não leitura de
 * coluna: a armadilha do `numeric` como string é só na LEITURA via PostgREST.
 */
type ValoresFiscais = {
  regime?: string;
  iss_municipio_ibge?: string | null;
  iss_municipio_nome?: string | null;
  iss_item_lc116?: string | null;
  iss_aliquota?: number | null;
  iss_regra_retencao?: string;
  pis_aliquota?: number | null;
  cofins_aliquota?: number | null;
  cbs_aliquota?: number | null;
  ibs_aliquota?: number | null;
  cbs_ibs_efeito?: string;
  irrf_aliquota?: number | null;
  csrf_aliquota?: number | null;
  retencao_valor_minimo?: number;
  irrf_regra_minimo?: string;
  simples_anexo?: 'III' | 'IV' | 'V' | null;
  simples_rbt12?: number | null;
  simples_folha12?: number | null;
  observacao?: string | null;
};

/** Um elemento de `p_base_por_titulo` (`previa_fiscal`) -- nulo ou lista vazia normaliza no SERVIDOR para um título com `vencimento = p_data` e `base = p_total`. */
type BasePorTitulo = {
  vencimento: DataISO;
  setor_id: UUID | null;
  base: number;
};

// ── Suporte fase 1 (setor 8 do mapa, migrations 0063 + 0064) ────────────────
// A fila e o ciclo do chamado, o SLA em horas uteis com snapshot, o
// apontamento unico e o pacote de horas com fechamento de periodo -- todas
// SELADAS (so RPC escreve), exceto `cliente_contatos` (grant de coluna, sem
// `delete`). `tipo_interacao` nao tem lib/ propria (T1 nao a exporta) -- mora
// so aqui e em `services/suporte.ts`, duas declaracoes locais do mesmo
// dominio, no molde de `EfeitoDeCreditoDeFatura`/`RegimeTributario` acima.
type TipoInteracao =
  | 'resposta_publica'
  | 'nota_interna'
  | 'mudanca_status'
  | 'escalonamento'
  | 'atribuicao'
  | 'mudanca_prioridade'
  | 'reabertura'
  | 'homologacao';

/** `situacao` de `contrato_fechamentos_horas` e `evento` de `contrato_fechamento_eventos` (enum `evento_fechamento`, 0064). */
type EventoFechamento = 'fechado' | 'reaberto';

/**
 * O snapshot congelado na abertura do chamado (`chamados.sla_snapshot`,
 * `snapshot_de_politica` + `vencimentos_pelo_snapshot`, 0064) -- a fórmula
 * única lê SÓ esta coluna, nunca a política viva (mudar a política depois
 * não toca chamado aberto).
 */
type SnapshotSlaChamado = {
  calendario_id: UUID;
  dias_para_encerrar: number;
  metas: Record<
    PrioridadeChamado,
    { modo: ModoContagemSla; primeira_resposta_min: number; resolucao_min: number }
  >;
};

/**
 * `public.chamados` (0064, Bloco T4) -- SELADA, só RPC escreve
 * (`Insert`/`Update: never`). `politica_sla_id` é REFERÊNCIA de trilha: o
 * prazo não a lê, lê o snapshot.
 */
type LinhaChamado = {
  id: UUID;
  espaco_id: UUID;
  numero: number;
  cliente_id: UUID;
  contato_id: UUID | null;
  contrato_id: UUID | null;
  setor_id: UUID;
  titulo: string;
  descricao: string;
  origem: OrigemChamado;
  categoria: string | null;
  prioridade: PrioridadeChamado;
  nivel: NivelAtendimento;
  status: StatusChamado;
  responsavel_id: UUID | null;
  politica_sla_id: UUID | null;
  sla_snapshot: SnapshotSlaChamado;
  primeira_resposta_vence_em: DataHoraISO;
  resolucao_vence_em: DataHoraISO;
  primeira_resposta_em: DataHoraISO | null;
  pausado_desde: DataHoraISO | null;
  pausa_acumulada_min: number;
  resolvido_em: DataHoraISO | null;
  solucao: string | null;
  homologado_em: DataHoraISO | null;
  homologado_por_contato_id: UUID | null;
  homologacao_via: OrigemChamado | null;
  encerrado_em: DataHoraISO | null;
  continuacao_de_id: UUID | null;
  faturavel: boolean;
  criado_em: DataHoraISO;
  criado_por: UUID | null;
};

/** `public.chamado_interacoes` (0064) -- APPEND-ONLY e SELADA. */
type LinhaChamadoInteracao = {
  id: UUID;
  chamado_id: UUID;
  espaco_id: UUID;
  tipo: TipoInteracao;
  texto: string | null;
  de_valor: string | null;
  para_valor: string | null;
  autor_id: UUID | null;
  criado_em: DataHoraISO;
};

/**
 * `public.apontamentos` (0064) -- SELADA. UM alvo (`chamado_id` OU
 * `projeto_id`), UMA trava (`fechamento_id` OU `fatura_item_id`).
 * `fator_consumo` é `numeric(4,2)`: chega do PostgREST como STRING.
 */
type LinhaApontamento = {
  id: UUID;
  espaco_id: UUID;
  usuario_id: UUID;
  data_trabalho: DataISO;
  minutos: number;
  descricao: string;
  chamado_id: UUID | null;
  projeto_id: UUID | null;
  faturavel: boolean;
  fator_consumo: number | string;
  fechamento_id: UUID | null;
  fatura_item_id: UUID | null;
  criado_em: DataHoraISO;
  criado_por: UUID | null;
  alterado_em: DataHoraISO | null;
};

/**
 * `public.contrato_fechamentos_horas` (0064) -- SELADA. UMA linha por
 * período, para sempre (refechar é UPDATE da mesma linha).
 *
 * 🔴 A FOTO DO PACOTE: `franquia_horas` e `valor_hora_excedente` nasceram no
 * `create table` (Bloco T5); `saldo_teto_percentual` (not null) e
 * `saldo_validade_periodos` (nullable) entraram por `alter table` no Bloco T6
 * -- o refechamento de um período reaberto REUSA esta foto inteira, nunca lê
 * o pacote atual do contrato (um aditivo depois não reescreve fechamento já
 * feito). Colunas `numeric` chegam do PostgREST como STRING.
 */
type LinhaFechamentoHoras = {
  id: UUID;
  espaco_id: UUID;
  contrato_id: UUID;
  periodo_inicio: DataISO;
  periodo_fim: DataISO;
  situacao: EventoFechamento;
  franquia_horas: string;
  consumido_horas: string;
  saldo_anterior_usado_horas: string;
  saldo_gerado_horas: string;
  saldo_expira_apos: DataISO | null;
  saldo_teto_percentual: string;
  saldo_validade_periodos: number | null;
  excedente_horas: string;
  valor_hora_excedente: string;
  valor_excedente: string;
  fatura_item_id: UUID | null;
  fechado_em: DataHoraISO;
  fechado_por: UUID | null;
};

/** `public.contrato_fechamento_eventos` (0064) -- APPEND-ONLY e SELADA, a trilha que o refechamento não pode perder. */
type LinhaFechamentoEvento = {
  id: UUID;
  espaco_id: UUID;
  fechamento_id: UUID;
  evento: EventoFechamento;
  foto: Record<string, unknown>;
  motivo: string | null;
  autor_id: UUID | null;
  criado_em: DataHoraISO;
};

/** `public.calendarios_expediente` (0064). */
type LinhaCalendarioExpediente = {
  id: UUID;
  espaco_id: UUID;
  nome: string;
  fuso: string;
  padrao: boolean;
  janelas: JanelasDeExpediente;
  criado_em: DataHoraISO;
};

/** `public.feriados` (0064) -- filha de `calendarios_expediente`, sem `espaco_id` próprio. */
type LinhaFeriado = {
  id: UUID;
  calendario_id: UUID;
  data: DataISO;
  descricao: string;
};

/** `public.politicas_sla` (0064). */
type LinhaPoliticaSla = {
  id: UUID;
  espaco_id: UUID;
  nome: string;
  calendario_id: UUID;
  dias_para_encerrar: number;
  padrao: boolean;
  ativa: boolean;
  criado_em: DataHoraISO;
};

/** `public.politica_sla_metas` (0064) -- PK composta `(politica_id, prioridade)`, sem `id`. */
type LinhaPoliticaSlaMeta = {
  politica_id: UUID;
  prioridade: PrioridadeChamado;
  modo: ModoContagemSla;
  primeira_resposta_min: number;
  resolucao_min: number;
};

/** `public.suporte_configuracoes` (0064) -- PK `espaco_id`, UMA linha por espaço. `valor_hora_avulsa` nulo É DADO. */
type LinhaSuporteConfiguracao = {
  espaco_id: UUID;
  valor_hora_avulsa: number | string | null;
  atualizado_em: DataHoraISO;
  atualizado_por: UUID | null;
};

/** `public.cliente_contatos` (0064) -- A ÚNICA com escrita por RLS (grant de coluna, sem `delete`). */
type LinhaClienteContato = {
  id: UUID;
  espaco_id: UUID;
  cliente_id: UUID;
  nome: string;
  email: string | null;
  telefone: string | null;
  cargo: string | null;
  principal: boolean;
  ativo: boolean;
  criado_em: DataHoraISO;
  criado_por: UUID | null;
};

/** O elemento de `p_novo_contato` (`abrir_chamado`, 0064) -- o contato inline, sem `id` (nasce dentro da própria RPC). */
type NovoContatoChamado = {
  nome: string;
  email?: string | null;
  telefone?: string | null;
  cargo?: string | null;
};

/** Uma meta de `p_metas` (`salvar_politica_sla`, 0064) -- uma por prioridade, as quatro sempre juntas. */
type MetaSlaEntrada = { modo: ModoContagemSla; primeira_resposta_min: number; resolucao_min: number };

/** `p_politica` de `salvar_politica_sla` (0064) -- `id` nulo cria, preenchido edita. */
type PoliticaSlaEntrada = {
  id: UUID | null;
  nome: string;
  calendario_id: UUID;
  dias_para_encerrar: number;
  padrao: boolean | null;
  ativa: boolean | null;
};

/**
 * O retorno de `consumo_de_horas` (jsonb, 0064) -- montado por
 * `jsonb_build_object` dentro da função: os números SAEM `number`, nunca
 * `string` (a conversão numeric→string do PostgREST só se aplica a `select`
 * direto de tabela, não a um jsonb construído pelo servidor).
 */
type ConsumoDeHorasRetorno = {
  tem_pacote: boolean;
  fechado?: boolean;
  periodo_inicio?: DataISO | null;
  periodo_fim?: DataISO;
  franquia_horas?: number;
  consumido_horas?: number;
  saldo_disponivel_horas?: number;
  excedente_horas?: number;
  valor_excedente?: number;
};

/** O retorno de `horas_a_faturar` (jsonb, 0064) -- as duas seções do diálogo de emissão. */
type HorasAFaturarRetorno = {
  valor_hora_avulsa: number | null;
  excedentes: Array<{
    fechamento_id: UUID;
    cliente_id: UUID;
    cliente_nome: string;
    contrato_id: UUID;
    contrato_numero: number | null;
    periodo_inicio: DataISO;
    periodo_fim: DataISO;
    excedente_horas: number;
    valor_excedente: number;
  }>;
  atendimentos: Array<{
    chamado_id: UUID;
    chamado_numero: number;
    chamado_titulo: string;
    cliente_id: UUID;
    cliente_nome: string;
    minutos: number;
    apontamento_ids: UUID[];
  }>;
};

/** O retorno de `periodos_a_fechar` (`returns table`, 0064). */
type PeriodoAFecharRetorno = { periodo_inicio: DataISO; periodo_fim: DataISO; situacao: 'aberto' | 'reaberto' };

/** O retorno de `previa_de_vencimentos` (jsonb, 0064) -- uma entrada por prioridade. */
type PreviaDeVencimentosRetorno = Record<
  PrioridadeChamado,
  { primeira_resposta_vence_em: DataHoraISO; resolucao_vence_em: DataHoraISO }
>;

// ── Contas, setor 12 (migrations 0067 e 0068) ─────────────────────────────
// `titulo_baixas` (0067), `conciliacoes` e `fatura_de_cartao` (0068) são
// SELADAS: `Insert`/`Update: never`, só as RPCs escrevem. `fornecedores` (0068)
// é CRUD comum sob policy. As linhas cruas (`Linha*`) têm os `numeric` como
// `number | string` -- quem converte é `lib/services/financeiroLinhas.ts`.

/**
 * `interface` NÃO satisfaz o `Record<string, unknown>` que o `GenericTable` do
 * supabase-js exige de `Row`/`Insert` (interface não tem assinatura de índice
 * implícita). MEDIDO na T15: com as interfaces de `titulo.ts`/`fornecedor.ts`
 * cruas aqui, o `Database` inteiro degenerou e TODO `.from()`/`.rpc()` do app
 * virou `never` no `tsc`. O tipo mapeado copia os campos para um tipo-literal,
 * que satisfaz — e continua sendo o MESMO conjunto de campos.
 */
type ComoLinha<T> = { [K in keyof T]: T[K] };

/** O jsonb de `baixar_titulo` (0067, bloco 3) -- montado por `jsonb_build_object`, então `number`. */
type BaixarTituloRetorno = { baixa_id: string; saldo_restante: number; efetivada: boolean };

/** O jsonb de `estornar_baixa` (0067, bloco 3) -- sem `baixa_id`. */
type EstornarBaixaRetorno = { saldo_restante: number; efetivada: boolean };

/** O jsonb de `fechar_conciliacao` (0068, bloco 6). */
type FecharConciliacaoRetorno = { diferenca: number; fechada_em: DataHoraISO };

/** O jsonb de `transferir_entre_contas` (0068, bloco 8) -- e também o de `pagar_fatura_de_cartao`, que o devolve intacto. */
type TransferenciaRetorno = { transferencia_id: UUID; saida_id: UUID; entrada_id: UUID };

/** Uma linha de `posicao_de_caixa` (`returns table`, 0068 bloco 8B) -- `numeric` como `number | string`. */
type PosicaoDeCaixaRetorno = {
  conta_id: UUID;
  nome: string;
  tipo: Conta['tipo'];
  saldo_efetivado: number | string;
  saldo_projetado: number | string;
  entra_no_total: boolean;
};

/** Uma linha de `titulos_por_faixa` (`returns table`, 0068 bloco 8B). */
type TitulosPorFaixaRetorno = { faixa: string; quantidade: number; total: number | string };

/** Uma linha de `projecao_de_caixa` (`returns table`, 0068 bloco 8B). */
type ProjecaoDeCaixaRetorno = {
  semana_inicio: DataISO;
  entradas: number | string;
  saidas: number | string;
  saldo_acumulado: number | string;
};

/**
 * Descrição do schema `public` do Supabase, escrita à mão como fundação para
 * `createClient<Database>(...)`.
 *
 * Este arquivo é a fonte da verdade do lado do app; o agent `backend` deve manter
 * as tabelas/colunas do Postgres alinhadas com estes nomes e tipos. Assim que o schema
 * estiver criado no Supabase, o ideal é substituir este arquivo pela versão gerada via
 * `supabase gen types typescript --project-id <id> > src/types/database.ts` — a forma
 * das entidades em `types/*.ts` deve permanecer compatível.
 */
export interface Database {
  public: {
    Tables: {
      perfis: {
        Row: Perfil;
        Insert: Partial<Perfil> & Pick<Perfil, 'id'>;
        Update: AtualizarPerfil;
        Relationships: [];
      };
      // ── As SEIS re-chaveadas pela migration 0024 ──────────────────────────
      // `Row` tem `espaco_id` (não mais `usuario_id`) e o `Insert` aceita
      // `espaco_id` OPCIONAL: entre a 0024 e a 0025 a coluna ainda tem
      // `default auth.uid()`, e é isso que mantém o bundle antigo funcionando
      // durante o deploy. Quem envia o espaço são os services de `lib/`.
      contas: {
        Row: Conta;
        Insert: NovaConta;
        Update: AtualizarConta;
        Relationships: [];
      };
      categorias: {
        Row: Categoria;
        Insert: NovaCategoria;
        Update: AtualizarCategoria;
        Relationships: [];
      };
      transacoes: {
        Row: Transacao;
        Insert: NovaTransacao;
        Update: AtualizarTransacao;
        Relationships: [];
      };
      orcamentos: {
        Row: Orcamento;
        Insert: NovoOrcamento;
        Update: AtualizarOrcamento;
        Relationships: [];
      };
      metas: {
        Row: Meta;
        Insert: NovaMeta;
        Update: AtualizarMeta;
        Relationships: [];
      };
      aportes: {
        Row: Aporte;
        Insert: NovoAporte;
        Update: AtualizarAporte;
        Relationships: [];
      };
      // ── Tenancy (0022) ────────────────────────────────────────────────────
      // Sem INSERT nem DELETE por desenho: espaço nasce pela RPC
      // `criar_espaco_empresa` e não se apaga nesta fase (grants da 0022).
      espacos: {
        Row: Espaco;
        Insert: never;
        Update: AtualizarEspaco;
        Relationships: [];
      };
      // A ÚNICA escrita que o app faz aqui é DELETE (o dono removendo alguém) —
      // e mesmo ela passa pela policy `espaco_membros_delete`, que recusa o
      // dono. INSERT é privilégio de uma RPC própria do banco (não do app);
      // UPDATE (trocar o papel de alguém) não existe nesta fase, porque papel
      // ainda não muda comportamento. Por isso os dois são `never`: escrever
      // daqui não compila.
      espaco_membros: {
        Row: EspacoMembro;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      // ── Hierarquia da empresa (0030) ──────────────────────────────────────
      // LER é de qualquer membro (o seletor de cargo da tela de criar
      // funcionário precisa listar); ESCREVER é só do dono do espaço — as
      // policies da 0030 exigem `espacos_meus_como_dono()`, e a 0032 NÃO as
      // reabre. Por isso INSERT/UPDATE existem no tipo (o app tenta) e é o RLS
      // que recusa quem não pode, não o compilador.
      setores: {
        Row: LinhaSetor;
        Insert: NovoSetor;
        Update: AtualizarSetor;
        Relationships: [];
      };
      // ── Projetos (0051) ────────────────────────────────────────────────────
      // Mesma forma de `setores`: LER é de qualquer membro, ESCREVER é só do
      // dono (policies da 0051). INSERT/UPDATE existem no tipo porque o app
      // tenta — é o RLS que recusa quem não pode, não o compilador.
      projetos: {
        Row: LinhaProjeto;
        Insert: NovoProjeto;
        Update: AtualizarProjeto;
        Relationships: [];
      };
      // ── Comercial (0052) ───────────────────────────────────────────────────
      // Mesma forma de `projetos`: LER é de qualquer membro, ESCREVER é só do
      // dono (policies da 0052). INSERT/UPDATE existem no tipo porque o app
      // tenta — é o RLS que recusa quem não pode, não o compilador.
      clientes: {
        Row: LinhaCliente;
        Insert: NovoCliente;
        Update: AtualizarCliente;
        Relationships: [];
      };
      oportunidades: {
        Row: LinhaOportunidade;
        Insert: NovaOportunidade;
        Update: AtualizarOportunidade;
        // FK composta da 0052: e o que permite o select aninhado
        // `cliente:clientes(nome)` em `services/oportunidades.ts`.
        Relationships: [
          {
            foreignKeyName: 'fk_oportunidade_cliente';
            columns: ['espaco_id', 'cliente_id'];
            isOneToOne: false;
            referencedRelation: 'clientes';
            referencedColumns: ['espaco_id', 'id'];
          },
        ];
      };
      // ── Vendas (0054) ───────────────────────────────────────────────────────
      // LER é de qualquer membro ativo do espaço (a linha do pedido E as
      // parcelas); ESCREVER o rascunho é de qualquer membro (autoria travada
      // pelo WITH CHECK). `status` só muda por `aprovar_pedido`/
      // `cancelar_pedido` — nenhuma policy alcança essa transição.
      pedidos: {
        Row: LinhaPedido;
        Insert: NovoPedido;
        Update: AtualizarPedido;
        // `fk_pedido_cliente` é o que permite o select aninhado
        // `cliente:clientes(nome)` em `services/pedidos.ts`.
        Relationships: [
          {
            foreignKeyName: 'fk_pedido_cliente';
            columns: ['espaco_id', 'cliente_id'];
            isOneToOne: false;
            referencedRelation: 'clientes';
            referencedColumns: ['espaco_id', 'id'];
          },
        ];
      };
      // `Update: never` — itens nunca se editam linha a linha: `atualizarPedido`
      // reescreve a lista inteira por `delete` + `insert` (§7.4).
      pedido_itens: {
        Row: LinhaPedidoItem;
        Insert: NovoPedidoItem;
        Update: never;
        // `fk_pedido_item_pedido` é o que permite o select REVERSO
        // `itens:pedido_itens(*)` a partir de `pedidos` (`services/pedidos.ts`).
        Relationships: [
          {
            foreignKeyName: 'fk_pedido_item_pedido';
            columns: ['espaco_id', 'pedido_id'];
            isOneToOne: false;
            referencedRelation: 'pedidos';
            referencedColumns: ['espaco_id', 'id'];
          },
        ];
      };
      // SEM policy de escrita nenhuma (0054, Bloco G) — só `aprovar_pedido`/
      // `cancelar_pedido` (`security definer`) tocam esta tabela. `Insert`/
      // `Update: never`: o cliente nunca grava aqui pela porta normal.
      pedido_parcelas: {
        Row: LinhaPedidoParcela;
        Insert: never;
        Update: never;
        // As DUAS relações que `parcelas:pedido_parcelas(*, transacao:transacoes(...))`
        // precisa: `fk_pedido_parcela_pedido` para o select REVERSO a partir de
        // `pedidos`, e a FK simples de `transacao_id` para o segundo nível
        // aninhado (`transacao:transacoes(...)`), no molde do aviso 2 da 0054 —
        // nome de constraint AUTOGERADO pelo Postgres (`<tabela>_<coluna>_fkey`),
        // porque a FK nasceu inline (`references public.transacoes (id)`), sem
        // `constraint <nome>` explícito.
        Relationships: [
          {
            foreignKeyName: 'fk_pedido_parcela_pedido';
            columns: ['espaco_id', 'pedido_id'];
            isOneToOne: false;
            referencedRelation: 'pedidos';
            referencedColumns: ['espaco_id', 'id'];
          },
          {
            foreignKeyName: 'pedido_parcelas_transacao_id_fkey';
            columns: ['transacao_id'];
            isOneToOne: false;
            referencedRelation: 'transacoes';
            referencedColumns: ['id'];
          },
          // Migration 0060, Bloco E -- `fk_parcela_substituida_por_fatura`,
          // sem a qual o embed `fatura_substituta:faturas(numero)` de
          // `services/pedidos.ts` (T7) não resolve no tipo e a saída vira
          // `GenericStringError`. `isOneToOne: false` como as outras duas --
          // NÃO é o que decide objeto × array (a direção da FK decide).
          {
            foreignKeyName: 'fk_parcela_substituida_por_fatura';
            columns: ['espaco_id', 'substituida_por_fatura_id'];
            isOneToOne: false;
            referencedRelation: 'faturas';
            referencedColumns: ['espaco_id', 'id'];
          },
        ];
      };
      cargos: {
        Row: LinhaCargo;
        Insert: NovoCargo;
        Update: AtualizarCargo;
        Relationships: [];
      };
      conversas: {
        Row: Conversa;
        // Inserção usa só defaults do banco (id/usuario_id/flags) — tudo opcional.
        Insert: Partial<NovaConversa>;
        Update: AtualizarConversa;
        Relationships: [];
      };
      mensagens: {
        Row: Mensagem;
        Insert: NovaMensagem;
        Update: AtualizarMensagem;
        Relationships: [];
      };
      fatos_usuario: {
        Row: Fato;
        Insert: NovoFato;
        Update: AtualizarFato;
        Relationships: [];
      };
      consultor_insights: {
        Row: InsightProativoRow;
        Insert: NovoInsightProativo;
        Update: AtualizarInsightProativo;
        Relationships: [];
      };
      ativos: {
        Row: Ativo;
        Insert: NovoAtivo;
        Update: AtualizarAtivo;
        Relationships: [];
      };
      // ── Vendas fase 2 (0055) ────────────────────────────────────────────────
      // LER é de qualquer membro (o teto precisa ser legível por quem cria
      // pedido); ESCREVER é só do dono. PK é `espaco_id` — não `id`, então
      // `criarHooksCrud` não serve aqui (`hooks/useComissoes.ts`, T6).
      vendas_politica: {
        Row: LinhaVendasPolitica;
        Insert: NovaVendasPolitica;
        Update: AtualizarVendasPolitica;
        Relationships: [];
      };
      // PK composta `(espaco_id, usuario_id)`. LER a própria linha sempre, a
      // dos outros só com escopo `tudo`; ESCREVER é só do dono.
      vendas_comissionados: {
        Row: LinhaVendasComissionado;
        Insert: NovoVendasComissionado;
        Update: AtualizarVendasComissionado;
        Relationships: [];
      };
      // SEM policy de escrita nenhuma (Bloco I da 0055) — só o gatilho
      // `apurar_pedido_aprovado()` toca esta tabela. `Insert`/`Update: never`:
      // o cliente nunca grava aqui pela porta normal, mesma forma de
      // `pedido_parcelas`.
      pedido_comissoes: {
        Row: LinhaPedidoComissao;
        Insert: never;
        Update: never;
        // `fk_comissao_pedido` é o que permitiria um select REVERSO a partir
        // de `pedidos`, se algum dia precisar (hoje a leitura é pela RPC
        // `comissoes_do_espaco`, não por select aninhado).
        Relationships: [
          {
            foreignKeyName: 'fk_comissao_pedido';
            columns: ['espaco_id', 'pedido_id'];
            isOneToOne: false;
            referencedRelation: 'pedidos';
            referencedColumns: ['espaco_id', 'id'];
          },
        ];
      };
      // SEM policy de escrita nenhuma — só a RPC `abrir_projeto_do_pedido`
      // (`security definer`) toca esta tabela. `Insert`/`Update: never`.
      // As DUAS relações que `projeto:pedido_projetos(projeto:projetos(id, nome))`
      // precisa (T5): `fk_pedido_projeto_pedido` para o select REVERSO a
      // partir de `pedidos`, e `fk_pedido_projeto_projeto` para o segundo
      // nível aninhado (`projeto:projetos(...)`).
      pedido_projetos: {
        Row: LinhaPedidoProjeto;
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'fk_pedido_projeto_pedido';
            columns: ['espaco_id', 'pedido_id'];
            isOneToOne: false;
            referencedRelation: 'pedidos';
            referencedColumns: ['espaco_id', 'id'];
          },
          {
            foreignKeyName: 'fk_pedido_projeto_projeto';
            columns: ['espaco_id', 'projeto_id'];
            isOneToOne: false;
            referencedRelation: 'projetos';
            referencedColumns: ['espaco_id', 'id'];
          },
        ];
      };
      // A ÚNICA com leitura recortada (só escopo `tudo`); escrever é só do
      // dono. `fk_cliente_documento_cliente` é o que permitiria o select
      // aninhado a partir de `clientes`, se precisar.
      cliente_documentos: {
        Row: LinhaClienteDocumento;
        Insert: NovoClienteDocumento;
        Update: AtualizarClienteDocumento;
        Relationships: [
          {
            foreignKeyName: 'fk_cliente_documento_cliente';
            columns: ['espaco_id', 'cliente_id'];
            isOneToOne: true;
            referencedRelation: 'clientes';
            referencedColumns: ['espaco_id', 'id'];
          },
        ];
      };
      // ── Contratos fase 1 (0057) ────────────────────────────────────────────
      // LER é por espaço (`espacos_meus()`); ESCREVER o rascunho avulso passa
      // pela policy `contratos_insert`/`contratos_update`/`contratos_delete` —
      // a trilha e o aviso de encerramento só mudam por RPC. `fk_contrato_setor`
      // é o que permite o select aninhado
      // `setor:setores(nome)` em `services/contratos.ts`; `fk_contrato_cliente`
      // sustenta o vínculo no banco, mas o embed `cliente:clientes(nome)` que
      // ela permitia SAIU no ANEXO 2 da Task 11 — a tela resolve o nome pela
      // view `clientes_para_escolha`. `fk_contrato_pedido` permitia o select REVERSO
      // `contrato:contratos(id, numero, status)` a partir de `pedidos` (T4) --
      // esse embed SAIU na Task 11b (a lista usa a view `contratos_para_escolha`
      // com um mapa `pedido_id -> contrato`), mas a FK continua declarada aqui
      // porque é ela que sustenta o vínculo no banco.
      contratos: {
        Row: LinhaContrato;
        Insert: NovoContrato;
        Update: AtualizarContrato;
        Relationships: [
          {
            foreignKeyName: 'fk_contrato_cliente';
            columns: ['espaco_id', 'cliente_id'];
            isOneToOne: false;
            referencedRelation: 'clientes';
            referencedColumns: ['espaco_id', 'id'];
          },
          {
            foreignKeyName: 'fk_contrato_pedido';
            columns: ['espaco_id', 'pedido_id'];
            isOneToOne: false;
            referencedRelation: 'pedidos';
            referencedColumns: ['espaco_id', 'id'];
          },
          {
            foreignKeyName: 'fk_contrato_setor';
            columns: ['espaco_id', 'setor_id'];
            isOneToOne: false;
            referencedRelation: 'setores';
            referencedColumns: ['espaco_id', 'id'];
          },
        ];
      };
      // SEM policy de escrita nenhuma (Bloco G da 0057) — só
      // `registrar_assinatura_de_contrato` (`security definer`) toca esta
      // tabela. `Insert`/`Update: never`, mesma forma de `pedido_parcelas`.
      contrato_assinaturas: {
        Row: LinhaContratoAssinatura;
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'fk_assinatura_contrato';
            columns: ['espaco_id', 'contrato_id'];
            isOneToOne: false;
            referencedRelation: 'contratos';
            referencedColumns: ['espaco_id', 'id'];
          },
        ];
      };
      // ── Contratos fase 2 (0058) ────────────────────────────────────────────
      // SEM policy de escrita nenhuma (Bloco G da 0058) -- só
      // `registrar_aditivo_de_contrato` (`security definer`) toca esta
      // tabela. `Insert`/`Update: never`, mesma forma de `contrato_assinaturas`.
      contrato_aditivos: {
        Row: LinhaContratoAditivo;
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'fk_aditivo_contrato';
            columns: ['espaco_id', 'contrato_id'];
            isOneToOne: false;
            referencedRelation: 'contratos';
            referencedColumns: ['espaco_id', 'id'];
          },
        ];
      };
      // SEM policy de escrita nenhuma (Bloco G da 0058) -- só
      // `gerar_plano_de_cobranca` e `encerrar_contrato` (`security definer`)
      // tocam esta tabela. `fk_cobranca_contrato` é o que permite o embed de
      // `count` em `COLUNAS` (`services/contratos.ts`, T3): o PostgREST
      // devolve `[{ count: N }]`, um ARRAY, nunca um objeto.
      contrato_cobrancas: {
        Row: LinhaContratoCobranca;
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'fk_cobranca_contrato';
            columns: ['espaco_id', 'contrato_id'];
            isOneToOne: false;
            referencedRelation: 'contratos';
            referencedColumns: ['espaco_id', 'id'];
          },
        ];
      };
      // ── Faturamento (0060) -- SELADA: só as quatro RPCs escrevem ──────────
      faturas: {
        Row: LinhaFatura;
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'fk_fatura_cliente';
            columns: ['espaco_id', 'cliente_id'];
            isOneToOne: false;
            referencedRelation: 'clientes';
            referencedColumns: ['espaco_id', 'id'];
          },
          {
            foreignKeyName: 'fk_fatura_contrato_origem';
            columns: ['espaco_id', 'emitida_do_contrato_id'];
            isOneToOne: false;
            referencedRelation: 'contratos';
            referencedColumns: ['espaco_id', 'id'];
          },
        ];
      };
      // A TABELA MAIS IMPORTANTE DA FASE (Bloco B da 0060). `Relationships`
      // NASCE COM CINCO ENTRADAS -- a de `transacoes` é a que todo mundo
      // esquece, e o NOME é o AUTOMÁTICO do Postgres (`fatura_itens_transacao_id_fkey`):
      // a FK de `transacao_id` é inline e sem nome (§5.3), molde de
      // `pedido_parcelas_transacao_id_fkey`. Sem ela, o embed
      // `transacao:transacoes(efetivada)` de `listarItensDaFatura` não
      // resolve no tipo e a saída vira `GenericStringError`.
      fatura_itens: {
        Row: LinhaFaturaItem;
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'fk_item_contrato';
            columns: ['espaco_id', 'contrato_id'];
            isOneToOne: false;
            referencedRelation: 'contratos';
            referencedColumns: ['espaco_id', 'id'];
          },
          {
            foreignKeyName: 'fk_item_setor';
            columns: ['espaco_id', 'setor_id'];
            isOneToOne: false;
            referencedRelation: 'setores';
            referencedColumns: ['espaco_id', 'id'];
          },
          {
            foreignKeyName: 'fk_item_fatura';
            columns: ['espaco_id', 'fatura_id'];
            isOneToOne: false;
            referencedRelation: 'faturas';
            referencedColumns: ['espaco_id', 'id'];
          },
          {
            foreignKeyName: 'fk_item_cobranca';
            columns: ['espaco_id', 'cobranca_id'];
            isOneToOne: false;
            referencedRelation: 'contrato_cobrancas';
            referencedColumns: ['espaco_id', 'id'];
          },
          {
            foreignKeyName: 'fatura_itens_transacao_id_fkey';
            columns: ['transacao_id'];
            isOneToOne: false;
            referencedRelation: 'transacoes';
            referencedColumns: ['id'];
          },
        ];
      };
      fatura_creditos: {
        Row: LinhaFaturaCredito;
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'fk_credito_fatura';
            columns: ['espaco_id', 'fatura_id'];
            isOneToOne: false;
            referencedRelation: 'faturas';
            referencedColumns: ['espaco_id', 'id'];
          },
        ];
      };
      // ── Fiscal (0062, setor 11) -- as TRÊS SELADAS: só as RPCs escrevem ────
      parametros_fiscais: {
        Row: LinhaParametroFiscal;
        Insert: never;
        Update: never;
        // SEM Relationships: NÃO HÁ EMBED DE `parametros_fiscais` EM LUGAR
        // NENHUM (§8.6) -- a policy só libera a linha a quem tem
        // `parametrizar_fiscal`, e `select` sob RLS FILTRA sem levantar. Um
        // embed voltaria `null` para o operador financeiro; o regime, a
        // vigência e o município chegam por SNAPSHOT em `fatura_tributos`.
        Relationships: [];
      };
      // TABELA GLOBAL (sem `espaco_id`) -- os Anexos III/IV/V do Simples, com
      // vigência PRÓPRIA (a da lei). Nenhum service desta fase a lê direto;
      // ela existe para a assinatura de `calcular_tributos_da_fatura` (banco).
      simples_faixas: {
        Row: LinhaSimplesFaixa;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      // `fk_tributo_setor` é o ÚNICO embed que resta (§8.6) -- a FK é
      // PARA-UM (`fatura_tributos.setor_id` → `setores.id`) e o PostgREST
      // devolve OBJETO: `linha.setor?.nome`, sem `[0]`.
      fatura_tributos: {
        Row: LinhaFaturaTributo;
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'fk_tributo_setor';
            columns: ['espaco_id', 'setor_id'];
            isOneToOne: false;
            referencedRelation: 'setores';
            referencedColumns: ['espaco_id', 'id'];
          },
        ];
      };
      // ── Suporte fase 1 (0064) ─────────────────────────────────────────────
      // SELADAS: toda escrita é RPC. `Insert`/`Update: never`.
      chamados: {
        Row: LinhaChamado;
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'fk_chamado_cliente';
            columns: ['espaco_id', 'cliente_id'];
            isOneToOne: false;
            referencedRelation: 'clientes';
            referencedColumns: ['espaco_id', 'id'];
          },
          {
            foreignKeyName: 'fk_chamado_contato';
            columns: ['espaco_id', 'contato_id'];
            isOneToOne: false;
            referencedRelation: 'cliente_contatos';
            referencedColumns: ['espaco_id', 'id'];
          },
          {
            foreignKeyName: 'fk_chamado_homologado_por';
            columns: ['espaco_id', 'homologado_por_contato_id'];
            isOneToOne: false;
            referencedRelation: 'cliente_contatos';
            referencedColumns: ['espaco_id', 'id'];
          },
          {
            foreignKeyName: 'fk_chamado_setor';
            columns: ['espaco_id', 'setor_id'];
            isOneToOne: false;
            referencedRelation: 'setores';
            referencedColumns: ['espaco_id', 'id'];
          },
        ];
      };
      chamado_interacoes: { Row: LinhaChamadoInteracao; Insert: never; Update: never; Relationships: [] };
      apontamentos: { Row: LinhaApontamento; Insert: never; Update: never; Relationships: [] };
      contrato_fechamentos_horas: { Row: LinhaFechamentoHoras; Insert: never; Update: never; Relationships: [] };
      contrato_fechamento_eventos: { Row: LinhaFechamentoEvento; Insert: never; Update: never; Relationships: [] };
      calendarios_expediente: {
        Row: LinhaCalendarioExpediente;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      feriados: {
        Row: LinhaFeriado;
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'feriados_calendario_id_fkey';
            columns: ['calendario_id'];
            isOneToOne: false;
            referencedRelation: 'calendarios_expediente';
            referencedColumns: ['id'];
          },
        ];
      };
      politicas_sla: { Row: LinhaPoliticaSla; Insert: never; Update: never; Relationships: [] };
      politica_sla_metas: {
        Row: LinhaPoliticaSlaMeta;
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'politica_sla_metas_politica_id_fkey';
            columns: ['politica_id'];
            isOneToOne: false;
            referencedRelation: 'politicas_sla';
            referencedColumns: ['id'];
          },
        ];
      };
      suporte_configuracoes: { Row: LinhaSuporteConfiguracao; Insert: never; Update: never; Relationships: [] };
      // A ÚNICA com escrita por RLS (`gerir_clientes`) e grant de COLUNA.
      cliente_contatos: {
        Row: LinhaClienteContato;
        Insert: {
          espaco_id: string;
          cliente_id: string;
          nome: string;
          email?: string | null;
          telefone?: string | null;
          cargo?: string | null;
          principal?: boolean;
          ativo?: boolean;
        };
        Update: {
          nome?: string;
          email?: string | null;
          telefone?: string | null;
          cargo?: string | null;
          principal?: boolean;
          ativo?: boolean;
        };
        Relationships: [];
      };
      // ── Contas, setor 12 (0067/0068) ─────────────────────────────────────
      // 0067 -- o livro de baixas. SELADA: só `baixar_titulo`/`estornar_baixa`.
      titulo_baixas: { Row: ComoLinha<LinhaBaixa>; Insert: never; Update: never; Relationships: [] };
      // 0068 -- conciliação bancária. SELADA: só `abrir_`/`fechar_conciliacao`.
      conciliacoes: { Row: ComoLinha<LinhaConciliacao>; Insert: never; Update: never; Relationships: [] };
      // 0068 -- fatura do cartão. SELADA: só `gerar_`/`pagar_fatura_de_cartao`.
      fatura_de_cartao: { Row: ComoLinha<LinhaFaturaDeCartao>; Insert: never; Update: never; Relationships: [] };
      // 0068 -- fornecedores: CRUD comum sob policy (barreira = espaço).
      fornecedores: {
        Row: ComoLinha<Fornecedor>;
        Insert: ComoLinha<FornecedorInput & { espaco_id: string }>;
        Update: Partial<FornecedorInput>;
        Relationships: [];
      };
      // ── Painel novo (0072) ────────────────────────────────────────────────
      // Uma linha por pessoa e empresa (D7). `placar_do_dia` é `unknown` DE
      // PROPÓSITO: só `lerLinhaDePreferencias` (lib/painel/leitores.ts) o lê.
      preferencias_do_painel: {
        Row: {
          usuario_id: string;
          espaco_id: string;
          versao: number;
          ordem: string[];
          escondidos: string[];
          recolhidos: string[];
          placar_do_dia: unknown;
          atualizado_em: string;
        };
        Insert: {
          usuario_id: string;
          espaco_id: string;
          ordem?: string[];
          escondidos?: string[];
          recolhidos?: string[];
        };
        Update: {
          ordem?: string[];
          escondidos?: string[];
          recolhidos?: string[];
        };
        Relationships: [];
      };
    };
    Views: {
      // 0068 bloco 8C -- o título com o SALDO ao lado. `security_invoker`: a
      // RLS de `transacoes` vale para quem lê. Só-leitura (grant de select).
      titulos_em_aberto: { Row: ComoLinha<LinhaTituloEmAberto>; Relationships: [] };
      // 0071 bloco C -- as duas LISTAS DE ESCOLHA (D6). NAO sao
      // `security_invoker`: o `where` proprio da view e o portao, e ele exige
      // ser membro do espaco E ter algum verbo que consome aquele cadastro.
      // `Relationships: []` de proposito: nenhum embed do PostgREST as aponta
      // -- ver o ANEXO 2 da Task 11, onde a decisao foi resolver o nome do
      // cliente NO CLIENTE (mapa id -> nome), e nao por embed de view.
      contas_para_escolha: { Row: ComoLinha<ContaParaEscolha>; Relationships: [] };
      clientes_para_escolha: { Row: ComoLinha<ClienteParaEscolha>; Relationships: [] };
      // 0071 bloco C, Task 11b -- a TERCEIRA lista de escolha. Mesma doutrina
      // das duas acima; `Relationships: []` pelo mesmo motivo: a lista de
      // pedidos resolve o contrato por um MAPA `pedido_id -> contrato`
      // (`useContratosPorPedido`), e nao por embed.
      contratos_para_escolha: { Row: ComoLinha<ContratoParaEscolha>; Relationships: [] };
      // 0064 -- a FILA. `security_invoker`: a RLS de `chamados` vale para quem lê.
      chamados_com_sla: {
        Row: LinhaChamado & {
          status_efetivo: StatusChamado;
          sla_resposta: EstadoDeSla | null;
          sla_resolucao: EstadoDeSla | null;
        };
        Relationships: [
          {
            foreignKeyName: 'fk_chamado_cliente';
            columns: ['espaco_id', 'cliente_id'];
            isOneToOne: false;
            referencedRelation: 'clientes';
            referencedColumns: ['espaco_id', 'id'];
          },
          {
            foreignKeyName: 'fk_chamado_contato';
            columns: ['espaco_id', 'contato_id'];
            isOneToOne: false;
            referencedRelation: 'cliente_contatos';
            referencedColumns: ['espaco_id', 'id'];
          },
          {
            foreignKeyName: 'fk_chamado_setor';
            columns: ['espaco_id', 'setor_id'];
            isOneToOne: false;
            referencedRelation: 'setores';
            referencedColumns: ['espaco_id', 'id'];
          },
        ];
      };
    };
    // As RPCs `security definer` que a UI chama. Só entram aqui as que o
    // cliente EXECUTA — as funções de policy (`espacos_meus()` etc.) não têm
    // grant para `authenticated` chamar por PostgREST e não pertencem a esta
    // lista. Datas viajam como string ISO (`YYYY-MM-DD`), uuid como string.
    Functions: {
      /** 0021 — único caminho de escrita de `perfis.cpf`. Devolve o CPF normalizado. */
      definir_cpf: {
        Args: { p_cpf: string; p_data_nascimento?: string | null };
        Returns: string;
      };
      /**
       * 0022 + v2 na 0024 (com seed de categorias PJ). v4 na 0029: CNPJ passa a
       * ser OBRIGATÓRIO (o app nunca deveria mandar `null`/vazio — o tipo aqui
       * reflete isso). Devolve o id do espaço criado.
       */
      criar_espaco_empresa: {
        Args: { p_nome: string; p_cnpj: string };
        Returns: string;
      };
      /**
       * 0022, com quatro colunas a mais na 0035 (`setor_nome`, `cargo_nome`,
       * `escopo`, `ativo`). É a razão de não existir policy de leitura
       * cruzada em `perfis`; ver `MembroDoEspaco`.
       */
      membros_do_espaco: {
        Args: { p_espaco: string };
        Returns: MembroDoEspaco[];
      };
      /**
       * 0035 (Task 6, achado C2) — troca cargo/setor de um membro que já
       * existe. Só o dono do espaço consegue (`espacos_meus_como_dono()`);
       * é RPC, não UPDATE direto em `espaco_membros`, para o membro nunca
       * poder editar o próprio vínculo. `p_cargo`/`p_setor` nulos limpam a
       * atribuição — cargo/setor de OUTRO espaço são barrados pela FK
       * composta da 0031 (`23503`), não por esta RPC.
       */
      definir_cargo_do_membro: {
        Args: { p_espaco: string; p_usuario: string; p_cargo: string | null; p_setor: string | null };
        Returns: void;
      };
      /**
       * 0036 (Task 8) — desliga (`ativo = false`) ou religa (`ativo = true`)
       * um membro sem apagar o vínculo. Só o dono consegue; recusa tocar a
       * linha do próprio dono (`22023`) — raciocínio completo no cabeçalho
       * de `supabase/migrations/0036_desligar_membro.sql`.
       */
      definir_ativo_do_membro: {
        Args: { p_espaco: string; p_usuario: string; p_ativo: boolean };
        Returns: void;
      };
      /**
       * 0032 — espaços onde o chamador é DONO ou tem o verbo pedido (o ramo
       * `papel = 'dono'` curto-circuita dentro da função). Até a Task 10 só a
       * Edge Function `criar-funcionario` chamava esta RPC (com `service_role`
       * substituído pelo cliente do usuário) — `lib/services/vinculo.ts` é o
       * primeiro chamador do lado do CLIENTE. `setof uuid` escalar: o
       * PostgREST serializa como lista de strings.
       */
      espacos_onde_posso: {
        Args: { p_permissao: Permissao };
        Returns: string[];
      };
      /**
       * 0039 Bloco D (Task 5) — apaga o VÍNCULO (`espaco_membros`), nunca a
       * conta (`auth.users`). Dono OU quem tem `gerir_pessoas` neste espaço,
       * dentro do limite de `pode_outorgar_cargo` sobre o vínculo ATUAL do
       * alvo. `security definer`: a policy `espaco_membros_delete` (dono-only,
       * 0024) continua valendo para um DELETE direto do cliente, mas o
       * caminho do produto é esta RPC. Levanta `P0002` se `p_usuario` não for
       * membro de `p_espaco` — nunca sucesso mudo.
       */
      remover_membro_do_espaco: {
        Args: { p_espaco: string; p_usuario: string };
        Returns: void;
      };
      /**
       * 0054 (fase Vendas, Bloco E) — aprova um rascunho: recalcula o total no
       * servidor, materializa `pedido_parcelas` e cria UMA transação de entrada
       * pendente por parcela. `security definer`, oito guardas de alçada/setor/
       * premissa. Devolve o NÚMERO carimbado do pedido — não booleano/void, o
       * chamador precisa de um fato conferível de volta.
       * `services/pedidos.ts` retenta UMA vez em `23505` (colisão de
       * `uq_pedidos_numero` sob aprovações concorrentes).
       */
      aprovar_pedido: {
        Args: { p_pedido: string };
        Returns: number;
      };
      /**
       * 0054 (fase Vendas, Bloco F) — cancela um pedido APROVADO e apaga as
       * transações pendentes que ele gerou. `security definer`, mesma alçada e
       * mesmo alcance de setor de `aprovar_pedido`. Devolve QUANTAS transações
       * foram apagadas (inteiro, zero é resposta legítima) — não boolean/void.
       */
      cancelar_pedido: {
        Args: { p_pedido: string };
        Returns: number;
      };
      /**
       * 0055 (fase Vendas 2, Bloco F, microprocesso `5.7`) — cria UM projeto a
       * partir de um pedido APROVADO e grava o vínculo em `pedido_projetos`.
       * `security definer`, duas pernas de alçada (dono OU `aprovar_desconto`)
       * mais o alcance de setor. Devolve o id do projeto — novo, ou o já
       * existente no clique duplo (noop deliberado, não silencioso).
       */
      abrir_projeto_do_pedido: {
        Args: { p_pedido: string };
        Returns: string;
      };
      /**
       * 0055 (fase Vendas 2, Bloco G, microprocesso `5.6`) — as apurações de
       * comissão do espaço, com `liberado` DERIVADO das parcelas já recebidas
       * (D3) — nunca gravado, calculado uma única vez dentro desta função.
       * `security definer`: um vendedor de escopo `proprios` não vê as
       * transações do próprio pedido, então o `liberado` calculado no cliente
       * seria sempre zero para exatamente a pessoa cujo dinheiro está em
       * jogo. `liberado` NUNCA é nulo (`coalesce` no banco).
       */
      comissoes_do_espaco: {
        Args: { p_espaco: string };
        Returns: LinhaDeComissao[];
      };
      /**
       * 0057 (fase Contratos 1, Bloco F, `6.1` caminho A da D1) — gera UM
       * contrato em rascunho a partir de um pedido APROVADO. `security
       * definer`. Devolve o id — novo, ou o já existente no clique duplo
       * (noop deliberado, molde de `abrir_projeto_do_pedido`). NÃO aprova
       * nada. Chamada em `services/pedidos.ts` (T4).
       */
      criar_contrato_do_pedido: {
        Args: { p_pedido: string };
        Returns: string;
      };
      /**
       * 0057 (Bloco F, `6.2`) — os DOIS desfechos da análise numa função só.
       * `p_aprovado` é `boolean`, NUNCA `undefined`/nulo na chamada — a
       * guarda 7 recusa nulo com `22023`. Aprovado carimba `numero` por
       * espaço (colisão concorrente devolve `23505` sob `uq_contratos_numero`
       * — `services/contratos.ts` retenta UMA vez, molde de `aprovarPedido`).
       * `security definer`.
       */
      analisar_contrato: {
        Args: { p_contrato: string; p_aprovado: boolean; p_parecer: string };
        Returns: void;
      };
      /**
       * 0057 (Bloco F, `6.3`, D2 sem provedor) — registra a assinatura de UMA
       * parte, idempotente por construção (PK `(espaco_id, contrato_id,
       * parte)`). `security definer`. Devolve o `status` RESULTANTE do
       * contrato (não um genérico `text`) — vira `'vigente'` quando as duas
       * partes já assinaram.
       */
      registrar_assinatura_de_contrato: {
        Args: {
          p_contrato: string;
          p_parte: string;
          p_nome: string;
          p_via: string;
          p_assinado_em: string;
          p_arquivo: string | null;
          p_observacao: string | null;
        };
        Returns: StatusContrato;
      };
      /**
       * 0057 (Bloco F, `6.7`, o aviso) — registra a INTENÇÃO de encerrar numa
       * data futura, sem mudar `status` nem `encerrado_em`. `security
       * definer`. 🔴 **NENHUM dos quatro parâmetros tem `default`** — o
       * PostgREST resolve a sobrecarga pelo CONJUNTO DE NOMES que o corpo
       * traz, então toda chamada manda os quatro nomeados. `p_data` NULA é a
       * ÚNICA exceção da doutrina do nulo desta fase (§8.3 da spec):
       * desfaz o aviso — por isso `p_motivo` e `p_obrigacoes` também aceitam
       * `null` aqui (o modo de desfazer manda os dois nulos e a guarda 6 nem
       * chega a olhá-los). `desfazerAvisoDeEncerramento`
       * (`services/contratos.ts`) é a ÚNICA chamadora que envia `p_data: null`.
       */
      programar_encerramento: {
        Args: {
          p_contrato: string;
          p_motivo: string | null;
          p_data: string | null;
          p_obrigacoes: string | null;
        };
        Returns: void;
      };
      /**
       * 0057 (Bloco F, `6.7`, o desfecho, D3) — grava `'encerrado'` quando o
       * contrato já vigorou e `'cancelado'` quando nunca vigorou (a distinção
       * é do domínio, não da tela). `security definer`. `p_obrigacoes` é
       * nullable (nenhuma guarda a exige); `p_motivo`/`p_data` são
       * obrigatórios — a guarda 6/7 recusa nulo com `22023`.
       */
      encerrar_contrato: {
        Args: {
          p_contrato: string;
          p_motivo: string;
          p_data: string;
          p_obrigacoes: string | null;
        };
        Returns: number;
      };
      /**
       * 0058 (Bloco D, `6.5`) — registra um aditivo e aplica o efeito NO ATO,
       * mesmo com vigência futura (não há agendador -- dívida 180). Devolve o
       * NÚMERO do aditivo (por contrato, não por espaço). `security definer`.
       * OS OITO PRIMEIROS não têm `default`; os CINCO do pacote, desde a 0064,
       * têm `default null` -- o aditivo que não mexe no pacote manda só os oito.
       */
      registrar_aditivo_de_contrato: {
        Args: {
          p_contrato: string;
          p_tipo: string;
          p_percentual: number | null;
          p_valor_novo: number | null;
          p_data_fim_nova: string | null;
          p_vigencia: string;
          p_indice: string | null;
          p_observacao: string | null;
          // 0064 -- o pacote de horas por aditivo de ESCOPO (Bloco D + T6).
          // Só entram na chamada quando `entrada.pacote` não for nulo.
          p_politica_sla?: string | null;
          p_horas_franquia_periodo?: number | null;
          p_saldo_teto_percentual?: number | null;
          p_saldo_validade_periodos?: number | null;
          p_valor_hora_excedente?: number | null;
        };
        Returns: number;
      };
      /**
       * 0058 (Bloco E, `6.6`) — gera o plano de cobrança do contrato, uma
       * linha por competência. Regerar CANCELA as vivas não faturadas e
       * recria (B6). Devolve QUANTAS foram geradas (teto de 120, dívida 170).
       * `security definer`.
       */
      gerar_plano_de_cobranca: {
        Args: { p_contrato: string; p_primeira_competencia: string };
        Returns: number;
      };
      // ── Faturamento (0060, `10.4`/`10.5`/N6) ───────────────────────────────
      /**
       * 0060 (Bloco H2, `8.6`, N6) -- SÓ LÊ: mesmas dez guardas compartilhadas
       * e a MESMA `montar_linhas_de_fatura` que `emitir_fatura` chama --
       * garantia estrutural de que a prévia não diverge da emissão. Não
       * numera, não grava, não carimba, não reserva e não trava linha
       * nenhuma. `security definer`.
       */
      previa_de_fatura: {
        Args: {
          p_cliente: string;
          p_cobrancas: string[] | null;
          p_itens_avulsos: FaturaItemAvulso[] | null;
          p_vencimento: string;
          // 0064 -- as horas selecionadas (fechamentos excedentes e apontamentos
          // de tempo e material), com `default '{}'` no banco: só entram na
          // chamada quando a lista não for vazia (degradação, T7).
          p_fechamentos?: string[];
          p_apontamentos?: string[];
        };
        Returns: PreviaDeFatura;
      };
      /**
       * 0060 (Bloco F, `10.4`, D2+N4+D3) -- emite a fatura do CLIENTE (N5):
       * trava a linha do cliente, roda as dez guardas compartilhadas mais as
       * suas duas (`p_conta`, `p_contrato_origem`), numera por espaço, grava
       * a fatura já com o total, cria UM título a receber por
       * `(vencimento, setor_id)` e roda a D3 por contrato. `security
       * definer`. DOZE guardas, DEZOITO mensagens de `22023`.
       */
      emitir_fatura: {
        Args: {
          p_cliente: string;
          p_conta: string;
          p_cobrancas: string[] | null;
          p_itens_avulsos: FaturaItemAvulso[] | null;
          p_vencimento: string;
          p_observacao: string | null;
          p_contrato_origem: string | null;
          // 0064 -- idem `previa_de_fatura`: só entram quando não vazios.
          p_fechamentos?: string[];
          p_apontamentos?: string[];
        };
        Returns: ResultadoEmissaoDeFatura;
      };
      /**
       * 0060 (Bloco G, `9.2`) -- o VOID: só alcança fatura sem título
       * recebido e sem crédito nenhum. Apaga TODOS os títulos, descarimba
       * TODAS as cobranças e marca `cancelada`. Devolve QUANTAS cobranças
       * voltaram ao plano. `security definer`.
       */
      cancelar_fatura: {
        Args: { p_fatura: string; p_motivo: string };
        Returns: number;
      };
      /**
       * 0060 (Bloco H, `10.5`) -- nota de crédito sobre UM título de uma
       * fatura emitida (N4). QUATRO efeitos possíveis
       * (`titulo_reduzido`/`titulo_removido`/`devolucao_criada`/`sem_titulo`).
       * `security definer`. 🔴 `saldo_do_titulo` é `number | null` -- NULO no
       * efeito `sem_titulo` (a chave existe, o valor não); `saldo_da_fatura`
       * é `number` puro, porque a fatura sempre existe.
       */
      emitir_credito_de_fatura: {
        Args: { p_fatura: string; p_titulo: string | null; p_valor: number; p_motivo: string };
        Returns: ResultadoCreditoDeFatura;
      };
      // ── Fiscal (0062, setor 11) ─────────────────────────────────────────────
      /**
       * 0062 (Bloco H1, `11.1`) -- a ÚNICA porta de escrita de
       * `parametros_fiscais`, SELADA e APPEND-ONLY (não há UPDATE: uma
       * vigência nova SUCEDE a anterior, nunca a substitui). `security
       * definer`, DOZE guardas na ordem exata -- a 7 recusa vigência
       * retroativa sobre fatura já apurada. Devolve o `id` da linha criada.
       */
      definir_parametros_fiscais: {
        Args: { p_espaco: string; p_vigencia: string; p_regime: string; p_valores: ValoresFiscais | null };
        Returns: string;
      };
      /**
       * 0062 (Bloco H2, `4.9.1`) -- `stable`: SÓ LÊ, nunca escreve em lugar
       * nenhum. Simula os tributos de um documento hipotético ANTES de a
       * vigência existir -- `p_parametros` nulo lê a vigência EM VIGOR;
       * preenchido, simula uma vigência que ainda não foi gravada
       * (`parametro_id` sai NULO nesse caso). `security definer`, com a
       * MESMA `calcular_tributos_da_fatura` que `emitir_fatura`/
       * `previa_de_fatura` chamam -- as guardas de parâmetro ausente e
       * tomador indefinido chegam por HERANÇA, não são reescritas aqui.
       * 🔴 `p_base_por_titulo` chega SEM arredondamento nenhum -- a função só
       * arredonda `liquido_previsto`, nunca a base; é `previaFiscal`
       * (`services/fiscal.ts`) quem garante DUAS CASAS antes de mandar.
       */
      previa_fiscal: {
        Args: {
          p_espaco: string;
          p_parametros: ValoresFiscais | null;
          p_base_por_titulo: BasePorTitulo[] | null;
          p_total: number;
          p_cliente: string | null;
          p_data: string;
        };
        Returns: PreviaFiscal;
      };
      /**
       * 0062 (Bloco H3, `4.5`, decisão de 08/09) -- a ÚNICA porta de gravação
       * de `cliente_documentos`, para todo mundo (não só para quem escreve
       * às cegas). MEDIDO no caso 36 (T3): pela via direta do PostgREST,
       * quem tem `gerir_clientes` e não tem escopo `tudo` CRIA documento e
       * NÃO SUBSTITUI -- comando que LÊ coluna (o `where`, o `returning`, o
       * `on conflict`) exige `select`, e a RLS de `select` filtra a linha.
       * `security definer` DESLIGA a RLS -- a checagem interna É a
       * fronteira, com o MESMO predicado das duas policies de escrita.
       * `returns void`: o valor NUNCA volta a quem chamou. `p_espaco` NÃO
       * existe nesta assinatura -- é DERIVADO do cliente, nunca recebido por
       * parâmetro (mandá-lo daqui reabriria o buraco que a spec fechou).
       */
      gravar_documento_de_cliente: {
        Args: { p_cliente: string; p_documento: string; p_tipo: string };
        Returns: void;
      };
      // ── Suporte fase 1 (0064) -- o ciclo do chamado (T4) ───────────────────
      /**
       * 5.1/5.4 -- abre um chamado (`p_continuacao_de` nulo) ou uma
       * CONTINUAÇÃO (`p_continuacao_de` preenchido, que copia cliente/contato/
       * setor/contrato do encerrado e recusa os quatro campos copiados).
       * `security definer`. Devolve o `id` do chamado criado.
       */
      abrir_chamado: {
        Args: {
          p_cliente: string | null;
          p_contato: string | null;
          p_novo_contato: NovoContatoChamado | null;
          p_contrato: string | null;
          p_setor: string | null;
          p_origem: OrigemChamado;
          p_prioridade: PrioridadeChamado | null;
          p_titulo: string;
          p_descricao: string;
          p_categoria: string | null;
          p_faturavel: boolean | null;
          p_continuacao_de: string | null;
        };
        Returns: string;
      };
      /** 5.1 -- registra resposta ao cliente ou nota interna. SÓ a resposta pública cumpre a primeira resposta. Devolve o `id` da interação. */
      responder_chamado: {
        Args: { p_chamado: string; p_texto: string; p_publica: boolean };
        Returns: string;
      };
      /** 5.2 -- as DUAS transições da pausa (`em_atendimento` ⇄ `aguardando_cliente`); resolver/homologar/reabrir/cancelar têm ação própria. */
      mudar_status_chamado: {
        Args: { p_chamado: string; p_status: 'em_atendimento' | 'aguardando_cliente'; p_texto: string | null };
        Returns: void;
      };
      /** 5.3 -- muda o nível de atendimento; `p_responsavel` nulo é dado (não troca). */
      escalonar_chamado: {
        Args: { p_chamado: string; p_nivel: NivelAtendimento; p_motivo: string; p_responsavel: string | null };
        Returns: void;
      };
      /** 8.3 -- `p_responsavel` nulo devolve o chamado à fila ("sem responsável"). */
      atribuir_chamado: {
        Args: { p_chamado: string; p_responsavel: string | null };
        Returns: void;
      };
      /** 1.3 -- atribui a si o não atribuído que vence primeiro (`skip locked`). `null` quando a fila está vazia. */
      pegar_proximo_chamado: {
        Args: { p_setor: string };
        Returns: string | null;
      };
      /** 6.5 -- recalcula os vencimentos pelo snapshot, PRESERVANDO a pausa. */
      mudar_prioridade_chamado: {
        Args: { p_chamado: string; p_prioridade: PrioridadeChamado; p_texto: string | null };
        Returns: void;
      };
      /** 8.5 -- solução obrigatória; exige ao menos uma resposta pública antes. */
      resolver_chamado: {
        Args: { p_chamado: string; p_solucao: string };
        Returns: void;
      };
      /** 8.5/4.2 -- o ATO de o cliente confirmar a solução. Encerra o chamado. */
      homologar_chamado: {
        Args: { p_chamado: string; p_contato: string; p_via: OrigemChamado };
        Returns: void;
      };
      /** 5.4 -- só dentro de `dias_para_encerrar`. Volta a `em_atendimento` e recalcula a resolução. */
      reabrir_chamado: {
        Args: { p_chamado: string; p_motivo: string };
        Returns: void;
      };
      /** 5.1 -- exige `gerir_suporte`; recusa com apontamento travado por fechamento ou fatura. */
      cancelar_chamado: {
        Args: { p_chamado: string; p_motivo: string };
        Returns: void;
      };
      // ── Suporte fase 1 (0064) -- expediente, SLA e configuração (T4) ───────
      /** 4.5 -- cria (`p_id` nulo) ou edita um calendário. Um padrão só por espaço. Devolve o `id`. */
      salvar_calendario: {
        Args: {
          p_espaco: string;
          p_id: string | null;
          p_nome: string;
          p_fuso: string;
          p_janelas: JanelasDeExpediente;
          p_padrao: boolean | null;
        };
        Returns: string;
      };
      /** 4.5 -- upsert por `(calendario_id, data)`. Devolve o `id`. */
      salvar_feriado: {
        Args: { p_calendario: string; p_data: string; p_descricao: string };
        Returns: string;
      };
      remover_feriado: {
        Args: { p_feriado: string };
        Returns: void;
      };
      /** 4.6/5.1 -- as QUATRO prioridades sempre juntas. Devolve o `id` da política. */
      salvar_politica_sla: {
        // `p_metas` chega de `Object.fromEntries` do lado do chamador (índice
        // dinâmico por prioridade) -- `Record<string, ...>`, não o tipo com as
        // QUATRO chaves literais: exigir as literais aqui obrigaria um `as`
        // no chamador, e a guarda "exatamente quatro chaves" já é do banco.
        Args: { p_espaco: string; p_politica: PoliticaSlaEntrada; p_metas: Record<string, MetaSlaEntrada> };
        Returns: string;
      };
      /** 4.4 -- `p_valor_hora_avulsa` nulo É DADO: tempo sem contrato não faturável até o dono informar. */
      definir_configuracao_suporte: {
        Args: { p_espaco: string; p_valor_hora_avulsa: number | null };
        Returns: void;
      };
      /** 9.5 -- "um chamado urgente aberto agora vence em ...". Lê a política VIVA. */
      previa_de_vencimentos: {
        Args: { p_politica: string; p_inicio: string | null };
        Returns: PreviaDeVencimentosRetorno;
      };
      // ── Suporte fase 1 (0064) -- apontamento e horas (T5) ───────────────────
      /** 7.1 -- aponta tempo num chamado. Chamado não faturável FORÇA o apontamento não faturável. Devolve o `id`. */
      apontar: {
        Args: { p_chamado: string; p_data: string; p_minutos: number; p_descricao: string; p_faturavel: boolean };
        Returns: string;
      };
      /** 7.1 -- só quem apontou, só destravado (sem fechamento nem fatura). */
      corrigir_apontamento: {
        Args: { p_apontamento: string; p_data: string; p_minutos: number; p_descricao: string; p_faturavel: boolean };
        Returns: void;
      };
      excluir_apontamento: {
        Args: { p_apontamento: string };
        Returns: void;
      };
      /** 7.2 -- a barra do consumo: período fechado devolve a FOTO, aberto devolve a PROJEÇÃO. */
      consumo_de_horas: {
        Args: { p_contrato: string; p_referencia: string };
        Returns: ConsumoDeHorasRetorno;
      };
      /** 7.4 -- ato humano (sem agendador). Não se pula período. Devolve o `id` do fechamento. */
      fechar_periodo_de_horas: {
        Args: { p_contrato: string; p_periodo_inicio: string };
        Returns: string;
      };
      /** 7.5 -- exige `gerir_contratos` E `gerir_suporte`. Recusa período já faturado ou não o mais recente. */
      reabrir_fechamento: {
        Args: { p_fechamento: string; p_motivo: string };
        Returns: void;
      };
      /** 7.4 -- os períodos terminados que ainda não estão fechados, em ordem. */
      periodos_a_fechar: {
        Args: { p_contrato: string };
        Returns: PeriodoAFecharRetorno[];
      };
      /** 9.4 -- a fonte do diálogo de emissão: excedentes de pacote e atendimentos avulsos pendentes. */
      horas_a_faturar: {
        Args: { p_espaco: string };
        Returns: HorasAFaturarRetorno;
      };
      // ── Contas, setor 12 (0067/0068) ────────────────────────────────────────
      /**
       * 12.1/12.3 (0067) -- registra uma baixa. 🔴 `p_data` nulo = hoje no
       * calendário do ESPAÇO, resolvido pelo banco (`coalesce(p_data,
       * hoje_no_espaco(...))`); o cliente nunca manda `new Date()`.
       */
      baixar_titulo: {
        Args: {
          p_transacao: string;
          p_valor: number;
          p_data: string | null;
          p_conta: string;
          p_juros?: number;
          p_multa?: number;
          p_desconto?: number;
          p_origem?: string;
          p_fitid?: string | null;
        };
        Returns: BaixarTituloRetorno;
      };
      /** 12.1/12.3 (0067) -- desfaz uma baixa pelo id da BAIXA. Conciliação fechada recusa com 55000. */
      estornar_baixa: {
        Args: { p_baixa: string };
        Returns: EstornarBaixaRetorno;
      };
      /** 12.4 (0068) -- abre a conciliação de uma conta numa data. Devolve o `id`. */
      abrir_conciliacao: {
        Args: { p_conta: string; p_data: string; p_saldo_banco: number };
        Returns: string;
      };
      /** 12.4 (0068) -- recalcula o saldo do sistema e fecha. Não se refaz. */
      fechar_conciliacao: {
        Args: { p_conciliacao: string };
        Returns: FecharConciliacaoRetorno;
      };
      /** 12.5 (0068) -- gera (ou devolve) a fatura do ciclo do cartão. Devolve o `id`. */
      gerar_fatura_de_cartao: {
        Args: { p_conta: string; p_referencia: string };
        Returns: string;
      };
      /** 12.5 (0068) -- o dia `p_dia` do mês de `p_referencia`, normalizado ao mês. `immutable`, `date`. */
      ciclo_do_cartao: {
        Args: { p_dia: number; p_referencia: string };
        Returns: string | null;
      };
      /** 12.5 (0068) -- transferência entre contas: as duas pernas nascem juntas. */
      transferir_entre_contas: {
        Args: { p_origem: string; p_destino: string; p_valor: number; p_data: string; p_descricao: string };
        Returns: TransferenciaRetorno;
      };
      /** 12.5 (0068) -- paga a fatura como transferência E carimba `paga_em`. O valor é o `total` lido no banco. */
      pagar_fatura_de_cartao: {
        Args: { p_fatura: string; p_conta_origem: string; p_data: string };
        Returns: TransferenciaRetorno;
      };
      /** 12.5 (0068, bloco 8B) -- saldo efetivado e projetado por conta. */
      /** 12.4 (0068, bloco 6) -- saldo efetivado de UMA conta ate uma data; o extrato le o anterior e o final. */
      saldo_efetivado_da_conta: {
        Args: { p_conta: string; p_ate: string };
        Returns: number | string;
      };
      posicao_de_caixa: {
        Args: { p_espaco: string };
        Returns: PosicaoDeCaixaRetorno[];
      };
      /** 12.1/12.3 (0068, bloco 8B) -- os baldes de vencimento, somados sobre o SALDO. */
      titulos_por_faixa: {
        Args: { p_espaco: string; p_tipo: Transacao['tipo'] };
        Returns: TitulosPorFaixaRetorno[];
      };
      /** 12.5 (0068, bloco 8B) -- fluxo de caixa projetado, 1 a 104 semanas. */
      projecao_de_caixa: {
        Args: { p_espaco: string; p_semanas: number };
        Returns: ProjecaoDeCaixaRetorno[];
      };
      // ── Painel novo (0072/0073) ──────────────────────────────────────────
      // As dez devolvem `jsonb`, e `Returns` é `unknown` DE PROPÓSITO: a forma é
      // conferida por `lib/painel/leitores.ts` e nenhum `as` existe sobre o
      // retorno (sonda de compilação, docs/HARNESS.md §4).
      /** 12.5/2.5/2.3 (0073) -- o bloco 1 e o bloco Resultado. */
      totais_do_painel: { Args: { p_espaco: string; p_competencia: string }; Returns: unknown };
      /** 12.5/2.5 (0074) -- o hero: caixa REALIZADO do mes e o previsto. */
      fluxo_de_caixa_do_painel: { Args: { p_espaco: string; p_competencia: string }; Returns: unknown };
      /** 2.3 (0073) -- gasto por setor; exige ver_dre_analises. */
      gasto_por_setor: { Args: { p_espaco: string; p_de: string; p_ate: string }; Returns: unknown };
      /** 2.1/2.6 (0073) -- orçado × realizado por centro. */
      orcado_versus_realizado: { Args: { p_espaco: string; p_competencia: string }; Returns: unknown };
      /** 12.1-12.5 (0073) -- o bloco Caixa e os itens de Contas do Hoje. */
      resumo_de_contas: { Args: { p_espaco: string }; Returns: unknown };
      /** 4.2/4.7 (0073) -- o bloco Comercial. */
      resumo_comercial: { Args: { p_espaco: string; p_competencia: string }; Returns: unknown };
      /** 5.1/5.3/5.6 (0073) -- o bloco Vendas. */
      resumo_de_vendas: { Args: { p_espaco: string; p_competencia: string }; Returns: unknown };
      /** 6.2/6.4/9.3 (0073) -- o bloco Contratos. */
      resumo_de_contratos: { Args: { p_espaco: string }; Returns: unknown };
      /** 10.2/10.4/8.6 (0073) -- o bloco Faturamento. */
      resumo_de_faturamento: { Args: { p_espaco: string; p_competencia: string }; Returns: unknown };
      /** 8.2/8.3 (0073) -- o bloco Suporte. */
      resumo_de_suporte: { Args: { p_espaco: string; p_competencia: string }; Returns: unknown };
      /** D21 (0072) -- grava o placar do dia, unindo com o que já está gravado. */
      registrar_placar_do_hoje: { Args: { p_espaco: string; p_vistas: string[]; p_zeradas: string[] }; Returns: unknown };
    };
    Enums: {
      tipo_conta: Conta['tipo'];
      tipo_categoria: Categoria['tipo'];
      tipo_transacao: Transacao['tipo'];
      origem_transacao: Transacao['origem'];
      status_meta: Meta['status'];
      papel_mensagem: Mensagem['papel'];
      classe_ativo: Ativo['classe'];
      papel_espaco: PapelEspaco;
      // 0030 — os dois enums da hierarquia. A lista de valores mora em
      // `lib/permissoes.ts`, e o spec dela cobra a ordem contra a migration.
      escopo_cargo: Escopo;
      permissao_cargo: Permissao;
      // 0054 — a ORDEM espelha `STATUS_PEDIDO` de `lib/vendas.ts`, valor a valor.
      status_pedido: StatusPedido;
      // 0057 — a ORDEM espelha `StatusContrato` de `lib/contratos.ts`, valor a valor.
      status_contrato: StatusContrato;
      // 0062 — os dois enums da fase Fiscal.
      regime_tributario: RegimeTributario;
      tributo_fiscal: TributoFiscal;
    };
    CompositeTypes: Record<string, never>;
  };
}
