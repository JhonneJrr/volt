/**
 * Dados MOCK da aba Carteira — usados enquanto o Supabase não está plugado.
 *
 * Espelha o padrão de `features/gastos/mock.ts`: esta é a "fonte de dados"
 * temporária, consumida SEMPRE através do hook `useCarteiraData` (nunca
 * importada direto pela página). Quando o Supabase entrar, o hook passa a
 * devolver os dados reais (hooks de `lib/hooks`) sem que a UI mude.
 *
 * Diferente da Gastos, a Carteira lida com ENTRADAS e saídas e com o dinheiro
 * TOTAL: por isso o mock traz contas com `saldo_inicial`, categorias de receita
 * e de despesa, e transações dos dois tipos.
 *
 * CONSOLIDAÇÃO FUTURA: hoje a Carteira tem seu próprio conjunto de contas e
 * categorias (não unificado com o mock da Gastos). Ao plugar o Supabase, ambas
 * as abas passam a ler a MESMA fonte e este arquivo é descartado.
 */
import type { Categoria, Conta, Transacao } from '../../types';
import type { PontoFluxoMensal } from '../../components/charts';

const USUARIO_MOCK = 'usuario-mock';
/** Espaço pessoal reusa o uuid do usuário (migration 0022/0024). */
const ESPACO_MOCK = USUARIO_MOCK;
const AGORA = '2026-07-11T12:00:00.000Z';

/** Ícone (emoji) por categoria — mock; o design-system usa lucide no futuro. */
export const ICONE_CATEGORIA: Record<string, string> = {
  // Receitas
  'cat-salario': '💰',
  'cat-freelance': '💻',
  'cat-rendimentos': '📈',
  'cat-reembolso': '↩️',
  'cat-presente': '🎁',
  // Despesas
  'cat-mercado': '🛒',
  'cat-alimentacao': '🍔',
  'cat-transporte': '🚗',
  'cat-moradia': '🏠',
  'cat-lazer': '🎬',
  'cat-saude': '💊',
  'cat-assinaturas': '📺',
  'cat-contas': '🧾',
};

function categoria(
  id: string,
  nome: string,
  cor: string,
  tipo: Categoria['tipo'],
): Categoria {
  return {
    id,
    espaco_id: ESPACO_MOCK,
    criado_em: AGORA,
    atualizado_em: AGORA,
    nome,
    icone: ICONE_CATEGORIA[id] ?? '🏷️',
    cor,
    tipo,
    arquivada: false,
    setor_id: null,
  };
}

/** Categorias de RECEITA (aparecem ao lançar uma entrada). */
export const categoriasReceitaMock: Categoria[] = [
  categoria('cat-salario', 'Salário', '#2FA968', 'receita'),
  categoria('cat-freelance', 'Freelance', '#12A594', 'receita'),
  categoria('cat-rendimentos', 'Rendimentos', '#4C6FE0', 'receita'),
  categoria('cat-reembolso', 'Reembolso', '#7C6FE8', 'receita'),
  categoria('cat-presente', 'Presente', '#C6538C', 'receita'),
];

/** Categorias de DESPESA (aparecem ao lançar uma saída). */
export const categoriasDespesaMock: Categoria[] = [
  categoria('cat-mercado', 'Mercado', '#5A9E4B', 'despesa'),
  categoria('cat-alimentacao', 'Alimentação', '#E8663C', 'despesa'),
  categoria('cat-transporte', 'Transporte', '#4C6FE0', 'despesa'),
  categoria('cat-moradia', 'Moradia', '#7C6FE8', 'despesa'),
  categoria('cat-lazer', 'Lazer', '#E0A02E', 'despesa'),
  categoria('cat-saude', 'Saúde', '#12A594', 'despesa'),
  categoria('cat-assinaturas', 'Assinaturas', '#8A7355', 'despesa'),
  categoria('cat-contas', 'Contas', '#D65763', 'despesa'),
];

export const categoriasMock: Categoria[] = [
  ...categoriasReceitaMock,
  ...categoriasDespesaMock,
];

function conta(
  id: string,
  nome: string,
  tipo: Conta['tipo'],
  instituicao: string | null,
  cor: string | null,
  icone: string | null,
  saldo_inicial: number,
): Conta {
  return {
    id,
    espaco_id: ESPACO_MOCK,
    criado_em: AGORA,
    atualizado_em: AGORA,
    nome,
    tipo,
    instituicao,
    cor,
    icone,
    saldo_inicial,
    incluir_no_saldo_geral: tipo !== 'cartao',
    arquivada: false,
  };
}

/**
 * Contas realistas. `saldo_inicial` representa o saldo ANTES do histórico
 * detalhado abaixo (junho/julho); o saldo atual é derivado somando as
 * transações. O cartão de crédito não entra no saldo geral (`incluir_no_saldo_geral`
 * = false) — ele acumula a fatura.
 */
export const contasMock: Conta[] = [
  conta('conta-nubank', 'Nubank', 'banco', 'Nubank', '#8A2BE2', '🏦', 4200),
  conta('conta-carteira', 'Carteira', 'carteira', null, '#5A9E4B', '👛', 320),
  conta('conta-inter', 'Cartão Inter', 'cartao', 'Inter', '#FF7A00', '💳', 0),
];

type MovSeed = {
  data: string;
  valor: number;
  tipo: Transacao['tipo'];
  descricao: string;
  categoria_id: string;
  conta_id: string;
  origem?: Transacao['origem'];
};

let seq = 0;
function mov(seed: MovSeed): Transacao {
  seq += 1;
  return {
    id: `mov-${String(seq).padStart(3, '0')}`,
    espaco_id: ESPACO_MOCK,
    criado_por: USUARIO_MOCK,
    criado_em: `${seed.data}T09:00:00.000Z`,
    atualizado_em: `${seed.data}T09:00:00.000Z`,
    conta_id: seed.conta_id,
    categoria_id: seed.categoria_id,
    valor: seed.valor,
    tipo: seed.tipo,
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
 * Movimentações detalhadas de Julho/2026 (mês corrente) e Junho/2026 (mês
 * anterior), com ENTRADAS (salário, freela…) e saídas. Meses mais antigos
 * entram apenas de forma agregada em `historicoMensalMock`, para o gráfico
 * de fluxo ter ~6 meses de substância sem inflar a lista.
 */
export const transacoesMock: Transacao[] = [
  // ---- Julho 2026 · entradas ----
  mov({ data: '2026-07-05', valor: 6800, tipo: 'entrada', descricao: 'Salário', categoria_id: 'cat-salario', conta_id: 'conta-nubank', origem: 'banco' }),
  mov({ data: '2026-07-09', valor: 1250, tipo: 'entrada', descricao: 'Freela — landing page', categoria_id: 'cat-freelance', conta_id: 'conta-nubank' }),
  mov({ data: '2026-07-02', valor: 150, tipo: 'entrada', descricao: 'Reembolso — táxi', categoria_id: 'cat-reembolso', conta_id: 'conta-carteira' }),
  mov({ data: '2026-07-07', valor: 84.32, tipo: 'entrada', descricao: 'Rendimento da conta', categoria_id: 'cat-rendimentos', conta_id: 'conta-nubank', origem: 'banco' }),

  // ---- Julho 2026 · saídas ----
  mov({ data: '2026-07-01', valor: 1450, tipo: 'saida', descricao: 'Aluguel', categoria_id: 'cat-moradia', conta_id: 'conta-nubank', origem: 'boleto' }),
  mov({ data: '2026-07-01', valor: 39.9, tipo: 'saida', descricao: 'Netflix', categoria_id: 'cat-assinaturas', conta_id: 'conta-inter', origem: 'notificacao' }),
  mov({ data: '2026-07-02', valor: 327.45, tipo: 'saida', descricao: 'Compra do mês — Assaí', categoria_id: 'cat-mercado', conta_id: 'conta-nubank', origem: 'notificacao' }),
  mov({ data: '2026-07-03', valor: 42.0, tipo: 'saida', descricao: 'Uber para o trabalho', categoria_id: 'cat-transporte', conta_id: 'conta-inter', origem: 'notificacao' }),
  mov({ data: '2026-07-05', valor: 120.0, tipo: 'saida', descricao: 'Farmácia — remédios', categoria_id: 'cat-saude', conta_id: 'conta-nubank' }),
  mov({ data: '2026-07-05', valor: 76.3, tipo: 'saida', descricao: 'iFood — jantar', categoria_id: 'cat-alimentacao', conta_id: 'conta-inter', origem: 'notificacao' }),
  mov({ data: '2026-07-06', valor: 210.0, tipo: 'saida', descricao: 'Conta de luz', categoria_id: 'cat-contas', conta_id: 'conta-nubank', origem: 'boleto' }),
  mov({ data: '2026-07-08', valor: 155.9, tipo: 'saida', descricao: 'Cinema + pipoca', categoria_id: 'cat-lazer', conta_id: 'conta-inter' }),
  mov({ data: '2026-07-08', valor: 63.2, tipo: 'saida', descricao: 'Gasolina', categoria_id: 'cat-transporte', conta_id: 'conta-nubank', origem: 'notificacao' }),
  mov({ data: '2026-07-10', valor: 47.8, tipo: 'saida', descricao: 'Padaria', categoria_id: 'cat-alimentacao', conta_id: 'conta-carteira' }),
  mov({ data: '2026-07-10', valor: 99.0, tipo: 'saida', descricao: 'Internet fibra', categoria_id: 'cat-contas', conta_id: 'conta-nubank', origem: 'boleto' }),

  // ---- Junho 2026 · entradas ----
  mov({ data: '2026-06-05', valor: 6800, tipo: 'entrada', descricao: 'Salário', categoria_id: 'cat-salario', conta_id: 'conta-nubank', origem: 'banco' }),
  mov({ data: '2026-06-18', valor: 900, tipo: 'entrada', descricao: 'Freela — logo', categoria_id: 'cat-freelance', conta_id: 'conta-nubank' }),
  mov({ data: '2026-06-07', valor: 79.5, tipo: 'entrada', descricao: 'Rendimento da conta', categoria_id: 'cat-rendimentos', conta_id: 'conta-nubank', origem: 'banco' }),

  // ---- Junho 2026 · saídas ----
  mov({ data: '2026-06-01', valor: 1450, tipo: 'saida', descricao: 'Aluguel', categoria_id: 'cat-moradia', conta_id: 'conta-nubank', origem: 'boleto' }),
  mov({ data: '2026-06-04', valor: 412.8, tipo: 'saida', descricao: 'Compra do mês — Carrefour', categoria_id: 'cat-mercado', conta_id: 'conta-nubank', origem: 'notificacao' }),
  mov({ data: '2026-06-09', valor: 198.0, tipo: 'saida', descricao: 'Conta de luz', categoria_id: 'cat-contas', conta_id: 'conta-nubank', origem: 'boleto' }),
  mov({ data: '2026-06-12', valor: 39.9, tipo: 'saida', descricao: 'Netflix', categoria_id: 'cat-assinaturas', conta_id: 'conta-inter', origem: 'notificacao' }),
  mov({ data: '2026-06-15', valor: 143.6, tipo: 'saida', descricao: 'Jantar aniversário', categoria_id: 'cat-alimentacao', conta_id: 'conta-inter' }),
  mov({ data: '2026-06-22', valor: 88.4, tipo: 'saida', descricao: 'Gasolina', categoria_id: 'cat-transporte', conta_id: 'conta-nubank', origem: 'notificacao' }),
  mov({ data: '2026-06-27', valor: 320.0, tipo: 'saida', descricao: 'Consulta dentista', categoria_id: 'cat-saude', conta_id: 'conta-nubank' }),
];

/**
 * Fluxo agregado dos meses SEM histórico detalhado (fev–mai/2026). Junho e
 * julho são derivados das transações acima pela própria página, então NÃO
 * aparecem aqui para não haver dupla contagem.
 */
export const historicoMensalMock: Record<string, Pick<PontoFluxoMensal, 'entradas' | 'saidas'>> = {
  '2026-02': { entradas: 7100, saidas: 5980 },
  '2026-03': { entradas: 6800, saidas: 6420 },
  '2026-04': { entradas: 8200, saidas: 6010 },
  '2026-05': { entradas: 6950, saidas: 7180 },
};
