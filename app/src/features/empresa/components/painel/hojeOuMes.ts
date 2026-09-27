import type { DataISO } from '../../../../types';
import type { IdDoBloco } from './registroDeBlocos';

/**
 * "O mês desliza, o hoje fica" (spec §6.0a). O mês é global, mas nem todo
 * número é do mês: os DE HOJE (estoques e pendências) não mudam quando o mês
 * troca — o banco não guarda o saldo de agosto (D27), e mostrar o de hoje com
 * rótulo de agosto seria mentira.
 */
export type Temporalidade = 'mes' | 'hoje' | 'misto';

export const TEMPORALIDADE_DOS_BLOCOS: Readonly<Record<IdDoBloco, { bloco: Temporalidade; linhasDeHoje: readonly string[] }>> = {
  resultado_caixa: { bloco: 'mes', linhasDeHoje: [] },
  caixa: { bloco: 'hoje', linhasDeHoje: [] },
  resultado: { bloco: 'mes', linhasDeHoje: [] },
  comercial: { bloco: 'misto', linhasDeHoje: ['funil', 'em_aberto'] },
  vendas: { bloco: 'mes', linhasDeHoje: [] },
  contratos: { bloco: 'hoje', linhasDeHoje: [] },
  faturamento: { bloco: 'misto', linhasDeHoje: ['horas', 'anteriores'] },
  suporte: { bloco: 'misto', linhasDeHoje: ['abertos', 'sem_responsavel'] },
  orcamento: { bloco: 'mes', linhasDeHoje: [] },
  consultor: { bloco: 'hoje', linhasDeHoje: [] },
  lancamentos: { bloco: 'mes', linhasDeHoje: [] },
};

export function linhaEhDeHoje(bloco: IdDoBloco, linha: string): boolean {
  const t = TEMPORALIDADE_DOS_BLOCOS[bloco];
  return t.bloco === 'hoje' || t.linhasDeHoje.includes(linha);
}

const MESES_LONGOS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
] as const;

/**
 * A marca `HOJE · 27/09` (§6.0a). Com o mês ativo DIFERENTE do corrente ela
 * ganha destaque, e o leitor de tela ouve o texto inteiro.
 */
export function marcaDeHoje(hoje: DataISO, mesAtivo: { ano: number; mes: number }): {
  texto: string;
  destacada: boolean;
  textoLeitor: string;
} {
  const [ano, mes, dia] = hoje.split('-');
  const diaMes = `${dia}/${mes}`;
  const destacada = Number(ano) !== mesAtivo.ano || Number(mes) !== mesAtivo.mes;
  return {
    texto: `HOJE · ${diaMes}`,
    destacada,
    textoLeitor: destacada
      ? `de hoje, ${diaMes} — não segue o mês de ${MESES_LONGOS[mesAtivo.mes - 1] ?? ''}`
      : `de hoje, ${diaMes}`,
  };
}
