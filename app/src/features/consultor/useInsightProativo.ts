/**
 * Proatividade do Consultor (Fase 5): computa e mostra 1 insight ao abrir a aba.
 *
 * 100% DETERMINÍSTICO — nunca chama o modelo de IA. Reusa os dados já em cache do
 * react-query (mesmos hooks das outras abas) + `detectarInsights` (puro), aplica o
 * gating de cadência (1/dia, dedupe por chave ~14 dias) contra a tabela-log
 * `consultor_insights` e devolve o insight a renderizar. Erro/offline → silêncio.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { hojeBrasilISO } from '../../lib/format';
import { useAportes, useCategorias, useMetas, useOrcamentos, useTransacoes } from '../../lib/hooks';
import { useAnalisesData } from '../analises/useAnalisesData';
import {
  chavesRecentes,
  dispensarInsight,
  marcarVisto,
  obterInsightDoDia,
  registrarInsight,
} from '../../lib/services/consultorInsights';
import type { DadosInsight, InsightProativoRow } from '../../types';
import { detectarInsights, type EntradaDeteccao, type OrcamentoMes } from './detectarInsights';

/** Janela (dias) em que o MESMO insight (por chave) não se repete. */
const COOLDOWN_DIAS = 14;

export type InsightExibido = {
  id: string;
  tipo: string;
  texto: string;
  dados: DadosInsight;
  /** Pergunta pré-montada para a ponte "Perguntar sobre isso". */
  acaoChat?: string;
};

export type UseInsightProativo = {
  insight: InsightExibido | null;
  /** Dispensa o insight do dia (X no card). */
  dispensar: () => void;
};

/** Subtrai `n` dias de uma data `YYYY-MM-DD` (local), devolvendo `YYYY-MM-DD`. */
function subtrairDias(iso: string, n: number): string {
  const [ano, mes, dia] = iso.split('-').map(Number);
  const d = new Date(ano, mes - 1, dia - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function paraExibido(row: InsightProativoRow): InsightExibido {
  const acao = row.dados?.acao_chat;
  return {
    id: row.id,
    tipo: row.tipo,
    texto: row.texto,
    dados: row.dados,
    acaoChat: typeof acao === 'string' ? acao : undefined,
  };
}

export function useInsightProativo(): UseInsightProativo {
  const analises = useAnalisesData();
  // Important #6 da revisão final (Fase Empresa 3): esta consulta só olha
  // gasto do MÊS CORRENTE (loop abaixo filtra `t.data.slice(0,7) !== mesAtual`)
  // — não precisa do histórico inteiro. `limite` bounda o fetch (opt-in, ver
  // `FiltroTransacoes.limite`); a série multi-mês continua vindo de
  // `analises` (`useAnalisesData`, que corretamente NÃO passa limite).
  const transacoesQuery = useTransacoes({ limite: 500 });
  const orcamentosQuery = useOrcamentos();
  const categoriasQuery = useCategorias();
  const metasQuery = useMetas();
  const aportesQuery = useAportes();

  const [insight, setInsight] = useState<InsightExibido | null>(null);
  const rodouRef = useRef(false);

  const loading =
    analises.loading ||
    transacoesQuery.isLoading ||
    orcamentosQuery.isLoading ||
    categoriasQuery.isLoading ||
    metasQuery.isLoading ||
    aportesQuery.isLoading;

  // Monta a entrada da detecção (pura) a partir dos dados já em cache.
  const entrada = useMemo<EntradaDeteccao>(() => {
    const hoje = hojeBrasilISO();
    const mesAtual = hoje.slice(0, 7);
    const transacoes = transacoesQuery.data ?? [];
    const orcamentos = orcamentosQuery.data ?? [];
    const categorias = categoriasQuery.data ?? [];
    const metas = metasQuery.data ?? [];
    const aportes = aportesQuery.data ?? [];

    const nomePorCategoria = new Map(categorias.map((c) => [c.id, c.nome]));

    // Gasto (saída efetivada) por categoria no mês corrente, SÓ até hoje — e os
    // dias distintos com gasto (p/ distinguir gasto pontual, ex. aluguel, de recorrente).
    const gastoPorCategoria = new Map<string, number>();
    const diasComGastoPorCategoria = new Map<string, Set<string>>();
    for (const t of transacoes) {
      if (t.tipo !== 'saida' || !t.efetivada || !t.categoria_id) continue;
      if (t.data.slice(0, 7) !== mesAtual) continue;
      if (t.data.slice(0, 10) > hoje) continue; // ignora datas futuras do mês
      gastoPorCategoria.set(t.categoria_id, (gastoPorCategoria.get(t.categoria_id) ?? 0) + t.valor);
      const dias = diasComGastoPorCategoria.get(t.categoria_id) ?? new Set<string>();
      dias.add(t.data.slice(0, 10));
      diasComGastoPorCategoria.set(t.categoria_id, dias);
    }

    const orcamentosMes: OrcamentoMes[] = orcamentos
      .filter((o) => o.mes_referencia === mesAtual)
      .map((o) => ({
        categoria_id: o.categoria_id,
        categoria_nome: nomePorCategoria.get(o.categoria_id) ?? 'Categoria',
        limite: o.limite,
        gasto: gastoPorCategoria.get(o.categoria_id) ?? 0,
        dias_com_gasto: diasComGastoPorCategoria.get(o.categoria_id)?.size ?? 0,
      }));

    return {
      hoje,
      meses: analises.meses,
      categoriasAnalise: analises.categorias,
      orcamentosMes,
      metas: metas.map((m) => ({
        id: m.id,
        nome: m.nome,
        valor_alvo: m.valor_alvo,
        prazo: m.prazo,
        status: m.status,
        status_manual: m.status_manual,
      })),
      aportes: aportes.map((a) => ({ meta_id: a.meta_id, valor: a.valor, data: a.data })),
    };
  }, [
    analises.meses,
    analises.categorias,
    transacoesQuery.data,
    orcamentosQuery.data,
    categoriasQuery.data,
    metasQuery.data,
    aportesQuery.data,
  ]);

  useEffect(() => {
    if (rodouRef.current || loading) return;
    rodouRef.current = true; // roda o gating UMA vez por montagem da aba

    void (async () => {
      try {
        const hoje = entrada.hoje;

        // Já houve insight hoje? Reexibe (idempotente) ou nada, se dispensado.
        const existente = await obterInsightDoDia(hoje);
        if (existente) {
          if (existente.dispensado_em) return;
          setInsight(paraExibido(existente));
          if (!existente.visto_em) void marcarVisto(existente.id).catch(() => undefined);
          return;
        }

        // Detecta candidatos e aplica o cooldown por chave.
        const candidatos = detectarInsights(entrada);
        if (candidatos.length === 0) return;
        const recentes = new Set(await chavesRecentes(subtrairDias(hoje, COOLDOWN_DIAS)));
        const escolha = candidatos.find((c) => !recentes.has(c.chave));
        if (!escolha) return;

        try {
          const linha = await registrarInsight({
            chave: escolha.chave,
            tipo: escolha.tipo,
            texto: escolha.texto,
            dados: { ...escolha.dados, acao_chat: escolha.acaoChat ?? null },
            mostrado_dia: hoje,
            visto_em: new Date().toISOString(),
          });
          setInsight(paraExibido(linha));
        } catch (e) {
          // Corrida entre abas: outro insert do dia venceu (UNIQUE). Reexibe o dele.
          if ((e as { code?: string }).code === '23505') {
            const linha = await obterInsightDoDia(hoje);
            if (linha && !linha.dispensado_em) setInsight(paraExibido(linha));
          }
          // Outros erros: silêncio (sem card).
        }
      } catch {
        // Erro/offline no gating: nunca gera ruído ao abrir a aba.
      }
    })();
  }, [loading, entrada]);

  function dispensar() {
    const atual = insight;
    setInsight(null);
    if (atual) void dispensarInsight(atual.id).catch(() => undefined);
  }

  return { insight, dispensar };
}
