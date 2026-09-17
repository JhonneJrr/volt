/**
 * Dados MOCK da aba Gastos — usados enquanto o Supabase não está plugado.
 *
 * Esta é a "fonte de dados" temporária. A página nunca importa este arquivo
 * diretamente: consome tudo através do hook `useGastosData`, que hoje devolve
 * estes mocks e amanhã passará a devolver os dados reais (hooks de `lib/hooks`)
 * sem que a UI precise mudar. Mantenha o formato alinhado aos tipos em `types/`.
 */
import type { Categoria, Conta, Orcamento, Transacao } from '../../types';

const USUARIO_MOCK = 'usuario-mock';
/** Espaço pessoal reusa o uuid do usuário (migration 0022/0024). */
const ESPACO_MOCK = USUARIO_MOCK;
const AGORA = '2026-07-10T12:00:00.000Z';

/** Ícone (emoji) por categoria — o design-system usa nomes de ícone lucide no
 * futuro; aqui, para o mock, um emoji é suficiente e não adiciona dependência. */
export const ICONE_CATEGORIA: Record<string, string> = {
  'cat-mercado': '🛒',
  'cat-alimentacao': '🍔',
  'cat-transporte': '🚗',
  'cat-moradia': '🏠',
  'cat-lazer': '🎬',
  'cat-saude': '💊',
  'cat-assinaturas': '📺',
  'cat-contas': '🧾',
  'cat-compras': '🛍️',
};

function categoria(id: string, nome: string, cor: string): Categoria {
  return {
    id,
    espaco_id: ESPACO_MOCK,
    criado_em: AGORA,
    atualizado_em: AGORA,
    nome,
    icone: ICONE_CATEGORIA[id] ?? '🏷️',
    cor,
    tipo: 'despesa',
    arquivada: false,
    setor_id: null,
  };
}

export const categoriasMock: Categoria[] = [
  categoria('cat-mercado', 'Mercado', '#5A9E4B'),
  categoria('cat-alimentacao', 'Alimentação', '#E8663C'),
  categoria('cat-transporte', 'Transporte', '#4C6FE0'),
  categoria('cat-moradia', 'Moradia', '#7C6FE8'),
  categoria('cat-lazer', 'Lazer', '#E0A02E'),
  categoria('cat-saude', 'Saúde', '#12A594'),
  categoria('cat-assinaturas', 'Assinaturas', '#8A7355'),
  categoria('cat-contas', 'Contas', '#D65763'),
  categoria('cat-compras', 'Compras', '#C6538C'),
];

function conta(
  id: string,
  nome: string,
  tipo: Conta['tipo'],
  instituicao: string | null,
): Conta {
  return {
    id,
    espaco_id: ESPACO_MOCK,
    criado_em: AGORA,
    atualizado_em: AGORA,
    nome,
    tipo,
    instituicao,
    cor: null,
    icone: null,
    saldo_inicial: 0,
    incluir_no_saldo_geral: tipo !== 'cartao',
    arquivada: false,
  };
}

export const contasMock: Conta[] = [
  conta('conta-nubank', 'Nubank', 'banco', 'Nubank'),
  conta('conta-carteira', 'Carteira', 'carteira', null),
  conta('conta-cartao', 'Cartão Inter', 'cartao', 'Inter'),
];

function orcamento(categoria_id: string, limite: number): Orcamento {
  return {
    id: `orc-${categoria_id}`,
    espaco_id: ESPACO_MOCK,
    criado_em: AGORA,
    atualizado_em: AGORA,
    categoria_id,
    mes_referencia: '2026-07',
    limite,
    setor_id: null,
  };
}

export const orcamentosMock: Orcamento[] = [
  orcamento('cat-mercado', 1200),
  orcamento('cat-alimentacao', 600),
  orcamento('cat-transporte', 400),
  orcamento('cat-lazer', 350),
  orcamento('cat-saude', 300),
  orcamento('cat-assinaturas', 150),
  orcamento('cat-contas', 900),
];

type GastoSeed = {
  data: string;
  valor: number;
  descricao: string;
  categoria_id: string;
  conta_id: string;
  origem?: Transacao['origem'];
};

let seq = 0;
function gasto(seed: GastoSeed): Transacao {
  seq += 1;
  return {
    id: `tx-${String(seq).padStart(3, '0')}`,
    espaco_id: ESPACO_MOCK,
    criado_por: USUARIO_MOCK,
    criado_em: `${seed.data}T09:00:00.000Z`,
    atualizado_em: `${seed.data}T09:00:00.000Z`,
    conta_id: seed.conta_id,
    categoria_id: seed.categoria_id,
    valor: seed.valor,
    tipo: 'saida',
    descricao: seed.descricao,
    data: seed.data,
    origem: seed.origem ?? 'manual',
    origem_metadata: null,
    boleto_url: null,
    efetivada: true,
    // `null`: este mock é sempre o espaço PESSOAL de `ESPACO_MOCK` — setor
    // nulo é o estado correto lá (migration 0031).
    setor_id: null,
    // `null`: nenhuma linha deste mock é perna de transferência — e no espaço
    // pessoal nem existe transferência nesta fase (0068, bloco 8).
    transferencia_id: null,
  };
}

/**
 * Despesas realistas de Julho/2026 (mês corrente) + algumas de Junho/2026,
 * para a navegação de mês e a comparação "vs. mês anterior" terem substância.
 */
export const transacoesMock: Transacao[] = [
  // ---- Julho 2026 ----
  gasto({ data: '2026-07-01', valor: 89.9, descricao: 'Netflix', categoria_id: 'cat-assinaturas', conta_id: 'conta-cartao', origem: 'notificacao' }),
  gasto({ data: '2026-07-01', valor: 1450, descricao: 'Aluguel', categoria_id: 'cat-moradia', conta_id: 'conta-nubank', origem: 'boleto' }),
  gasto({ data: '2026-07-02', valor: 327.45, descricao: 'Compra do mês — Assaí', categoria_id: 'cat-mercado', conta_id: 'conta-nubank', origem: 'notificacao' }),
  gasto({ data: '2026-07-03', valor: 42.0, descricao: 'Uber para o trabalho', categoria_id: 'cat-transporte', conta_id: 'conta-cartao', origem: 'notificacao' }),
  gasto({ data: '2026-07-03', valor: 58.7, descricao: 'Almoço no shopping', categoria_id: 'cat-alimentacao', conta_id: 'conta-cartao' }),
  gasto({ data: '2026-07-04', valor: 34.9, descricao: 'Spotify Família', categoria_id: 'cat-assinaturas', conta_id: 'conta-cartao', origem: 'notificacao' }),
  gasto({ data: '2026-07-05', valor: 120.0, descricao: 'Farmácia — remédios', categoria_id: 'cat-saude', conta_id: 'conta-nubank' }),
  gasto({ data: '2026-07-05', valor: 76.3, descricao: 'iFood — jantar', categoria_id: 'cat-alimentacao', conta_id: 'conta-cartao', origem: 'notificacao' }),
  gasto({ data: '2026-07-06', valor: 210.0, descricao: 'Conta de luz', categoria_id: 'cat-contas', conta_id: 'conta-nubank', origem: 'boleto' }),
  gasto({ data: '2026-07-07', valor: 18.5, descricao: 'Café da manhã', categoria_id: 'cat-alimentacao', conta_id: 'conta-carteira' }),
  gasto({ data: '2026-07-08', valor: 155.9, descricao: 'Ingressos cinema + pipoca', categoria_id: 'cat-lazer', conta_id: 'conta-cartao' }),
  gasto({ data: '2026-07-08', valor: 63.2, descricao: 'Gasolina', categoria_id: 'cat-transporte', conta_id: 'conta-nubank', origem: 'notificacao' }),
  gasto({ data: '2026-07-09', valor: 289.99, descricao: 'Tênis de corrida', categoria_id: 'cat-compras', conta_id: 'conta-cartao' }),
  gasto({ data: '2026-07-09', valor: 112.4, descricao: 'Feira e hortifruti', categoria_id: 'cat-mercado', conta_id: 'conta-carteira' }),
  gasto({ data: '2026-07-10', valor: 47.8, descricao: 'Padaria', categoria_id: 'cat-alimentacao', conta_id: 'conta-carteira' }),
  gasto({ data: '2026-07-10', valor: 99.0, descricao: 'Internet fibra', categoria_id: 'cat-contas', conta_id: 'conta-nubank', origem: 'boleto' }),
  gasto({ data: '2026-07-10', valor: 25.9, descricao: 'Estacionamento', categoria_id: 'cat-transporte', conta_id: 'conta-carteira' }),

  // ---- Junho 2026 (para o "vs. mês anterior") ----
  gasto({ data: '2026-06-01', valor: 1450, descricao: 'Aluguel', categoria_id: 'cat-moradia', conta_id: 'conta-nubank', origem: 'boleto' }),
  gasto({ data: '2026-06-04', valor: 412.8, descricao: 'Compra do mês — Carrefour', categoria_id: 'cat-mercado', conta_id: 'conta-nubank', origem: 'notificacao' }),
  gasto({ data: '2026-06-09', valor: 198.0, descricao: 'Conta de luz', categoria_id: 'cat-contas', conta_id: 'conta-nubank', origem: 'boleto' }),
  gasto({ data: '2026-06-12', valor: 89.9, descricao: 'Netflix', categoria_id: 'cat-assinaturas', conta_id: 'conta-cartao', origem: 'notificacao' }),
  gasto({ data: '2026-06-15', valor: 143.6, descricao: 'Jantar aniversário', categoria_id: 'cat-alimentacao', conta_id: 'conta-cartao' }),
  gasto({ data: '2026-06-22', valor: 88.4, descricao: 'Gasolina', categoria_id: 'cat-transporte', conta_id: 'conta-nubank', origem: 'notificacao' }),
  gasto({ data: '2026-06-27', valor: 320.0, descricao: 'Consulta dentista', categoria_id: 'cat-saude', conta_id: 'conta-nubank' }),
];
