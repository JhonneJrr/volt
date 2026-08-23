/**
 * Dados MOCK da aba Metas — usados enquanto o Supabase não está plugado.
 *
 * Espelha o padrão de `features/carteira/mock.ts` e `features/gastos/mock.ts`:
 * esta é a "fonte de dados" temporária, consumida SEMPRE através do hook
 * `useMetasData` (nunca importada direto pela página). Quando o Supabase entrar,
 * o hook passa a devolver os dados reais (hooks de `lib/hooks`) sem que a UI mude.
 *
 * São ~4 metas realistas com ícones/cores distintos e um histórico de aportes ao
 * longo de vários meses — o suficiente para o `AnelProgressoMeta`, o gráfico
 * `ProjecaoMeta` e o texto de projeção (`calcularProjecaoMeta`) fazerem sentido.
 */
import type { Aporte, Meta } from '../../types';

const USUARIO_MOCK = 'usuario-mock';
/** Espaço pessoal reusa o uuid do usuário (migration 0022/0024). */
const ESPACO_MOCK = USUARIO_MOCK;
const AGORA = '2026-07-11T12:00:00.000Z';

function meta(
  id: string,
  nome: string,
  valor_alvo: number,
  icone: string,
  cor: string,
  status: Meta['status'],
  prazo: string | null = null,
): Meta {
  return {
    id,
    espaco_id: ESPACO_MOCK,
    criado_em: AGORA,
    atualizado_em: AGORA,
    nome,
    valor_alvo,
    prazo,
    icone,
    cor,
    status,
    status_manual: null,
    setor_id: null,
    responsavel_id: null,
  };
}

/**
 * Metas do usuário. Uma reserva em bom ritmo, uma viagem com prazo confortável,
 * um objetivo apertado (ritmo lento vs. prazo curto → aviso de "fora do prazo")
 * e uma já concluída, para exercitar o estado comemorativo.
 */
export const metasMock: Meta[] = [
  meta('meta-reserva', 'Reserva de emergência', 10000, '🛟', '#12A594', 'ativa'),
  meta('meta-japao', 'Viagem ao Japão', 15000, '✈️', '#C6538C', 'ativa', '2026-12-20'),
  meta('meta-notebook', 'Notebook novo', 6000, '💻', '#7C6FE8', 'ativa', '2026-09-30'),
  meta('meta-celular', 'Trocar de celular', 4500, '📱', '#E0A02E', 'concluida'),
];

type AporteSeed = {
  meta_id: string;
  data: string;
  valor: number;
  observacao?: string;
};

let seq = 0;
function aporte(seed: AporteSeed): Aporte {
  seq += 1;
  return {
    id: `aporte-${String(seq).padStart(3, '0')}`,
    espaco_id: ESPACO_MOCK,
    criado_em: `${seed.data}T09:00:00.000Z`,
    atualizado_em: `${seed.data}T09:00:00.000Z`,
    meta_id: seed.meta_id,
    valor: seed.valor,
    data: seed.data,
    observacao: seed.observacao ?? null,
  };
}

/**
 * Histórico de aportes por meta. Datas em horário LOCAL (`YYYY-MM-DD`) — os
 * helpers de `lib/metas` já tratam o fuso. Os valores acumulados alimentam o
 * anel de progresso e a projeção de conclusão.
 */
export const aportesMock: Aporte[] = [
  // Reserva de emergência — aporte mensal firme desde jan/2026 (~6.250 de 10.000).
  aporte({ meta_id: 'meta-reserva', data: '2026-01-15', valor: 1000, observacao: 'Início da reserva' }),
  aporte({ meta_id: 'meta-reserva', data: '2026-02-15', valor: 800 }),
  aporte({ meta_id: 'meta-reserva', data: '2026-03-15', valor: 900 }),
  aporte({ meta_id: 'meta-reserva', data: '2026-04-15', valor: 850 }),
  aporte({ meta_id: 'meta-reserva', data: '2026-05-15', valor: 1000, observacao: 'Sobra do mês' }),
  aporte({ meta_id: 'meta-reserva', data: '2026-06-15', valor: 800 }),
  aporte({ meta_id: 'meta-reserva', data: '2026-07-05', valor: 900 }),

  // Viagem ao Japão — poupando desde nov/2025 (~11.000 de 15.000), prazo dez/2026.
  aporte({ meta_id: 'meta-japao', data: '2025-11-10', valor: 1200, observacao: 'Comecei o cofrinho' }),
  aporte({ meta_id: 'meta-japao', data: '2025-12-10', valor: 1200 }),
  aporte({ meta_id: 'meta-japao', data: '2026-01-10', valor: 1500, observacao: '13º salário' }),
  aporte({ meta_id: 'meta-japao', data: '2026-02-10', valor: 1000 }),
  aporte({ meta_id: 'meta-japao', data: '2026-03-10', valor: 1300 }),
  aporte({ meta_id: 'meta-japao', data: '2026-04-10', valor: 1200 }),
  aporte({ meta_id: 'meta-japao', data: '2026-05-10', valor: 1400 }),
  aporte({ meta_id: 'meta-japao', data: '2026-06-10', valor: 1200 }),
  aporte({ meta_id: 'meta-japao', data: '2026-07-08', valor: 1000 }),

  // Notebook novo — ritmo lento (~1.950 de 6.000) e prazo curto (set/2026): fora do prazo.
  aporte({ meta_id: 'meta-notebook', data: '2026-04-20', valor: 500, observacao: 'Primeira reserva' }),
  aporte({ meta_id: 'meta-notebook', data: '2026-05-20', valor: 400 }),
  aporte({ meta_id: 'meta-notebook', data: '2026-06-20', valor: 600 }),
  aporte({ meta_id: 'meta-notebook', data: '2026-07-01', valor: 450 }),

  // Trocar de celular — concluída (4.600 de 4.500).
  aporte({ meta_id: 'meta-celular', data: '2026-02-05', valor: 1500 }),
  aporte({ meta_id: 'meta-celular', data: '2026-03-05', valor: 1500 }),
  aporte({ meta_id: 'meta-celular', data: '2026-04-05', valor: 1600, observacao: 'Fechei a meta!' }),
];
