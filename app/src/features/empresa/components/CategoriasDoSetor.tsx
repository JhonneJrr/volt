/**
 * Categorias vivem DENTRO do setor (Task 14, spec §7, dívida 22) — embutido em
 * `AbaSetores` (`HierarquiaPage.tsx`), nunca uma aba nova: o vínculo
 * categoria↔setor tem de ficar óbvio pela disposição da própria tela, não por
 * uma quarta sub-aba desconectada.
 *
 * Duas instâncias deste componente convivem em `AbaSetores`: uma FIXA no topo
 * com `setorId={null}` — o bloco "Básicas da empresa" (`categorias.setor_id
 * is null`, migration 0040 Bloco C) — e uma por SETOR (`setorId` = o id dele),
 * embutida dentro do MESMO `GlassCard` que já mostra o nome do setor (o card
 * "cresce" para caber a lista — ver o comentário do Step 1 do brief).
 *
 * ── Read/write assimétrico (fonte: policies de `categorias`, 0040 Bloco C) ──
 * LEITURA: básica é aberta a QUALQUER membro (a exceção do Bloco C — sem ela
 * as 7 categorias do seed de PJ sumiriam pra todo funcionário). ESCRITA:
 * básica é dono-só, SEM exceção nenhuma — `categorias_insert`/`update`/
 * `delete` isolam o ramo `setor_id is null` dentro de
 * `espaco_id in espacos_meus_como_dono()`, sem OR de escopo. Categoria COM
 * setor segue a regra comum (dono, ou membro do PRÓPRIO setor) — a MESMA
 * simplificação que `AbaSetores` já fazia na leitura antes desta task (não
 * modela separadamente o cargo de escopo `tudo` de um não-dono; ver o
 * comentário de `visiveis` logo abaixo, em `AbaSetores`).
 *
 * Apagar categoria em uso (Step 4b, medido em PGlite): a transação que a
 * usava sobrevive com `categoria_id` nulo; orçamentos dela caem em cascade.
 * O texto do `ConfirmDialog` abaixo descreve exatamente isto — o que foi
 * MEDIDO, não a suposição de um docblock.
 */
import { useState } from 'react';
import { Building2, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button, GlassCard, Icone, ICONES_CATEGORIA, cn } from '../../../components/ui';
import type { NomeIcone } from '../../../components/ui';
import { CATEGORICAL_PALETTE } from '../../../components/charts';
import {
  useAtualizarCategoria,
  useCategorias,
  useCriarCategoria,
  useRemoverCategoria,
} from '../../../lib/hooks';
import { mensagemDoBanco } from '../../../lib/onboarding';
import type { Escopo } from '../../../lib/permissoes';
import type { Categoria, UUID } from '../../../types';
import { AddCategoriaDialog } from '../../ajustes/components/AddCategoriaDialog';
import type { CategoriaInput } from '../../ajustes/useAjustesData';
import { ConfirmDialog } from '../../gastos/components/ConfirmDialog';
import { ROLAGEM_DE_REGIAO } from '../hierarquia/rolagemDeRegiao';
import { CriacaoInline } from './CriacaoInline';

export type CategoriasDoSetorProps = {
  espacoId: UUID;
  /** `null` = bloco "Básicas da empresa" (`setor_id` nulo). */
  setorId: UUID | null;
  /** Nome do setor — só usado (rótulos/mensagens) quando `setorId` não é nulo. */
  nomeSetor: string | null;
  souDono: boolean;
  meuSetorId: UUID | null;
  /** Escopo do cargo do chamador (I2 da revisão final do branch): a RLS
   * (`0032_motor_de_permissao.sql`, `meus_setores()`) só devolve o setor de
   * quem tem cargo com `escopo in ('setor','tudo')` -- um membro com
   * `gerir_pessoas` mas escopo `proprios` (ou sem cargo) passaria em
   * `souDono || setorId === meuSetorId` e veria os controles de escrita, só
   * para o banco recusar em silêncio. `null` = sem cargo atribuído, o caso
   * mais restritivo. */
  meuEscopo: Escopo | null;
  /**
   * Teto de altura + rolagem própria na LISTA (só na lista: o cabeçalho e o
   * gatilho "Nova categoria" ficam sempre à vista, senão a ação principal
   * some rolando).
   *
   * Opt-in, e `false` por padrão, de propósito: o painel de Setor
   * (`PainelDeSetor.tsx`) continua exatamente como está — ele já vive dentro
   * de um painel com rolagem própria, e um segundo teto lá dentro seria
   * rolagem aninhada sem motivo. Quem liga é o cartão "Categorias" da Lista
   * (`CartaoDeCategorias`), onde o dono pediu que cada região role sozinha
   * para uma não empurrar a outra (29/08).
   */
  listaComRolagemPropria?: boolean;
  /**
   * A corrente de `min-h-0` da TELA DE ALTURA FIXA da Hierarquia (29/08) —
   * ver o docblock de `alturaFixa` em `ListaHierarquia.tsx`.
   *
   * Só faz sentido junto de `listaComRolagemPropria`: ela deixa a `<ul>` que
   * já tem teto de 170px encolher ABAIXO dele quando a janela é baixa, em vez
   * de estourar a coluna lateral. Precisa atravessar o `GlassCard` e o
   * `role="group"` porque item flex nasce com `min-height: auto` e cada elo
   * da corrente segura o encolhimento sozinho.
   *
   * `false` por padrão: o painel de Setor continua byte-idêntico.
   */
  alturaFlexivel?: boolean;
  /**
   * A moldura do cartão "Básicas da empresa" apertada — só onde ele vive
   * DENTRO de outro cartão que já tem padding e borda (o cartão "Categorias"
   * da coluna lateral da Lista).
   *
   * ⚠️ **É padding aninhado somando com padding.** Ali o `p-4` (16px) do
   * `GlassCard` cai logo depois do `px-3.5 pt-3` do cartão de fora: 28px de
   * borda até o texto, num bloco cuja lista tinha 38px de altura na janela de
   * 800px. Com `padding="none"` + `px-3 py-2.5` são 20px verticais em vez de
   * 32, e os 12px voltam para a lista.
   *
   * Por que uma prop nova, e não `alturaFlexivel`: os dois outros chamadores
   * deste componente — o painel de Setor e o bloco de topo de
   * `HierarquiaPage` — precisam ficar **byte-idênticos**, e ali o cartão está
   * sozinho na página, sem padding de ninguém somando com o dele. `false` por
   * padrão é o que garante isso.
   *
   * Nada aqui muda a altura de alvo focável: o `min-h-11` de "Nova categoria"
   * e o `size-11` dos botões de linha estão nos próprios elementos.
   */
  molduraCompacta?: boolean;
};

function ItemCategoria({
  categoria,
  editavel,
  aoEditar,
  aoExcluir,
}: {
  categoria: Categoria;
  editavel: boolean;
  aoEditar: () => void;
  aoExcluir: () => void;
}) {
  const cor = categoria.cor ?? '#8A90A6';
  return (
    <li className="flex items-center gap-2.5 py-1.5">
      <span
        aria-hidden
        className="flex size-8 shrink-0 items-center justify-center rounded-glass-sm"
        style={{ backgroundColor: `${cor}24`, boxShadow: `inset 0 0 0 1px ${cor}40` }}
      >
        <Icone nome={categoria.icone} size={16} style={{ color: cor }} />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm text-text-primary">{categoria.nome}</span>
      {editavel && (
        <div className="flex shrink-0 gap-1">
          {/* `size-11` = 44px, o piso de alvo tocável — o ícone (14px) fica
              centralizado dentro de uma área bem maior que ele. */}
          <button
            type="button"
            onClick={aoEditar}
            aria-label={`Editar categoria ${categoria.nome}`}
            className="flex size-11 items-center justify-center rounded-glass-sm text-text-secondary transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover hover:text-text-primary focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
          >
            <Pencil size={14} aria-hidden />
          </button>
          <button
            type="button"
            onClick={aoExcluir}
            aria-label={`Excluir categoria ${categoria.nome}`}
            className="flex size-11 items-center justify-center rounded-glass-sm text-text-secondary transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-negative-soft hover:text-negative focus-visible:outline-2 focus-visible:outline-negative focus-visible:outline-offset-2"
          >
            <Trash2 size={14} aria-hidden />
          </button>
        </div>
      )}
    </li>
  );
}

/**
 * Ícone + cor no MESMO popover de criação (Tarefa 8 do polimento visual,
 * 2026-08-27 — RETARGETADA de Setor para Categoria: ver
 * `.superpowers/sdd/2026-08-27-polimento-visual-empresa/
 * task-8-brief-correcao.md`. Setor nunca teve `icone`/`cor` em nenhuma
 * camada — `public.setores` só tem `id`/`espaco_id`/`nome`/`criado_em`
 * (migration 0030) — dar isso a Setor exigiria migration, fora do Global
 * Constraint do plano e vetado pelo próprio spec de origem. Categoria já
 * grava as duas colunas hoje, então o mesmo problema descrito no spec
 * ("criar → só depois personalizar em dois cliques") se resolve aqui sem
 * tocar banco nenhum.
 *
 * Passado como `camposExtras` (Tarefa 7) do `CriacaoInline` de categoria —
 * um `<fieldset role="radiogroup">` por campo, alinhado ao padrão do doc de
 * direção visual (`docs/superpowers/plans/2026-08-27-polimento-visual-direcao.md`
 * §3.3/§4): `radiogroup` é o papel correto para escolha única entre opções
 * mutuamente exclusivas. Aqui o papel fica no `<fieldset>`; em
 * `AddContaDialog.tsx`/`AddCategoriaDialog.tsx` ele fica no `<div>` INTERNO
 * (com o `aria-label`), não no `<fieldset>` — mesma semântica de
 * `radiogroup`, marcação em elemento diferente. `role="group"` foi um desvio
 * corrigido na revisão final do polimento. `categoria-criacao-um-passo.spec.ts`
 * procura via
 * `getByRole('radiogroup', ...)`. Mesmos dados (`ICONES_CATEGORIA`,
 * `CATEGORICAL_PALETTE`) e mesmo padrão de marcação (`role="radio"`,
 * `aria-label` "Ícone {nome}"/"Cor {hex}") de `AddCategoriaDialog.tsx` — o
 * editor de personalização pós-criação, que continua existindo do jeito que
 * está. A duplicação de markup entre os dois segue registrada como dívida
 * (ROADMAP-EMPRESA.md item 35): extrair um componente compartilhado tocaria
 * arquivos fora do Global Constraint desta tarefa.
 *
 * A metade de ÍCONE saiu para `SeletorDeIcone` (exportado, achado M5 da
 * revisão da Tarefa 3 do plano A2): `PainelDeSetor.tsx` precisava do mesmo
 * seletor (setor não tem paleta de cor própria -- a cor do setor é um hex
 * livre, digitado, não um dos tons de `CATEGORICAL_PALETTE`), e uma
 * TERCEIRA cópia byte-a-byte do mesmo fieldset era o defeito que a revisão
 * pegou. A metade de COR fica aqui, porque só categoria usa a paleta
 * fechada.
 */
export function SeletorDeIcone({
  icone,
  cor,
  aoMudarIcone,
}: {
  icone: NomeIcone;
  /** Cor do glifo ativo -- em `CategoriasDoSetor` é a cor escolhida na
   *  paleta; em `PainelDeSetor` é `corDoSetor(...)`. O seletor não sabe de
   *  onde ela vem. */
  cor: string;
  aoMudarIcone: (icone: NomeIcone) => void;
}) {
  return (
    <fieldset role="radiogroup" className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium text-text-secondary">Ícone</legend>
      <div className="grid max-h-[148px] grid-cols-5 gap-2 overflow-y-auto">
        {ICONES_CATEGORIA.map((nome) => {
          const ativo = nome === icone;
          return (
            <button
              key={nome}
              type="button"
              role="radio"
              aria-checked={ativo}
              aria-label={`Ícone ${nome}`}
              onClick={() => aoMudarIcone(nome)}
              className={cn(
                'flex aspect-square items-center justify-center rounded-glass-sm border',
                'transition-colors duration-[var(--duration-fast)] ease-glass',
                'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                ativo
                  ? 'border-accent bg-accent-soft text-accent-strong'
                  : 'border-border-glass bg-surface text-text-secondary hover:bg-surface-hover',
              )}
            >
              <Icone nome={nome} size={16} style={ativo ? { color: cor } : undefined} />
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function SeletorDeIconeECor({
  icone,
  cor,
  aoMudarIcone,
  aoMudarCor,
}: {
  icone: NomeIcone;
  cor: string;
  aoMudarIcone: (icone: NomeIcone) => void;
  aoMudarCor: (cor: string) => void;
}) {
  return (
    <>
      <SeletorDeIcone icone={icone} cor={cor} aoMudarIcone={aoMudarIcone} />

      <fieldset role="radiogroup" className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium text-text-secondary">Cor</legend>
        <div className="flex flex-wrap gap-2">
          {CATEGORICAL_PALETTE.map((hex) => {
            const ativo = hex === cor;
            return (
              <button
                key={hex}
                type="button"
                role="radio"
                aria-checked={ativo}
                aria-label={`Cor ${hex}`}
                onClick={() => aoMudarCor(hex)}
                className={cn(
                  'size-8 rounded-pill transition-transform duration-[var(--duration-fast)] ease-glass',
                  'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                  ativo
                    ? 'ring-2 ring-text-primary ring-offset-2 ring-offset-surface-strong'
                    : 'hover:scale-110',
                )}
                style={{ backgroundColor: hex }}
              />
            );
          })}
        </div>
      </fieldset>
    </>
  );
}

export function CategoriasDoSetor({
  espacoId,
  setorId,
  nomeSetor,
  souDono,
  meuSetorId,
  meuEscopo,
  listaComRolagemPropria = false,
  alturaFlexivel = false,
  molduraCompacta = false,
}: CategoriasDoSetorProps) {
  void espacoId; // `useCategorias()` já lê o espaço ativo do contexto — o parâmetro documenta a dependência para quem chama.
  const categorias = useCategorias();
  const criarCategoria = useCriarCategoria();
  const atualizarCategoria = useAtualizarCategoria();
  const removerCategoria = useRemoverCategoria();

  const [emEdicao, setEmEdicao] = useState<Categoria | null>(null);
  const [paraExcluir, setParaExcluir] = useState<Categoria | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  // Personalização já escolhida no popover de CRIAÇÃO (Tarefa 8) — vive
  // aqui, no PAI do `CriacaoInline`, porque ele não sabe nada de ícone/cor,
  // só encaixa o que `camposExtras` manda (mesmo desenho do brief original).
  const [iconeEscolhido, setIconeEscolhido] = useState<NomeIcone>(ICONES_CATEGORIA[0]);
  const [corEscolhida, setCorEscolhida] = useState<string>(CATEGORICAL_PALETTE[0]);

  const ehBasica = setorId === null;
  // Tenho o escopo que a RLS de `meus_setores()` (0032) exige para escrever
  // categoria de setor -- `setor` ou `tudo` (I2 da revisão final: escopo
  // `proprios`, ou nenhum cargo, é recusado pelo banco mesmo estando no
  // próprio setor). Não se aplica ao dono, que já curto-circuita abaixo.
  const meuEscopoAlcanca = meuEscopo === 'setor' || meuEscopo === 'tudo';
  // Ver o docblock do arquivo: básica é dono-só sem exceção; com setor, dono
  // OU membro do próprio setor COM escopo que a RLS aceita.
  const podeEscrever = ehBasica ? souDono : souDono || (setorId === meuSetorId && meuEscopoAlcanca);

  if (categorias.isLoading) {
    return <div className="h-10 animate-pulse rounded-glass-sm bg-surface" role="status" aria-live="polite" />;
  }
  if (categorias.error) {
    return (
      <p role="alert" className="text-sm text-negative">
        {mensagemDoBanco(categorias.error)}
      </p>
    );
  }

  const minhas = (categorias.data ?? []).filter((c) => (ehBasica ? c.setor_id === null : c.setor_id === setorId));
  const rotuloGatilho = ehBasica ? 'categoria básica' : `categoria em ${nomeSetor}`;

  async function criar(nome: string) {
    await criarCategoria.mutateAsync({
      nome,
      tipo: 'despesa',
      icone: iconeEscolhido,
      cor: corEscolhida,
      arquivada: false,
      setor_id: setorId,
    });
    // Volta ao padrão para a PRÓXIMA criação — sem isto, a personalização de
    // uma categoria vazaria como ponto de partida da seguinte.
    setIconeEscolhido(ICONES_CATEGORIA[0]);
    setCorEscolhida(CATEGORICAL_PALETTE[0]);
  }

  async function salvarEdicao(input: CategoriaInput) {
    if (!emEdicao) return;
    const id = emEdicao.id;
    // I1 da revisão final: sem tratar o catch, uma recusa da RLS (42501)
    // virava promessa não tratada e o dialog fechava como se tivesse dado
    // certo. Achado NOVO da re-revisão: fechar o dialog SÓ no catch (como a
    // versão anterior fazia no try) deixava o alerta `role="alert"` sobre a
    // página, mas por BAIXO do dialog ainda aberto — invisível para quem
    // enxerga (só o leitor de tela via). Por isso o dialog fecha aqui, ANTES
    // do resultado da mutation: em caso de erro o alerta já aparece sobre a
    // página vazia, sem precisar fechar nada — mesmo padrão de
    // `PessoasPage.tsx` (`confirmarRemover`).
    setErro(null);
    setEmEdicao(null);
    try {
      await atualizarCategoria.mutateAsync({ id, alteracoes: input });
    } catch (e) {
      setErro(mensagemDoBanco(e));
    }
  }

  async function confirmarExclusao() {
    if (!paraExcluir) return;
    const id = paraExcluir.id;
    // Mesmo raciocínio de `salvarEdicao` acima: fecha antes de saber o
    // resultado, para o alerta de erro não ficar escondido atrás do dialog.
    setErro(null);
    setParaExcluir(null);
    try {
      await removerCategoria.mutateAsync(id);
    } catch (e) {
      setErro(mensagemDoBanco(e));
    }
  }

  const conteudo = (
    <>
      {erro && (
        <p role="alert" className="text-xs text-negative">
          {erro}
        </p>
      )}
      {minhas.length === 0 ? (
        <p className="text-sm text-text-muted">
          {ehBasica ? 'Nenhuma categoria básica ainda.' : 'Nenhuma categoria neste setor ainda.'}
        </p>
      ) : (
        <ul
          data-lista-categorias
          className={cn(
            'flex flex-col divide-y divide-border-glass',
            // A CONTA do teto (`listaComRolagemPropria`, ver o prop): cada
            // `<li>` mede `py-1.5` (6+6) mais o botão `size-11` = 44px -> 56px
            // por linha, e as linhas a partir da segunda ganham 1px de
            // `divide-y`. Três categorias visíveis antes de rolar:
            // 3x56 + 2 = 170px. `scroll-py-1` dá o respiro do foco na borda
            // recortada. Tudo em `lg:` — abaixo disso a coluna da Lista
            // empilha e teto virava rolagem aninhada. O acabamento da rolagem
            // (barra fina do tema, `overscroll-contain`, suave só no
            // programático) vem de `ROLAGEM_DE_REGIAO`, o MESMO das outras
            // duas regiões da coluna.
            listaComRolagemPropria && cn('lg:max-h-[170px] lg:scroll-py-1', ROLAGEM_DE_REGIAO),
            // Último elo da corrente da tela de altura fixa — ver
            // `alturaFlexivel` acima.
            alturaFlexivel && 'lg:min-h-0',
          )}
        >
          {minhas.map((c) => (
            <ItemCategoria
              key={c.id}
              categoria={c}
              editavel={podeEscrever}
              aoEditar={() => setEmEdicao(c)}
              aoExcluir={() => setParaExcluir(c)}
            />
          ))}
        </ul>
      )}

      {/* Nunca oferecido a quem o RLS recusaria: básica é dono-só, categoria
          de setor é dono OU do próprio setor — mesma regra de `podeEscrever`. */}
      {podeEscrever && (
        <CriacaoInline
          rotulo={rotuloGatilho}
          artigo="a"
          aoCriar={criar}
          // ⚠️ MEDIDO em 29/08 na tela de altura fixa da Hierarquia: este
          // painel mede ~452px (o campo, a grade de ícones e a paleta) e o
          // gatilho fica perto do PÉ da coluna lateral. Aberto para baixo ele
          // ia de 640 a 1092 numa página que termina em 800 — 292px cortados,
          // incluindo Salvar/Cancelar. Crescendo para cima ele cabe.
          // Só sob `alturaFlexivel`: no painel de Setor a página rola e
          // "abaixo" continua correto.
          ancora={alturaFlexivel ? { y: 'acima' } : undefined}
          camposExtras={
            <SeletorDeIconeECor
              icone={iconeEscolhido}
              cor={corEscolhida}
              aoMudarIcone={setIconeEscolhido}
              aoMudarCor={setCorEscolhida}
            />
          }
          renderGatilho={(abrir) => (
            // `min-h-11` = o piso de 44px do dedo, que `size="sm"` (h-9, 36px)
            // não alcança sozinho: `cn()` deste projeto é `join(' ')` puro,
            // então trocar a altura por fora não funcionaria — mas `min-height`
            // e `height` são propriedades DIFERENTES, e a maior vence no
            // cálculo da caixa. Entrou quando este componente passou a viver
            // dentro de `[data-hierarquia]` (o cartão "Categorias" da Lista),
            // onde o piso é medido; vale igual no painel de Setor.
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="min-h-11 self-start"
              onClick={abrir}
            >
              <Plus size={14} aria-hidden />
              Nova {rotuloGatilho}
            </Button>
          )}
        />
      )}

      <AddCategoriaDialog
        open={emEdicao !== null}
        onClose={() => setEmEdicao(null)}
        registroEmEdicao={emEdicao}
        onSalvar={(input) => void salvarEdicao(input)}
        onExcluir={() => {
          const alvo = emEdicao;
          setEmEdicao(null);
          if (alvo) setParaExcluir(alvo);
        }}
      />

      <ConfirmDialog
        open={paraExcluir !== null}
        onClose={() => setParaExcluir(null)}
        onConfirm={() => void confirmarExclusao()}
        titulo={`Excluir "${paraExcluir?.nome ?? ''}"?`}
        descricao='Lançamentos que já usam esta categoria não somem: ficam "sem categoria". Orçamentos dela são apagados junto.'
      />
    </>
  );

  if (!ehBasica) {
    return <div className="flex flex-col gap-2">{conteudo}</div>;
  }

  return (
    // Os dois elos do meio da corrente de `min-h-0` (ver `alturaFlexivel`):
    // sem o `GlassCard` virando coluna flex encolhível, a `<ul>` lá dentro não
    // tem como saber que a caixa ao redor dela encolheu.
    // ⚠️ O padding compacto entra por `padding="none"` + classe explícita, e
    // NÃO por um `p-3` passado no `className` por cima do `p-4` da base: o
    // `cn()` deste projeto é `join(' ')` puro, e entre duas utilitárias do
    // mesmo shorthand quem ganha é a ordem da FOLHA (onde `p-3` vem antes de
    // `p-4`) — o `p-4` venceria em silêncio. Ver a armadilha do `cn()` no
    // CLAUDE.md.
    <GlassCard
      padding={molduraCompacta ? 'none' : 'sm'}
      className={cn(
        molduraCompacta && 'px-3 py-2.5',
        alturaFlexivel && 'lg:flex lg:min-h-0 lg:flex-col',
      )}
    >
      <div
        role="group"
        aria-labelledby="categorias-basicas-heading"
        className={cn('flex flex-col gap-2', alturaFlexivel && 'lg:min-h-0')}
      >
        <div className="flex items-center gap-2">
          <Building2 size={14} className="text-text-muted" aria-hidden />
          <h3 id="categorias-basicas-heading" className="text-sm font-semibold text-text-primary">
            Básicas da empresa
          </h3>
        </div>
        {conteudo}
      </div>
    </GlassCard>
  );
}
