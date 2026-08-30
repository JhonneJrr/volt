/**
 * O `DndContext` que envolve as DUAS visões da Hierarquia. Uma só instância,
 * acima do alternador grade/lista: dois contextos irmãos teriam dois estados
 * de "quem está pego" e o cartão em voo sumiria ao trocar de visão no meio do
 * gesto.
 *
 * Ele não decide NADA sobre autoridade — pergunta a `destinosDoArrasto.ts` e
 * desenha a resposta.
 *
 * ⚠️ **Correção da Ruling 2 do controlador (rodada 1 de revisão da Tarefa 2)**:
 * o texto anterior deste bloco dizia que OMITIR `accessibility.announcements`
 * deixava a região do dnd-kit muda. Falso — e o fato mordeu de verdade:
 * `@dnd-kit/core@6.3.1` cai em `defaultAnnouncements`
 * (`core.cjs.development.js:95`) sempre que a prop está ausente, e esses
 * defaults leem o `id` cru do draggable (aqui, `usuarioId`) e falam em INGLÊS
 * — "Picked up draggable item u-carla.", "Draggable item u-carla was moved
 * over droppable area setor-comercial-ar::3." — intercalado com o nosso
 * português. `attributes` do `useDraggable` também aponta `aria-describedby`
 * para `defaultScreenReaderInstructions` (linha 47), também em inglês: toda
 * alça do app estava descrita em inglês. A região do dnd-kit começa VAZIA (é
 * por isso que ela não aparecia nos primeiros testes), mas não fica muda
 * depois do primeiro arrasto — só não importava até existir teste que
 * arrastasse alguém.
 *
 * O conserto que preserva a intenção original da ruling (a NOSSA região,
 * `[data-anuncio-arrasto]`/`setAnuncio`, é a única que fala) é devolver
 * `undefined` de cada `announcements`: `announce()` (`@dnd-kit/accessibility`,
 * `useAnnouncement`) ignora `undefined`, então a `<LiveRegion>` do dnd-kit
 * continua montada e MUDA, e o inglês nunca sai dela. `screenReaderInstructions`
 * troca a descrição da alça para português.
 *
 * O caso `'perguntar'` (grau com mais de um cargo outorgável) só guarda estado
 * nesta tarefa — a Task 3 monta o diálogo em cima dele.
 */
import { useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragCancelEvent,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { useDefinirCargoDoMembro } from '../../../lib/hooks';
import { mensagemDoBanco } from '../../../lib/onboarding';
import { resolverSoltura, ROTULO_RECUSA, type QuemOlha } from './destinosDoArrasto';
import type { FaixaDeGrau, PessoaNaMatriz } from './montarMatriz';
import type { Cargo } from '../../../lib/services/hierarquia';
import type { UUID } from '../../../types';

/** As quatro vozes do dnd-kit, todas caladas -- ver o bloco de cima. Devolver
 *  `undefined` (em vez de omitir `announcements`) é o que impede o inglês de
 *  `defaultAnnouncements` sem duplicar em dobro a nossa própria região. */
const SEM_ANUNCIO_DO_DND_KIT = {
  onDragStart: () => undefined,
  onDragOver: () => undefined,
  onDragEnd: () => undefined,
  onDragCancel: () => undefined,
};

/** Instrução lida pelo leitor de tela ao focar a alça (`aria-describedby`) --
 *  em português, no lugar do texto em inglês que `useDraggable` aponta por
 *  default (`defaultScreenReaderInstructions`). */
const INSTRUCAO_DA_ALCA =
  'Para mover uma pessoa, pressione a barra de espaço. Use as setas para ' +
  'escolher o destino. Pressione espaço de novo para soltar, ou Esc para cancelar.';

export function ArrastarNaHierarquia({
  quem,
  espacoId,
  children,
}: {
  quem: QuemOlha;
  espacoId: UUID;
  children: React.ReactNode;
}) {
  const definirCargo = useDefinirCargoDoMembro();
  const [pega, setPega] = useState<PessoaNaMatriz | null>(null);
  const [recusa, setRecusa] = useState<string | null>(null);
  const [anuncio, setAnuncio] = useState('');
  // Preenchido no caso 'perguntar'; a Task 3 monta o diálogo sobre ele.
  const [pergunta, setPergunta] = useState<{
    pessoa: PessoaNaMatriz;
    setorId: UUID | null;
    cargos: Cargo[];
  } | null>(null);

  const sensores = useSensors(
    // Sem a distância mínima, um clique na alça vira um arrasto de 0px e a
    // pessoa "se move" para onde já estava.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor), // o coordinateGetter próprio entra na Task 5
  );

  function aoPegar(evento: DragStartEvent) {
    const pessoa = evento.active.data.current?.pessoa as PessoaNaMatriz | undefined;
    if (!pessoa) return;
    setPega(pessoa);
    setRecusa(null);
    setAnuncio(`Pegou ${pessoa.nome}. Solte numa célula para trocar setor ou cargo.`);
  }

  /**
   * O Esc (ou `cancelDrop`) dispara `onDragCancel`, NUNCA `onDragEnd` -- sem
   * este handler `pega` ficava pego para sempre (o cartão em voo e o anúncio
   * de "Pegou fulano" não voltavam) e, agora que a `<LiveRegion>` do dnd-kit
   * está calada (ver o docblock do topo), o cancelamento não anunciava NADA
   * em idioma nenhum.
   */
  function aoCancelar(_evento: DragCancelEvent) {
    setPega(null);
    setAnuncio('Movimento cancelado.');
  }

  async function aoSoltar(evento: DragEndEvent) {
    const pessoa = pega;
    setPega(null);
    const alvo = evento.over?.data.current as { setorId: UUID | null; faixa: FaixaDeGrau } | undefined;
    if (!pessoa || !alvo) {
      setAnuncio('Movimento cancelado.');
      return;
    }

    const soltura = resolverSoltura(pessoa, alvo.setorId, alvo.faixa, quem);
    switch (soltura.tipo) {
      case 'recusado':
        setRecusa(ROTULO_RECUSA[soltura.motivo]);
        setAnuncio(`Recusado. ${ROTULO_RECUSA[soltura.motivo]}`);
        return;
      case 'sem-efeito':
        setAnuncio(`${pessoa.nome} continua onde estava.`);
        return;
      case 'perguntar':
        // Nesta tarefa o diálogo ainda não existe: o estado é guardado e NADA
        // é chamado. A Task 3 monta a caixa em cima deste mesmo estado.
        setPergunta({ pessoa, setorId: soltura.setorId, cargos: soltura.cargos });
        setAnuncio(`O grau de destino tem ${soltura.cargos.length} cargos. Escolha um.`);
        return;
      case 'mover':
        // Único caminho da fase em que o servidor pode dizer NÃO depois de a
        // UI já ter dito sim (RLS, 42883, conexão caindo…) -- sem o
        // `try/catch` a promessa rejeitava dentro de um handler assíncrono, a
        // pessoa voltava para a origem, e ninguém via aviso nenhum
        // (`useDefinirCargoDoMembro` só tem `onSuccess`, nunca `onError`).
        // `mensagemDoBanco` é a MESMA tradução que `PainelDePessoa.trocar` já
        // usa para este erro -- não inventa texto novo. A faixa `recusa` é o
        // lugar certo: já existe para a mesma frase visual de "não deu".
        try {
          await definirCargo.mutateAsync({
            espacoId,
            usuarioId: pessoa.usuarioId,
            // Os DOIS campos, sempre: a RPC não aceita omissão e nulo apaga.
            cargoId: soltura.cargoId,
            setorId: soltura.setorId,
          });
          setAnuncio(`${pessoa.nome} movida.`);
        } catch (erro) {
          const mensagem = mensagemDoBanco(erro);
          setRecusa(mensagem);
          setAnuncio(`Não foi possível mover ${pessoa.nome}. ${mensagem}`);
        }
        return;
    }
  }

  return (
    <DndContext
      sensors={sensores}
      onDragStart={aoPegar}
      onDragEnd={aoSoltar}
      onDragCancel={aoCancelar}
      accessibility={{
        announcements: SEM_ANUNCIO_DO_DND_KIT,
        screenReaderInstructions: { draggable: INSTRUCAO_DA_ALCA },
      }}
    >
      {children}
      <div data-anuncio-arrasto aria-live="polite" className="sr-only">
        {anuncio}
      </div>
      {/* Marcador oculto do caso 'perguntar' -- sem diálogo nesta tarefa (a
          Task 3 monta a caixa em cima do MESMO estado), mas o estado precisa
          ser verificável: prova que a soltura ambígua ficou guardada, em vez
          de silenciosamente descartada, sem esperar a Task 3 para provar. */}
      <span data-pergunta-arrasto={pergunta ? 'sim' : 'nao'} aria-hidden="true" className="sr-only" />
      {recusa ? (
        <p
          data-recusa-arrasto
          role="status"
          className="fixed bottom-16 left-1/2 -translate-x-1/2 rounded-glass border border-negative/40 bg-negative-soft px-4 py-2.5 text-sm text-negative"
        >
          {recusa}
        </p>
      ) : null}
      {/* `dropAnimation={null}`: sem isto o dnd-kit anima o cartão em voo de
          volta à origem por ~250ms DEPOIS de `pega` já ter virado `null` --
          um clone fora do controle do React que fica no DOM durante a
          animação. Numa solta recusada, arrastar outra pessoa (ou a mesma) na
          sequência via teclado/mouse rápido monta um SEGUNDO overlay em cima
          do primeiro ainda animando: dois cartões em voo ao mesmo tempo,
          achado ao escrever `arrastar-hierarquia.spec.ts` (a soltura recusada
          seguida de uma soltura permitida, no mesmo teste). */}
      <DragOverlay dropAnimation={null}>
        {pega ? (
          <div
            data-arrastando="sim"
            className="flex min-h-11 items-center gap-2 rounded-glass-sm border border-accent/55 bg-surface px-2.5 py-1.5 shadow-glass-lg"
          >
            <span className="truncate text-xs font-semibold text-text-primary">{pega.nome}</span>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
