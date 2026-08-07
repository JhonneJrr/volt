import { useMemo, useState } from 'react';
import { Pencil, Archive, ArchiveRestore, Trash2, Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Badge, Button, GlassCard, Icone } from '../../../components/ui';
import { cn } from '../../../components/ui/utils';
import {
  LequeMagnetico,
  acaoLocal,
  acaoRemota,
  useAberturaPorRota,
} from '../../../components/fluxo';
import { formatBRL } from '../../../lib/format';
import type { Categoria, Conta, TipoCategoria } from '../../../types';
import { useAjustesData } from '../useAjustesData';
import { AddContaDialog } from '../components/AddContaDialog';
import { AddCategoriaDialog } from '../components/AddCategoriaDialog';
import { ExcluirDialog } from '../components/ExcluirDialog';
import { SegurancaCard } from '../components/SegurancaCard';
import { SessaoCard } from '../components/SessaoCard';
import { EspacosCard } from '../../espacos';

const TIPO_CONTA_LABEL: Record<Conta['tipo'], string> = {
  carteira: 'Carteira',
  banco: 'Banco',
  cartao: 'Cartão',
};

type Aba = 'contas' | 'categorias' | 'seguranca';

/** Ícone de ação reutilizável (editar / arquivar / excluir). */
function AcaoIcone({
  label,
  onClick,
  tom = 'neutro',
  children,
}: {
  label: string;
  onClick: () => void;
  tom?: 'neutro' | 'negativo';
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        'flex size-9 shrink-0 items-center justify-center rounded-glass-sm text-base',
        'transition-colors duration-[var(--duration-fast)] ease-glass',
        'focus-visible:outline-2 focus-visible:outline-offset-2',
        tom === 'negativo'
          ? 'text-text-secondary hover:bg-negative-soft hover:text-negative focus-visible:outline-negative'
          : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary focus-visible:outline-accent',
      )}
    >
      <span aria-hidden>{children}</span>
    </button>
  );
}

function IconeEntidade({ nome, cor }: { nome: string; cor: string | null }) {
  const c = cor ?? '#8A90A6';
  return (
    <span
      aria-hidden
      className="flex size-10 shrink-0 items-center justify-center rounded-glass-sm text-lg"
      style={{ backgroundColor: `${c}24`, boxShadow: `inset 0 0 0 1px ${c}40` }}
    >
      <Icone nome={nome} size={20} style={{ color: c }} />
    </span>
  );
}

function LoadingSkeleton() {
  return (
    <div className="flex flex-col gap-4" role="status" aria-live="polite">
      <span className="sr-only">Carregando ajustes…</span>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-16 animate-pulse rounded-glass bg-surface" />
      ))}
    </div>
  );
}

function LinhaConta({
  conta,
  onEditar,
  onArquivar,
  onExcluir,
}: {
  conta: Conta;
  onEditar: () => void;
  onArquivar: () => void;
  onExcluir: () => void;
}) {
  return (
    <li
      className={cn(
        'flex flex-wrap items-center gap-3 py-3.5',
        conta.arquivada && 'opacity-60',
      )}
    >
      <IconeEntidade nome={conta.icone ?? 'wallet'} cor={conta.cor} />

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate font-medium text-text-primary">{conta.nome}</p>
          {!conta.incluir_no_saldo_geral ? (
            <Badge variant="neutral">fora do saldo geral</Badge>
          ) : null}
          {conta.arquivada ? <Badge variant="accent">arquivada</Badge> : null}
        </div>
        <p className="truncate text-xs text-text-muted">
          {[TIPO_CONTA_LABEL[conta.tipo], conta.instituicao].filter(Boolean).join(' · ')}
          {' · saldo inicial '}
          {formatBRL(conta.saldo_inicial)}
        </p>
      </div>

      <div className="flex items-center gap-0.5">
        <AcaoIcone label={`Editar conta ${conta.nome}`} onClick={onEditar}>
          <Pencil size={17} />
        </AcaoIcone>
        <AcaoIcone
          label={conta.arquivada ? `Desarquivar conta ${conta.nome}` : `Arquivar conta ${conta.nome}`}
          onClick={onArquivar}
        >
          {conta.arquivada ? <ArchiveRestore size={17} /> : <Archive size={17} />}
        </AcaoIcone>
        <AcaoIcone label={`Excluir conta ${conta.nome}`} onClick={onExcluir} tom="negativo">
          <Trash2 size={17} />
        </AcaoIcone>
      </div>
    </li>
  );
}

function LinhaCategoria({
  categoria,
  onEditar,
  onArquivar,
  onExcluir,
}: {
  categoria: Categoria;
  onEditar: () => void;
  onArquivar: () => void;
  onExcluir: () => void;
}) {
  return (
    <li
      className={cn(
        'flex items-center gap-3 py-3',
        categoria.arquivada && 'opacity-60',
      )}
    >
      <IconeEntidade nome={categoria.icone} cor={categoria.cor} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate font-medium text-text-primary">{categoria.nome}</p>
          {categoria.arquivada ? <Badge variant="accent">arquivada</Badge> : null}
        </div>
      </div>
      <div className="flex items-center gap-0.5">
        <AcaoIcone label={`Editar categoria ${categoria.nome}`} onClick={onEditar}>
          <Pencil size={17} />
        </AcaoIcone>
        <AcaoIcone
          label={
            categoria.arquivada
              ? `Desarquivar categoria ${categoria.nome}`
              : `Arquivar categoria ${categoria.nome}`
          }
          onClick={onArquivar}
        >
          {categoria.arquivada ? <ArchiveRestore size={17} /> : <Archive size={17} />}
        </AcaoIcone>
        <AcaoIcone label={`Excluir categoria ${categoria.nome}`} onClick={onExcluir} tom="negativo">
          <Trash2 size={17} />
        </AcaoIcone>
      </div>
    </li>
  );
}

export function AjustesPage() {
  const {
    loading,
    contas,
    categorias,
    criarConta,
    editarConta,
    atualizarConta,
    removerConta,
    criarCategoria,
    editarCategoria,
    atualizarCategoria,
    removerCategoria,
  } = useAjustesData();

  const [aba, setAba] = useState<Aba>('contas');
  const navegar = useNavigate();

  // Conta: criar/editar/excluir
  const [contaDialogAberto, setContaDialogAberto] = useState(false);
  const [contaEmEdicao, setContaEmEdicao] = useState<Conta | null>(null);
  const [contaParaExcluir, setContaParaExcluir] = useState<Conta | null>(null);

  // Categoria: criar/editar/excluir
  const [categoriaDialogAberto, setCategoriaDialogAberto] = useState(false);
  const [tipoNovaCategoria, setTipoNovaCategoria] = useState<TipoCategoria>('despesa');
  const [categoriaEmEdicao, setCategoriaEmEdicao] = useState<Categoria | null>(null);
  const [categoriaParaExcluir, setCategoriaParaExcluir] = useState<Categoria | null>(null);

  const contasOrdenadas = useMemo(
    () => [...contas].sort((a, b) => Number(a.arquivada) - Number(b.arquivada)),
    [contas],
  );

  const despesas = useMemo(
    () =>
      categorias
        .filter((c) => c.tipo === 'despesa')
        .sort((a, b) => Number(a.arquivada) - Number(b.arquivada)),
    [categorias],
  );
  const receitas = useMemo(
    () =>
      categorias
        .filter((c) => c.tipo === 'receita')
        .sort((a, b) => Number(a.arquivada) - Number(b.arquivada)),
    [categorias],
  );

  const contasAtivas = contas.filter((c) => !c.arquivada).length;

  function abrirNovaConta() {
    setContaEmEdicao(null);
    setContaDialogAberto(true);
  }
  function abrirNovaCategoria(tipo: TipoCategoria) {
    setTipoNovaCategoria(tipo);
    setCategoriaEmEdicao(null);
    setCategoriaDialogAberto(true);
  }

  // Outra aba pode ter pedido "nova conta"/"nova categoria": além de abrir o
  // diálogo, troca a aba interna, senão o usuário fecha o diálogo e cai numa
  // seção que não é a que ele pediu.
  useAberturaPorRota((id) => {
    if (id === 'conta') {
      setAba('contas');
      abrirNovaConta();
    } else if (id === 'categoria') {
      setAba('categorias');
      abrirNovaCategoria('despesa');
    }
  });

  return (
    <div className="flex flex-col gap-6">
      {/* O cabeçalho passa a ser uma boia: sobre o mar, texto solto some. Mesmo
          h1, mesmo subtítulo — só a superfície é nova. */}
      <header className="rounded-glass border border-border-glass bg-surface p-5 shadow-boia">
        <h1 className="text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
          Ajustes
        </h1>
        <p className="mt-1 text-sm text-text-secondary">
          Gerencie suas contas, categorias e a segurança da conta.
        </p>
      </header>

      {/*
        O SELETOR DE ESPAÇO vem ANTES das abas, e fora delas, por dois motivos.
        Um é de leitura: contas, categorias e segurança abaixo pertencem ao
        espaço escolhido aqui — a ordem na tela é a ordem da dependência. O
        outro é medido: a barra de abas com TRÊS itens já ocupa os 288px
        disponíveis a 320px de viewport; um quarto item ("Espaços") estouraria a
        largura, o mesmo teste que barrou a 6ª aba na Fase 7b.
      */}
      <EspacosCard />

      {/* Abas internas */}
      <div
        role="tablist"
        aria-label="Seções de ajustes"
        className="flex gap-1 rounded-glass border border-border-glass bg-surface p-1 shadow-boia"
      >
        {([
          ['contas', 'Contas'],
          ['categorias', 'Categorias'],
          ['seguranca', 'Segurança'],
        ] as const).map(([valor, rotulo]) => {
          const ativo = aba === valor;
          return (
            <button
              key={valor}
              type="button"
              role="tab"
              aria-selected={ativo}
              onClick={() => setAba(valor)}
              className={cn(
                'flex-1 rounded-glass-sm px-4 py-2 text-sm font-medium',
                'transition-colors duration-[var(--duration-fast)] ease-glass',
                'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                ativo
                  ? 'bg-accent-soft text-accent-strong'
                  : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary',
              )}
            >
              {rotulo}
            </button>
          );
        })}
      </div>

      {aba === 'seguranca' ? (
        <div className="flex flex-col gap-6">
          <SegurancaCard />
          <SessaoCard />
        </div>
      ) : loading ? (
        <LoadingSkeleton />
      ) : aba === 'contas' ? (
        <GlassCard className="flex flex-col gap-2">
          {/*
            `flex-wrap` + `min-w-0`: sem os dois, num aparelho estreito (Galaxy
            A57 reporta 360px, e a escala de fonte do Android aperta mais) o
            bloco de texto não encolhe — o padrão do flex é `min-width: auto` —
            e o rótulo do botão, que é `whitespace-nowrap`, transborda POR CIMA
            do texto. Com `flex-wrap` o botão desce para a linha de baixo, que é
            o mesmo padrão já usado no SegurancaCard.
          */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold text-text-primary">Contas</h2>
              <p className="text-xs text-text-muted">
                Bancos, cartões e carteiras onde você lança transações.
              </p>
            </div>
            <Button size="sm" onClick={abrirNovaConta}>
              <Plus size={16} strokeWidth={2.5} aria-hidden />
              Nova conta
            </Button>
          </div>

          {contasOrdenadas.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <span aria-hidden className="text-3xl">
                🏦
              </span>
              <p className="max-w-xs text-sm text-text-secondary">
                Você não tem nenhuma conta. Sem uma conta não dá para lançar transações —
                crie a primeira para começar.
              </p>
              <Button onClick={abrirNovaConta}>Criar conta</Button>
            </div>
          ) : (
            <ul className="divide-y divide-border-glass">
              {contasOrdenadas.map((conta) => (
                <LinhaConta
                  key={conta.id}
                  conta={conta}
                  onEditar={() => {
                    setContaEmEdicao(conta);
                    setContaDialogAberto(true);
                  }}
                  onArquivar={() =>
                    atualizarConta(conta.id, { arquivada: !conta.arquivada })
                  }
                  onExcluir={() => setContaParaExcluir(conta)}
                />
              ))}
            </ul>
          )}
        </GlassCard>
      ) : (
        <GlassCard className="flex flex-col gap-6">
          {/* Despesas */}
          <section className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-text-primary">Categorias de despesa</h2>
                <p className="text-xs text-text-muted">Para organizar seus gastos.</p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => abrirNovaCategoria('despesa')}>
                <Plus size={16} strokeWidth={2.5} aria-hidden />
                Nova
              </Button>
            </div>
            {despesas.length === 0 ? (
              <p className="py-6 text-center text-sm text-text-muted">
                Nenhuma categoria de despesa. Crie uma para classificar seus gastos.
              </p>
            ) : (
              <ul className="divide-y divide-border-glass">
                {despesas.map((categoria) => (
                  <LinhaCategoria
                    key={categoria.id}
                    categoria={categoria}
                    onEditar={() => {
                      setCategoriaEmEdicao(categoria);
                      setCategoriaDialogAberto(true);
                    }}
                    onArquivar={() =>
                      atualizarCategoria(categoria.id, { arquivada: !categoria.arquivada })
                    }
                    onExcluir={() => setCategoriaParaExcluir(categoria)}
                  />
                ))}
              </ul>
            )}
          </section>

          {/* Receitas */}
          <section className="flex flex-col gap-2 border-t border-border-glass pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-text-primary">Categorias de receita</h2>
                <p className="text-xs text-text-muted">Para organizar suas entradas.</p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => abrirNovaCategoria('receita')}>
                <Plus size={16} strokeWidth={2.5} aria-hidden />
                Nova
              </Button>
            </div>
            {receitas.length === 0 ? (
              <p className="py-6 text-center text-sm text-text-muted">
                Nenhuma categoria de receita. Crie uma para classificar suas entradas.
              </p>
            ) : (
              <ul className="divide-y divide-border-glass">
                {receitas.map((categoria) => (
                  <LinhaCategoria
                    key={categoria.id}
                    categoria={categoria}
                    onEditar={() => {
                      setCategoriaEmEdicao(categoria);
                      setCategoriaDialogAberto(true);
                    }}
                    onArquivar={() =>
                      atualizarCategoria(categoria.id, { arquivada: !categoria.arquivada })
                    }
                    onExcluir={() => setCategoriaParaExcluir(categoria)}
                  />
                ))}
              </ul>
            )}
          </section>
        </GlassCard>
      )}

      <LequeMagnetico
        acoes={[
          acaoLocal('conta', abrirNovaConta),
          acaoLocal('categoria', () => abrirNovaCategoria('despesa')),
          acaoRemota(navegar, 'gasto'),
          acaoRemota(navegar, 'movimentacao'),
          acaoRemota(navegar, 'aporte'),
        ]}
      />

      {/* Dialog criar/editar conta */}
      <AddContaDialog
        open={contaDialogAberto}
        onClose={() => {
          setContaDialogAberto(false);
          setContaEmEdicao(null);
        }}
        registroEmEdicao={contaEmEdicao}
        onSalvar={(input) => {
          if (contaEmEdicao) editarConta(contaEmEdicao.id, input);
          else criarConta(input);
          setContaDialogAberto(false);
          setContaEmEdicao(null);
        }}
        onExcluir={() => {
          if (contaEmEdicao) {
            setContaParaExcluir(contaEmEdicao);
            setContaDialogAberto(false);
            setContaEmEdicao(null);
          }
        }}
      />

      {/* Dialog criar/editar categoria */}
      <AddCategoriaDialog
        open={categoriaDialogAberto}
        onClose={() => {
          setCategoriaDialogAberto(false);
          setCategoriaEmEdicao(null);
        }}
        registroEmEdicao={categoriaEmEdicao}
        tipoPadrao={tipoNovaCategoria}
        onSalvar={(input) => {
          if (categoriaEmEdicao) editarCategoria(categoriaEmEdicao.id, input);
          else criarCategoria(input);
          setCategoriaDialogAberto(false);
          setCategoriaEmEdicao(null);
        }}
        onExcluir={() => {
          if (categoriaEmEdicao) {
            setCategoriaParaExcluir(categoriaEmEdicao);
            setCategoriaDialogAberto(false);
            setCategoriaEmEdicao(null);
          }
        }}
      />

      {/* Excluir conta — destrutivo: cascade das transações */}
      <ExcluirDialog
        open={contaParaExcluir !== null}
        onClose={() => setContaParaExcluir(null)}
        titulo={contaParaExcluir ? `Excluir “${contaParaExcluir.nome}”?` : 'Excluir conta?'}
        confirmLabel="Excluir tudo"
        jaArquivada={contaParaExcluir?.arquivada ?? false}
        descricao={
          <div className="flex flex-col gap-3">
            <p
              role="alert"
              className="rounded-glass-sm border border-negative/40 bg-negative-soft p-3 font-medium text-negative"
            >
              Isso também apaga TODAS as transações desta conta. Esta ação não pode ser desfeita.
            </p>
            <p>
              Se você só quer tirar a conta das listas sem perder o histórico,{' '}
              <strong className="text-text-primary">arquive</strong> em vez de excluir.
              {contasAtivas <= 1 && !contaParaExcluir?.arquivada ? (
                <> Sem nenhuma conta ativa você não conseguirá lançar novas transações.</>
              ) : null}
            </p>
          </div>
        }
        onArquivar={() => {
          if (contaParaExcluir) atualizarConta(contaParaExcluir.id, { arquivada: true });
          setContaParaExcluir(null);
        }}
        onConfirm={() => {
          if (contaParaExcluir) removerConta(contaParaExcluir.id);
          setContaParaExcluir(null);
        }}
      />

      {/* Excluir categoria — transações ficam sem categoria; orçamentos, cascade */}
      <ExcluirDialog
        open={categoriaParaExcluir !== null}
        onClose={() => setCategoriaParaExcluir(null)}
        titulo={
          categoriaParaExcluir ? `Excluir “${categoriaParaExcluir.nome}”?` : 'Excluir categoria?'
        }
        confirmLabel="Excluir categoria"
        jaArquivada={categoriaParaExcluir?.arquivada ?? false}
        descricao={
          <div className="flex flex-col gap-3">
            <p
              role="alert"
              className="rounded-glass-sm border border-negative/40 bg-negative-soft p-3 font-medium text-negative"
            >
              As transações desta categoria ficarão <span className="underline">sem categoria</span>,
              e os orçamentos ligados a ela serão apagados. Esta ação não pode ser desfeita.
            </p>
            <p>
              Para preservar tudo, <strong className="text-text-primary">arquive</strong> a
              categoria — ela some das listas mas mantém o histórico.
            </p>
          </div>
        }
        onArquivar={() => {
          if (categoriaParaExcluir)
            atualizarCategoria(categoriaParaExcluir.id, { arquivada: true });
          setCategoriaParaExcluir(null);
        }}
        onConfirm={() => {
          if (categoriaParaExcluir) removerCategoria(categoriaParaExcluir.id);
          setCategoriaParaExcluir(null);
        }}
      />
    </div>
  );
}
