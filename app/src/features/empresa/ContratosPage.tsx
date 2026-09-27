import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { AvisoDeListaParcial, Button, GlassCard, cn } from '../../components/ui';
import { RotuloDeMicroprocesso } from './components/RotuloDeMicroprocesso';
import { AddContratoDialog } from './components/AddContratoDialog';
import { FichaDoContrato } from './components/FichaDoContrato';
import {
  ehTabelaAusente,
  useClientesParaEscolha,
  useNomesDeClientes,
  useContratos,
  useCriarContrato,
  useHojeDoEspaco,
  useMembros,
  useMeuVinculo,
  useResumoDeContratos,
  useSetores,
} from '../../lib/hooks';
import { podeGerirContrato, rotuloDePeriodicidade, rotuloDeSituacao, situacaoDoContrato } from '../../lib/contratos';
import { traduzirErroDeContrato, type Contrato, type EntradaDeContrato, type FiltroDeContrato } from '../../lib/services/contratos';
import { formatBRL } from '../../lib/format';
import { useEspacoAtivo } from '../../lib/espacoAtivoContexto';
import { contagemDoHoje, contratoNoRecorte, ehRecorteDeContratos, estadoDaConsulta, estadoDoRecorte } from './components/painel/filtrosDeDestino';
import type { RecorteDeContratos } from './components/painel/filtrosDeDestino';
import type { IdDoItemDoHoje } from '../../lib/painel/tipos';

/**
 * Contratos (fase 1, 05/09/2026) -- a 12ª aba do Volt Empresa, abrindo o setor
 * 6 do mapa. `6.1` geração de contrato. Casco reusado de `PedidosDoEspaco.tsx`
 * e `ComissoesDoEspaco.tsx`.
 *
 * ⚠️ T6 criou a lista sem o botão "Novo contrato" e sem a ficha por linha; T7
 * (esta tarefa) acrescenta o botão e o diálogo do caminho AVULSO da D1 -- a
 * ficha (por linha) continua sendo T8/T9. A página ainda NÃO é roteada
 * (T10) -- um componente não referenciado compila, um `import` para arquivo
 * ausente não.
 *
 * ── O botão "Novo contrato" -- gating por `podeGerirContrato` (T1) ──────────
 * Conveniência, não segurança: quem não tem `gerir_contratos` no alcance do
 * setor nunca vê o botão, mas quem decide de verdade é a policy
 * `contratos_insert` (§4.8 da spec). O `setor_id` testado é o PRÓPRIO setor
 * de quem olha -- é nele que o diálogo pré-preenche e trava o campo (D5),
 * então é essa combinação que a policy aceitaria.
 *
 * ── O elemento memorável da fase: um lugar só, dois recortes (D3) ───────────
 * O seletor `Em andamento` · `Encerrados` · `Todos` é a ÚNICA ousadia desta
 * tela -- o resto é quieto de propósito (spec §8.5, "Direção de design" do
 * plano). `?situacao=` é a mesma máquina de `?aba=` em `VendasPage.tsx` --
 * `useSearchParams` + `{ replace: true }`, padrão `'andamento'`.
 *
 * Os TRÊS recortes são chamadas SEPARADAS de `useContratos` -- não um filtro
 * em memória por cima de uma única busca: o docblock de `useContratos.ts`
 * exige que trocar o seletor REFAÇA a consulta, porque a situação faz parte
 * da chave da query. As contagens dos dois recortes que não estão na tela
 * (para o número ao lado de cada botão) vêm dessas mesmas duas buscas --
 * ambas leves e cacheadas, nunca um quarto endpoint.
 *
 * ── A coluna Situação é a `situacaoDoContrato` (T1), NUNCA um `if` no JSX ──
 * O gravado vence o derivado (§4.2): só `'vigente'` ganha selo derivado
 * ("inicia em DD/MM" · "vence em N dias" · "vencido" · "encerra em DD/MM" ·
 * "encerramento vencido — efetive"). Os outros cinco status devolvem o
 * próprio `rotuloDeSituacao(status)`.
 *
 * ── A coluna Valor NUNCA soma um total ───────────────────────────────────────
 * `valor_periodo` é o valor de CADA cobrança, e quem calcularia o total
 * previsto é o plano de cobrança, que é a fase 2 (§4.3, §9.2).
 */
const ID_DO_RECORTE: Readonly<Record<RecorteDeContratos, IdDoItemDoHoje>> = {
  vencido: 'contratos.vencido',
  encerramento_vencido: 'contratos.encerramento_vencido',
  a_vencer: 'contratos.aviso_vencimento',
  em_analise: 'contratos.em_analise',
};
const ROTULO_DO_RECORTE: Readonly<Record<RecorteDeContratos, string>> = {
  vencido: 'vencidos sem renovação',
  encerramento_vencido: 'encerramento vencido',
  a_vencer: 'no prazo de aviso de vencimento',
  em_analise: 'em análise',
};

export function ContratosPage() {
  const { espacoId } = useEspacoAtivo();
  const { vinculo } = useMeuVinculo();
  //  Fase Hierarquia (22/09): Contratos so APONTA o cliente (e le a marca
  //  `tem_documento`); a carteira inteira esta atras de `ver_comercial`.
  const clientes = useClientesParaEscolha(espacoId);
  //  ANEXO 2 da Task 11: o nome do cliente na lista vinha por embed
  //  (`cliente:clientes(nome)`) e voltaria `null` para um cargo com
  //  `ver_contratos` e sem `ver_comercial`. Sai da lista de escolha acima.
  const nomesDeClientes = useNomesDeClientes(espacoId);
  const setores = useSetores(espacoId);
  const membros = useMembros(espacoId);
  const [searchParams, setSearchParams] = useSearchParams();
  const situacaoParam = searchParams.get('situacao');
  const situacao: FiltroDeContrato = ehSituacao(situacaoParam) ? situacaoParam : 'andamento';
  // A ficha abre PELA LINHA (T8), casco de `FichaDoPedido`/`PedidosDoEspaco.tsx`
  // -- não é um `Dialog`. `key={selecionado.id}` no uso, abaixo, remonta a
  // ficha inteira ao trocar de linha, em vez do padrão `carregadoDe`.
  const [selecionadoId, setSelecionadoId] = useState<string | null>(null);

  function irPara(nova: FiltroDeContrato) {
    setSearchParams(
      (prev) => {
        const proximo = new URLSearchParams(prev);
        proximo.set('situacao', nova);
        return proximo;
      },
      { replace: true },
    );
  }

  // As TRES chamadas -- ver docblock do topo. Cada uma e a fonte da verdade
  // do PROPRIO recorte, e as duas que nao estao ativas alimentam so a
  // contagem ao lado do botao.
  const andamento = useContratos(espacoId, 'andamento');
  const encerrados = useContratos(espacoId, 'encerrados');
  const todos = useContratos(espacoId, 'todos');
  //  Destino do Hoje (§8.9): o recorte tem a SUA busca (status do filtro) e,
  //  nos três derivados, a pura `contratoNoRecorte` com o hoje do espaço.
  const recorte = ehRecorteDeContratos(situacao) ? situacao : null;
  const doRecorte = useContratos(espacoId, recorte ?? 'andamento');
  const hojeDoEspacoConsulta = useHojeDoEspaco();
  const { hoje: hojeDoEspaco } = hojeDoEspacoConsulta;
  const resumoDeContratos = useResumoDeContratos(recorte !== null);
  //  Fix round 1 (achado Codex, item 5): `em_analise` NÃO depende do hoje do
  //  espaço (é o status gravado); os outros três recortes dependem, e com
  //  `hoje === null` a tela dizia "Nenhum contrato neste recorte" tanto
  //  carregando quanto em erro -- um vazio fabricado.
  const dependeDeHoje = recorte !== null && recorte !== 'em_analise';
  const estadoRecorteDeContratos = estadoDoRecorte(dependeDeHoje, estadoDaConsulta(hojeDoEspacoConsulta));
  const ativa =
    recorte !== null ? doRecorte : situacao === 'andamento' ? andamento : situacao === 'encerrados' ? encerrados : todos;
  const lista =
    recorte === null || recorte === 'em_analise'
      ? (ativa.data ?? [])
      : estadoRecorteDeContratos === 'pronto' && hojeDoEspaco !== null
        ? (ativa.data ?? []).filter((c) => contratoNoRecorte(c, recorte, hojeDoEspaco))
        : [];

  const tabelaAusente = ativa.isError && ehTabelaAusente(ativa.error);
  const hoje = new Date();
  const selecionado = lista.find((c) => c.id === selecionadoId) ?? lista[0] ?? null;

  const contagens: Record<FiltroDeContrato, number | null> = {
    andamento: andamento.data?.length ?? null,
    encerrados: encerrados.data?.length ?? null,
    todos: todos.data?.length ?? null,
    vencido: null,
    encerramento_vencido: null,
    a_vencer: null,
    em_analise: null,
  };

  // `podeGerirContrato` (T1) -- o `setor_id` testado e o PROPRIO setor de
  // quem olha, porque e nele que `AddContratoDialog` pre-preenche e trava o
  // campo (D5) quando o escopo nao e `tudo`. Conveniencia, nao seguranca: a
  // policy `contratos_insert` e quem decide de verdade.
  const podeCriarContrato = podeGerirContrato(
    vinculo
      ? { papel: vinculo.papel ?? '', permissoes: vinculo.permissoes, escopo: vinculo.escopo ?? '', setorId: vinculo.setorId }
      : null,
    { setor_id: vinculo?.setorId ?? null },
  );

  const [dialogoAberto, setDialogoAberto] = useState(false);
  const [erroForm, setErroForm] = useState<string | null>(null);
  const criar = useCriarContrato(espacoId, situacao);

  function salvar(entrada: EntradaDeContrato) {
    setErroForm(null);
    criar.mutate(entrada, {
      onSuccess: () => setDialogoAberto(false),
      onError: (e) => setErroForm(traduzirErroDeContrato(e)),
    });
  }

  function fecharDialogo() {
    setDialogoAberto(false);
    setErroForm(null);
  }

  return (
    <GlassCard padding="none" data-testid="contratos" className="overflow-x-auto">
      <div className="flex flex-col gap-4 px-5 pt-5 sm:px-6 sm:pt-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <RotuloDeMicroprocesso codigo="6.1" texto="geração de contrato" />
            <h2 className="text-lg font-semibold text-text-primary">Contratos</h2>
          </div>

          {podeCriarContrato ? (
            <Button size="sm" onClick={() => setDialogoAberto(true)}>
              <Plus size={14} aria-hidden /> Novo contrato
            </Button>
          ) : null}
        </div>

        <SeletorDeSituacao situacao={situacao} contagens={contagens} aoMudar={irPara} />

        {recorte !== null ? (
          <p data-recorte-de-contratos={recorte} className="font-dado text-xs text-text-secondary">
            filtrado: {ROTULO_DO_RECORTE[recorte]} ·{' '}
            <button type="button" onClick={() => irPara('andamento')} className="min-h-11 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-accent">
              limpar
            </button>
          </p>
        ) : null}
      </div>

      {espacoId === null || ativa.isLoading || estadoRecorteDeContratos === 'carregando' ? (
        <div className="p-5 sm:p-6" role="status" aria-live="polite">
          <span className="sr-only">Carregando os contratos…</span>
          <div className="h-24 animate-pulse rounded-glass-sm bg-surface-sunken" />
        </div>
      ) : (ativa.isError && lista.length === 0) || estadoRecorteDeContratos === 'erro' ? (
        <p role="alert" className="p-5 text-sm text-negative sm:p-6">
          {estadoRecorteDeContratos === 'erro'
            ? 'Não consegui apurar o hoje do espaço para aplicar o filtro. Recarregue a página.'
            : tabelaAusente
              ? 'Esta área ainda não foi publicada nesta empresa. Fale com quem cuida do sistema.'
              : 'Não consegui carregar os contratos agora.'}
        </p>
      ) : lista.length === 0 ? (
        <div className="p-5 sm:p-6">
          <p className="text-sm text-text-secondary">
            {recorte !== null
              ? 'Nenhum contrato neste recorte.'
              : situacao === 'andamento'
                ? 'Nenhum contrato em andamento.'
                : situacao === 'encerrados'
                  ? 'Nenhum contrato encerrado ainda.'
                  : 'Nenhum contrato registrado ainda.'}
          </p>
          <p className="pt-1 text-sm text-text-muted">
            Um contrato nasce de um pedido aprovado, na aba Vendas, ou avulso, por aqui.
          </p>
        </div>
      ) : (
        <div className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-reduce:transition-none">
          <table className="w-full min-w-[720px] border-collapse text-sm">
            <caption className="sr-only">
              Contratos da empresa, com número, título, cliente, situação, vigência, valor do
              período e setor.
            </caption>
            <thead>
              <tr className="num border-b border-border-glass text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">
                <th scope="col" className="px-5 py-3 text-left sm:px-6">Nº</th>
                <th scope="col" className="px-3 py-3 text-left">Contrato</th>
                <th scope="col" className="px-3 py-3 text-left">Situação</th>
                <th scope="col" className="px-3 py-3 text-left">Vigência</th>
                <th scope="col" className="px-3 py-3 text-right">Valor</th>
                <th scope="col" className="px-5 py-3 text-left sm:px-6">Setor</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((c) => (
                <LinhaDeContrato
                  key={c.id}
                  contrato={c}
                  clienteNome={nomesDeClientes.get(c.cliente_id) ?? '—'}
                  hoje={hoje}
                  selecionada={selecionado?.id === c.id}
                  onClick={() => setSelecionadoId(c.id)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AvisoDeListaParcial
        linhas={lista.length}
        contagem={
          recorte === null
            ? null
            : recorte === 'em_analise' || estadoRecorteDeContratos === 'pronto'
              ? contagemDoHoje(resumoDeContratos.data, ID_DO_RECORTE[recorte])
              : null
        }
      />

      {/* `key={selecionado.id}` remonta a ficha ao trocar de linha -- ver docblock do componente. */}
      {selecionado ? (
        <FichaDoContrato
          key={selecionado.id}
          contrato={selecionado}
          hoje={hoje}
          espacoId={espacoId}
          situacao={situacao}
          vinculo={vinculo}
          clientes={clientes.data ?? []}
          setores={setores.data ?? []}
          membros={membros.data ?? []}
        />
      ) : null}

      <AddContratoDialog
        open={dialogoAberto}
        onClose={fecharDialogo}
        onSalvar={salvar}
        clientes={clientes.data ?? []}
        setores={setores.data ?? []}
        vinculo={vinculo}
        erro={erroForm}
      />
    </GlassCard>
  );
}

function ehSituacao(valor: string | null): valor is FiltroDeContrato {
  return valor === 'andamento' || valor === 'encerrados' || valor === 'todos' || ehRecorteDeContratos(valor);
}

const OPCOES_DE_SITUACAO: { id: FiltroDeContrato; rotulo: string }[] = [
  { id: 'andamento', rotulo: 'Em andamento' },
  { id: 'encerrados', rotulo: 'Encerrados' },
  { id: 'todos', rotulo: 'Todos' },
];

/**
 * O elemento memorável da fase (§8.5, D3): "um lugar só, dois recortes". A
 * contagem ao lado de cada botão vem da busca CORRESPONDENTE (ver docblock do
 * topo) -- `null` enquanto ela ainda não voltou, nunca `0` por adivinhação.
 */
function SeletorDeSituacao({
  situacao,
  contagens,
  aoMudar,
}: {
  situacao: FiltroDeContrato;
  contagens: Record<FiltroDeContrato, number | null>;
  aoMudar: (nova: FiltroDeContrato) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Situação dos contratos"
      data-testid="contratos-situacao"
      className="inline-flex w-fit items-center gap-0.5 rounded-[8px] border border-border-glass bg-surface-sunken p-0.5"
    >
      {OPCOES_DE_SITUACAO.map((opcao) => {
        const ativa = opcao.id === situacao;
        const contagem = contagens[opcao.id];
        return (
          <button
            key={opcao.id}
            type="button"
            aria-pressed={ativa}
            onClick={() => aoMudar(opcao.id)}
            className={cn(
              'flex min-h-9 items-center gap-1.5 rounded-[6px] px-3 py-1.5 text-xs font-semibold',
              'transition-colors duration-[var(--duration-fast)] ease-glass',
              'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
              ativa
                ? 'bg-accent-strong text-accent-contrast'
                : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary',
            )}
          >
            {opcao.rotulo}
            {contagem !== null ? (
              <span className={cn('num font-dado text-[10px] tabular-nums', ativa ? 'text-accent-contrast/80' : 'text-text-muted')}>
                {contagem}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Uma linha da lista -- os `data-testid` são contrato com o smoke da T12,
 * cravados no plano. Clicável (molde `PedidosDoEspaco.tsx`): abre a ficha
 * (T8) do contrato desta linha, abaixo da tabela.
 */
function LinhaDeContrato({
  contrato,
  clienteNome,
  hoje,
  selecionada,
  onClick,
}: {
  contrato: Contrato;
  /** ANEXO 2 da Task 11: resolvido pela view `clientes_para_escolha`, nao mais por embed. */
  clienteNome: string;
  hoje: Date;
  selecionada: boolean;
  onClick: () => void;
}) {
  return (
    <tr
      data-testid="contrato-linha"
      onClick={onClick}
      className={cn(
        'cursor-pointer border-b border-border-glass/60 last:border-0',
        selecionada ? 'bg-accent-soft/40' : 'hover:bg-surface-hover',
      )}
    >
      <th scope="row" className="num px-5 py-3 text-left font-medium text-text-primary sm:px-6">
        {/*
          `sem número` (minúsculo, sem a palavra "Contrato") é o rótulo DESTA
          coluna -- o plano o separa de propósito do `Contrato sem número` do
          botão na aba Pedidos: lá o texto é o rótulo inteiro de um link, aqui é
          o conteúdo de uma célula que já vive sob o cabeçalho "Nº".
        */}
        {contrato.numero === null ? (
          <span className="text-text-muted italic">sem número</span>
        ) : (
          `#${contrato.numero}`
        )}
      </th>
      <td className="px-3 py-3 text-left text-text-secondary">
        {contrato.titulo} <span className="text-text-muted">· {clienteNome}</span>
      </td>
      <td className="px-3 py-3 text-left">
        <SeloDeSituacao contrato={contrato} hoje={hoje} />
      </td>
      <td className="px-3 py-3 text-left text-text-secondary">
        {contrato.data_inicio ? formatDiaMesAno(contrato.data_inicio) : '—'}
        {' – '}
        {contrato.data_fim === null ? 'indeterminada' : formatDiaMesAno(contrato.data_fim)}
      </td>
      <td className="num font-dado px-3 py-3 text-right text-text-primary">
        <span className="font-semibold">{formatBRL(contrato.valor_periodo)}</span>{' '}
        <span className="text-text-muted">· {rotuloDePeriodicidade(contrato.periodicidade)}</span>
        {/*
          O selo "sem plano" (fase 2, §9.5) -- SÓ para periodicidade recorrente
          (a 'unica' já diz "· única" na mesma célula, e a guarda 6/B9 proíbe
          plano para ela). O `count` embutido chega como ARRAY -- ler
          `.count` direto sairia `undefined` e o selo apareceria em TODO
          contrato. Texto simples, sem `<Badge>`, sem cor (dívida 53) -- nenhum
          hook de cobranças é importado aqui, o `count` já veio com a lista.
        */}
        {contrato.periodicidade !== 'unica' && (contrato.cobrancas[0]?.count ?? 0) === 0 ? (
          <span className="text-text-muted"> · sem plano</span>
        ) : null}
      </td>
      <td className="px-5 py-3 text-left text-text-secondary sm:px-6">
        {contrato.setor?.nome ?? 'sem setor'}
      </td>
    </tr>
  );
}

/**
 * O selo de situação -- decidido pela pura `situacaoDoContrato` (T1), NUNCA
 * por um `if` daqui. Os cinco textos derivados são os literais do plano
 * (Global Constraints, "Textos fixos"); os seis status gravados usam
 * `rotuloDeSituacao`.
 */
function SeloDeSituacao({ contrato, hoje }: { contrato: Contrato; hoje: Date }) {
  const situacao = situacaoDoContrato(contrato, hoje);

  const texto = (() => {
    switch (situacao) {
      case 'a_iniciar':
        return `inicia em ${formatDiaMesBarra(contrato.vigente_desde as string)}`;
      case 'a_vencer':
        return `vence em ${diasAte(contrato.data_fim as string, hoje)} dias`;
      case 'vencido':
        return 'vencido';
      case 'encerramento_avisado':
        return `encerra em ${formatDiaMesBarra(contrato.aviso_encerramento_em as string)}`;
      case 'encerramento_vencido':
        return 'encerramento vencido — efetive';
      default:
        return rotuloDeSituacao(situacao);
    }
  })();

  return (
    <span
      data-testid="contrato-selo"
      className={cn(
        'num text-xs tracking-wide',
        situacao === 'vigente' ? 'font-bold text-text-primary' : 'font-medium text-text-secondary',
        situacao === 'rascunho' && 'text-text-muted italic',
        situacao === 'cancelado' && 'text-text-muted line-through',
      )}
    >
      {texto}
    </span>
  );
}

/** `DD/MM`, sem ano -- os selos derivados (§9.2) não levam ano. */
function formatDiaMesBarra(iso: string): string {
  const [, mes, dia] = iso.split('-');
  return `${dia}/${mes}`;
}

/** `DD/MM/AAAA` -- a coluna Vigência leva ano, ao contrário do selo. */
function formatDiaMesAno(iso: string): string {
  const [ano, mes, dia] = iso.split('-');
  return `${dia}/${mes}/${ano}`;
}

/**
 * Dias inteiros até `dataFimIso`, a partir da meia-noite UTC de `hoje` --
 * MESMO corte de dia que `situacaoDoContrato` usa (`lib/contratos.ts`), para
 * o número aqui nunca discordar de qual selo foi escolhido.
 */
function diasAte(dataFimIso: string, hoje: Date): number {
  const hojeUtc = Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate());
  const [ano, mes, dia] = dataFimIso.split('-').map(Number);
  const fimUtc = Date.UTC(ano, mes - 1, dia);
  return Math.round((fimUtc - hojeUtc) / (24 * 60 * 60 * 1000));
}
