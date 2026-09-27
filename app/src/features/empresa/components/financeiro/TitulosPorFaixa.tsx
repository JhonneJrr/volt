import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AvisoDeListaParcial, GlassCard, Recolhivel, cn } from '../../../../components/ui';
import { distribuirNasFaixasDoBanco } from '../../../../lib/aging';
import type { BaldeDoBanco, FaixaApurada } from '../../../../lib/aging';
import { formatBRL } from '../../../../lib/format';
import { useEspacoAtivo } from '../../../../lib/espacoAtivoContexto';
import {
  useHojeDoEspaco,
  useMeuVinculo,
  useResumoDeContas,
  useSetores,
  useTitulosEmAberto,
  useTitulosPorFaixa,
} from '../../../../lib/hooks';
import { podeBaixarTitulo, podeEditarTransacao } from '../../../../lib/permissoes';
import type { TipoTransacao, TituloEmAberto, Transacao } from '../../../../types';
import type { NovoGastoInput } from '../../../gastos/useGastosData';
import { FaixaDeAging } from '../FaixaDeAging';
import { ListaDeLancamentos } from '../ListaDeLancamentos';
import type { AbaDeTitulos } from '../../destinoDeTitulo';
import { TELA_CONTAS } from '../../blocosDeContas';
import type { IdDoItemDoHoje } from '../../../../lib/painel/tipos';
import { contagemDoHoje, ehRecorteDeTitulos, tituloNoRecorte } from '../painel/filtrosDeDestino';
import { CabecalhoDeBloco } from './CabecalhoDeBloco';
import { resumoDosTitulos } from './resumosDeBloco';

/**
 * Bloco 2 — A pagar e a receber (`12.1`/`12.3`). É `PendenciasPage` inteira,
 * movida para dentro da tela única de Contas (spec §6, absorção de 16/09). O
 * mockup aprovado PRECEDE a absorção e não desenha este bloco (spec §6): ele
 * é acréscimo, no mesmo vocabulário dos outros.
 *
 * 🔴 NADA DO MIOLO É REINVENTADO. `ListaDeLancamentos` e `FaixaDeAging` são
 * importados; `PainelPorFaixas`, `Totalizador`, `BarraDeSubAbas` e
 * `EstadoDaBusca` vêm de `PendenciasPage.tsx` com os mesmos seis
 * `data-testid` (`pendencias-total-a-pagar`, `pendencias-total-a-receber`,
 * `pendencias-total-liquido`, `total-a-pagar`, `total-a-receber`,
 * `total-a-conferir`), os mesmos `role="tab"`/`aria-controls` e os mesmos
 * textos de vazio.
 *
 * 🔴 O QUE MUDA POR DENTRO: os totais e as faixas vêm de
 * `useTitulosPorFaixa(tipo)` — a RPC soma o SALDO, no banco. `PendenciasPage`
 * lia todas as transações pendentes e somava o valor de FACE no navegador:
 * cai calado no teto de 1.000 linhas do PostgREST, e o que já foi baixado
 * continuava aparecendo como devido. A LISTA de cada faixa vem de
 * `useTitulosEmAberto(tipo)` (a view), que é quem carrega `conta_id` e `saldo`.
 * `agruparPorFaixa` NÃO é usada: somaria os itens no cliente e mostraria, na
 * mesma tela, um segundo total diferente do banco.
 *
 * `data-pendencias` na raiz é DELIBERADO: `empresa-vistas.spec.ts` e
 * `contraste-tokens.spec.ts` usam esse atributo como "a tela carregou".
 *
 * Pendência é ATEMPORAL: não consome `useMesAtivo`.
 *
 * DUAS PORTAS, DOIS GATES (T21 rodada 1), ambos FAIL-CLOSED enquanto
 * `useMeuVinculo` não resolve:
 * - o "Conferir" e o interruptor de pendência são BAIXA: aparecem por
 *   `podeBaixarTitulo` — o espelho de `posso_no_setor(espaco, setor_do_titulo,
 *   'baixar_titulo')`, que é a porta real da RPC `baixar_titulo` (0067).
 *   Autoria (`criado_por`) não entra: não é alçada de baixa.
 * - as células de descrição, data, valor e tipo são UPDATE em `transacoes`:
 *   continuam por `podeEditarTransacao`, com o `criado_por` REAL da linha:
 *   a view o projeta desde a 0069 (item 72), então o autor com só
 *   `editar_proprio` edita a própria linha e não a do colega. Autor nulo
 *   (quem lançou apagou a conta) continua fail-closed.
 *
 * 🔴 C1 da revisão final: a célula do VALOR DE FACE tem um TERCEIRO gate, de
 * domínio — só é editável enquanto o título não tiver baixa (`faceEhEditavel`,
 * `lib/regrasDeTitulo.ts`), e a gravação sai por `aoCorrigirFace`, que a página
 * manda pela porta guardada. Gravar o face por cima de um título com baixa
 * levava o saldo a negativo, e não há rede no banco: os gatilhos da 0067 moram
 * em `titulo_baixas`, não em `transacoes`.
 *
 * 🔴 A3 (revisão externa): o botão de TIPO tem o mesmo terceiro gate. O banco
 * deriva o sinal de TODAS as baixas do `tipo` atual do título (`0068`), então
 * trocar entrada por saída num título com baixa inverte dinheiro que já andou.
 * `ListaDeLancamentos` fecha o botão (`motivoDoTipoTravado`) e a troca sai por
 * `aoCorrigirTipo` — porta guardada, que RELÊ o saldo na hora de gravar.
 *
 * Erro nunca vira R$ 0: um totalizador cuja RPC falhou diz "indisponível".
 */

type AbaId = AbaDeTitulos;

const ABAS: { id: AbaId; rotulo: string }[] = [
  { id: 'pagar', rotulo: 'Pagar' },
  { id: 'receber', rotulo: 'Receber' },
  { id: 'conferir', rotulo: 'Conferir' },
];

export interface TitulosPorFaixaProps {
  aba: AbaId;
  aoTrocarAba: (a: AbaId) => void;
  /** 🔴 Os três campos vêm da VIEW: o "Conferir" de um clique (spec §6.3)
   *  baixa o SALDO na CONTA do próprio título. */
  aoBaixar: (t: { id: string; conta_id: string; saldo: number }) => void;
  /** M1: o estorno também precisa da CONTA — ele passa pela porta guardada. */
  aoDesconferir: (t: { id: string; conta_id: string }) => void;
  /**
   * Só o que NÃO é dinheiro: `valor` (face), `tipo` (sinal das baixas) e
   * `pendente` (baixa/estorno) saem daqui por TIPO, e vão por portas próprias.
   */
  aoEditarInline: (id: string, campos: Omit<Partial<NovoGastoInput>, 'valor' | 'tipo' | 'pendente'>) => void;
  /**
   * 🔴 C1: a correção do VALOR DE FACE não é edição de lançamento — muda o
   * saldo do título. Sai por esta porta separada, com a linha da view inteira,
   * para a página conferir a regra de domínio e o período conciliado.
   */
  aoCorrigirFace: (t: TituloEmAberto, novoValor: number) => void;
  /**
   * 🔴 A3: a troca de entrada/saída também move dinheiro (o banco deriva o sinal
   * das baixas do `tipo` do título). Porta separada, com a linha da view inteira.
   */
  aoCorrigirTipo: (t: TituloEmAberto, novoTipo: TipoTransacao) => void;
  /** T22 rodada 1 (I4): abre o `DialogoDeBaixa` (`?baixa=<id>`) — baixa parcial, juros, multa, desconto. */
  aoRegistrarBaixa?: (id: string) => void;
  /** Rodada 3: a baixa deste título está em andamento — Conferir, interruptor e "Registrar baixa…" ficam desabilitados. */
  tituloOcupado?: (id: string) => boolean;
}

/** Soma de BALDES da RPC (no máximo cinco por tipo, já agregados no banco) —
 *  nunca de títulos. Centavos inteiros. */
function somaDosBaldes(f: readonly BaldeDoBanco[]): number {
  return f.reduce((s, x) => s + Math.round(x.total * 100), 0) / 100;
}

/**
 * A linha da view como `ListaDeLancamentos` a desenha. A view NÃO projeta
 * `categoria_id` nem `origem`: eles vão nulos/`manual` e `modoTitulo` faz a
 * lista não LER nenhum dos dois (nada de "Sem categoria" mentiroso).
 * `criado_por` É projetado (0069, item 72) e segue REAL: é ele que decide, em
 * `podeEditarTransacao`, se o autor com só `editar_proprio` edita a linha.
 * `valor` continua sendo o FACE — é a coluna que a edição inline grava.
 */
function comoLinhaDaLista(t: TituloEmAberto): Transacao {
  return {
    id: t.id,
    espaco_id: t.espaco_id,
    criado_em: '',
    atualizado_em: '',
    conta_id: t.conta_id,
    categoria_id: null,
    valor: t.valor,
    tipo: t.tipo,
    descricao: t.descricao,
    data: t.data,
    origem: 'manual',
    origem_metadata: null,
    boleto_url: null,
    efetivada: t.efetivada,
    criado_por: t.criado_por,
    setor_id: t.setor_id,
    transferencia_id: t.transferencia_id,
    fornecedor_id: t.fornecedor_id,
  };
}

export function TitulosPorFaixa({
  aba,
  aoTrocarAba,
  aoBaixar,
  aoDesconferir,
  aoEditarInline,
  aoCorrigirFace,
  aoCorrigirTipo,
  aoRegistrarBaixa,
  tituloOcupado,
}: TitulosPorFaixaProps) {
  const { espacoId, usuarioId } = useEspacoAtivo();
  const { data: setores } = useSetores(espacoId);
  const { vinculo, isPending: vinculoPending } = useMeuVinculo();
  const podeEditar = (t: Transacao) => !vinculoPending && podeEditarTransacao(t, vinculo, usuarioId);
  const podeBaixar = (t: Transacao) => !vinculoPending && podeBaixarTitulo(vinculo, t);

  //  OS TOTAIS E AS FAIXAS vêm do banco, já somados sobre o SALDO.
  const faixasAPagar = useTitulosPorFaixa('saida');
  const faixasAReceber = useTitulosPorFaixa('entrada');
  //  E AS LINHAS vêm da view, que é quem carrega `conta_id` e `saldo`.
  const titulosAPagar = useTitulosEmAberto('saida');
  const titulosAReceber = useTitulosEmAberto('entrada');

  //  🔴 I2 da revisão final: o HOJE DO ESPAÇO, como no bloco 1 e no extrato —
  //  nunca `hojeBrasilISO()`. Os TOTAIS de cada faixa vêm da RPC, que classifica
  //  por `hoje_no_espaco` (`0068`); classificar as LINHAS pelo hoje de São Paulo
  //  punha, num espaço fora de SP, a linha numa faixa e o total do banco noutra.
  const { hoje, isPending: hojePendente, isError: hojeFalhou } = useHojeDoEspaco();
  const hojeISO = hoje ?? '1970-01-01';

  //  O destino do Hoje (spec 2026-09-26-painel-novo §8.9): `?faixa=vencidos|7dias`
  //  mostra SÓ aquele recorte da aba (pagar/receber), pela mesma regra do item
  //  (`tituloNoRecorte`); as cinco faixas de aging NÃO mudam.
  const [parametros, setParametros] = useSearchParams();
  const faixaDaUrl = parametros.get('faixa');
  const recorte = aba !== 'conferir' && ehRecorteDeTitulos(faixaDaUrl) ? faixaDaUrl : null;
  const resumoDeContas = useResumoDeContas(recorte !== null);
  const idDoHoje: IdDoItemDoHoje | null =
    recorte === null
      ? null
      : aba === 'pagar'
        ? recorte === 'vencidos' ? 'contas.pagar_vencidos' : 'contas.pagar_7d'
        : recorte === 'vencidos' ? 'contas.receber_vencidos' : 'contas.receber_7d';
  const doRecorte =
    recorte === null
      ? []
      : (aba === 'pagar' ? (titulosAPagar.data ?? []) : (titulosAReceber.data ?? []))
          .filter((t) => tituloNoRecorte({ data: t.data, saldo: t.saldo }, recorte, hojeISO))
          .sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
  function limparRecorte() {
    setParametros(
      (antes) => {
        const proximo = new URLSearchParams(antes);
        proximo.delete('faixa');
        return proximo;
      },
      { replace: true },
    );
  }

  //  Sem o hoje do espaço não dá para dizer em que faixa uma linha cai: o bloco
  //  fica CARREGANDO (e ERRO se o fuso não resolve), nunca com a faixa de 1970.
  //  🔴 Achado 1 (revisão externa): é a MESMA fonte que a tela aberta usa em
  //  `EstadoDaBusca` — o resumo recolhido não pode ficar mais otimista do que
  //  o corpo aberto. `estado.pagar`/`estado.receber` já somam as duas faixas,
  //  as duas listas E o fuso; nada disso pode ficar de fora do resumo.
  const estado = {
    pagar: {
      carregando: faixasAPagar.isPending || titulosAPagar.isPending || hojePendente,
      erro: faixasAPagar.isError || titulosAPagar.isError || hojeFalhou,
    },
    receber: {
      carregando: faixasAReceber.isPending || titulosAReceber.isPending || hojePendente,
      erro: faixasAReceber.isError || titulosAReceber.isError || hojeFalhou,
    },
  };
  //  🔴 Achado 2 (revisão externa): a SEVERIDADE segue a ABA ATIVA — a mesma
  //  fonte que `EstadoDaBusca` usa para decidir `role="alert"`. Se só a
  //  faixa/lista da aba INATIVA falha, a tela aberta segue neutra (o
  //  totalizador dela mostra "indisponível", sem alarme): o resumo não pode
  //  escalar para 'erro' nesse caso. `estadoDaAba` (em vez de sempre juntar as
  //  duas abas com OR) é o que mantém resumo e corpo dizendo a MESMA coisa,
  //  com a MESMA severidade, para a MESMA aba ativa.
  const estadoDaAba =
    aba === 'pagar'
      ? estado.pagar
      : aba === 'receber'
        ? estado.receber
        : {
            carregando: estado.pagar.carregando || estado.receber.carregando,
            erro: estado.pagar.erro || estado.receber.erro,
          };

  const totalAPagar = faixasAPagar.data ? somaDosBaldes(faixasAPagar.data) : null;
  const totalAReceber = faixasAReceber.data ? somaDosBaldes(faixasAReceber.data) : null;
  const liquido =
    totalAPagar !== null && totalAReceber !== null
      ? (Math.round(totalAReceber * 100) - Math.round(totalAPagar * 100)) / 100
      : null;

  //  O RESUMO do bloco recolhido: a quantidade é a soma de `faixa.quantidade`,
  //  apurada pelo BANCO — nunca `titulosAPagar.data.length`, que o `max_rows`
  //  de 1.000 do PostgREST corta calado (R2 da spec). `erro`/`carregando` vêm
  //  de `estadoDaAba`, acima — não são recalculados à parte.
  const somaDasQuantidades = (f: readonly BaldeDoBanco[]) => f.reduce((s, x) => s + x.quantidade, 0);
  const resumo = resumoDosTitulos({
    erro: estadoDaAba.erro,
    carregando: estadoDaAba.carregando,
    quantidade:
      faixasAPagar.data && faixasAReceber.data
        ? somaDasQuantidades(faixasAPagar.data) + somaDasQuantidades(faixasAReceber.data)
        : null,
    totalAPagar,
    //  🔴 O MESMO sinal que os `Totalizador` abaixo usam para decidir entre
    //  "apurando…" e "indisponível", por lado — a faixa da aba INATIVA pode
    //  resolver sem número enquanto `estadoDaAba` (da aba ativa) já diz
    //  carregando: false, e aí o total fica `null` para sempre.
    carregandoAPagar: faixasAPagar.isPending,
    totalAReceber,
    carregandoAReceber: faixasAReceber.isPending,
  });

  //  Achar a linha da VIEW a partir do id que a lista devolve: é dela que
  //  saem `conta_id` e `saldo` (nunca de uma soma de baixas no cliente).
  const tituloPorId = useMemo(() => {
    const mapa = new Map<string, TituloEmAberto>();
    for (const t of [...(titulosAPagar.data ?? []), ...(titulosAReceber.data ?? [])]) mapa.set(t.id, t);
    return mapa;
  }, [titulosAPagar.data, titulosAReceber.data]);

  //  Toda linha da lista NASCE deste mesmo mapa (as duas leituras da view),
  //  então a busca sempre acha. Sem fallback para `t.valor` de propósito: um
  //  "se não achar, mostra o face" seria exatamente o defeito desta fase.
  const saldoDe = (t: Transacao) => tituloPorId.get(t.id)!.saldo;

  //  🔴 C da rodada 2: o veredito do FACE usa a busca SEGURA (`?.saldo`). Se a
  //  linha não está no mapa, a resposta é "não sei" — e "não sei" FECHA a
  //  célula (fail-closed), em vez de deixar corrigir o face no escuro. É a
  //  mesma forma que Lançamentos passa, para a regra ser uma só.
  const guardaDoFace = { saldoDe: (t: Transacao) => tituloPorId.get(t.id)?.saldo };

  function baixar(id: string) {
    const t = tituloPorId.get(id);
    if (t) aoBaixar({ id: t.id, conta_id: t.conta_id, saldo: t.saldo });
  }

  const acaoConferir = { rotulo: 'Conferir', aoClicar: (t: Transacao) => baixar(t.id) };
  const acaoDetalhada = aoRegistrarBaixa
    ? { rotulo: 'Registrar baixa', aoClicar: (t: Transacao) => aoRegistrarBaixa(t.id) }
    : undefined;

  //  O interruptor de pendência da linha é o MESMO gesto do "Conferir" (spec
  //  §6.3): marcar como pago = baixa total; voltar a pendente = estorno. Os
  //  outros campos seguem como edição do lançamento.
  //  🔴 C1: `valor` (o FACE) sai do pacote de edição de lançamento e vai para
  //  `aoCorrigirFace`, com a LINHA DA VIEW — é ela que carrega `saldo` e
  //  `conta_id`, sem os quais não dá para conferir "nunca abaixo do já baixado"
  //  nem o período conciliado da conta.
  const edicaoInline = {
    aoEditar: (id: string, campos: Partial<NovoGastoInput>) => {
      const { pendente, valor, tipo, ...resto } = campos;
      const daView = tituloPorId.get(id);
      if (pendente === false) baixar(id);
      else if (pendente === true && daView) aoDesconferir({ id: daView.id, conta_id: daView.conta_id });
      if (valor !== undefined && daView) aoCorrigirFace(daView, valor);
      if (tipo !== undefined && daView) aoCorrigirTipo(daView, tipo);
      //  🔴 A3: a categoria que ACOMPANHA a troca de tipo (o botão limpa as duas
      //  no mesmo gesto) vai no PATCH da própria porta do tipo; mandá-la de novo
      //  por `aoEditarInline` seria um segundo PATCH, fora da guarda.
      const { categoria_id: _categoriaDoTipo, ...restoSemCategoria } = resto;
      const paraAtualizar = tipo !== undefined ? restoSemCategoria : resto;
      if (Object.keys(paraAtualizar).length > 0) aoEditarInline(id, paraAtualizar);
    },
  };

  //  `hoje`/`hojeISO` já foram lidos acima (junto de `estado`/`estadoDaAba`, de
  //  que o resumo recolhido também precisa).
  const paineis = useMemo(() => {
    const pagar = titulosAPagar.data ?? [];
    const receber = titulosAReceber.data ?? [];
    const baldesPagar = faixasAPagar.data ?? [];
    const baldesReceber = faixasAReceber.data ?? [];
    //  "Conferir" junta pagar e receber e os baldes somam em VALOR ABSOLUTO
    //  (sem sinal): a pergunta dessa aba é "quanto dinheiro está esperando
    //  conferência", o volume de trabalho — não o resultado. O líquido
    //  (receber − pagar) é o terceiro totalizador do cabeçalho, e é lá que o
    //  sinal mora. Mesma regra de `PendenciasPage`, que esta aba absorve.
    const conferir = [...pagar, ...receber].sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
    return {
      pagar: distribuirNasFaixasDoBanco(baldesPagar, pagar, hojeISO),
      receber: distribuirNasFaixasDoBanco(baldesReceber, receber, hojeISO),
      conferir: distribuirNasFaixasDoBanco([...baldesPagar, ...baldesReceber], conferir, hojeISO),
    };
  }, [titulosAPagar.data, titulosAReceber.data, faixasAPagar.data, faixasAReceber.data, hojeISO]);

  const configDaAba: Record<AbaId, { vazio: string; idDoTotalBase: string }> = {
    pagar: {
      vazio: 'Nenhuma conta em aberto. Toda saída lançada já foi liquidada.',
      idDoTotalBase: 'total-a-pagar',
    },
    receber: { vazio: 'Nada a receber em aberto no momento.', idDoTotalBase: 'total-a-receber' },
    conferir: { vazio: 'Nada pendente de conferência.', idDoTotalBase: 'total-a-conferir' },
  };

  const cabecalho = (
    <CabecalhoDeBloco
      id="t-titulos"
      titulo="A pagar e a receber"
      legenda="saldo em aberto por vencimento"
      codigo="12.1–12.3"
      texto="contas a receber e a pagar"
    />
  );

  //  A seta envolve o bloco INTEIRO — totalizadores, sub-abas e painel —, que
  //  continua montado quando recolhido: a sub-aba (`?aba=`) e as consultas não
  //  se perdem. O `gap-4` interno é o que a seção já tinha (o painel do
  //  `Recolhivel` é `gap-3`).
  return (
    <section data-bloco="titulos" data-pendencias aria-labelledby="t-titulos" className="flex flex-col gap-4">
      <Recolhivel tela={TELA_CONTAS} bloco="titulos" idDoCabecalho="t-titulos" cabecalho={cabecalho} resumo={resumo}>
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Totalizador
              rotulo="a pagar"
              valor={totalAPagar}
              carregando={faixasAPagar.isPending}
              tom="negativo"
              testId="pendencias-total-a-pagar"
            />
            <Totalizador
              rotulo="a receber"
              valor={totalAReceber}
              carregando={faixasAReceber.isPending}
              tom="positivo"
              testId="pendencias-total-a-receber"
            />
            <Totalizador
              rotulo="líquido"
              valor={liquido}
              carregando={faixasAPagar.isPending || faixasAReceber.isPending}
              tom={liquido !== null && liquido < 0 ? 'negativo' : 'positivo'}
              testId="pendencias-total-liquido"
            />
          </div>

          <BarraDeSubAbas ativa={aba} aoTrocar={aoTrocarAba} />

          {/* Só o painel ativo é MONTADO, como em `PendenciasPage`. */}
          <div id={`painel-${aba}`} role="tabpanel" aria-labelledby={`aba-${aba}`}>
            <EstadoDaBusca carregando={estadoDaAba.carregando} erro={estadoDaAba.erro}>
              {recorte !== null ? (
                <div data-recorte-de-titulos={recorte} className="flex flex-col gap-2">
                  <p className="font-dado text-xs text-text-secondary">
                    filtrado: {recorte === 'vencidos' ? 'vencidos' : 'próximos 7 dias'} ·{' '}
                    <button type="button" onClick={limparRecorte} className="min-h-11 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-accent">
                      limpar
                    </button>
                  </p>
                  <ListaDeLancamentos
                    filtro={{}}
                    acao={acaoConferir}
                    setores={setores}
                    edicaoInline={edicaoInline}
                    podeEditar={podeEditar}
                    vazio={recorte === 'vencidos' ? 'Nenhum título vencido.' : 'Nenhum título nos próximos 7 dias.'}
                    guardaDoFace={guardaDoFace}
                    itensPreCarregados={doRecorte.map(comoLinhaDaLista)}
                    idDoTotal={`${configDaAba[aba].idDoTotalBase}-recorte`}
                    modoTitulo={{ saldoDe, podeBaixar, acaoDetalhada, ocupado: (t: Transacao) => tituloOcupado?.(t.id) ?? false }}
                  />
                  <AvisoDeListaParcial
                    linhas={doRecorte.length}
                    contagem={idDoHoje === null ? null : contagemDoHoje(resumoDeContas.data, idDoHoje)}
                  />
                </div>
              ) : (
                <PainelPorFaixas
                  faixas={paineis[aba].faixas}
                  semFaixa={paineis[aba].semFaixa}
                  vazio={configDaAba[aba].vazio}
                  idDoTotalBase={configDaAba[aba].idDoTotalBase}
                  acao={acaoConferir}
                  setores={setores}
                  edicaoInline={edicaoInline}
                  podeEditar={podeEditar}
                  podeBaixar={podeBaixar}
                  acaoDetalhada={acaoDetalhada}
                  ocupado={(t: Transacao) => tituloOcupado?.(t.id) ?? false}
                  saldoDe={saldoDe}
                  guardaDoFace={guardaDoFace}
                />
              )}
            </EstadoDaBusca>
          </div>
        </div>
      </Recolhivel>
    </section>
  );
}

/** Guard de carregando/erro NO NÍVEL DO PAINEL — de `PendenciasPage.tsx`:
 *  `ListaDeLancamentos` com `itensPreCarregados` não distingue "carregando"
 *  de "vazio" sozinha. `motion-reduce` desliga o pulso. */
function EstadoDaBusca({ carregando, erro, children }: { carregando: boolean; erro: boolean; children: ReactNode }) {
  if (erro) {
    return (
      <GlassCard padding="none">
        <p role="alert" className="p-5 text-sm text-negative">
          Não consegui carregar agora. Recarregue a página.
        </p>
      </GlassCard>
    );
  }
  if (carregando) {
    return (
      <div className="h-72 animate-pulse rounded-glass bg-surface motion-reduce:animate-none" role="status" aria-live="polite">
        <span className="sr-only">Carregando lançamentos…</span>
      </div>
    );
  }
  return <>{children}</>;
}

/**
 * Uma sub-aba inteira, em faixas de aging — de `PendenciasPage.tsx`. Cada
 * faixa é um `FaixaDeAging` (rótulo + quantidade + total DO BANCO) e uma
 * `ListaDeLancamentos` em `modoTitulo` (saldo na linha, total do banco no
 * rodapé). O "Total geral" é a soma dos baldes da RPC.
 */
function PainelPorFaixas({
  faixas,
  semFaixa,
  vazio,
  idDoTotalBase,
  acao,
  setores,
  edicaoInline,
  podeEditar,
  podeBaixar,
  saldoDe,
  guardaDoFace,
  acaoDetalhada,
  ocupado,
}: {
  faixas: FaixaApurada<TituloEmAberto>[];
  semFaixa: TituloEmAberto[];
  vazio: string;
  idDoTotalBase: string;
  acao: { rotulo: string; aoClicar: (t: Transacao) => void };
  setores: { id: string; nome: string }[] | undefined;
  edicaoInline: { aoEditar: (id: string, campos: Partial<NovoGastoInput>) => void };
  podeEditar: (t: Transacao) => boolean;
  podeBaixar: (t: Transacao) => boolean;
  saldoDe: (t: Transacao) => number;
  /** C da rodada 2: o veredito do FACE, o MESMO que Lançamentos passa. */
  guardaDoFace: { saldoDe: (t: Transacao) => number | undefined };
  acaoDetalhada?: { rotulo: string; aoClicar: (t: Transacao) => void };
  ocupado: (t: Transacao) => boolean;
}) {
  const comum = { filtro: {}, acao, setores, edicaoInline, podeEditar, vazio, guardaDoFace };

  if (faixas.length === 0 && semFaixa.length === 0) {
    return <ListaDeLancamentos {...comum} itensPreCarregados={[]} idDoTotal={idDoTotalBase} modoTitulo={{ saldoDe, podeBaixar, acaoDetalhada, ocupado }} />;
  }

  const totalGeral = faixas.reduce((s, f) => s + Math.round(f.total * 100), 0) / 100;

  return (
    <div className="flex flex-col gap-4">
      {faixas.map((faixa) => (
        <div key={faixa.id} className="flex flex-col gap-2">
          <FaixaDeAging faixa={faixa} quantidade={faixa.quantidade} />
          {faixa.itens.length === 0 ? (
            //  O banco apurou títulos nesta faixa e nenhuma linha chegou (a
            //  lista parou no teto do PostgREST, ou a view e a RPC discordam
            //  por um instante). NUNCA o texto de "nada em aberto": seria
            //  mentira ao lado de um total maior que zero.
            <GlassCard padding="none">
              <p data-faixa-sem-linhas className="p-4 text-sm text-text-secondary">
                O banco apurou {faixa.quantidade} {faixa.quantidade === 1 ? 'título' : 'títulos'} nesta faixa, mas as
                linhas não couberam na consulta. O total acima é o do banco.
              </p>
            </GlassCard>
          ) : (
            <>
              <ListaDeLancamentos
                {...comum}
                itensPreCarregados={faixa.itens.map(comoLinhaDaLista)}
                idDoTotal={`${idDoTotalBase}-${faixa.id}`}
                modoTitulo={{ saldoDe, podeBaixar, acaoDetalhada, ocupado, total: faixa.total }}
              />
              {faixa.itens.length < faixa.quantidade ? (
                //  Menos linhas que a contagem do banco: diz quantas, e a soma
                //  das linhas visíveis NUNCA aparece como total.
                <p data-faixa-parcial className="font-dado text-[11px] text-text-muted">
                  Mostrando {faixa.itens.length} de {faixa.quantidade} títulos desta faixa — o total é o do banco.
                </p>
              ) : null}
            </>
          )}
        </div>
      ))}
      {semFaixa.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-text-secondary">Fora das faixas apuradas agora</h3>
          <ListaDeLancamentos
            {...comum}
            itensPreCarregados={semFaixa.map(comoLinhaDaLista)}
            idDoTotal={`${idDoTotalBase}-sem-faixa`}
            modoTitulo={{ saldoDe, podeBaixar, acaoDetalhada, ocupado }}
          />
        </div>
      ) : null}
      <div className="flex justify-between rounded-glass-sm bg-surface px-4 py-3 text-sm font-semibold text-text-primary">
        <span>Total geral</span>
        <span data-testid={idDoTotalBase} className="num font-dado">
          {formatBRL(totalGeral)}
        </span>
      </div>
    </div>
  );
}

/** De `PendenciasPage.tsx`. `valor` nulo = não apurado (carregando ou erro):
 *  o totalizador diz isso em texto, nunca "R$ 0,00". */
function Totalizador({
  rotulo,
  valor,
  carregando,
  tom,
  testId,
}: {
  rotulo: string;
  valor: number | null;
  carregando: boolean;
  tom: 'positivo' | 'negativo';
  testId: string;
}) {
  //  Menor 8 da revisão: número não apurado não tem cor de resultado — nem o
  //  verde de "sobra", nem o vermelho de "falta". Tom neutro.
  const tomReal = valor === null ? 'neutro' : tom;
  return (
    <div
      data-tom={tomReal}
      className={cn(
        'flex-1 rounded-glass-sm p-3 font-dado text-xs',
        tomReal === 'positivo'
          ? 'bg-positive-soft text-positive'
          : tomReal === 'negativo'
            ? 'bg-negative-soft text-negative'
            : 'border border-border-glass bg-surface text-text-secondary',
      )}
    >
      {rotulo}
      <span data-testid={testId} className="num font-dado mt-0.5 block text-sm font-bold">
        {valor !== null ? formatBRL(valor) : carregando ? 'apurando…' : 'indisponível'}
      </span>
    </div>
  );
}

/** De `PendenciasPage.tsx`: mesmo `role="tablist"`, mesmo par
 *  `aria-selected`/`aria-controls`. A aba mora em `?aba=` (quem lê é a página). */
function BarraDeSubAbas({ ativa, aoTrocar }: { ativa: AbaId; aoTrocar: (a: AbaId) => void }) {
  return (
    <div role="tablist" aria-label="A pagar e a receber" className="flex gap-6 border-b border-border-glass text-sm">
      {ABAS.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          id={`aba-${item.id}`}
          aria-selected={ativa === item.id}
          aria-controls={`painel-${item.id}`}
          onClick={() => aoTrocar(item.id)}
          className={cn(
            'flex min-h-11 items-center border-b-2 px-0.5 font-medium transition-colors',
            'duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none',
            'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
            ativa === item.id
              ? 'border-accent-strong text-text-primary'
              : 'border-transparent text-text-secondary hover:text-text-primary',
          )}
        >
          {item.rotulo}
        </button>
      ))}
    </div>
  );
}
