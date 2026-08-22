import { useState } from 'react';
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
import { PERMISSOES, ROTULO_ESCOPO, ROTULO_PERMISSAO } from '../../../lib/permissoes';
import type { Escopo } from '../../../lib/permissoes';
import { useAtualizarCargo } from '../../../lib/hooks';
import { mensagemDoBanco } from '../../../lib/onboarding';
import type { Cargo, EntradaDeCargo, Setor } from '../../../lib/services/hierarquia';
import type { UUID } from '../../../types';
import { EditorDeCargo } from '../components/EditorDeCargo';
import { PessoasPage } from './PessoasPage';

/**
 * A aba Hierarquia (mockup `docs/superpowers/mockups/2026-08-15-empresa/
 * aba-hierarquia.html`) — três cadastros que se encaixam, numa tela só:
 * Pessoas (quem tem conta), Cargos (o que cada função pode) e Setores (o
 * recorte do que ela vê). `paths.empresaPessoas` assume esta página (decisão
 * de estrutura do brief da Task 7, achado G1) — a `PessoasPage` que já
 * existia vira a PRIMEIRA das três abas, sem rota nova nem item de navegação
 * novo (`AppShellEmpresa.tsx` continua com os mesmos 7 itens).
 *
 * ── A HIERARQUIA É RECORTADA POR QUEM OLHA (brief da Task 7, seção 8) ──────
 * O dono vê a empresa inteira, nas três abas. Quem não é dono, mas tem
 * `gerir_pessoas` (o único jeito de chegar aqui sem ser dono), vê uma versão
 * RECORTADA da MESMA aba — nunca uma rota separada, nunca uma "aba própria"
 * de verdade: é o pedido do dono ("separar a aba do dono e a do funcionário/
 * gerente"), e o brief é explícito que isso significa recorte, não duas
 * telas. O recorte espelha a regra que já vale no SERVIDOR (Edge Function
 * `criar-funcionario`, onda de correção das Tasks 4+5): setor igual ao dele
 * ou nulo, cargo com `permissoes` ⊆ as dele e `escopo` ≤ o dele. Aqui ela
 * serve só para não OFERECER o que o servidor recusaria — quem decide de
 * verdade continua sendo o RLS/a Edge Function, nunca esta tela.
 *
 * `useVinculos` (não `useMembros`) é quem sabe isso: `membros_do_espaco`
 * devolve só nome/avatar/papel, de propósito (para nunca expor `perfis`) —
 * `cargo_id`/`setor_id` vêm da leitura direta de `espaco_membros`, que não
 * tem PII nenhuma e por isso não precisa da mesma proteção.
 */
export function HierarquiaPage() {
  const { espacoId, usuarioId } = useEspacoAtivo();
  const [aba, setAba] = useState<AbaId>('pessoas');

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
            <AbaSetores espacoId={espacoId} souDono={souDono} meuSetorId={meuVinculo?.setor_id ?? null} />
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

function EstadoCarregando({ texto }: { texto: string }) {
  return (
    <div className="h-32 animate-pulse" role="status" aria-live="polite">
      <span className="sr-only">{texto}</span>
    </div>
  );
}

function EstadoErro({ erro }: { erro: unknown }) {
  return (
    <p role="alert" className="text-sm text-negative">
      {mensagemDoBanco(erro)}
    </p>
  );
}

function EstadoVazio({ children }: { children: string }) {
  return <p className="text-sm text-text-secondary">{children}</p>;
}

// ── Recorte por quem olha (brief da Task 7, seção 8) ────────────────────────

const ORDEM_ESCOPO: Record<Escopo, number> = { proprios: 0, setor: 1, tudo: 2 };

/** `alvo` não é maior que `meu` em NENHUM dos dois eixos — mesma regra da
 *  Edge Function `criar-funcionario` (task-45-fix-brief.md, item 1), aqui só
 *  para não OFERECER o que o servidor recusaria. `meu === null` (sem cargo
 *  atribuído) é o caso mais restritivo: nenhuma permissão, escopo mínimo. */
function cargoNaoMaiorQue(alvo: Cargo, meu: Cargo | null): boolean {
  const permissoesDoAlvo = alvo.permissoes;
  const permissoesMinhas = meu?.permissoes ?? [];
  const permissoesOk = permissoesDoAlvo.every((p) => permissoesMinhas.includes(p));
  const escopoOk = ORDEM_ESCOPO[alvo.escopo] <= ORDEM_ESCOPO[meu?.escopo ?? 'proprios'];
  return permissoesOk && escopoOk;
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
  const [criandoAberto, setCriandoAberto] = useState(false);

  if (cargos.isLoading) return <EstadoCarregando texto="Carregando cargos…" />;
  if (cargos.error) return <EstadoErro erro={cargos.error} />;

  const todos = cargos.data ?? [];
  // Recorte de LEITURA (item 8, ponto 2): quem não é dono não enxerga, nem
  // seleciona, um cargo maior que o dele — oferecer e responder 400 depois é
  // o mesmo defeito que "+ Novo oferecido a quem o RLS recusa" já registrado
  // nesta fase, e esta tela não repete.
  const visiveis = souDono ? todos : todos.filter((c) => cargoNaoMaiorQue(c, meuCargo));

  if (todos.length === 0) {
    return <EstadoVazio>Nenhum cargo cadastrado ainda.</EstadoVazio>;
  }
  if (visiveis.length === 0) {
    return <EstadoVazio>Você não tem nenhum cargo ao seu alcance para ver aqui.</EstadoVazio>;
  }

  const selecionado = visiveis.find((c) => c.id === selecionadoId) ?? visiveis[0];

  async function salvar(entrada: EntradaDeCargo) {
    await atualizarCargo.mutateAsync({ cargoId: selecionado.id, entrada });
  }

  async function duplicar() {
    const criado = await criarCargo.mutateAsync({
      nome: `${selecionado.nome} (cópia)`,
      escopo: selecionado.escopo,
      permissoes: selecionado.permissoes,
    });
    setSelecionadoId(criado.id);
  }

  return (
    <div className="flex flex-col gap-4 lg:flex-row">
      <ListaCargos
        cargos={visiveis}
        selecionadoId={selecionado.id}
        aoSelecionar={setSelecionadoId}
        souDono={souDono}
        criandoAberto={criandoAberto}
        aoAbrirCriar={() => setCriandoAberto(true)}
        aoFecharCriar={() => setCriandoAberto(false)}
        aoCriar={async (nome) => {
          const criado = await criarCargo.mutateAsync({ nome });
          setSelecionadoId(criado.id);
          setCriandoAberto(false);
        }}
        criando={criarCargo.isPending}
      />

      <GlassCard padding="lg" className="min-w-0 flex-1">
        {souDono ? (
          <EditorDeCargo
            key={selecionado.id}
            cargo={selecionado}
            aoSalvar={(entrada) => void salvar(entrada)}
            salvando={atualizarCargo.isPending}
            aoDuplicar={() => void duplicar()}
            duplicando={criarCargo.isPending}
          />
        ) : (
          <DetalheCargoSomenteLeitura cargo={selecionado} />
        )}
      </GlassCard>
    </div>
  );
}

function ListaCargos({
  cargos,
  selecionadoId,
  aoSelecionar,
  souDono,
  criandoAberto,
  aoAbrirCriar,
  aoFecharCriar,
  aoCriar,
  criando,
}: {
  cargos: Cargo[];
  selecionadoId: UUID;
  aoSelecionar: (id: UUID) => void;
  souDono: boolean;
  criandoAberto: boolean;
  aoAbrirCriar: () => void;
  aoFecharCriar: () => void;
  aoCriar: (nome: string) => Promise<void>;
  criando: boolean;
}) {
  const [nomeNovo, setNomeNovo] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  async function salvarNovo() {
    if (criando) return; // trava de voo — mesmo padrão de `DialogoCriarFuncionario`.
    const limpo = nomeNovo.trim();
    if (limpo === '') {
      setErro('Informe o nome do cargo.');
      return;
    }
    try {
      await aoCriar(limpo);
      setNomeNovo('');
      setErro(null);
    } catch (e) {
      setErro(mensagemDoBanco(e));
    }
  }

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
      {souDono &&
        (criandoAberto ? (
          <div className="mt-1 flex flex-col gap-2 rounded-glass-sm border border-border-glass bg-surface p-3">
            <Input
              label="Nome do cargo"
              value={nomeNovo}
              autoComplete="off"
              disabled={criando}
              onChange={(e) => {
                setNomeNovo(e.target.value);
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
                {criando ? 'Salvando…' : 'Salvar cargo'}
              </Button>
              <Button
                type="button"
                variant="ghost"
               
                onClick={() => {
                  aoFecharCriar();
                  setNomeNovo('');
                  setErro(null);
                }}
              >
                Cancelar
              </Button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={aoAbrirCriar}
            className="mt-1 flex min-h-11 items-center gap-1.5 rounded-glass-sm px-3.5 text-left text-sm font-semibold text-accent-strong hover:bg-surface-hover"
          >
            <Plus size={14} aria-hidden />
            Novo cargo
          </button>
        ))}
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
}: {
  espacoId: UUID;
  souDono: boolean;
  meuSetorId: UUID | null;
}) {
  const setores = useSetores(espacoId);
  const criarSetor = useCriarSetor(espacoId);
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  if (setores.isLoading) return <EstadoCarregando texto="Carregando setores…" />;
  if (setores.error) return <EstadoErro erro={setores.error} />;

  const todos = setores.data ?? [];
  // Recorte de leitura (item 8, ponto 1): quem não é dono vê só o próprio
  // setor — a listagem vem recortada, não a empresa inteira com linhas
  // desabilitadas.
  const visiveis = souDono ? todos : todos.filter((s) => s.id === meuSetorId);

  async function salvarNovo() {
    if (criarSetor.isPending) return;
    const limpo = nome.trim();
    if (limpo === '') {
      setErro('Informe o nome do setor.');
      return;
    }
    try {
      await criarSetor.mutateAsync(limpo);
      setNome('');
      setErro(null);
      setAberto(false);
    } catch (e) {
      setErro(mensagemDoBanco(e));
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {todos.length === 0 ? (
        <EstadoVazio>Nenhum setor cadastrado ainda.</EstadoVazio>
      ) : visiveis.length === 0 ? (
        <EstadoVazio>Você ainda não está em nenhum setor.</EstadoVazio>
      ) : (
        <ul className="flex flex-col gap-2 sm:max-w-md">
          {visiveis.map((s: Setor) => (
            <li key={s.id}>
              <GlassCard padding="sm" className="flex items-center justify-between">
                <span className="text-sm font-medium text-text-primary">{s.nome}</span>
                {s.id === meuSetorId && !souDono && <Badge variant="accent">Seu setor</Badge>}
              </GlassCard>
            </li>
          ))}
        </ul>
      )}

      {/* Criar setor é privilégio do DONO (policy `setores_insert`, 0030) —
          escondido para quem não é dono, mesma razão do "Novo cargo" acima. */}
      {souDono &&
        (aberto ? (
          <div className="flex flex-col gap-2 rounded-glass-sm border border-border-glass bg-surface p-3 sm:max-w-md">
            <Input
              label="Nome do setor"
              value={nome}
              autoComplete="off"
              disabled={criarSetor.isPending}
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
              <Button type="button" disabled={criarSetor.isPending} onClick={() => void salvarNovo()}>
                {criarSetor.isPending ? 'Salvando…' : 'Salvar setor'}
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
        ) : (
          <Button type="button" variant="secondary" className="self-start" onClick={() => setAberto(true)}>
            <Plus size={14} aria-hidden />
            Novo setor
          </Button>
        ))}
    </div>
  );
}
