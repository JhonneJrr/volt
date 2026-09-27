import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, CreditCard } from 'lucide-react';
import { Button, GlassCard, Recolhivel, cn } from '../../../../components/ui';
import { formatBRL } from '../../../../lib/format';
import { carimbarApuracao } from '../../../../lib/carimbo';
import { podeMoverEntreContas } from '../../../../lib/permissoes';
import { faturaSobrepostaAoCiclo } from '../../../../lib/cicloAberto';
import {
  useCicloAbertoDoCartao,
  useContas,
  useFaturasDeCartao,
  useGerarFaturaDeCartao,
  useHojeDoEspaco,
  useMeuVinculo,
} from '../../../../lib/hooks';
import type { Conta, FaturaDeCartao } from '../../../../types';
import { TELA_CONTAS } from '../../blocosDeContas';
import { cartaoNoRecorte, ehRecorteDeCartoes, estadoDaConsulta, estadoDoRecorte } from '../painel/filtrosDeDestino';
import { CabecalhoDeBloco } from './CabecalhoDeBloco';
import { cartoesComFaturaEmAberto, faturaAPagar } from './faturasDoCartao';
import { resumoDoCartao } from './resumosDeBloco';

/**
 * Bloco 6 — Cartão de crédito com fatura (`12.5`, spec §10). Mockup aprovado,
 * `cartaoDeCredito()` (`:1003-1051`): nome e instituição, a FATURA (nunca
 * "saldo"), fechamento × vencimento e o "Pagar fatura".
 *
 * 🔴 CARTÃO É CONTA DE PASSIVO: o número é a FATURA, e ela é a FOTOGRAFIA que
 * `gerar_fatura_de_cartao` gravou em `fatura_de_cartao` (selada). Este
 * componente nunca soma compras para "descobrir" a fatura.
 *
 * 🔴 O CICLO É DO BANCO (ruling R1): com fatura em aberto, fechamento e
 * vencimento são os DELA; sem fatura, o ciclo aberto vem de `ciclo_do_cartao`
 * (`useCicloAbertoDoCartao`), nunca de conta de data no cliente.
 *
 * 🔴 "Pagar fatura" abre `DialogoDePagamentoDeFatura` (via `aoPagar`, que a
 * página liga a `?pagarFatura=<id>`) — NUNCA o diálogo de transferência.
 * "Gerar fatura" chama `gerar_fatura_de_cartao` com o ÚLTIMO FECHAMENTO (de
 * `ciclo_do_cartao`), nunca com hoje — a fatura só existe com o ciclo fechado
 * (rodada 1, C1). Sem ela a fatura nunca nasce. Os dois só aparecem para quem pode — as duas
 * RPCs cobram o verbo `lancar` (`podeMoverEntreContas`, fail-closed).
 *
 * ⚠️ A barra de LIMITE do mockup ficou fora: `contas` não tem coluna de limite,
 * e inventar um número seria pior que omitir (divergência no relatório).
 */

const CLASSE_ROTULO = 'font-dado text-[10px] font-medium tracking-[0.16em] text-text-secondary uppercase';

function diaMes(iso: string): string {
  const [, mes, dia] = iso.split('-');
  return `${dia}/${mes}`;
}

export function CartaoDeCredito({ aoPagar }: { aoPagar?: (faturaId: string) => void }) {
  const contas = useContas();
  const faturas = useFaturasDeCartao();
  const { vinculo, isPending: vinculoPendente } = useMeuVinculo();
  const podeMover = !vinculoPendente && podeMoverEntreContas(vinculo);
  const cartoes = useMemo(() => (contas.data ?? []).filter((c) => c.tipo === 'cartao' && !c.arquivada), [contas.data]);

  //  Destino do Hoje (§8.9): `?cartoes=vencida|7dias` mostra SÓ os cartões cuja
  //  fatura A PAGAR (`faturaAPagar`, a regra única) casa o recorte do item.
  const [parametros, setParametros] = useSearchParams();
  const cartoesDaUrl = parametros.get('cartoes');
  const recorteDeCartoes = ehRecorteDeCartoes(cartoesDaUrl) ? cartoesDaUrl : null;
  const hojeDoEspacoConsulta = useHojeDoEspaco();
  const { hoje: hojeDoEspaco } = hojeDoEspacoConsulta;
  //  Fix round 1 (achado Codex, item 4): com recorte ativo e `hoje` ainda não
  //  resolvido, `hojeDoEspaco === null` cobria TANTO carregando quanto erro
  //  com o mesmo "mostra todos os cartões" -- agora o corpo abaixo trata os
  //  dois estados antes de chegar na grade.
  const estadoRecorteDeCartoes = estadoDoRecorte(recorteDeCartoes !== null, estadoDaConsulta(hojeDoEspacoConsulta));
  //  Fix round 2 (achado Codex): a lista visível deriva do RETORNO de
  //  `estadoDoRecorte(` -- não mais de um ternário sobre `hojeDoEspaco === null`
  //  (que confundia carregando com erro, item 4 do fix round 1). `if`, não
  //  ternário: só filtra quando o estado é `'pronto'` de verdade; a checagem
  //  de nulo que sobra é só a narrowing do TypeScript, nunca o discriminante.
  let cartoesVisiveis = cartoes;
  if (estadoRecorteDeCartoes === 'pronto' && recorteDeCartoes !== null && hojeDoEspaco !== null) {
    cartoesVisiveis = cartoes.filter((c) =>
      cartaoNoRecorte(faturaAPagar((faturas.data ?? []).filter((f) => f.conta_id === c.id)), recorteDeCartoes, hojeDoEspaco),
    );
  }
  function limparCartoes() {
    setParametros(
      (antes) => {
        const proximo = new URLSearchParams(antes);
        proximo.delete('cartoes');
        return proximo;
      },
      { replace: true },
    );
  }

  const cabecalho = (
    <CabecalhoDeBloco
      id="t-cartao"
      titulo="Cartão de crédito"
      legenda="fatura · fechamento · vencimento"
      codigo="12.5"
      texto="fluxo de caixa"
    />
  );

  //  O resumo depende das DUAS consultas (cartões vêm de `contas`, faturas em
  //  aberto de `fatura_de_cartao`): pendente se qualquer uma estiver, erro se
  //  qualquer uma falhar. Passar só uma diria "0 com fatura em aberto" com a outra
  //  ainda carregando.
  const resumo = resumoDoCartao({
    erro: contas.isError || faturas.isError,
    carregando: contas.isPending || faturas.isPending,
    cartoes: cartoes.length,
    //  Cartões (ativos, os mesmos do corpo) com fatura em aberto, pela MESMA regra
    //  que escolhe a fatura de cada cartão (`faturaAPagar`) — nunca a soma de todas
    //  as faturas em aberto do espaço.
    faturasEmAberto: cartoesComFaturaEmAberto(cartoes, faturas.data ?? []),
  });

  let corpo;
  if (contas.isError || faturas.isError || estadoRecorteDeCartoes === 'erro') {
    corpo = (
      <GlassCard padding="sm">
        <p role="alert" className="text-sm text-negative">
          {estadoRecorteDeCartoes === 'erro' && !(contas.isError || faturas.isError)
            ? 'Não consegui apurar o hoje do espaço para aplicar o filtro. Recarregue a página.'
            : 'Não consegui carregar os cartões e as faturas agora. Recarregue a página.'}
        </p>
      </GlassCard>
    );
  } else if (contas.isPending || faturas.isPending || estadoRecorteDeCartoes === 'carregando') {
    corpo = (
      <div role="status" aria-live="polite" className="h-48 animate-pulse rounded-glass bg-surface motion-reduce:animate-none">
        <span className="sr-only">Carregando os cartões…</span>
      </div>
    );
  } else if (cartoes.length === 0) {
    corpo = (
      <GlassCard padding="sm">
        <p className="text-sm text-text-secondary">
          Esta empresa não tem cartão de crédito cadastrado. Cadastre em “Nova conta”, com o tipo Cartão de crédito.
        </p>
      </GlassCard>
    );
  } else {
    corpo = (
      <>
        {recorteDeCartoes !== null ? (
          <p data-recorte-de-cartoes={recorteDeCartoes} className="font-dado text-xs text-text-secondary">
            filtrado: {recorteDeCartoes === 'vencida' ? 'faturas vencidas' : 'faturas vencendo em 7 dias'} ·{' '}
            <button type="button" onClick={limparCartoes} className="min-h-11 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-accent">
              limpar
            </button>
          </p>
        ) : null}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {cartoesVisiveis.map((c) => (
            <UmCartao
              key={c.id}
              cartao={c}
              faturas={(faturas.data ?? []).filter((f) => f.conta_id === c.id)}
              momento={faturas.dataUpdatedAt}
              podeMover={podeMover}
              aoPagar={aoPagar}
            />
          ))}
        </div>
      </>
    );
  }

  return (
    <section data-bloco="cartao" aria-labelledby="t-cartao" className="flex flex-col gap-3">
      <Recolhivel tela={TELA_CONTAS} bloco="cartao" idDoCabecalho="t-cartao" cabecalho={cabecalho} resumo={resumo}>
        {corpo}
      </Recolhivel>
    </section>
  );
}

function UmCartao({
  cartao,
  faturas,
  momento,
  podeMover,
  aoPagar,
}: {
  cartao: Conta;
  faturas: FaturaDeCartao[];
  momento: number;
  podeMover: boolean;
  aoPagar?: (faturaId: string) => void;
}) {
  const { hoje } = useHojeDoEspaco();
  const ciclo = useCicloAbertoDoCartao(
    { dia_fechamento: cartao.dia_fechamento ?? null, dia_vencimento: cartao.dia_vencimento ?? null },
    hoje,
  );
  const gerar = useGerarFaturaDeCartao();

  //  A fatura A PAGAR é a mais antiga ainda não paga: fatura vencida vem antes.
  const aPagar = useMemo(() => faturaAPagar(faturas), [faturas]);
  const vencida = aPagar !== null && hoje !== null && aPagar.vencimento < hoje;
  //  C1 (rodada 1): a fatura só existe com o ciclo FECHADO. "Gerar" pede à RPC
  //  o ÚLTIMO fechamento (de `ciclo_do_cartao`, nunca hoje) e só aparece quando
  //  esse ciclo não tem fatura ou tem fatura AINDA NÃO PAGA (recalcular). Fatura
  //  paga nunca é oferecida nem anunciada como "gerada" — a RPC devolveria o id
  //  dela sem mexer em nada.
  const ultimo = ciclo.ultimoFechamento;
  const faturaDoUltimo = ultimo === null ? undefined : faturas.find((f) => f.fechamento === ultimo);
  //  Rodada 2: fatura emitida num dia de fechamento ANTIGO que cobre parte da
  //  janela do último ciclo. Gerar por cima cobraria as mesmas compras duas
  //  vezes: bloqueia e diz por quê. Sem a janela ainda (carregando), também
  //  não oferece — fail-closed.
  const sobreposta =
    ultimo === null || ciclo.anteriorDoUltimo === null
      ? null
      : faturaSobrepostaAoCiclo(faturas, ultimo, ciclo.anteriorDoUltimo);
  const acaoDeGerar: 'gerar' | 'recalcular' | null =
    ultimo === null || ciclo.semCiclo || ciclo.anteriorDoUltimo === null || sobreposta !== null
      ? null
      : faturaDoUltimo === undefined
        ? 'gerar'
        : faturaDoUltimo.paga_em === null
          ? 'recalcular'
          : null;
  const carimbo = carimbarApuracao(new Date(momento));
  const sigla = cartao.nome.trim().slice(0, 2).toUpperCase() || 'CC';

  return (
    <GlassCard padding="sm" className="flex flex-col gap-3" data-cartao={cartao.id}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-3">
          <span
            aria-hidden
            className="num flex size-9 items-center justify-center rounded-control bg-accent-soft font-dado text-xs font-bold text-accent-strong"
          >
            {sigla}
          </span>
          <div>
            <h3 className="font-numero text-sm font-bold text-text-primary">{cartao.nome}</h3>
            <p className={CLASSE_ROTULO}>
              Cartão de crédito{cartao.instituicao ? ` · ${cartao.instituicao}` : ''}
            </p>
          </div>
        </div>
        <CreditCard size={18} aria-hidden className="shrink-0 text-text-muted" />
      </div>

      {aPagar ? (
        <div className="flex flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <p className={CLASSE_ROTULO}>Fatura a pagar</p>
            {vencida ? (
              <span className="inline-flex items-center gap-1 rounded-[2px] bg-negative-soft px-1.5 py-0.5 font-dado text-[10px] font-semibold tracking-[0.08em] text-negative uppercase">
                <AlertTriangle size={12} aria-hidden /> Vencida
              </span>
            ) : null}
          </div>
          <p data-valor className="num font-dado text-2xl leading-tight font-bold text-text-primary">
            {formatBRL(aPagar.total)}
          </p>
          <p className="font-dado text-[11px] text-text-muted">
            apurado <time data-carimbo dateTime={carimbo.iso}>{carimbo.visivel}</time>
          </p>
        </div>
      ) : (
        <p className="inline-flex items-center gap-1.5 text-sm text-text-secondary">
          <CheckCircle2 size={14} aria-hidden className="text-positive" /> Nenhuma fatura em aberto.
        </p>
      )}

      <dl className="grid grid-cols-2 gap-2 rounded-glass-sm bg-surface-sunken p-3 text-xs">
        <div>
          <dt className={CLASSE_ROTULO}>{aPagar ? 'Esta fatura' : 'Ciclo aberto'}</dt>
          <dd className="num font-dado text-text-primary">
            {aPagar ? `Fecha ${diaMes(aPagar.fechamento)}` : <CicloTexto ciclo={ciclo} campo="fechamento" />}
          </dd>
        </div>
        <div>
          <dt className={CLASSE_ROTULO}>Vencimento</dt>
          <dd className={cn('num font-dado', vencida ? 'font-semibold text-negative' : 'text-text-primary')}>
            {aPagar ? `Vence ${diaMes(aPagar.vencimento)}` : <CicloTexto ciclo={ciclo} campo="vencimento" />}
          </dd>
        </div>
      </dl>

      {sobreposta && ultimo ? (
        <p data-ciclo-sobreposto className="text-xs text-alerta">
          Já existe uma fatura que fechou em {diaMes(sobreposta.fechamento)} e cobre parte do ciclo que fechou em{' '}
          {diaMes(ultimo)} (o dia de fechamento do cartão mudou). Gerar agora cobraria as mesmas compras duas vezes:
          confira as duas faturas antes.
        </p>
      ) : null}

      <p className={CLASSE_ROTULO}>Fatura é dívida, não caixa: fica fora do saldo geral</p>

      {podeMover ? (
        <div className="flex flex-wrap gap-2">
          {aPagar && aPagar.total > 0 && aoPagar ? (
            <Button type="button" onClick={() => aoPagar(aPagar.id)} aria-label={`Pagar fatura do ${cartao.nome}`}>
              Pagar fatura
            </Button>
          ) : null}
          {acaoDeGerar !== null && ultimo !== null ? (
            <Button
              type="button"
              variant="secondary"
              disabled={gerar.isPending}
              data-gerar-fatura={ultimo}
              onClick={() => gerar.mutate({ contaId: cartao.id, referencia: ultimo })}
            >
              {acaoDeGerar === 'gerar'
                ? `Gerar fatura que fechou em ${diaMes(ultimo)}`
                : `Recalcular fatura que fechou em ${diaMes(ultimo)}`}
            </Button>
          ) : null}
        </div>
      ) : null}
    </GlassCard>
  );
}

function CicloTexto({
  ciclo,
  campo,
}: {
  ciclo: ReturnType<typeof useCicloAbertoDoCartao>;
  campo: 'fechamento' | 'vencimento';
}) {
  if (ciclo.semCiclo) return <span className="text-text-secondary">sem ciclo configurado</span>;
  if (ciclo.isError) return <span className="text-negative">indisponível</span>;
  const data = ciclo[campo];
  if (data === null) return <span className="text-text-secondary">apurando…</span>;
  return <>{campo === 'fechamento' ? `Fecha ${diaMes(data)}` : `Vence ${diaMes(data)}`}</>;
}
