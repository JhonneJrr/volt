import type { DataISO } from '../../../../types';
import type { IdDoItemDoHoje, ItemDoHoje, ModuloDoHoje, ResumoDeModulo } from '../../../../lib/painel/tipos';
import { destinoDoItem } from './destinosDoHoje';
import { diffDoHoje, mensagemAoVivo } from './diffDoHoje';
import type { MudancaDoHoje } from './diffDoHoje';
import { diaMes, formatarInteiro } from './formatacaoDoPainel';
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
  /** `rotulo` sem o número-líder (fix round 1, achado 1): o que sobra depois
   * de tirar `formatarInteiro(quantidade)` do início — o número mora no
   * odômetro (`NumeroVivo`), o resto é texto fixo. */
  restoDoRotulo: string;
  valor: string | null;
  /** O valor em jogo em centavos (a soma da trilha e o odômetro do item), ou `null` sem valor. */
  valorCent: number | null;
  /** `/mês` nos contratos (receita recorrente). */
  sufixoDoValor: '' | '/mês';
  nome: string;
  destino: string;
  quantidade: number;
}

/** `rotulo` sempre começa por `formatarInteiro(quantidade)` (é como `rotuloDoItem` o monta) --
 * tira esse prefixo para o número virar odômetro e o resto ficar como texto fixo. */
function semNumeroLider(rotulo: string, quantidade: number): string {
  const prefixo = formatarInteiro(quantidade);
  return rotulo.startsWith(prefixo) ? rotulo.slice(prefixo.length).trimStart() : rotulo;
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
      restoDoRotulo: semNumeroLider(rotulo, item.quantidade),
      valor,
      valorCent: valor === null ? null : item.valor_cent,
      sufixoDoValor: d.sufixoDoValor,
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

/** WORD JOINER (U+2060): invisível, e nenhum leitor de tela testado o fala. */
const MARCADOR_DE_REFORCO = '⁠';

/**
 * Fix round 1, achado 4 (a11y): garante que a região `aria-live` MUDE de
 * TEXTO a cada mensagem nova falada -- mesmo quando o conteúdo repete
 * ("1 pendência nova em Contas." duas rodadas seguidas não mudaria o DOM, e
 * o leitor de tela pode não reanunciar). O marcador é invisível e cresce a
 * cada chamada com mensagem não vazia; nunca fala (`mensagem === ''` some).
 */
export function reforcarMensagem(mensagem: string, contador: number): { mensagem: string; contador: number } {
  if (mensagem === '') return { mensagem: '', contador };
  const proximo = contador + 1;
  return { mensagem: `${mensagem}${MARCADOR_DE_REFORCO.repeat(proximo)}`, contador: proximo };
}

export interface MemoriaViva {
  base: MemoriaDaFaixa;
  contadorDeMensagem: number;
}

export interface TransicaoDaFaixa {
  memoria: MemoriaViva;
  novas: ReadonlySet<IdDoItemDoHoje>;
  /** Os itens que ZERARAM nesta rodada, recalculados EM ZERO (fix round 1,
   * achado 1) -- não o snapshot congelado no valor antigo: o odômetro conta
   * até 0 antes do "check resolvido", não fica com o rótulo velho riscado. */
  resolvidos: ItemExibido[];
  travessias: ReadonlyMap<IdDoItemDoHoje, number>;
  mensagem: string;
}

/**
 * A transição da faixa entre uma rodada e a outra (fix round 1, achado 1 e
 * 3): a PURA que o contêiner chama a cada atualização concluída, extraída de
 * `FaixaHoje.tsx` para dar cobertura de teste sem simular DOM de hook.
 *
 * `diminuiu`/`aumentou` NÃO precisam de estado próprio aqui: o número visível
 * de cada item vem de `item.quantidade` fresco a cada rodada (a vista
 * recalcula `itensExibidos` a cada resposta) e o odômetro (`NumeroVivo`) rola
 * sozinho quando o valor muda -- a mensagem de `mensagemAoVivo` já cobre os
 * dois tipos ("caiu de X para Y" / "subiu de X para Y"). O que ESTE contêiner
 * teria ignorado sem o fix é o `zerou`: sem recalcular em zero, o item
 * resolvido ficava com o texto da rodada anterior (congelado), nunca "0 ...".
 */
export function transicaoDaFaixa(
  memoria: MemoriaViva | null,
  itensNovos: readonly ItemDoHoje[],
  fontes: readonly { modulo: ModuloDoHoje; dados: ResumoDeModulo | undefined }[],
  hoje: DataISO,
  competencia: string,
): TransicaoDaFaixa {
  const viva = atualizarFaixaViva(memoria?.base ?? null, itensNovos, competencia);
  const entraram = viva.mudancas.flatMap((mu) => (mu.tipo === 'entrou' ? [mu.id] : []));
  const zeraram = viva.mudancas.flatMap((mu) => (mu.tipo === 'zerou' ? [mu.id] : []));
  const travessias = new Map(
    viva.mudancas.flatMap((mu) => (mu.tipo === 'atravessou' ? [[mu.para, mu.quantidade] as [IdDoItemDoHoje, number]] : [])),
  );
  const itensZerados = itensNovos.filter((i) => zeraram.includes(i.id));
  const resolvidos = itensExibidos(itensZerados, fontes, hoje);
  const reforco = reforcarMensagem(viva.mensagem, memoria?.contadorDeMensagem ?? 0);
  return {
    memoria: { base: viva.memoria, contadorDeMensagem: reforco.contador },
    novas: new Set(entraram),
    resolvidos,
    travessias,
    mensagem: reforco.mensagem,
  };
}

export interface EstadoVivoDaFaixa {
  rodadaId: string | null;
  transicao: TransicaoDaFaixa | null;
  mostrarNovas: boolean;
  mostrarResolvidos: boolean;
  mostrarTravessias: boolean;
}

/** O estado antes de qualquer rodada -- nenhuma transição, nenhuma flag armada. */
export const ESTADO_INICIAL_DA_FAIXA: EstadoVivoDaFaixa = {
  rodadaId: null,
  transicao: null,
  mostrarNovas: false,
  mostrarResolvidos: false,
  mostrarTravessias: false,
};

/**
 * Fix round 4, achados 1 e 2: o passo `(estadoAnterior, rodadaNova, dados) →
 * estadoSeguinte` que o contêiner usa DIRETAMENTE em `setEstado(...)`.
 *
 * Achado 1: antes, o contêiner calculava `transicaoDaFaixa` numa variável
 * solta e montava o objeto do `setEstado` à mão -- uma mutação (`void r` no
 * lugar do `setEstado({...})`) mantinha a POSIÇÃO da chamada da pura antes
 * do primeiro `useEffect(` (o que o tripwire do round 3 provava) mas
 * descartava o resultado, e o defeito original (resolvidos vazios no
 * primeiro commit) voltava com os testes verdes. Extrair o passo INTEIRO
 * numa pura, e o contêiner passar o RETORNO dela direto ao `setEstado`, faz
 * a mesma mutação quebrar a chamada literal `setEstado(proximo.estado)` --
 * não há mais como descartar o resultado sem apagar essa citação.
 *
 * Achado 2 (`prefers-reduced-motion`): com `menos=true`, as flags de
 * exibição temporária (`mostrarNovas`/`mostrarResolvidos`/`mostrarTravessias`)
 * NUNCA armam -- a troca é seca (§8.3), sem selo temporário nenhum. Antes,
 * elas armavam independente de `menos`, e o `useEffect` que as desarmava
 * retornava cedo quando `menos=true` -- ficavam PARA SEMPRE armadas
 * enquanto a preferência estivesse ligada. Desligar a preferência antes da
 * rodada seguinte fazia esse `useEffect` rodar de novo (ele depende de
 * `menos`) e reexibir o selo/resolvido/travessia da transição ANTIGA. Com a
 * flag nascendo falsa sempre que `menos=true`, não há nada armado para
 * reaparecer quando a preferência muda -- a regra fica na entrada da pura,
 * não num efeito que reage à preferência.
 */
export function proximoEstadoDaFaixa(
  rodadaNova: string,
  memoriaAnterior: MemoriaViva | null,
  itensNovos: readonly ItemDoHoje[],
  fontes: readonly { modulo: ModuloDoHoje; dados: ResumoDeModulo | undefined }[],
  hoje: DataISO,
  competencia: string,
  menos: boolean,
): { estado: EstadoVivoDaFaixa; memoria: MemoriaViva } {
  const r = transicaoDaFaixa(memoriaAnterior, itensNovos, fontes, hoje, competencia);
  return {
    estado: {
      rodadaId: rodadaNova,
      transicao: r,
      mostrarNovas: !menos && r.novas.size > 0,
      mostrarResolvidos: !menos && r.resolvidos.length > 0,
      mostrarTravessias: !menos && r.travessias.size > 0,
    },
    memoria: r.memoria,
  };
}

export interface PendentesDoPlacar {
  vistas: readonly IdDoItemDoHoje[];
  zeradas: readonly IdDoItemDoHoje[];
}

/**
 * Fix round 2, achado 2 (D21): o que sobra em `pendentes.current` depois de
 * UMA tentativa de gravar `enviado` no servidor. Sucesso limpa SÓ o que foi
 * enviado -- o que chegou depois (entre disparar a chamada e a resposta
 * voltar) fica pendente. Falha mantém TUDO: nada se apaga, o próximo refresh
 * tenta de novo (a régua de retry vive em `FaixaHoje.tsx`, achado 2 do fix
 * round 1). Trocar `onSuccess` por `onError` ao limpar seria o defeito
 * exato que este teste pega: com `sucesso=false` a saída é `pendentes`
 * intocado, nunca vazio.
 */
export function pendentesAposEnvio(pendentes: PendentesDoPlacar, enviado: PendentesDoPlacar, sucesso: boolean): PendentesDoPlacar {
  if (!sucesso) return pendentes;
  const vistasEnviadas = new Set(enviado.vistas);
  const zeradasEnviadas = new Set(enviado.zeradas);
  return {
    vistas: pendentes.vistas.filter((id) => !vistasEnviadas.has(id)),
    zeradas: pendentes.zeradas.filter((id) => !zeradasEnviadas.has(id)),
  };
}
