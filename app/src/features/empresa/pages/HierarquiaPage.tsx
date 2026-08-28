import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, Plus } from 'lucide-react';
import { Badge, Button, GlassCard, cn } from '../../../components/ui';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import {
  useApagarCargo,
  useCargos,
  useCriarCargo,
  useCriarSetor,
  useMembros,
  useSetores,
  useVinculos,
} from '../../../lib/hooks';
import {
  PERMISSOES,
  ROTULO_ESCOPO,
  ROTULO_PERMISSAO,
  cargoNaoMaiorQue,
  escoposAoAlcance,
} from '../../../lib/permissoes';
import type { Escopo } from '../../../lib/permissoes';
import { useAtualizarCargo } from '../../../lib/hooks';
import { mensagemDoBanco } from '../../../lib/onboarding';
import type { Cargo, EntradaDeCargo, Setor } from '../../../lib/services/hierarquia';
import type { VinculoDoMembro } from '../../../lib/services/espacos';
import type { UUID } from '../../../types';
import { CategoriasDoSetor } from '../components/CategoriasDoSetor';
import { CriacaoInline } from '../components/CriacaoInline';
import { EditorDeCargo } from '../components/EditorDeCargo';
import { ConfirmDialog } from '../../gastos/components/ConfirmDialog';
import { GradeHierarquia } from '../hierarquia/GradeHierarquia';
import { montarMatriz } from '../hierarquia/montarMatriz';
import { cargosVisiveis, membrosVisiveis, setoresVisiveis } from '../hierarquia/recortePorQuemOlha';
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
 * A ROTA É FECHADA (correção do achado Minor 10 da revisão final — o texto
 * anterior dizia que "QUALQUER membro ativo chega a esta aba" e que
 * `gerir_pessoas` "não é o único jeito de chegar aqui", e as duas afirmações
 * são falsas). Quem monta esta página é `RotaHierarquia`
 * (`routes/router.tsx:128-138`): ela lê `useEspacosOndeGerencio` e redireciona
 * para o Painel quem não estiver em `espacos_onde_posso` — ou seja, entra o
 * DONO ou quem tem `gerir_pessoas`, e mais ninguém. O "não-dono" desta tela é
 * sempre um GERENTE DELEGADO, nunca um analista qualquer, e é isso que
 * sustenta o raciocínio do recorte abaixo.
 *
 * O dono vê a empresa inteira, nas três abas. Quem não é dono vê uma versão
 * RECORTADA da MESMA aba — nunca uma rota separada, nunca uma "aba própria"
 * de verdade: é o pedido do dono ("separar a aba do dono e a do
 * funcionário/gerente"), e o brief é explícito que isso significa recorte,
 * não duas telas. O recorte espelha a regra que já vale no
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
  // Setores e membros: a grade (Tarefa 6) precisa dos dois aqui em cima
  // porque ela mora ao LADO das abas, não dentro de nenhuma delas.
  //
  // ⚠️ Isto NÃO é de graça em toda aba (correção do achado Minor 7 da revisão
  // final — o texto anterior dizia "compartilha o cache, sem disparar uma
  // segunda rede", e isso só vale por aba). `AbaSetores` só monta em
  // `?aba=setores` e `PessoasPage` só em `?aba=pessoas`: nessas duas a
  // `queryKey` é a MESMA e o dedupe do React Query faz o cache ser
  // compartilhado de verdade. Na aba **Cargos** nenhuma das duas está
  // montada, e estas duas chamadas disparam rede que antes não existia —
  // inclusive a RPC `membros_do_espaco`. É dívida ACEITA (o custo de a grade
  // viver fora das abas), registrada no ledger da campanha; se algum dia
  // incomodar, a saída é carregar sob demanda no branch `visao === 'grade'`.
  const setores = useSetores(espacoId);
  const membros = useMembros(espacoId);

  const meuVinculo = vinculos.data?.find((v) => v.usuario_id === usuarioId) ?? null;
  const souDono = meuVinculo?.papel === 'dono';
  const meuCargo = cargos.data?.find((c) => c.id === meuVinculo?.cargo_id) ?? null;
  const meuNivel = meuCargo?.nivel ?? null;
  const gerirCargos = meuCargo?.permissoes.includes('gerir_cargos') ?? false;
  /**
   * Espelho de EXIBIÇÃO das policies `cargos_insert`/`_update`/`_delete`
   * (0045 + 0047). NUNCA a defesa: quem decide é o RLS. Serve para não
   * oferecer o que o servidor recusaria — a mesma regra do recorte de leitura
   * abaixo.
   *
   * Os QUATRO eixos, nunca um subconjunto (achado Critical da revisão da Task
   * 7 no eixo dos verbos; achado Critical da revisão final no eixo do escopo):
   *   1. `gerir_cargos` (verbo);
   *   2. `nivel > meu_nivel` (estritamente abaixo — 0045);
   *   3. `permissoes <@ verbos_do_meu_cargo` (0045);
   *   4. `rank_escopo(escopo) <= rank_escopo(meu_escopo)` (0047).
   * Os eixos 3 e 4 são exatamente `cargoNaoMaiorQue` — por isso ele volta a
   * ser reusado aqui. Na Task 7 ele NÃO foi reusado de propósito, porque o
   * eixo de escopo dele não tinha correspondente na 0045; a 0047 acrescentou
   * esse correspondente, e a razão de não reusar caiu junto.
   *
   * ── SOBRE "VER" E "MEXER" SEREM RÉGUAS DIFERENTES (I2 da revisão final) ───
   * O recorte de LEITURA da lista (`visiveis`, abaixo) usa `cargoNaoMaiorQue`
   * puro; este mirror de ESCRITA usa `cargoNaoMaiorQue` MAIS o verbo e o
   * nível. Logo `possoMexerEm ⇒ cargoNaoMaiorQue`: **nada que o servidor
   * deixaria editar fica escondido da lista** — a direção que importa, e que
   * antes da 0047 não estava garantida (o eixo de escopo podia esconder um
   * cargo que a 0045 deixava editar).
   *
   * A recíproca é falsa DE PROPÓSITO: um cargo pode aparecer na lista e não
   * ser editável — o próprio cargo de quem olha é o caso mais comum (o
   * `nivel` estrito da 0045 é o que impede a auto-promoção). Ele então
   * aparece em `DetalheCargoSomenteLeitura`, que é o comportamento desejado:
   * "ver o cargo do colega" e "mexer no cargo do colega" são autoridades
   * diferentes, e esconder o próprio cargo de quem olha seria pior que
   * mostrá-lo sem controles.
   */
  function possoMexerEm(cargo: Cargo): boolean {
    if (souDono) return true;
    if (!gerirCargos || meuNivel === null) return false;
    if (cargo.nivel <= meuNivel) return false;
    return cargoNaoMaiorQue(cargo, meuCargo);
  }
  const possoCriarCargo = souDono || (gerirCargos && meuNivel !== null);
  const nivelMinimo = souDono || meuNivel === null ? 1 : meuNivel + 1;
  /** `null` para o dono (sem restrição); para um delegado, os escopos que não
   *  são mais largos que o dele — mirror da perna de escopo da 0047. */
  const escoposPermitidos = souDono ? null : escoposAoAlcance(meuCargo?.escopo ?? null);

  // Alternador temporário: a grade entra ao lado das abas, e as ABAS SEGUEM
  // SENDO O PADRÃO. Trocar o padrão e remover as abas é o plano A2, quando os
  // painéis de edição existirem — antes disso, a grade não sabe editar nada, e
  // torná-la padrão tiraria capacidade do produto no meio da campanha.
  const [visao, setVisao] = useState<'abas' | 'grade'>('abas');

  const matriz = useMemo(() => {
    // MESMOS dados que as abas já carregaram — nenhuma consulta nova: o
    // cruzamento é o mesmo que `PessoasPage.tsx:472-475` já faz (achar o
    // vínculo de cada membro por `usuario_id`).
    const vinculoPorUsuario = new Map((vinculos.data ?? []).map((v) => [v.usuario_id, v]));
    const meuSetorId = meuVinculo?.setor_id ?? null;

    // Recorte por quem olha (correção pós-review da Tarefa 6): a grade usava
    // as listas BRUTAS de setores/membros, então um gerente delegado via mais
    // gente/setor na Grade do que via nas abas — a UI passava a expor mais do
    // que expunha ontem, sem o dono ter decidido isso. As MESMAS funções que
    // `AbaSetores`/`PessoasPage` usam (`recortePorQuemOlha.ts`) valem aqui,
    // para o mesmo usuário ver o MESMO conjunto em qualquer uma das duas
    // visões.
    const setoresParaGrade = setoresVisiveis(setores.data ?? [], souDono, meuSetorId);
    const membrosParaGrade = membrosVisiveis(membros.data ?? [], vinculoPorUsuario, souDono, meuSetorId);

    // Cargos: `montarMatriz` recebe a lista CHEIA (correção pós-review 2), não
    // `cargosVisiveis` — ela recorta pelo eixo de GERENCIAR (o que este cargo
    // pode editar/atribuir), não pelo eixo de LER o rótulo de um colega. Se um
    // gerente delegado de grau 3 tem uma colega Diretora (grau 1) no mesmo
    // setor, `cargosVisiveis` removeria "Diretora" da lista, `montarMatriz`
    // não acharia o `cargoId` dela e, pela regra de nunca sumir com ninguém,
    // jogaria a colega em "Sem cargo definido": uma mentira pior que não
    // mostrar nada. `PessoasPage.textoDaCelulaDeCargo` já resolve o nome do
    // cargo pela lista CHEIA por este mesmo motivo — a grade segue a mesma
    // regra para RÓTULOS.
    const cargosParaGrade = cargos.data ?? [];

    // Mas a ruling acima tinha um buraco (achado da revisão, correção
    // pós-review 3): "lista cheia para rótulo" não é "lista cheia para
    // DESENHAR toda faixa/placa" — `montarMatriz` cria uma faixa para TODO
    // grau que QUALQUER cargo usa, inclusive um cargo que ninguém visível
    // ocupa. Sem este segundo filtro, um gerente delegado veria na grade uma
    // placa "Diretora · 0" que a aba Cargos esconde dele — reabrindo
    // exatamente o vazamento que a ruling acima fechou, só que para um cargo
    // vazio em vez de ocupado. A REGRA COMPLETA: uma placa de cargo só
    // aparece se (a) está em `cargosVisiveis` (ele pode gerenciar) OU (b)
    // alguém em `membrosParaGrade` a ocupa (ele já vê essa pessoa, então
    // esconder o cargo dela seria a MESMA mentira da ruling acima). Isto NÃO
    // reabre `cargosVisiveis` como filtro de `montarMatriz` — ela segue
    // recebendo a lista cheia para os RÓTULOS; o filtro abaixo só decide
    // quais placas a `GradeHierarquia` desenha.
    const cargosPodeGerenciar = new Set(cargosVisiveis(cargosParaGrade, souDono, meuCargo).map((c) => c.id));
    const cargosOcupados = new Set(
      membrosParaGrade
        .map((m) => vinculoPorUsuario.get(m.usuario_id)?.cargo_id ?? null)
        .filter((id): id is UUID => id !== null),
    );

    const base = montarMatriz({
      setores: setoresParaGrade,
      cargos: cargosParaGrade,
      pessoas: membrosParaGrade.map((m) => {
        const vinculo = vinculoPorUsuario.get(m.usuario_id);
        return {
          usuarioId: m.usuario_id,
          nome: m.nome ?? 'Sem nome ainda',
          avatarUrl: m.avatar_url ?? null,
          cargoId: vinculo?.cargo_id ?? null,
          setorId: vinculo?.setor_id ?? null,
          ativo: vinculo?.ativo ?? true,
        };
      }),
    });

    // E a faixa que sobra VAZIA DOS DOIS LADOS some (achado Important 3 da
    // revisão final — o último resíduo do mesmo vazamento). `montarMatriz`
    // deriva `niveisUsados` da lista CHEIA de cargos, então um grau usado só
    // por cargo oculto ainda desenhava a `<tr>` inteira: barra, numeral e
    // células vazias, sem placa nenhuma. Para o gerente delegado — boa parte
    // do público da grade — isso é uma linha de ruído permanente no topo.
    //
    // A condição é "não renderiza NADA": nenhuma placa depois do filtro E
    // nenhuma pessoa em coluna nenhuma. A regra do spec "cargo sem ninguém
    // aparece na faixa para poder receber gente" continua de pé — um cargo
    // gerenciável e vazio segue em `cargosPodeGerenciar`, então `cargos` não
    // fica vazio e a faixa dele NÃO some.
    //
    // `posicao`/`totalDeFaixas` ficam INTOCADOS de propósito: eles alimentam
    // só a escala visual de `escalaDaFaixa` (rank denso), e recontá-los depois
    // do filtro mudaria a espessura da barra e o tamanho do numeral das faixas
    // que sobraram — deslocamento visual que este achado não pede.
    const faixasFiltradas = base.faixas
      .map((faixa) => ({
        ...faixa,
        cargos: faixa.cargos.filter((c) => cargosPodeGerenciar.has(c.id) || cargosOcupados.has(c.id)),
      }))
      .filter(
        (faixa) =>
          faixa.cargos.length > 0 ||
          base.colunas.some((coluna) => base.pessoasEm(coluna.setorId, faixa.nivel).length > 0),
      );

    return { ...base, faixas: faixasFiltradas };
  }, [setores.data, cargos.data, membros.data, vinculos.data, souDono, meuCargo, meuVinculo]);

  // A grade lê `setores`/`membros`/`vinculos`/`cargos` (o `useMemo` acima) —
  // achado da revisão: sem este guarda, a grade renderizava incondicionalmente
  // e, com as quatro queries ainda vazias (carregando OU falhando), a matriz
  // saía "vazia mas desenhada": a coluna "Sem setor" aparecia com "0 pessoas",
  // uma afirmação de que a empresa não tem ninguém. Mesmo princípio de
  // `PessoasPage.tsx` ("SÓ afirma a contagem quando ela é dado de verdade —
  // nem em erro, nem em carregamento").
  const carregandoGrade = espacoId === null || setores.isLoading || membros.isLoading || vinculos.isLoading || cargos.isLoading;
  const erroGrade = setores.error ?? membros.error ?? vinculos.error ?? cargos.error;

  return (
    <div data-hierarquia className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 px-6 pt-6 lg:px-8 lg:pt-8">
        {/* h1 removido -- título vem da Topbar (AppShellEmpresa) */}
        <Eyebrow codigo="3.1" texto="matriz de alçadas" />

        <div className="flex items-center gap-1 self-start rounded-glass-sm border border-border-glass p-0.5">
          {(['abas', 'grade'] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setVisao(v)}
              aria-pressed={visao === v}
              className={cn(
                'min-h-11 rounded-glass-sm px-3.5 text-sm font-semibold transition-colors',
                'duration-[var(--duration-fast)] ease-glass',
                'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                visao === v
                  ? 'bg-accent-soft text-accent-strong'
                  : 'text-text-secondary hover:bg-surface-hover',
              )}
            >
              {v === 'abas' ? 'Abas' : 'Grade'}
            </button>
          ))}
        </div>
      </div>

      {visao === 'grade' ? (
        <div className="px-6 pb-8 lg:px-8">
          {/* Achado da revisão: a tablist das abas NÃO pode ficar viva em modo
              grade — "Pessoas" continuava `aria-selected`, `aria-controls`
              apontava para um painel que não existe mais no DOM, e clicar
              numa aba não mudava nada visível. `BarraDeAbas` só existe dentro
              do branch `visao === 'abas'`, abaixo. */}
          {carregandoGrade ? (
            <EstadoCarregando texto="Carregando a grade…" />
          ) : erroGrade ? (
            <EstadoErro erro={erroGrade} />
          ) : (
            <GradeHierarquia
              matriz={matriz}
              // Os três painéis são do plano A2. Até lá, clicar não faz nada
              // além de não quebrar — nunca deixe um handler vazio silencioso
              // virar permanente sem estar escrito por quê.
              aoAbrirSetor={() => {}}
              aoAbrirCargo={() => {}}
              aoAbrirPessoa={() => {}}
            />
          )}
        </div>
      ) : (
        <>
          <div className="px-6 lg:px-8">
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
                <AbaCargos
                  espacoId={espacoId}
                  souDono={souDono}
                  meuCargo={meuCargo}
                  possoMexerEm={possoMexerEm}
                  possoCriarCargo={possoCriarCargo}
                  nivelMinimo={nivelMinimo}
                  escoposPermitidos={escoposPermitidos}
                  vinculos={vinculos.data ?? []}
                />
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
        </>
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

// ── Aba Cargos ────────────────────────────────────────────────────────────────

function AbaCargos({
  espacoId,
  souDono,
  meuCargo,
  possoMexerEm,
  possoCriarCargo,
  nivelMinimo,
  escoposPermitidos,
  vinculos,
}: {
  espacoId: UUID;
  souDono: boolean;
  meuCargo: Cargo | null;
  /** Espelho de EXIBIÇÃO das policies `cargos_update`/`_delete` (0045+0047) —
   *  ver o docblock em `HierarquiaPage`, onde a função é calculada. */
  possoMexerEm: (cargo: Cargo) => boolean;
  possoCriarCargo: boolean;
  nivelMinimo: number;
  /** Escopos ao alcance de quem olha (`null` = dono, sem restrição) — 0047. */
  escoposPermitidos: Escopo[] | null;
  /** Vínculos do espaço, já carregados pela página-mãe — usado só para contar
   *  quantas pessoas ficariam sem cargo ao apagar o selecionado (Step 3). */
  vinculos: VinculoDoMembro[];
}) {
  const cargos = useCargos(espacoId);
  const criarCargo = useCriarCargo(espacoId);
  const atualizarCargo = useAtualizarCargo(espacoId);
  const apagarCargo = useApagarCargo(espacoId);
  const [selecionadoId, setSelecionadoId] = useState<UUID | null>(null);
  const [paraApagar, setParaApagar] = useState<Cargo | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  if (cargos.isLoading) return <EstadoCarregando texto="Carregando cargos…" />;
  if (cargos.error) return <EstadoErro erro={cargos.error} />;

  const todos = cargos.data ?? [];
  // Recorte de LEITURA (item 8, ponto 2): quem não é dono não enxerga, nem
  // seleciona, um cargo maior que o dele — oferecer e responder 400 depois é
  // o mesmo defeito que "+ Novo oferecido a quem o RLS recusa" já registrado
  // nesta fase, e esta tela não repete.
  //
  // `cargosVisiveis` usa a MESMA `cargoNaoMaiorQue` que `possoMexerEm` usa por
  // dentro, e é isso que garante que nada editável fique escondido daqui — a
  // relação entre as duas réguas está escrita no docblock de `possoMexerEm`
  // (I2 da revisão final). Extraído para `recortePorQuemOlha.ts` na correção
  // da Tarefa 6: a Grade precisa do MESMO critério, e duas cópias da mesma
  // regra em dois arquivos é como uma delas apodrece sem o outro lado saber.
  const visiveis = cargosVisiveis(todos, souDono, meuCargo);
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
      nivel: selecionado.nivel,
    });
    setSelecionadoId(criado.id);
  }

  async function apagar() {
    if (!paraApagar) return;
    const id = paraApagar.id;
    // Mesmo raciocínio de `CategoriasDoSetor.confirmarExclusao`: fecha o
    // diálogo ANTES de saber o resultado, para o `role="alert"` de erro não
    // ficar escondido atrás dele.
    setErro(null);
    setParaApagar(null);
    try {
      await apagarCargo.mutateAsync(id);
      if (selecionadoId === id) setSelecionadoId(null);
    } catch (e) {
      setErro(mensagemDoBanco(e));
    }
  }

  // Quantas pessoas ficariam sem cargo ao apagar `paraApagar` — vem da lista
  // de vínculos que a página-mãe já carregou (Task 7): não vale abrir uma
  // requisição nova só para este número (brief, Step 3). `v.ativo` filtra
  // quem já foi desligado (Important da revisão): a 0036 preserva o
  // `cargo_id` de quem foi desligado, então sem este filtro o número
  // contaria gente que já não usa cargo nenhum há tempo.
  const afetados = paraApagar
    ? vinculos.filter((v) => v.cargo_id === paraApagar.id && v.ativo).length
    : 0;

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
        podeCriar={possoCriarCargo}
        aoCriar={async (nome) => {
          // O DONO deixa os defaults do banco valerem (0030: escopo
          // `proprios`, verbos `{lancar,anexar_nota,editar_proprio}`; 0044:
          // nível 5) — a perna do dono nas policies passa incondicionalmente.
          //
          // Um DELEGADO, não (Important 1 da revisão final): TODO cargo em
          // produção foi para o nível 5 no backfill conservador da 0044, e o
          // default de um cargo novo é 5 também — `nivel > meu_nivel` viraria
          // `5 > 5` e recusaria 100% das criações por delegação. Daí o `nivel`
          // explícito (`nivelMinimo` = o mais forte que ELE pode atribuir).
          // `permissoes: []` pela mesma razão do outro lado: o default do
          // banco traz três verbos, e um gerente sem algum deles (digamos
          // `anexar_nota`) seria recusado pela contenção `permissoes <@` sem
          // ter pedido verbo nenhum. Nasce mudo e ele marca os verbos no
          // editor, que já só oferece os que estão ao alcance dele. `escopo`
          // não precisa ir: o default do banco é `proprios`, o mais estreito
          // que existe — nunca mais largo que o de quem cria (0047).
          const criado = await criarCargo.mutateAsync(
            souDono ? { nome } : { nome, nivel: nivelMinimo, permissoes: [] },
          );
          setSelecionadoId(criado.id);
        }}
      />

      {selecionado ? (
        <GlassCard padding="lg" className="min-w-0 flex-1">
          {possoMexerEm(selecionado) ? (
            <div className="flex flex-col gap-4">
              <EditorDeCargo
                key={selecionado.id}
                cargo={selecionado}
                aoSalvar={salvar}
                salvando={atualizarCargo.isPending}
                aoDuplicar={duplicar}
                duplicando={criarCargo.isPending}
                nivelMinimo={nivelMinimo}
                // `null` para o dono (sem restrição — ele já vê tudo, sempre
                // pôde marcar qualquer verbo). Para um gerente delegado, os
                // MEUS verbos: o mirror completo da 0045 (achado Critical da
                // revisão) exige que o editor nunca ofereça marcar um verbo
                // que eu mesmo não tenho — senão o Salvar seria recusado
                // pelo RLS depois de o formulário já ter deixado marcar.
                permissoesPermitidas={souDono ? null : (meuCargo?.permissoes ?? [])}
                // Mesmo mirror, no eixo de VISIBILIDADE (0047): um delegado
                // nunca marca um escopo mais largo que o dele. Sem isto, um
                // gerente que só vê o próprio setor alargava um cargo
                // subordinado até "toda a empresa" e dava a quem o ocupa
                // acesso a transação que ele mesmo nunca viu.
                escoposPermitidos={escoposPermitidos}
              />

              {erro && (
                <p role="alert" className="text-sm text-negative">
                  {erro}
                </p>
              )}

              {/* Apagar não existia em lugar nenhum do sistema antes desta
                  fase (brief, Step 3) — vive junto do editor, atrás do mesmo
                  espelho de autoridade (`possoMexerEm`). */}
              <div className="border-t border-border-glass pt-4">
                {/* Sem cor negativa aqui de propósito: `Button` `ghost` já fixa
                    `text-text-secondary`/hover `text-text-primary`, e `cn()`
                    deste projeto não faz merge — uma classe `text-negative`
                    passada por fora não teria garantia de vencer a da base
                    (armadilha registrada no CLAUDE.md). O vermelho de
                    "destrutivo" fica no `ConfirmDialog` abaixo, que já resolve
                    isso com `BotaoDestrutivo` (classes próprias, sem Button). */}
                <Button type="button" variant="ghost" onClick={() => setParaApagar(selecionado)}>
                  Apagar cargo
                </Button>
              </div>
            </div>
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

      <ConfirmDialog
        open={paraApagar !== null}
        onClose={() => setParaApagar(null)}
        onConfirm={() => void apagar()}
        titulo={`Apagar "${paraApagar?.nome ?? ''}"?`}
        descricao={
          afetados > 0
            ? `${afetados} ${afetados === 1 ? 'pessoa ficará' : 'pessoas ficarão'} sem cargo nenhum e ` +
              'perderão todas as permissões até você dar outro cargo a elas. Ninguém é removido da empresa.'
            : 'As pessoas que têm este cargo ficarão sem cargo nenhum e perderão todas as permissões até ' +
              'você dar outro a elas. Ninguém é removido da empresa.'
        }
        confirmLabel="Apagar cargo"
      />
    </div>
  );
}
function ListaCargos({
  cargos,
  selecionadoId,
  aoSelecionar,
  podeCriar,
  aoCriar,
}: {
  cargos: Cargo[];
  selecionadoId: UUID | null;
  aoSelecionar: (id: UUID) => void;
  /** Espelho de EXIBIÇÃO de `cargos_insert` (0045) — dono OU quem tem
   *  `gerir_cargos` com nível. Ver `HierarquiaPage`, onde é calculado. */
  podeCriar: boolean;
  aoCriar: (nome: string) => Promise<void>;
}) {
  return (
    <GlassCard padding="sm" className="flex shrink-0 flex-col gap-1 lg:w-56">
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

      {/* Criar cargo é do DONO OU de quem tem `gerir_cargos` com nível
          (policy `cargos_insert`, 0045 — reabriu o que a 0030 restringia só
          ao dono). Escondido de quem não alcança nenhum dos dois, para não
          oferecer o que o RLS recusaria (a mesma regra do recorte de leitura
          acima). */}
      {podeCriar && (
        <CriacaoInline
          rotulo="cargo"
          aoCriar={aoCriar}
          renderGatilho={(abrir) => (
            <button
              type="button"
              onClick={abrir}
              className="mt-1 flex min-h-11 items-center gap-1.5 rounded-glass-sm px-3.5 text-left text-sm font-semibold text-accent-strong hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
            >
              <Plus size={14} aria-hidden />
              Novo cargo
            </button>
          )}
        />
      )}
    </GlassCard>
  );
}

/** O que alguém sem autoridade sobre ESTE cargo vê ao selecioná-lo — mesma
 *  informação do editor, sem os controles: `cargos_update`/`_delete` (0045) é
 *  do dono ou de quem tem `gerir_cargos` e nível estritamente acima do alvo, e
 *  oferecer Salvar/Duplicar/Apagar para quem o servidor vai recusar é o
 *  defeito que o recorte desta aba (`possoMexerEm`) existe para não repetir. */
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
  // desabilitadas. Extraído para `recortePorQuemOlha.ts` na correção da
  // Tarefa 6 — a Grade usa a MESMA `setoresVisiveis`.
  const visiveis = setoresVisiveis(todos, souDono, meuSetorId);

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
          aoCriar={(nome) => criarSetor.mutateAsync({ nome }).then(() => {})}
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
