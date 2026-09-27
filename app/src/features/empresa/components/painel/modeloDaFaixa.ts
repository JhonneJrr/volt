import type { DataISO } from '../../../../types';
import type { IdDoItemDoHoje, ItemDoHoje, ModuloDoHoje, ResumoDeModulo } from '../../../../lib/painel/tipos';
import { destinoDoItem } from './destinosDoHoje';
import { diffDoHoje, mensagemAoVivo } from './diffDoHoje';
import type { MudancaDoHoje } from './diffDoHoje';
import { diaMes } from './formatacaoDoPainel';
import { DEFINICOES_DO_HOJE, nomeAcessivelDoItem, rotuloDoItem, trilhaDe, valorDoItem } from './reguaDoHoje';
import type { Trilha } from './reguaDoHoje';

/** A área de cada módulo nas mensagens da faixa (§9.2: "Não consegui conferir {área} agora."). */
export const AREA_DO_MODULO: Readonly<Record<ModuloDoHoje, string>> = {
  contas: 'Contas',
  comercial: 'Comercial',
  vendas: 'Vendas',
  contratos: 'Contratos',
  faturamento: 'Faturamento',
  suporte: 'Suporte',
};

/** 1º e último dia do mês de `hoje` (o recorte do item de cobranças e o destino, §6.10, §8.9). */
export function limitesDoMesCorrente(hoje: DataISO): { inicio: DataISO; fim: DataISO } {
  const [a, m] = hoje.split('-').map(Number);
  const ano = a ?? 1970;
  const mes = m ?? 1;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const mm = String(mes).padStart(2, '0');
  return { inicio: `${ano}-${mm}-01`, fim: `${ano}-${mm}-${String(ultimo).padStart(2, '0')}` };
}

export interface ItemExibido {
  id: IdDoItemDoHoje;
  trilha: Trilha;
  area: string;
  codigo: string;
  caminho: string;
  rotulo: string;
  valor: string | null;
  nome: string;
  destino: string;
  quantidade: number;
}

/** O que a faixa desenha de cada item: rótulo com o recorte, valor, nome acessível e a fila filtrada. */
export function itensExibidos(
  itens: readonly ItemDoHoje[],
  fontes: readonly { modulo: ModuloDoHoje; dados: ResumoDeModulo | undefined }[],
  hoje: DataISO,
): ItemExibido[] {
  const { inicio, fim } = limitesDoMesCorrente(hoje);
  const faturamento = fontes.find((f) => f.modulo === 'faturamento')?.dados;
  const aFaturar = faturamento !== undefined && 'a_faturar' in faturamento ? faturamento.a_faturar : null;
  return itens.map((item) => {
    const d = DEFINICOES_DO_HOJE[item.id];
    const rotulo = rotuloDoItem(item, { ateDiaMes: diaMes(fim), anteriores: aFaturar?.anteriores.quantidade ?? 0 });
    const valor = valorDoItem(item);
    return {
      id: item.id,
      trilha: trilhaDe(item.id),
      area: d.area,
      codigo: d.codigo,
      caminho: `ABRIR FILA › ${d.caminho}`,
      rotulo,
      valor,
      nome: nomeAcessivelDoItem(item, rotulo, valor),
      destino: destinoDoItem(item.id, {
        maisAntigoAFaturar: aFaturar?.ate_fim_do_mes_corrente.mais_antigo ?? null,
        inicioDoMesCorrente: inicio,
        fimDoMesCorrente: fim,
      }),
      quantidade: item.quantidade,
    };
  });
}

export interface MemoriaDaFaixa {
  itens: readonly ItemDoHoje[];
  competencia: string;
}

/**
 * A faixa viva (§8.3, §8.6): a primeira carga e a troca de mês NÃO falam e
 * NÃO animam (a base é refeita); depois, o diff e UMA frase por atualização.
 * Chamada só quando todas as fontes responderam.
 */
export function atualizarFaixaViva(
  memoria: MemoriaDaFaixa | null,
  itens: readonly ItemDoHoje[],
  competencia: string,
): { memoria: MemoriaDaFaixa; mudancas: MudancaDoHoje[]; mensagem: string } {
  const nova = { itens, competencia };
  if (memoria === null) return { memoria: nova, mudancas: [], mensagem: mensagemAoVivo([], { primeiraCarga: true, trocaDeMes: false }) };
  if (memoria.competencia !== competencia) {
    return { memoria: nova, mudancas: [], mensagem: mensagemAoVivo([], { primeiraCarga: false, trocaDeMes: true }) };
  }
  const mudancas = diffDoHoje(memoria.itens, itens);
  return { memoria: nova, mudancas, mensagem: mensagemAoVivo(mudancas, { primeiraCarga: false, trocaDeMes: false }) };
}
