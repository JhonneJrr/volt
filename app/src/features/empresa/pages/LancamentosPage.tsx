import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { Button, GlassCard } from '../../../components/ui';
import { hojeLocalISO } from '../../../lib/format';
import { useMesAtivo } from '../mesAtivoContexto';
import type { Transacao } from '../../../types';
import { useGastosData } from '../../gastos/useGastosData';
import { AddGastoDialog } from '../../gastos/components/AddGastoDialog';
import { FiltrosGastos } from '../../gastos/components/FiltrosGastos';
import type { Periodo } from '../../gastos/components/FiltrosGastos';
import { ListaGastos } from '../../gastos/components/ListaGastos';

/**
 * Rótulo pequeno "código do microprocesso · nome" -- mesmo padrão que
 * `PainelPage.tsx`/`DrePage.tsx`/`PendenciasPage.tsx` já usam, reaproveitado
 * aqui para o cartão principal desta aba (Task 12).
 */
function Eyebrow({ codigo, texto }: { codigo: string; texto: string }) {
  return (
    <div className="flex items-center gap-2 font-dado text-[10px] font-semibold tracking-[0.14em] text-text-muted uppercase">
      <span className="text-accent-strong">{codigo}</span>
      <span>{texto}</span>
      <span aria-hidden className="h-px flex-1 bg-border-glass" />
    </div>
  );
}

/**
 * Divide o mês em quinzenas pelo DIA (1–15 / 16–fim) — o mesmo corte que
 * `FiltrosGastos` oferece na aba Gastos pessoal. Copiado (não importado) de
 * `GastosPage.tsx`: é uma função pura de 4 linhas, privada àquela página, e
 * `GastosPage` é território do app pessoal ao vivo — extrair um `lib/`
 * compartilhado dela não foi pedido por esta task, e mexer nela para isso
 * seria risco sem necessidade real. Ver o `ADENDO DO CONTROLADOR` da Task 7.
 */
function noPeriodo(data: string, periodo: Periodo): boolean {
  if (periodo === 'mes') return true;
  const dia = Number(data.slice(8, 10));
  return periodo === 'primeira' ? dia <= 15 : dia >= 16;
}

/**
 * Lançamentos (Task 7, microprocesso `13.1` — lançamentos contábeis,
 * escrituração): a máquina que alimenta A pagar, A receber, Conferência, DRE
 * e Painel — todas leem `transacoes`, esta tela é quem cria e edita.
 *
 * **Task 17 (o eixo saída × entrada):** até aqui, `useGastosData` era
 * hard-wired em `useTransacoes({ tipo: 'saida' })` — só criava e listava
 * SAÍDAS, e "A receber" ficava sem produtor (achado da revisão da Task 7).
 * Fechado nesta task: `useGastosData({ todosOsTipos: true })` lê os dois
 * tipos (a leitura precisava ser condicional — sem isso, esta aba não
 * listaria as entradas que ela mesma cria), e `AddGastoDialog` ganhou
 * `permitirEscolherTipo`, o seletor "+ Entrada / − Saída" (default saída).
 *
 * **Não é a `GastosPage` reaproveitada inteira** (aquela é acoplada ao
 * conceito FLUXO do app pessoal — `Eclusa`, `GotaCriacao`, `LequeMagnetico`,
 * `Reservatorio`, `DonutGastosPorCategoria`, `AddOrcamentoDialog`). O que se
 * reaproveita são os COMPONENTES: `ListaGastos`, `AddGastoDialog`,
 * `FiltrosGastos` e o hook `useGastosData` — nenhum dos quatro depende de
 * orçamento, então nada precisou ser extraído ou ter a assinatura mudada.
 * `useGastosData` já resolve o espaço ativo por `useEspacoAtivo()`: no espaço
 * de empresa ela lista (e grava) os lançamentos da EMPRESA, sem código extra
 * aqui — mesmo hook, espaço diferente.
 *
 * Escopo de dados: SAÍDAS e ENTRADAS (Task 17; era só saídas antes) do MÊS
 * CORRENTE (`periodoDoMesCorrente`, `lib/format.ts`, extraído na Task 6 e já
 * usado por `DrePage`/`PainelPage`: mesma janela de tempo que as outras
 * vistas de empresa assumem por padrão).
 *
 * `erro` (achado da revisão da Task 7): `useGastosData` antes coagia falha
 * para array vazio, indistinguível de "mês genuinamente sem lançamento" —
 * pior aqui do que na DRE, porque esta é a tela de CRIAÇÃO: quem vê "nenhum
 * lançamento" depois de uma falha de rede tende a relançar um registro que
 * já existe. Gateado como `CartaoTotal` (`DrePage.tsx`) e os tiles de
 * `PainelPage.tsx`: mensagem de erro, nunca contagem fabricada.
 *
 * Gramática visual: a mesma dos irmãos de mesa (`TitulosPage`,
 * `ConferenciaPage`, `DrePage`) — `h1` + subtítulo, `p-6 lg:p-8`, `GlassCard`
 * como boia. **Não** herda o Reservatório/a metáfora de água — essa é FLUXO,
 * e "a metáfora da água não sobrevive inteira no desktop"
 * (`.claude/identidade-visual.md`). `ListaGastos` mantém o próprio Fio/bolhas
 * como veio da aba Gastos: linguagem herdada, não inventada aqui.
 */
export function LancamentosPage() {
  // Task 17: `todosOsTipos` — sem ela, esta aba não listaria as entradas que
  // ela mesma cria (a leitura ficaria presa em `tipo: 'saida'`, ver o
  // cabeçalho de `useGastosData.ts`).
  const { loading, erro, categorias, contas, transacoes, adicionarGasto, editarGasto } = useGastosData({
    todosOsTipos: true,
  });

  const [categoriaSelecionada, setCategoriaSelecionada] = useState<string | null>(null);
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const [dialogAberto, setDialogAberto] = useState(false);
  const [emEdicao, setEmEdicao] = useState<Transacao | null>(null);

  // `?novo=1` — contrato de interface com a paleta de comandos (Task 11,
  // `PaletaComandos.tsx`): "Novo lançamento" navega para cá com o parâmetro,
  // e é esta página quem abre o diálogo de verdade (a paleta só navega, não
  // conhece `AddGastoDialog`). O parâmetro é removido logo depois — sem
  // isto, um recarregamento da página reabriria o diálogo sozinho.
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    if (searchParams.get('novo') !== '1') return;
    setDialogAberto(true);
    setSearchParams(
      (atual) => {
        const proximo = new URLSearchParams(atual);
        proximo.delete('novo');
        return proximo;
      },
      { replace: true },
    );
  }, [searchParams, setSearchParams]);

  const { dataInicio, dataFim, rotulo } = useMesAtivo().periodo;

  const categoriaPorId = useMemo(
    () => new Map(categorias.map((c) => [c.id, c])),
    [categorias],
  );
  const contaPorId = useMemo(() => new Map(contas.map((c) => [c.id, c])), [contas]);

  const doMes = useMemo(
    () => transacoes.filter((t) => t.data >= dataInicio && t.data <= dataFim),
    [transacoes, dataInicio, dataFim],
  );

  const listaFiltrada = useMemo(() => {
    const filtrada = doMes
      .filter((t) => noPeriodo(t.data, periodo))
      .filter((t) => categoriaSelecionada === null || t.categoria_id === categoriaSelecionada);
    return [...filtrada].sort((a, b) => {
      if (a.data !== b.data) return a.data < b.data ? 1 : -1;
      return a.criado_em < b.criado_em ? 1 : -1;
    });
  }, [doMes, periodo, categoriaSelecionada]);

  function fecharDialogo() {
    setDialogAberto(false);
    setEmEdicao(null);
  }

  return (
    <div data-lancamentos className="flex flex-col gap-6 p-6 lg:p-8">
      <header data-lancamentos-acoes className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-text-primary">Lançamentos</h1>
          <p className="text-sm text-text-secondary">
            Escrituração de {rotulo}: registre e edite as saídas e entradas da empresa por aqui — é o que
            alimenta A pagar, A receber, Conferência, DRE e Painel.
          </p>
        </div>
        <Button type="button" onClick={() => setDialogAberto(true)}>
          <Plus size={16} strokeWidth={2.5} aria-hidden />
          Novo lançamento
        </Button>
      </header>

      {loading ? (
        <div className="h-72 animate-pulse rounded-glass bg-surface" role="status" aria-live="polite">
          <span className="sr-only">Carregando lançamentos…</span>
        </div>
      ) : erro ? (
        // Nunca "0 lançamentos"/"nenhum lançamento" durante uma falha real — essa
        // frase é indistinguível de mês vazio, e esta é a tela de CRIAÇÃO (ver o
        // docblock acima). Mesma frase de erro que `ListaDeLancamentos.tsx` já usa
        // nas outras vistas de empresa, para o vocabulário de falha ser um só.
        <GlassCard padding="none">
          <p role="alert" className="p-5 text-sm text-negative">
            Não consegui carregar agora. Recarregue a página.
          </p>
        </GlassCard>
      ) : (
        <>
          <FiltrosGastos
            categorias={categorias}
            categoriaSelecionada={categoriaSelecionada}
            onCategoria={setCategoriaSelecionada}
            periodo={periodo}
            onPeriodo={setPeriodo}
          />

          {/* `data-lancamentos-lista` isolado (não `data-lancamentos-acoes` acima
              nem o `FiltrosGastos` entre os dois): o piso de 44px desta task
              cobre os controles que ELA introduz — o botão "Novo lançamento" e
              cada linha de `ListaGastos` — não o corpo do `FiltrosGastos`
              reaproveitado, cujos chips (`py-1.5` ≈ 32px) vêm inalterados do
              app pessoal. Ver o achado no relatório da Task 7: mudar aquele
              padding mexeria num componente AO VIVO do app pessoal por uma
              exigência que só esta seção tem — decisão que a task pediu para
              não tomar sozinho. */}
          <div data-lancamentos-lista>
            <GlassCard className="flex flex-col gap-4">
              <Eyebrow codigo="13.1" texto="lançamentos" />
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold text-text-primary">{rotulo}</h2>
                <span className="text-sm text-text-secondary">
                  {listaFiltrada.length} {listaFiltrada.length === 1 ? 'lançamento' : 'lançamentos'}
                </span>
              </div>
              {listaFiltrada.length === 0 ? (
                <p className="py-10 text-center text-sm text-text-muted">
                  Nenhum lançamento neste período. Toque em "Novo lançamento" para registrar o primeiro.
                </p>
              ) : (
                <ListaGastos
                  transacoes={listaFiltrada}
                  categoriaPorId={categoriaPorId}
                  contaPorId={contaPorId}
                  onEditar={setEmEdicao}
                />
              )}
            </GlassCard>
          </div>
        </>
      )}

      <AddGastoDialog
        open={dialogAberto || emEdicao !== null}
        onClose={fecharDialogo}
        registroEmEdicao={emEdicao}
        permitirPendente
        permitirEscolherTipo
        onSalvar={(input) => {
          if (emEdicao) editarGasto(emEdicao.id, input);
          else adicionarGasto(input);
          fecharDialogo();
        }}
        categorias={categorias}
        contas={contas}
        dataPadrao={hojeLocalISO()}
      />
    </div>
  );
}
