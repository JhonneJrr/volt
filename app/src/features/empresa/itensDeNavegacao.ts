import {
  BarChart3, FileText, Landmark, LifeBuoy, LineChart, MessageSquare, PieChart, Receipt, ReceiptText, Scale,
  ShoppingCart, Target, Users,
} from 'lucide-react';
import { paths } from '../../routes/paths';
import { podeVerModulo } from '../../lib/permissoes';
import type { ModuloId, VinculoParaModulo } from '../../lib/permissoes';

/**
 * A FONTE ÚNICA dos destinos de navegação do Volt Empresa.
 *
 * Morava dentro de `AppShellEmpresa.tsx` até 26/08/2026, e por isso a paleta
 * `Ctrl+K` mantinha uma SEGUNDA lista, escrita à mão — que divergiu: ficou sem
 * Contas e sem Análises (entraram na nav nas Tasks 8 e 16) e oferecia
 * "Ir para Hierarquia" a quem não pode gerir pessoas. Duas listas do mesmo
 * fato divergem; uma só, não.
 *
 * ── "Hierarquia" é o 9º item SE ELA governar alguma coisa (Task 10) ─────────
 * Achado A3 da auditoria: um funcionário comum (sem `gerir_pessoas`) via o
 * link, chegava à tela e não tinha nada útil para fazer lá. Decisão do dono
 * (spec §3g): esconder a aba inteira. `podeGerirPessoas` é o veredito da RPC
 * `espacos_onde_posso` (migration 0032), lido por `useEspacosOndeGerencio()`
 * — NUNCA uma reimplementação da regra aqui; este módulo só decide se o ÍTEM
 * aparece, não quem pode o quê.
 */

/**
 * Os três grupos da barra (spec §4.9). Os NOMES existem só no código e no
 * spec, para justificar o corte: na tela não há título de grupo, só um filete
 * entre eles — assim a Trilha (48px, só ícones) degrada limpo, virando dois
 * filetes entre ícones.
 */
export type GrupoDeNav = 'operacao' | 'analise' | 'apoio';

export const ORDEM_DOS_GRUPOS: readonly GrupoDeNav[] = ['operacao', 'analise', 'apoio'];

export interface ItemDeNavegacao {
  para: string;
  rotulo: string;
  Icone: typeof PieChart;
  grupo: GrupoDeNav;
  /**
   * Marca o item como ainda não pronto pra uso real. **Hoje NENHUM item usa
   * isto** — "Contas" foi o último, e saiu em 16/09 (fase Contas, T24) quando
   * `LinhaRapidaLancamento` ganhou o seletor de conta em
   * `LancamentosPage.tsx`. O defeito nunca esteve na tela de Contas: era a
   * linha rápida de Lançamentos gravando sempre na PRIMEIRA conta, o que
   * deixava as demais paradas no `saldo_inicial`.
   *
   * Renderiza um LED de aviso na nav (`NavEmpresa.tsx:321`), na paleta
   * (`PaletaComandos.tsx:283`) e no `<h1>` da Topbar
   * (`TopbarEmpresa.tsx:110`) — nada de texto concatenado no rótulo, que
   * quebraria o nome acessível e a busca.
   *
   * 🔴 Quem voltar a marcar um item ESCREVE AQUI o motivo e a condição de
   * apagar. LED sem motivo escrito vira decoração permanente.
   */
  emDesenvolvimento?: boolean;
  /**
   * O MODULO que este item abre (`MODULOS`, `lib/permissoes.ts`). Sem ele, o
   * item e INCONDICIONAL -- e hoje isso vale para exatamente tres: Painel e
   * Lancamentos, que sao o chao do produto, e Hierarquia, decidida pela RPC
   * `espacos_onde_posso('gerir_pessoas')` e nao por verbo do vinculo.
   *
   * ⚠️ Espelho de EXIBICAO. Quem barra de verdade e o RLS (as policies da
   * 0071) -- esconder o item so evita que a pessoa chegue a uma tela vazia.
   */
  modulo?: ModuloId;
}

/**
 * O vinculo das rotas `/__preview/empresa*`, que montam `AppShellEmpresa` SEM
 * SESSAO (`semSessao`, AppShellEmpresa.tsx:305). A RPC de vinculo nunca sai sem
 * sessao; sem esta constante, toda tela de preview perderia dez itens da barra
 * -- e nao ha usuario de verdade ali para proteger. Mesmo raciocinio que a
 * Task 10 da fase anterior ja escreveu para `podeGerirPessoas`.
 *
 * Tambem e o vinculo que os testes de CASCA usam, quando o que eles provam nao
 * e a permissao e sim o layout da barra.
 */
export const VINCULO_QUE_VE_TUDO: VinculoParaModulo = { papel: 'dono', permissoes: null };

/**
 * ⚠️ A ORDEM desta lista é contrato. A barra lateral e a paleta `Ctrl+K`
 * renderizam as duas a partir daqui, e `paleta.spec.ts` prova que as duas
 * casam. Mexer na ordem é mudar a interface de duas superfícies de uma vez.
 *
 * A ordem preservada é a de 26/08/2026 (DRE · Análises · Orçamento dentro do
 * grupo Análise). O spec §4.9 lista "DRE · Orçamento · Análises" ao descrever
 * o RECORTE dos grupos — descrição, não pedido de reordenação.
 *
 * O 10º item, "Comercial", entrou em 03/09 ao FIM do grupo `operacao` (fase 1
 * de Comercial, setor 4 do mapa). Ao fim do grupo, e não intercalado: assim
 * nenhum item existente muda de posição — só "Hierarquia" desliza do índice 8
 * para o 9, e as asserções de contagem foram ajustadas na mesma fase.
 *
 * O 11º item, "Vendas", entrou em 04/09 pelo mesmo motivo: ao FIM do grupo
 * `operacao`, logo depois de "Comercial" (fase 1 de Vendas, setor 5 do mapa).
 * Nasce funcional (pedido, itens, desconto sob alçada, conta a receber por
 * parcela) — sem `emDesenvolvimento`.
 *
 * O 12º item, "Contratos", entrou na fase 1 de Contratos pelo mesmo motivo: ao
 * FIM do grupo `operacao`, logo depois de "Vendas" (setor 6 do mapa, spec
 * §9.1). Nasce funcional — sem `emDesenvolvimento`.
 *
 * O 13º item, "Faturamento", entrou na fase Faturamento pelo mesmo motivo: ao
 * FIM do grupo `operacao`, logo depois de "Contratos" (setor 10 do mapa,
 * spec §10.1) — para que nenhum item existente mude de posição. Nasce
 * funcional (apuração do período, prévia e emissão) — sem `emDesenvolvimento`.
 *
 * O 14º item, "Suporte", entrou na fase Suporte pelo mesmo motivo: ao FIM do
 * grupo `operacao`, logo depois de "Faturamento" (setor 8 do mapa, spec
 * §9.1) — para que nenhum item existente mude de posição. Nasce funcional
 * (fila, abrir chamado, pegar o próximo) — sem `emDesenvolvimento`.
 *
 * A absorção de 16/09 (fase Contas, setor 12) REMOVEU "Pendências": a tela
 * virou o bloco 2 de `ContasPage`, que passou a ser o Financeiro inteiro.
 * "Contas" sobe do 4º para o 3º lugar e a lista cai de 14 para 13 itens (com
 * `gerir_pessoas`). É a TERCEIRA absorção desta barra — as duas anteriores
 * estão registradas acima — e os testes de contagem passaram a derivar o
 * número de `itensParaNav`, em vez de cravá-lo.
 *
 * A fase Hierarquia (22/09) NAO acrescentou nem tirou item: ela condicionou dez
 * dos treze ao verbo `ver_<modulo>` do cargo (`MODULOS`, lib/permissoes.ts). A
 * ORDEM da lista nao mudou -- a barra continua contratada, e os testes que
 * derivam a contagem de `itensParaNav` continuam valendo, agora com o vinculo
 * como segundo argumento.
 */
/**
 * ⚠️ `vinculo` E OBRIGATORIO, e nao tem default. Um default "ve tudo" faria toda
 * chamada esquecida devolver a barra inteira -- uma falha de permissao que
 * ninguem notaria. Sendo obrigatorio, o TypeScript strict e quem aponta cada
 * chamada nova.
 */
export function itensParaNav(
  podeGerirPessoas: boolean,
  vinculo: VinculoParaModulo,
): ItemDeNavegacao[] {
  const itens: ItemDeNavegacao[] = [
    { para: paths.empresaPainel,      rotulo: 'Painel',      Icone: PieChart,      grupo: 'operacao' },
    { para: paths.empresaLancamentos, rotulo: 'Lançamentos', Icone: Receipt,       grupo: 'operacao' },
    { para: paths.empresaContas,      rotulo: 'Contas',      Icone: Landmark,      grupo: 'operacao', modulo: 'contas' },
    { para: paths.empresaComercial,   rotulo: 'Comercial',   Icone: Target,        grupo: 'operacao', modulo: 'comercial' },
    { para: paths.empresaVendas,      rotulo: 'Vendas',      Icone: ShoppingCart,  grupo: 'operacao', modulo: 'vendas' },
    { para: paths.empresaContratos,   rotulo: 'Contratos',   Icone: FileText,      grupo: 'operacao', modulo: 'contratos' },
    { para: paths.empresaFaturamento, rotulo: 'Faturamento', Icone: ReceiptText,   grupo: 'operacao', modulo: 'faturamento' },
    { para: paths.empresaSuporte,     rotulo: 'Suporte',     Icone: LifeBuoy,      grupo: 'operacao', modulo: 'suporte' },
    { para: paths.empresaDre,         rotulo: 'DRE',         Icone: BarChart3,     grupo: 'analise',  modulo: 'dre_analises' },
    { para: paths.empresaAnalises,    rotulo: 'Análises',    Icone: LineChart,     grupo: 'analise',  modulo: 'dre_analises' },
    { para: paths.empresaOrcamento,   rotulo: 'Orçamento',   Icone: Scale,         grupo: 'analise',  modulo: 'orcamento' },
    // D7 (22/09): o Consultor aparecia para TODO membro ate esta fase.
    { para: paths.empresaConsultor,   rotulo: 'Consultor',   Icone: MessageSquare, grupo: 'apoio',    modulo: 'consultor' },
  ];
  const visiveis = itens.filter((i) => i.modulo === undefined || podeVerModulo(vinculo, i.modulo));
  return podeGerirPessoas
    ? [...visiveis, { para: paths.empresaPessoas, rotulo: 'Hierarquia', Icone: Users, grupo: 'apoio' }]
    : visiveis;
}
