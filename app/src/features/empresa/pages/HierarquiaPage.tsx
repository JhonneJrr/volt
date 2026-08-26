import { useState } from 'react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, Plus } from 'lucide-react';
import { Badge, Button, GlassCard, Input, cn } from '../../../components/ui';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import {
  useCargos,
  useCriarCargo,
  useCriarSetor,
  useSetores,
  useVinculos,
} from '../../../lib/hooks';
import { PERMISSOES, ROTULO_ESCOPO, ROTULO_PERMISSAO, cargoNaoMaiorQue } from '../../../lib/permissoes';
import type { Escopo } from '../../../lib/permissoes';
import { useAtualizarCargo } from '../../../lib/hooks';
import { mensagemDoBanco } from '../../../lib/onboarding';
import type { Cargo, EntradaDeCargo, Setor } from '../../../lib/services/hierarquia';
import type { UUID } from '../../../types';
import { CategoriasDoSetor } from '../components/CategoriasDoSetor';
import { EditorDeCargo } from '../components/EditorDeCargo';
import { PessoasPage } from './PessoasPage';

/**
 * A aba Hierarquia (mockup `docs/superpowers/mockups/2026-08-15-empresa/
 * aba-hierarquia.html`) — três cadastros que se encaixam, numa tela só:
 * Pessoas (quem tem conta), Cargos (o que cada função pode) e Setores (o
 * recorte do que ela vê). `paths.empresaPessoas` assume esta página (decisão
 * de estrutura do brief da Task 7, achado G1) — a `PessoasPage` que já
 * existia vira a PRIMEIRA das três abas, sem rota nova nem item de navegação
 * novo (`AppShellEmpresa.tsx` seguia com os mesmos 7 itens neste ponto — a
 * fase "vistas e centro de custo" trouxe o 8º, "Lançamentos", depois).
 *
 * ── A HIERARQUIA É RECORTADA POR QUEM OLHA (brief da Task 7, seção 8) ──────
 * O dono vê a empresa inteira, nas três abas. QUALQUER membro ativo chega a
 * esta aba (`RequerModoEmpresa`, em `routes/router.tsx`, guarda MODO, não
 * permissão) — `gerir_pessoas` não é o "único jeito de chegar aqui", é a
 * guarda de UM controle dentro dela (o botão "Criar conta de funcionário" em
 * `PessoasPage`, achado Importante 2 da revisão ampla). Quem não é dono vê
 * uma versão RECORTADA da MESMA aba — nunca uma rota separada, nunca uma
 * "aba própria" de verdade: é o pedido do dono ("separar a aba do dono e a
 * do funcionário/gerente"), e o brief é explícito que isso significa
 * recorte, não duas telas. O recorte espelha a regra que já vale no
 * SERVIDOR (Edge Function `criar-funcionario`, onda de correção das Tasks
 * 4+5): setor igual ao dele ou nulo, cargo com `permissoes` ⊆ as dele e
 * `escopo` ≤ o dele. Aqui ela serve só para não OFERECER o que o servidor
 * recusaria — quem decide de verdade continua sendo o RLS/a Edge Function,
 * nunca esta tela.
 *
 * `useVinculos` (não `useMembros`) é quem sabe isso: `membros_do_espaco`
 * devolve só nome/avatar/papel, de propósito (para nunca expor `perfis`) —
 * `cargo_id`/`setor_id` vêm da leitura direta de `espaco_membros`, que não
 * tem PII nenhuma e por isso não precisa da mesma proteção.
 */

/**
 * Rótulo pequeno "código do microprocesso · nome" -- mesmo padrão que
 * `PainelPage.tsx`/`DrePage.tsx`/`PendenciasPage.tsx` já usam, reaproveitado
 * aqui para o cabeçalho principal desta aba (Task 12).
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

export function HierarquiaPage() {
  const { espacoId, usuarioId } = useEspacoAtivo();
  // `?aba=` (mesmo padrão de `PendenciasPage.tsx`) em vez de `useState` local
  // — Task 14 precisa de deep link direto para `?aba=setores` (a categoria
  // vive dentro do setor, então o teste que prova o vínculo navega direto
  // para lá em vez de clicar na aba).
  const [searchParams, setSearchParams] = useSearchParams();
  const abaParam = searchParams.get('aba');
  const aba: AbaId = ehAbaId(abaParam) ? abaParam : 'pessoas';

  function setAba(nova: AbaId) {
    setSearchParams(
      (prev) => {
        const proximo = new URLSearchParams(prev);
        proximo.set('aba', nova);
        return proximo;
      },
      { replace: true },
    );
  }

  const vinculos = useVinculos(espacoId);
  const cargos = useCargos(espacoId);

  const meuVinculo = vinculos.data?.find((v) => v.usuario_id === usuarioId) ?? null;
  const souDono = meuVinculo?.papel === 'dono';
  const meuCargo = cargos.data?.find((c) => c.id === meuVinculo?.cargo_id) ?? null;

  return (
    <div data-hierarquia className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 px-6 pt-6 lg:px-8 lg:pt-8">
        <div>
          <h1 className="text-xl font-bold text-text-primary">Hierarquia</h1>
          <p className="text-sm text-text-secondary">
            Setores, cargos e quem tem conta — o cadastro que define o que cada pessoa vê e pode fazer.
          </p>
        </div>

        <Eyebrow codigo="3.1" texto="matriz de alçadas" />

        <BarraDeAbas ativa={aba} aoTrocar={setAba} />
      </div>

      {/* Cada `tabpanel` só é MONTADO enquanto a aba dele está ativa — não
          basta `hidden`, porque um painel `hidden` continua no DOM e o
          `aria-labelledby` dele (que aponta pro texto "Setores"/"Cargos" da
          aba) vira um elemento "rotulado" que `getByLabel('Setor')`/
          `getByLabel('Cargo')` casam por SUBSTRING — colidindo com o
          `<select>` de mesmo nome em `DialogoCriarFuncionario`, que abre por
          cima desta mesma tela (achado medido rodando
          `criar-funcionario-cargo.spec.ts` contra esta task). Desmontar o
          painel inativo resolve os dois problemas — a11y e a colisão — de
          uma vez. */}
      {aba === 'pessoas' && (
        <div id="painel-pessoas" role="tabpanel" aria-labelledby="aba-pessoas">
          <PessoasPage />
        </div>
      )}

      {aba === 'cargos' && (
        <div id="painel-cargos" role="tabpanel" aria-labelledby="aba-cargos" className="px-6 pb-8 lg:px-8">
          {espacoId === null || vinculos.isLoading ? (
            <EstadoCarregando texto="Carregando cargos…" />
          ) : vinculos.error ? (
            <EstadoErro erro={vinculos.error} />
          ) : (
            <AbaCargos espacoId={espacoId} souDono={souDono} meuCargo={meuCargo} />
          )}
        </div>
      )}

      {aba === 'setores' && (
        <div id="painel-setores" role="tabpanel" aria-labelledby="aba-setores" className="px-6 pb-8 lg:px-8">
          {espacoId === null || vinculos.isLoading ? (
            <EstadoCarregando texto="Carregando setores…" />
          ) : vinculos.error ? (
            <EstadoErro erro={vinculos.error} />
          ) : (
            <AbaSetores
              espacoId={espacoId}
              souDono={souDono}
              meuSetorId={meuVinculo?.setor_id ?? null}
              meuEscopo={meuCargo?.escopo ?? null}
            />
          )}
        </div>
      )}
    </div>
  );
}

// ── A barra de abas ──────────────────────────────────────────────────────────

const ABAS = [
  { id: 'pessoas', rotulo: 'Pessoas' },
  { id: 'cargos', rotulo: 'Cargos' },
  { id: 'setores', rotulo: 'Setores' },
] as const;

type AbaId = (typeof ABAS)[number]['id'];

function ehAbaId(valor: string | null): valor is AbaId {
  return valor === 'pessoas' || valor === 'cargos' || valor === 'setores';
}

/** Mesma régua do mockup (`.hq-tabs .on`, `box-shadow: inset 0 -2px 0 #6d5efc`)
 *  — sublinhado violeta na aba ativa, sem preenchimento: o dono do acento
 *  desta tela continua sendo a régua vertical da navegação lateral. */
function BarraDeAbas({ ativa, aoTrocar }: { ativa: AbaId; aoTrocar: (a: AbaId) => void }) {
  return (
    <div role="tablist" aria-label="Hierarquia" className="flex gap-6 border-b border-border-glass text-sm">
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
            'duration-[var(--duration-fast)] ease-glass',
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

// ── Estados compartilhados pelas abas Cargos e Setores ──────────────────────

export function EstadoCarregando({ texto }: { texto: string }) {
  return (
    <div className="h-32 animate-pulse" role="status" aria-live="polite">
      <span className="sr-only">{texto}</span>
    </div>
  );
}

export function EstadoErro({ erro }: { erro: unknown }) {
  return (
    <p role="alert" className="text-sm text-negative">
      {mensagemDoBanco(erro)}
    </p>
  );
}

export function EstadoVazio({ children }: { children: string }) {
  return <p className="text-sm text-text-secondary">{children}</p>;
}

// ── Criação inline (dono só) ──────────────────────────────────────────────
//
// Extraído (achado Importante 7 da revisão da Task 7): "Novo cargo" em
// `ListaCargos` e "Novo setor" em `AbaSetores` eram ~55 linhas quase
// idênticas — estado (`nome`, `erro`), `salvarNovo` (trava de voo, `trim`,
// vazio → mensagem, `try/catch` → `mensagemDoBanco`) e o JSX do par
// Salvar/Cancelar, mudando só a palavra "cargo"/"setor" e a mutação. O
// GATILHO (o elemento que abre o formulário) continua diferente em cada
// lugar — um link de texto dentro da lista de cargos, um `Button` solto na
// aba Setores — por isso é a única parte que fica de fora, via
// `renderGatilho`.
//
// Exportado (Task 14): `CategoriasDoSetor.tsx` reusa o MESMO componente para
// criar categoria — "não inventar outro padrão" também vale para quem chega
// depois. `artigo` é a única generalização nova: "cargo"/"setor" são
// masculinos ("Nome do X"), "categoria" é feminino ("Nome da categoria") —
// sem o parâmetro, o texto sairia com concordância errada.
export function CriacaoInline({
  rotulo,
  artigo = 'o',
  aoCriar,
  className,
  renderGatilho,
}: {
  /** "cargo", "setor" ou "categoria"/"categoria básica" — minúsculo, vai direto nas mensagens e no rótulo do campo. */
  rotulo: string;
  /** "o" (cargo, setor) ou "a" (categoria) — concordância de "Nome d{o|a} X". */
  artigo?: 'o' | 'a';
  aoCriar: (nome: string) => Promise<void>;
  className?: string;
  renderGatilho: (abrir: () => void) => ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [criando, setCriando] = useState(false);

  async function salvarNovo() {
    if (criando) return; // trava de voo — mesmo padrão de `DialogoCriarFuncionario`.
    const limpo = nome.trim();
    if (limpo === '') {
      setErro(`Informe o nome d${artigo} ${rotulo}.`);
      return;
    }
    setCriando(true);
    try {
      await aoCriar(limpo);
      setNome('');
      setErro(null);
      setAberto(false);
    } catch (e) {
      setErro(mensagemDoBanco(e));
    } finally {
      setCriando(false);
    }
  }

  if (!aberto) return <>{renderGatilho(() => setAberto(true))}</>;

  return (
    <div className={cn('mt-1 flex flex-col gap-2 rounded-glass-sm border border-border-glass bg-surface p-3', className)}>
      <Input
        label={`Nome d${artigo} ${rotulo}`}
        value={nome}
        autoComplete="off"
        disabled={criando}
        onChange={(e) => {
          setNome(e.target.value);
          if (erro) setErro(null);
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          void salvarNovo();
        }}
        error={erro ?? undefined}
      />
      <div className="flex gap-2">
        <Button type="button" disabled={criando} onClick={() => void salvarNovo()}>
          {criando ? 'Salvando…' : `Salvar ${rotulo}`}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setAberto(false);
            setNome('');
            setErro(null);
          }}
        >
          Cancelar
        </Button>
      </div>
    </div>
  );
}

// ── Aba Cargos ────────────────────────────────────────────────────────────────

function AbaCargos({
  espacoId,
  souDono,
  meuCargo,
}: {
  espacoId: UUID;
  souDono: boolean;
  meuCargo: Cargo | null;
}) {
  const cargos = useCargos(espacoId);
  const criarCargo = useCriarCargo(espacoId);
  const atualizarCargo = useAtualizarCargo(espacoId);
  const [selecionadoId, setSelecionadoId] = useState<UUID | null>(null);

  if (cargos.isLoading) return <EstadoCarregando texto="Carregando cargos…" />;
  if (cargos.error) return <EstadoErro erro={cargos.error} />;

  const todos = cargos.data ?? [];
  // Recorte de LEITURA (item 8, ponto 2): quem não é dono não enxerga, nem
  // seleciona, um cargo maior que o dele — oferecer e responder 400 depois é
  // o mesmo defeito que "+ Novo oferecido a quem o RLS recusa" já registrado
  // nesta fase, e esta tela não repete.
  const visiveis = souDono ? todos : todos.filter((c) => cargoNaoMaiorQue(c, meuCargo));
  const selecionado = visiveis.find((c) => c.id === selecionadoId) ?? visiveis[0] ?? null;

  async function salvar(entrada: EntradaDeCargo) {
    if (!selecionado) return;
    await atualizarCargo.mutateAsync({ cargoId: selecionado.id, entrada });
  }

  async function duplicar() {
    if (!selecionado) return;
    const criado = await criarCargo.mutateAsync({
      nome: `${selecionado.nome} (cópia)`,
      escopo: selecionado.escopo,
      permissoes: selecionado.permissoes,
    });
    setSelecionadoId(criado.id);
  }

  // Achado 1 da rodada 2 de revisão: `todos.length === 0` (produção tem ZERO
  // cargos hoje) NÃO pode ser um `return` precoce que substitui a tela
  // inteira — isso escondia o gatilho "+ Novo cargo" (que vive em
  // `ListaCargos`, renderizada abaixo) bem no primeiro passo do roteiro de
  // demonstração ("criar setor → criar cargo → cadastrar pessoa"). Mesmo
  // padrão que `AbaSetores` já usava: o estado vazio é CONTEÚDO do painel da
  // direita, nunca substitui a coluna da esquerda (a lista + o gatilho, que
  // continuam de pé mesmo com zero itens). O segundo vazio (`visiveis`, o do
  // não-dono sem cargo ao alcance) continua SEM gatilho — `cargos_insert`
  // (0030) é privilégio do dono, e esse não-dono não pode criar cargo de
  // qualquer forma.
  return (
    <div className="flex flex-col gap-4 lg:flex-row">
      <ListaCargos
        cargos={visiveis}
        selecionadoId={selecionado?.id ?? null}
        aoSelecionar={setSelecionadoId}
        souDono={souDono}
        aoCriar={async (nome) => {
          const criado = await criarCargo.mutateAsync({ nome });
          setSelecionadoId(criado.id);
        }}
      />

      {selecionado ? (
        <GlassCard padding="lg" className="min-w-0 flex-1">
          {souDono ? (
            <EditorDeCargo
              key={selecionado.id}
              cargo={selecionado}
              aoSalvar={salvar}
              salvando={atualizarCargo.isPending}
              aoDuplicar={duplicar}
              duplicando={criarCargo.isPending}
              // TODO(Tarefa 7): placeholder provisório -- trocar por
              // `meuNivel + 1` (ou 1 para o dono), calculado a partir do
              // nível do usuário logado.
              nivelMinimo={1}
            />
          ) : (
            <DetalheCargoSomenteLeitura cargo={selecionado} />
          )}
        </GlassCard>
      ) : (
        <div className="min-w-0 flex-1">
          <EstadoVazio>
            {todos.length === 0
              ? 'Nenhum cargo cadastrado ainda. Use "Novo cargo" para criar o primeiro.'
              : 'Você não tem nenhum cargo ao seu alcance para ver aqui.'}
          </EstadoVazio>
        </div>
      )}
    </div>
  );
}
function ListaCargos({
  cargos,
  selecionadoId,
  aoSelecionar,
  souDono,
  aoCriar,
}: {
  cargos: Cargo[];
  selecionadoId: UUID | null;
  aoSelecionar: (id: UUID) => void;
  souDono: boolean;
  aoCriar: (nome: string) => Promise<void>;
}) {
  return (
    <div className="flex shrink-0 flex-col gap-1 lg:w-56">
      <span className="px-3.5 pb-1 text-xs font-semibold tracking-wide text-text-muted uppercase">Cargos</span>
      {cargos.map((c) => (
        <button
          key={c.id}
          type="button"
          onClick={() => aoSelecionar(c.id)}
          className={cn(
            'flex min-h-11 items-center rounded-glass-sm px-3.5 text-left text-sm transition-colors',
            'duration-[var(--duration-fast)] ease-glass',
            'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
            c.id === selecionadoId
              ? 'bg-accent-soft font-semibold text-accent-strong shadow-[inset_3px_0_0_var(--color-accent-strong)]'
              : 'text-text-secondary hover:bg-surface-hover',
          )}
        >
          {c.nome}
        </button>
      ))}

      {/* Criar cargo é privilégio do DONO (policy `cargos_insert`, 0030) —
          escondido para quem não é dono, para não oferecer o que o RLS
          recusaria (a mesma regra do recorte de leitura acima). */}
      {souDono && (
        <CriacaoInline
          rotulo="cargo"
          aoCriar={aoCriar}
          renderGatilho={(abrir) => (
            <button
              type="button"
              onClick={abrir}
              className="mt-1 flex min-h-11 items-center gap-1.5 rounded-glass-sm px-3.5 text-left text-sm font-semibold text-accent-strong hover:bg-surface-hover"
            >
              <Plus size={14} aria-hidden />
              Novo cargo
            </button>
          )}
        />
      )}
    </div>
  );
}

/** O que um NÃO-dono vê ao selecionar um cargo — mesma informação do editor,
 *  sem os controles: `cargos_update` (0030) é privilégio do dono, e oferecer
 *  Salvar/Duplicar para quem o servidor vai recusar é o defeito que o
 *  recorte desta aba existe para não repetir. */
function DetalheCargoSomenteLeitura({ cargo }: { cargo: Cargo }) {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-base font-semibold text-text-primary">{cargo.nome}</h2>

      <div>
        <p className="mb-1 text-xs font-semibold tracking-wide text-text-muted uppercase">O que ela vê</p>
        <p className="text-sm text-text-secondary">{ROTULO_ESCOPO[cargo.escopo]}</p>
      </div>

      <div>
        <p className="mb-1 text-xs font-semibold tracking-wide text-text-muted uppercase">O que ela pode fazer</p>
        <ul className="flex flex-col gap-1">
          {PERMISSOES.filter((p) => cargo.permissoes.includes(p)).map((p) => (
            <li key={p} className="flex items-center gap-2 text-sm text-text-secondary">
              <Check size={14} className="shrink-0 text-accent-strong" aria-hidden />
              {ROTULO_PERMISSAO[p]}
            </li>
          ))}
          {cargo.permissoes.length === 0 && <li className="text-sm text-text-muted">Nenhuma permissão.</li>}
        </ul>
      </div>
    </div>
  );
}

// ── Aba Setores ───────────────────────────────────────────────────────────────

function AbaSetores({
  espacoId,
  souDono,
  meuSetorId,
  meuEscopo,
}: {
  espacoId: UUID;
  souDono: boolean;
  meuSetorId: UUID | null;
  /** Escopo do cargo do chamador (I2 da revisão final): `CategoriasDoSetor`
   * só oferece escrita a quem tem escopo `setor`/`tudo` -- ver o comentário
   * lá. */
  meuEscopo: Escopo | null;
}) {
  const setores = useSetores(espacoId);
  const criarSetor = useCriarSetor(espacoId);

  if (setores.isLoading) return <EstadoCarregando texto="Carregando setores…" />;
  if (setores.error) return <EstadoErro erro={setores.error} />;

  const todos = setores.data ?? [];
  // Recorte de leitura (item 8, ponto 1): quem não é dono vê só o próprio
  // setor — a listagem vem recortada, não a empresa inteira com linhas
  // desabilitadas.
  const visiveis = souDono ? todos : todos.filter((s) => s.id === meuSetorId);

  return (
    <div className="flex flex-col gap-4">
      {/* Bloco fixo no topo (Task 14): categoria de setor nulo é "básica da
          empresa" — vocabulário aberto a todo membro, escrita dono-só. Fica
          FORA da lista de setores porque não pertence a nenhum. */}
      <div className="sm:max-w-2xl">
        <CategoriasDoSetor
          espacoId={espacoId}
          setorId={null}
          nomeSetor={null}
          souDono={souDono}
          meuSetorId={meuSetorId}
          meuEscopo={meuEscopo}
        />
      </div>

      {todos.length === 0 ? (
        <EstadoVazio>Nenhum setor cadastrado ainda.</EstadoVazio>
      ) : visiveis.length === 0 ? (
        <EstadoVazio>Você ainda não está em nenhum setor.</EstadoVazio>
      ) : (
        <ul className="flex flex-col gap-3 sm:max-w-2xl">
          {visiveis.map((s: Setor) => (
            <li key={s.id}>
              {/* O card do setor "cresce" para caber a lista de categorias
                  dele (Task 14) — o vínculo categoria↔setor lê pela própria
                  disposição, sem precisar de uma aba nova. */}
              <GlassCard padding="sm" className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-text-primary">{s.nome}</span>
                  {s.id === meuSetorId && !souDono && <Badge variant="accent">Seu setor</Badge>}
                </div>
                <CategoriasDoSetor
                  espacoId={espacoId}
                  setorId={s.id}
                  nomeSetor={s.nome}
                  souDono={souDono}
                  meuSetorId={meuSetorId}
                  meuEscopo={meuEscopo}
                />
              </GlassCard>
            </li>
          ))}
        </ul>
      )}

      {/* Criar setor é privilégio do DONO (policy `setores_insert`, 0030) —
          escondido para quem não é dono, mesma razão do "Novo cargo" acima. */}
      {souDono && (
        <CriacaoInline
          rotulo="setor"
          aoCriar={(nome) => criarSetor.mutateAsync(nome).then(() => {})}
          className="sm:max-w-md"
          renderGatilho={(abrir) => (
            <Button type="button" variant="secondary" className="self-start" onClick={abrir}>
              <Plus size={14} aria-hidden />
              Novo setor
            </Button>
          )}
        />
      )}
    </div>
  );
}
