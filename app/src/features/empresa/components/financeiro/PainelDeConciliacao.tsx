import { useId, useMemo, useState } from 'react';
import type { ChangeEvent, FormEvent, ReactNode } from 'react';
import { CheckCircle2, Link2, Lock } from 'lucide-react';
import { Button, CLASSE_SELECT_VIDRO, GlassCard, Input, InputMoeda, Recolhivel, cn } from '../../../../components/ui';
import { ConfirmDialog } from '../../../gastos/components/ConfirmDialog';
import { formatBRL, parseValorBRL } from '../../../../lib/format';
import { carimbarApuracao } from '../../../../lib/carimbo';
import { conciliar } from '../../../../lib/conciliar';
import type { Sugestao } from '../../../../lib/conciliar';
import { lerArquivoDeExtrato } from '../../../../lib/lerArquivoDeExtrato';
import type { ExtratoLido } from '../../../../lib/lerArquivoDeExtrato';
import type { LinhaDeExtrato } from '../../../../lib/ofx';
import { podeBaixarTitulo, podeConciliarBanco } from '../../../../lib/permissoes';
import type { VereditoDaGuarda } from '../../../../lib/guardaDePeriodoFechado';
import { ehFitidJaConciliado, traduzirErroDeTitulo } from '../../../../lib/services/titulosErros';
import {
  useAbrirConciliacao,
  useConciliacoes,
  useContas,
  useFecharConciliacao,
  useFitidsJaBaixados,
  useEscritaGuardada,
  useHojeDoEspaco,
  useMeuVinculo,
  useSaldoEfetivadoDaConta,
  useTitulosEmAberto,
} from '../../../../lib/hooks';
import type { TituloEmAberto } from '../../../../types';
import { TELA_CONTAS } from '../../blocosDeContas';
import { CabecalhoDeBloco } from './CabecalhoDeBloco';
import { resumoDaConciliacao } from './resumosDeBloco';

/**
 * Bloco 4 — Conciliação bancária (`12.4`). Mockup aprovado, bloco (c)
 * (`docs/superpowers/mockups/2026-09-16-contas-fusao-aprovado.html:428-476`):
 * à esquerda a AMARRAÇÃO (saldo do livro × saldo que o banco diz, com a
 * diferença numa faixa `aria-live`), à direita o PLACAR com a barra de
 * progresso. Acima dos dois, a conta, a data do extrato e o arquivo.
 *
 * 🔴 O ARQUIVO É LIDO NO NAVEGADOR (spec §7, ruling R4): bytes →
 * `lerArquivoDeExtrato` (OFX pelo charset do cabeçalho; CSV UTF-8 estrito com
 * queda para windows-1252) → `conciliar(linhas, titulos)`. NADA do arquivo
 * sobe. Só as linhas que a pessoa CONFIRMA viram chamada a `baixar_titulo`,
 * com `p_origem` `'ofx'`/`'csv'` e `p_fitid`. Extrato bancário é o dado mais
 * sensível do produto.
 *
 * IMPORTAR NÃO BAIXA. Gera `Sugestao[]` com `confianca` `'exata' |
 * 'provavel' | 'nenhuma'`, e cada uma espera o "Confirmar baixa" da pessoa.
 *
 * 🔴 JÁ CONCILIADA NÃO É SUGERIDA DE NOVO: antes de sugerir, a tela pergunta
 * ao banco quais FITIDs do arquivo já viraram baixa NESTA conta
 * (`useFitidsJaBaixados`) e tira essas linhas do `conciliar` — elas aparecem
 * à parte, como "já conciliada". A dedup de verdade é do índice único
 * `uq_titulo_baixas_fitid`; se ainda assim o banco devolver `23505` (outra
 * aba, outra pessoa), a mensagem traduzida aparece e a linha é marcada como
 * já conciliada — nunca `23505` cru.
 *
 * CSV não tem FITID: a identidade é `(conta, data, valor, descrição)` com
 * prefixo `csv:`, e a tela DIZ que a garantia de deduplicação é mais fraca.
 *
 * AMARRAÇÃO: o "saldo do livro" é `saldo_efetivado_da_conta(conta, data do
 * extrato)` — a MESMA função que `abrir_conciliacao` grava como
 * `saldo_do_sistema`. "Amarrar" só compara na tela; "Abrir conciliação"
 * grava. 🔴 FECHAR TRAVA O ESTORNO de toda baixa desta conta até a data de
 * referência, e NÃO TEM DESFAZER (ruling R5, decisão pendente do dono): o
 * botão pede confirmação explícita, com o texto dizendo isso.
 *
 * PERMISSÃO (ruling R7): importar, abrir e fechar exigem o verbo
 * `conciliar_banco` com escopo de empresa inteira (`podeConciliarBanco`); a
 * confirmação de cada sugestão exige `baixar_titulo` no setor do título
 * (`podeBaixarTitulo`). Fail-closed: vínculo não resolvido esconde a ação.
 *
 * Data de negócio: o hoje DO ESPAÇO (`useHojeDoEspaco`), nunca `new Date()`.
 */

const CLASSE_ROTULO = 'font-dado text-[10px] font-medium tracking-[0.16em] text-text-secondary uppercase';

function diaMes(iso: string): string {
  const [, mes, dia] = iso.split('-');
  return `${dia}/${mes}`;
}

const ROTULO_CONFIANCA: Record<Sugestao['confianca'], string> = {
  exata: 'Par exato',
  provavel: 'Par provável — confira',
  nenhuma: 'Sem título em aberto com este valor',
};

export function PainelDeConciliacao({
  contaId,
  somenteContas = null,
}: {
  contaId: string | null;
  /** Destino do Hoje (§8.9): `?conciliacao=abertas` restringe o seletor às contas com conciliação aberta. */
  somenteContas?: readonly string[] | null;
}) {
  const idConta = useId();
  const idData = useId();
  const idArquivo = useId();
  const idSaldoBanco = useId();
  const idResultado = useId();

  const contas = useContas();
  const { hoje, isError: hojeFalhou } = useHojeDoEspaco();
  const { vinculo, isPending: vinculoPendente } = useMeuVinculo();
  const podeConciliar = !vinculoPendente && podeConciliarBanco(vinculo);

  const contasConciliaveis = useMemo(
    () =>
      (contas.data ?? []).filter(
        (c) => !c.arquivada && c.tipo !== 'cartao' && (somenteContas === null || somenteContas.includes(c.id)),
      ),
    [contas.data, somenteContas],
  );
  const [contaEscolhida, setContaEscolhida] = useState<string | null>(contaId);
  const conta = contaEscolhida ?? contasConciliaveis[0]?.id ?? null;
  const nomeDaConta = contasConciliaveis.find((c) => c.id === conta)?.nome ?? '';

  const [dataDigitada, setDataDigitada] = useState<string | null>(null);
  const dataExtrato = dataDigitada ?? hoje;

  // ── Amarração ──────────────────────────────────────────────────────────
  const livro = useSaldoEfetivadoDaConta(dataExtrato === null ? null : conta, dataExtrato ?? '1970-01-01');
  const [saldoBancoTexto, setSaldoBancoTexto] = useState('');
  const [saldoBanco, setSaldoBanco] = useState<number | null>(null);
  const conciliacoes = useConciliacoes(conta);
  const aberta = (conciliacoes.data ?? []).find((c) => c.fechada_em === null) ?? null;
  const abrir = useAbrirConciliacao();
  const fechar = useFecharConciliacao();
  const [confirmandoFechamento, setConfirmandoFechamento] = useState(false);

  function amarrar(e: FormEvent) {
    e.preventDefault();
    const n = parseValorBRL(saldoBancoTexto);
    setSaldoBanco(Number.isFinite(n) ? n : null);
  }
  function limpar() {
    setSaldoBancoTexto('');
    setSaldoBanco(null);
  }

  // ── Importação ─────────────────────────────────────────────────────────
  const [extrato, setExtrato] = useState<(ExtratoLido & { nome: string; contaId: string }) | null>(null);
  const [erroDeLeitura, setErroDeLeitura] = useState<string | null>(null);
  //  FITIDs que viraram baixa NESTA sessão (confirmados, ou recusados com 23505
  //  pelo índice): somam-se aos que o banco já tinha.
  const [conciliadosAgora, setConciliadosAgora] = useState<Map<string, string>>(() => new Map());
  const [erroPorFitid, setErroPorFitid] = useState<Map<string, string>>(() => new Map());
  const [emVoo, setEmVoo] = useState<string | null>(null);

  //  O extrato lido vale para a conta em que foi lido: trocar de conta o descarta.
  const extratoDaConta = extrato !== null && extrato.contaId === conta ? extrato : null;
  const fitidsDoArquivo = useMemo(() => (extratoDaConta?.linhas ?? []).map((l) => l.fitid), [extratoDaConta]);
  const jaBaixados = useFitidsJaBaixados(conta, fitidsDoArquivo);
  const aReceber = useTitulosEmAberto('entrada');
  const aPagar = useTitulosEmAberto('saida');

  //  I3 (rodada 1): título de CARTÃO não é candidato na conciliação do BANCO.
  //  A compra no cartão não sai da conta bancária; quem sai é o pagamento da
  //  fatura (bloco 6). Casar a linha do banco com a compra baixaria a mesma
  //  dívida duas vezes.
  const idsDeCartao = useMemo(
    () => new Set((contas.data ?? []).filter((c) => c.tipo === 'cartao').map((c) => c.id)),
    [contas.data],
  );
  const titulos = useMemo(
    () => [...(aReceber.data ?? []), ...(aPagar.data ?? [])].filter((t) => !idsDeCartao.has(t.conta_id)),
    [aReceber.data, aPagar.data, idsDeCartao],
  );
  //  Rodada 2: a GUARDA ÚNICA de período conciliado, sobre esta conta.
  //  Rodada 3: a porta de escrita guardada (`useEscritaGuardada`) — a guarda
  //  confere na hora de escrever e a trava por chave segura o duplo clique. Uma
  //  confirmação por vez nesta conta (chave `conciliacao:<conta>`).
  const escrita = useEscritaGuardada([conta]);
  const chaveDaConciliacao = `conciliacao:${conta ?? ''}`;
  const tituloPorId = useMemo(() => new Map(titulos.map((t) => [t.id, t])), [titulos]);

  const { sugestoes, jaConciliadas } = useMemo(() => {
    if (!extratoDaConta || !jaBaixados.data) return { sugestoes: [] as Sugestao[], jaConciliadas: [] as LinhaDeExtrato[] };
    const noBanco = jaBaixados.data;
    const ja = extratoDaConta.linhas.filter((l) => noBanco.has(l.fitid) || conciliadosAgora.has(l.fitid));
    const novas = extratoDaConta.linhas.filter((l) => !noBanco.has(l.fitid) && !conciliadosAgora.has(l.fitid));
    //  `TituloEmAberto` é estruturalmente um `TituloConciliavel` (prova de tipo em `lib/conciliar.ts`).
    return { sugestoes: conciliar(novas, titulos), jaConciliadas: ja };
  }, [extratoDaConta, jaBaixados.data, conciliadosAgora, titulos]);

  async function aoEscolherArquivo(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = '';
    if (!arquivo || conta === null) return;
    setErroDeLeitura(null);
    setConciliadosAgora(new Map());
    setErroPorFitid(new Map());
    try {
      const bytes = new Uint8Array(await arquivo.arrayBuffer());
      setExtrato({ ...lerArquivoDeExtrato(arquivo.name, bytes, conta), nome: arquivo.name, contaId: conta });
    } catch (erro) {
      setExtrato(null);
      setErroDeLeitura(erro instanceof Error ? erro.message : 'Não consegui ler este arquivo.');
    }
  }

  async function confirmar(s: Sugestao, titulo: TituloEmAberto) {
    if (!extratoDaConta || conta === null) return;
    const fitid = s.linha.fitid;
    //  A guarda confere NA HORA de escrever (dentro de `escrita.baixar`): a
    //  linha pode ter sido desenhada antes de uma conciliação fechar em outra aba.
    setEmVoo(fitid);
    const desfecho = await escrita.baixar(
      {
        transacaoId: titulo.id,
        //  O valor que ANDOU no banco — igual ao saldo em centavos, que é a
        //  condição de `conciliar` para haver par.
        valor: Math.abs(Math.round(s.linha.valor * 100)) / 100,
        //  A data em que o banco lançou: é quando o dinheiro andou.
        data: s.linha.data,
        contaId: conta,
        origem: extratoDaConta.formato,
        fitid,
      },
      chaveDaConciliacao,
    );
    if ('ignorado' in desfecho) return;
    setEmVoo(null);
    if (desfecho.ok) {
      setConciliadosAgora((m) => new Map(m).set(fitid, 'Conciliada agora.'));
    } else if ('motivo' in desfecho) {
      setErroPorFitid((m) => new Map(m).set(fitid, desfecho.motivo));
    } else {
      const frase = traduzirErroDeTitulo(desfecho.erro);
      if (ehFitidJaConciliado(desfecho.erro)) setConciliadosAgora((m) => new Map(m).set(fitid, frase));
      else setErroPorFitid((m) => new Map(m).set(fitid, frase));
    }
  }

  // ── Render ─────────────────────────────────────────────────────────────
  const cabecalho = (
    <CabecalhoDeBloco
      id="t-conciliacao"
      titulo="Conciliação bancária"
      legenda="só o que já aconteceu pode bater com o extrato"
      codigo="12.4"
      texto="conciliação bancária"
    />
  );

  //  O RESUMO depende de TODAS as consultas de que sai: as contas (o nome), o
  //  hoje do espaço (o bloco só monta com ele) e, havendo conta, a lista de
  //  conciliações (é dela que sai "aberta em DD/MM"). Pendente se QUALQUER uma
  //  está pendente, erro se QUALQUER uma falhou: com só as contas, o resumo diria
  //  "nenhuma conciliação aberta" enquanto as conciliações ainda carregam. Sem
  //  conta a consulta de conciliações fica desligada (pendente para sempre no
  //  React Query), por isso só entra na conta quando há conta.
  const resumo = resumoDaConciliacao({
    erro: contas.isError || hojeFalhou || (conta !== null && conciliacoes.isError),
    carregando: contas.isPending || hoje === null || (conta !== null && conciliacoes.isPending),
    nomeDaConta: conta === null ? null : nomeDaConta || null,
    abertaEm: aberta?.data_referencia ?? null,
  });

  //  A moldura é UMA só para os quatro estados (erro, carregando, sem conta e o
  //  bloco cheio): a seta aparece justamente quando o resumo diz "apurando…"
  //  (risco R9 da spec). Nenhuma frase mudou de lugar.
  //  `foraDoPainel` é o que NÃO pode ir para dentro do painel escondido: o
  //  diálogo de confirmação é `position: fixed`, e um ancestral com
  //  `display: none` o esconderia junto.
  const moldura = (corpo: ReactNode, foraDoPainel?: ReactNode) => (
    <section data-bloco="conciliacao" aria-labelledby="t-conciliacao" className="flex flex-col gap-3">
      <Recolhivel tela={TELA_CONTAS} bloco="conciliacao" idDoCabecalho="t-conciliacao" cabecalho={cabecalho} resumo={resumo}>
        {corpo}
      </Recolhivel>
      {foraDoPainel}
    </section>
  );

  if (contas.isError || hojeFalhou) {
    return moldura(
      <GlassCard padding="sm">
        <p role="alert" className="text-sm text-negative">
          Não consegui carregar as contas para conciliar agora. Recarregue a página.
        </p>
      </GlassCard>,
    );
  }
  if (contas.isPending || hoje === null) {
    return moldura(
      <div role="status" aria-live="polite" className="h-48 animate-pulse rounded-glass bg-surface motion-reduce:animate-none">
        <span className="sr-only">Carregando a conciliação…</span>
      </div>,
    );
  }
  if (conta === null) {
    return moldura(
      <GlassCard padding="sm">
        <p className="text-sm text-text-secondary">Nenhuma conta bancária ou de caixa ativa para conciliar.</p>
      </GlassCard>,
    );
  }

  const diferencaCent =
    saldoBanco !== null && livro.data !== undefined ? Math.round(saldoBanco * 100) - Math.round(livro.data * 100) : null;
  const totalLinhas = extratoDaConta?.linhas.length ?? 0;
  const comPar = sugestoes.filter((s) => s.transacaoId !== null).length;
  const semPar = sugestoes.length - comPar;
  const pct = totalLinhas === 0 ? 0 : Math.round((jaConciliadas.length / totalLinhas) * 100);

  return moldura(
    <>
      <GlassCard padding="sm" className="flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <Campo id={idConta} rotulo="Conta conciliada">
            <select
              id={idConta}
              value={conta}
              onChange={(e) => setContaEscolhida(e.target.value)}
              className={CLASSE_SELECT_VIDRO}
            >
              {contasConciliaveis.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </Campo>
          <Campo id={idData} rotulo="Data do extrato">
            <Input
              id={idData}
              type="date"
              value={dataExtrato ?? ''}
              max={hoje}
              onChange={(e) => setDataDigitada(e.target.value || null)}
            />
          </Campo>
          {podeConciliar ? (
            <Campo id={idArquivo} rotulo="Arquivo do extrato (OFX ou CSV)">
              <input
                id={idArquivo}
                type="file"
                accept=".ofx,.csv"
                onChange={(e) => void aoEscolherArquivo(e)}
                className={cn(
                  'h-11 w-full rounded-control border border-border-glass bg-surface px-3 py-2 text-sm text-text-primary',
                  'file:mr-3 file:rounded-[4px] file:border-0 file:bg-accent-soft file:px-3 file:py-1 file:text-accent-strong',
                  'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                )}
              />
            </Campo>
          ) : vinculoPendente ? null : (
            <p data-sem-permissao-conciliar className="self-end text-xs text-text-secondary">
              <Lock size={12} aria-hidden className="mr-1 inline" />
              Importar extrato e fechar conciliação pedem a permissão “Importar extrato e conciliar com o banco”, com
              visão da empresa inteira.
            </p>
          )}
        </div>
        <p className="text-xs text-text-muted">
          O arquivo é lido aqui no seu navegador e não é enviado. Só as baixas que você confirmar vão para o sistema.
        </p>
        {erroDeLeitura ? (
          <p role="alert" className="text-sm text-negative">
            {erroDeLeitura}
          </p>
        ) : null}
      </GlassCard>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1.1fr_1fr]">
        {/* Amarração do saldo */}
        <GlassCard padding="sm" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className={CLASSE_ROTULO}>Amarração do saldo — {nomeDaConta}</p>
            <SeloAmarracao diferencaCent={diferencaCent} />
          </div>
          <p className="text-[13px] text-text-secondary">
            Conferir movimento a movimento não fecha a conciliação: ela fecha quando o saldo do livro bate com o saldo
            que o banco diz. Lançamento futuro não entra nessa conta.
          </p>
          <form onSubmit={amarrar} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-0.5">
              <p className={CLASSE_ROTULO}>Saldo do livro em {dataExtrato ? diaMes(dataExtrato) : '—'}</p>
              {livro.isError ? (
                <p role="alert" className="text-sm text-negative">
                  Não consegui apurar o saldo do livro.
                </p>
              ) : livro.data === undefined ? (
                <p className="num font-dado text-xl font-bold text-text-secondary">apurando…</p>
              ) : (
                <>
                  <p data-saldo-livro className="num font-dado text-xl font-bold text-text-primary">
                    {formatBRL(livro.data)}
                  </p>
                  <p className="font-dado text-[11px] text-text-muted">
                    apurado{' '}
                    <time data-carimbo dateTime={carimbarApuracao(new Date(livro.dataUpdatedAt)).iso}>
                      {carimbarApuracao(new Date(livro.dataUpdatedAt)).visivel}
                    </time>
                  </p>
                </>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={idSaldoBanco} className={CLASSE_ROTULO}>
                Saldo do extrato (R$)
              </label>
              <InputMoeda
                id={idSaldoBanco}
                value={saldoBancoTexto}
                onChange={setSaldoBancoTexto}
                placeholder="0,00"
                aria-describedby={idResultado}
              />
              <div className="flex gap-2">
                <Button type="submit">Amarrar</Button>
                <Button type="button" variant="secondary" onClick={limpar}>
                  Limpar
                </Button>
              </div>
            </div>
          </form>
          <p
            id={idResultado}
            role="status"
            aria-live="polite"
            data-amarracao
            className={cn(
              'rounded-glass-sm border px-3 py-2 text-[13px]',
              diferencaCent === null
                ? 'border-border-glass text-text-secondary'
                : diferencaCent === 0
                  ? 'border-positive/40 bg-positive-soft text-positive'
                  : 'border-alerta/40 bg-alerta-soft text-text-primary',
            )}
          >
            {diferencaCent === null
              ? 'Informe o saldo do extrato para ver a diferença que falta fechar.'
              : diferencaCent === 0
                ? `Bateu: o banco e o livro dizem ${formatBRL((saldoBanco ?? 0))} em ${dataExtrato ? diaMes(dataExtrato) : ''}.`
                : `Falta fechar ${formatBRL(Math.abs(diferencaCent) / 100)}: o banco diz ${formatBRL(saldoBanco ?? 0)} e o livro diz ${formatBRL(livro.data ?? 0)}.`}
          </p>

          <ConciliacaoRegistrada
            aberta={aberta}
            consultaFalhou={conciliacoes.isError}
            podeConciliar={podeConciliar}
            podeAbrir={saldoBanco !== null && dataExtrato !== null}
            abrindo={abrir.isPending}
            aoAbrir={() => {
              if (saldoBanco !== null && dataExtrato !== null)
                abrir.mutate({ contaId: conta, data: dataExtrato, saldoDoBanco: saldoBanco });
            }}
            aoPedirFechamento={() => setConfirmandoFechamento(true)}
          />
        </GlassCard>

        {/* Placar */}
        <GlassCard padding="sm" className="flex flex-col gap-3">
          <p className={CLASSE_ROTULO}>Conferência linha a linha</p>
          {extratoDaConta ? (
            <>
              <p className="text-[13px] text-text-secondary">
                {extratoDaConta.nome} · {totalLinhas} {totalLinhas === 1 ? 'linha' : 'linhas'} lidas no navegador.
              </p>
              <dl className="grid grid-cols-2 gap-3" data-placar>
                <Placar rotulo="Com título sugerido" valor={comPar} />
                <Placar rotulo="Já conciliadas" valor={jaConciliadas.length} />
                <Placar rotulo="Sem par" valor={semPar} />
                <Placar rotulo="No arquivo" valor={totalLinhas} />
              </dl>
              <div
                role="img"
                aria-label={`${pct} por cento das linhas do arquivo já conciliadas`}
                className="h-2 w-full overflow-hidden rounded-[2px] bg-surface-sunken"
              >
                <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
              </div>
              <p className={CLASSE_ROTULO}>{pct}% das linhas do arquivo conciliadas</p>
            </>
          ) : (
            <p className="text-[13px] text-text-secondary">
              Importe o extrato do banco (OFX ou CSV) para ver as sugestões de baixa. Importar não baixa nada: cada
              sugestão espera a sua confirmação.
            </p>
          )}
        </GlassCard>
      </div>

      {extratoDaConta ? (
        <GlassCard padding="sm" className="flex flex-col gap-3">
          {extratoDaConta.formato === 'csv' ? (
            <p role="status" data-aviso-csv className="rounded-glass-sm border border-alerta/40 bg-alerta-soft px-3 py-2 text-[13px] text-text-primary">
              CSV não traz o identificador do banco (FITID). A identidade de cada linha é montada com conta, data,
              valor e descrição — a garantia contra baixa em dobro é mais fraca que a do OFX. Prefira OFX quando o banco
              oferecer.
            </p>
          ) : null}
          {jaBaixados.isError || aReceber.isError || aPagar.isError ? (
            <p role="alert" className="text-sm text-negative">
              Não consegui conferir o que já foi conciliado nesta conta. Sem essa conferência, nenhuma sugestão é
              mostrada — recarregue a página.
            </p>
          ) : jaBaixados.isPending || aReceber.isPending || aPagar.isPending ? (
            <p role="status" aria-live="polite" className="text-sm text-text-secondary">
              Conferindo o que já foi conciliado nesta conta…
            </p>
          ) : (
            <>
              <ul className="flex flex-col gap-2" aria-label="Sugestões de baixa">
                {sugestoes.length === 0 ? (
                  <li className="text-sm text-text-secondary">Nenhuma linha nova para conciliar neste arquivo.</li>
                ) : null}
                {sugestoes.map((s) => (
                  <LinhaDeSugestao
                    key={s.linha.fitid}
                    sugestao={s}
                    titulo={s.transacaoId ? tituloPorId.get(s.transacaoId) ?? null : null}
                    hoje={hoje}
                    veredito={conta === null ? null : escrita.avaliar([{ contaId: conta, data: s.linha.data }])}
                    podeConfirmar={(t) => !vinculoPendente && podeBaixarTitulo(vinculo, t)}
                    emVoo={emVoo === s.linha.fitid}
                    ocupado={emVoo !== null || escrita.ocupado(chaveDaConciliacao)}
                    erro={erroPorFitid.get(s.linha.fitid) ?? null}
                    aoConfirmar={confirmar}
                  />
                ))}
              </ul>
              {jaConciliadas.length > 0 ? (
                <ul className="flex flex-col gap-1.5" aria-label="Linhas já conciliadas">
                  {jaConciliadas.map((l) => (
                    <li
                      key={l.fitid}
                      data-ja-conciliada={l.fitid}
                      className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-glass-sm bg-surface-sunken px-3 py-2 text-xs text-text-secondary"
                    >
                      <CheckCircle2 size={14} aria-hidden className="text-positive" />
                      <span className="font-dado">{diaMes(l.data)}</span>
                      <span className="text-text-primary">{l.descricao || 'Sem descrição'}</span>
                      <span className="num font-dado">{formatBRL(l.valor)}</span>
                      <span>Já conciliada</span>
                      {conciliadosAgora.get(l.fitid) ? <span>· {conciliadosAgora.get(l.fitid)}</span> : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          )}
        </GlassCard>
      ) : null}
    </>,
    <ConfirmDialog
      open={confirmandoFechamento}
      onClose={() => setConfirmandoFechamento(false)}
      onConfirm={() => {
        if (aberta) fechar.mutate(aberta.id);
        setConfirmandoFechamento(false);
      }}
      titulo="Fechar a conciliação?"
      descricao={
        aberta
          ? `Fechar trava o estorno de toda baixa da conta ${nomeDaConta} com data até ${diaMes(aberta.data_referencia)}. Esta ação não tem desfazer: depois de fechada, nenhuma baixa até essa data pode ser estornada.`
          : 'Não há conciliação aberta nesta conta.'
      }
      confirmLabel="Fechar e travar"
    />
  );
}

function ConciliacaoRegistrada({
  aberta,
  consultaFalhou,
  podeConciliar,
  podeAbrir,
  abrindo,
  aoAbrir,
  aoPedirFechamento,
}: {
  aberta: { data_referencia: string; saldo_do_banco: number; saldo_do_sistema: number } | null;
  consultaFalhou: boolean;
  podeConciliar: boolean;
  podeAbrir: boolean;
  abrindo: boolean;
  aoAbrir: () => void;
  aoPedirFechamento: () => void;
}) {
  if (consultaFalhou) {
    return (
      <p role="alert" className="text-sm text-negative">
        Não consegui ler as conciliações desta conta.
      </p>
    );
  }
  if (aberta) {
    const dif = Math.round(aberta.saldo_do_banco * 100) - Math.round(aberta.saldo_do_sistema * 100);
    return (
      <div data-conciliacao-aberta className="flex flex-col gap-2 border-t border-border-glass pt-3">
        <p className="text-[13px] text-text-primary">
          Conciliação aberta em {diaMes(aberta.data_referencia)}: o banco disse {formatBRL(aberta.saldo_do_banco)} e o
          livro tinha {formatBRL(aberta.saldo_do_sistema)} na abertura
          {dif === 0 ? ' — bateu.' : ` — diferença de ${formatBRL(dif / 100)}.`}
        </p>
        {podeConciliar ? (
          <div>
            <Button type="button" variant="secondary" onClick={aoPedirFechamento}>
              <Lock size={14} aria-hidden /> Fechar conciliação
            </Button>
          </div>
        ) : null}
      </div>
    );
  }
  if (!podeConciliar) return null;
  return (
    <div className="flex flex-col gap-2 border-t border-border-glass pt-3">
      <p className="text-xs text-text-secondary">
        Abrir registra o saldo do banco e o do livro nesta data, com a sua assinatura. Uma conciliação aberta por conta.
      </p>
      <div>
        <Button type="button" variant="secondary" disabled={!podeAbrir || abrindo} onClick={aoAbrir}>
          <Link2 size={14} aria-hidden /> Abrir conciliação nesta data
        </Button>
      </div>
    </div>
  );
}

function SeloAmarracao({ diferencaCent }: { diferencaCent: number | null }) {
  const texto =
    diferencaCent === null ? 'Saldo do banco não informado' : diferencaCent === 0 ? 'Bateu' : 'Diferença a fechar';
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-[2px] px-1.5 py-0.5 font-dado text-[10px] font-semibold tracking-[0.08em] uppercase',
        diferencaCent === null
          ? 'bg-surface-sunken text-text-secondary'
          : diferencaCent === 0
            ? 'bg-positive-soft text-positive'
            : 'bg-alerta-soft text-alerta',
      )}
    >
      {texto}
    </span>
  );
}

function LinhaDeSugestao({
  sugestao: s,
  titulo,
  hoje,
  veredito,
  podeConfirmar,
  emVoo,
  ocupado,
  erro,
  aoConfirmar,
}: {
  sugestao: Sugestao;
  titulo: TituloEmAberto | null;
  hoje: string;
  /** O veredito da guarda de período conciliado para ESTA linha (fail-closed: nulo = sem botão). */
  veredito: VereditoDaGuarda | null;
  podeConfirmar: (t: TituloEmAberto) => boolean;
  emVoo: boolean;
  ocupado: boolean;
  erro: string | null;
  aoConfirmar: (s: Sugestao, t: TituloEmAberto) => void;
}) {
  const futura = s.linha.data > hoje;
  const bloqueada = veredito === null || !veredito.permitido;
  const entrada = s.linha.valor > 0;
  return (
    <li
      data-sugestao={s.linha.fitid}
      data-confianca={s.confianca}
      className="flex flex-col gap-2 rounded-glass-sm border border-border-glass px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="flex flex-wrap items-baseline gap-x-3 text-sm">
          <span className="font-dado text-xs text-text-secondary">{diaMes(s.linha.data)}</span>
          <span className="font-medium text-text-primary">{s.linha.descricao || 'Sem descrição'}</span>
          <span className={cn('num font-dado font-semibold', entrada ? 'text-positive' : 'text-negative')}>
            {entrada ? '+' : '−'} {formatBRL(Math.abs(s.linha.valor))}
          </span>
        </p>
        <p className="font-dado text-[11px] break-all text-text-muted">FITID {s.linha.fitid}</p>
        <p className="text-xs text-text-secondary">
          {ROTULO_CONFIANCA[s.confianca]}
          {titulo ? ` · título “${titulo.descricao || 'sem descrição'}”, vence ${diaMes(titulo.data)}, saldo ${formatBRL(titulo.saldo)}` : ''}
        </p>
        {futura ? (
          <p className="text-xs text-negative">A data desta linha é depois de hoje: baixa é dinheiro que já andou.</p>
        ) : null}
        {veredito !== null && !veredito.permitido && !veredito.aguardando ? (
          <p data-periodo-fechado className="text-xs text-negative">
            {veredito.motivo}
          </p>
        ) : null}
        {erro ? (
          <p role="alert" className="text-xs text-negative">
            {erro}
          </p>
        ) : null}
      </div>
      {titulo && !futura && !bloqueada && podeConfirmar(titulo) ? (
        <Button
          type="button"
          size="md"
          className="shrink-0"
          disabled={ocupado}
          onClick={() => aoConfirmar(s, titulo)}
          aria-label={`Confirmar baixa de ${s.linha.descricao || 'linha'} (${formatBRL(Math.abs(s.linha.valor))})`}
        >
          {emVoo ? 'Registrando…' : 'Confirmar baixa'}
        </Button>
      ) : null}
    </li>
  );
}

function Placar({ rotulo, valor }: { rotulo: string; valor: number }) {
  return (
    <div>
      <dt className={CLASSE_ROTULO}>{rotulo}</dt>
      <dd className="num font-dado text-lg font-bold text-text-primary">{valor}</dd>
    </div>
  );
}

function Campo({ id, rotulo, children }: { id: string; rotulo: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={CLASSE_ROTULO}>
        {rotulo}
      </label>
      {children}
    </div>
  );
}
