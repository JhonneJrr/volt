/**
 * Seam de dados da aba Análises.
 *
 * Espelha `useGastosData` / `useCarteiraData` / `useMetasData`: hoje devolve os
 * MOCKS em memória (com um pequeno atraso para exercitar os estados de loading).
 * Diferente das outras abas, Análises é SÓ leitura — não cria nem edita nada —,
 * então a assinatura não expõe mutações, apenas os dados agregados.
 *
 * Quando o Supabase entrar, basta reimplementar este hook por dentro usando as
 * agregações de `lib/hooks` (séries de fluxo/patrimônio e gasto por categoria) —
 * a assinatura pública abaixo NÃO muda e a `AnalisesPage` continua igual.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  categoriasAnaliseMock,
  mesesMock,
  metasAtivasMock,
  totalGuardadoMetasMock,
} from './mock';
import type { GastoCategoriaAnalise, PontoMesAnalise } from './mock';

export type AnalisesData = {
  loading: boolean;
  /** Série histórica (ordenada do mês mais antigo ao mais recente). */
  meses: PontoMesAnalise[];
  /** Gasto por categoria: mês corrente vs. anterior. */
  categorias: GastoCategoriaAnalise[];
  /** Total já guardado em metas (R$). */
  totalGuardadoMetas: number;
  /** Nº de metas ativas (rótulo do indicador). */
  metasAtivas: number;
};

export function useAnalisesData(): AnalisesData {
  const [loading, setLoading] = useState(true);

  // Simula a primeira carga assíncrona (troca por react-query no futuro).
  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), 450);
    return () => clearTimeout(timer);
  }, []);

  return useMemo(
    () => ({
      loading,
      meses: mesesMock,
      categorias: categoriasAnaliseMock,
      totalGuardadoMetas: totalGuardadoMetasMock,
      metasAtivas: metasAtivasMock,
    }),
    [loading],
  );
}
