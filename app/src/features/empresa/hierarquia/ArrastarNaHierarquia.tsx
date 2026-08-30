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
 * O caso `'perguntar'` (grau com mais de um cargo outorgável) monta
 * `DialogoCargoDoDestino` (Task 3) em cima do estado que este arquivo guarda —
 * a decisão de AUTORIDADE (quais cargos aparecem) já veio pronta de
 * `resolverSoltura`/`cargosOutorgaveis`, nunca recalculada aqui.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardCode,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragCancelEvent,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import { useDefinirCargoDoMembro } from '../../../lib/hooks';
import { mensagemDoBanco } from '../../../lib/onboarding';
import { DialogoCargoDoDestino, type PerguntaDeCargo } from './DialogoCargoDoDestino';
import {
  celulaAceita,
  idDaCelula,
  podeArrastar,
  podeReceberNoSetor,
  resolverSoltura,
  ROTULO_RECUSA,
  type QuemOlha,
} from './destinosDoArrasto';
import type { FaixaDeGrau, MatrizDaHierarquia, PessoaNaMatriz } from './montarMatriz';
import type { VisaoDaHierarquia } from './visaoDaHierarquia';
import type { UUID } from '../../../types';

/** O que `over.data.current`/`useDroppable` de uma célula carregam
 *  (`CelulaDaGrade.tsx:44`) — um tipo só, para `aoSoltar` e `aoPassarSobre`
 *  (Task 5) nunca descreverem o mesmo formato duas vezes. */
type AlvoDeCelula = { setorId: UUID | null; faixa: FaixaDeGrau; nomeDoSetor: string };

/**
 * O que `over.data.current`/`useDroppable` de um CARTÃO DE SETOR da Lista
 * carregam (Task 6, `ListaHierarquia.tsx`) — `tipo: 'setor'` é o discriminador
 * que separa este formato do de `AlvoDeCelula` em `aoSoltar`/`aoPassarSobre`:
 * a Lista não tem faixa nenhuma (o grau lá é pastilha, não lugar), então seu
 * alvo NUNCA pode ser tratado como `AlvoDeCelula` nem passar por
 * `resolverSoltura` (que exige `faixa`).
 */
type AlvoDaLista = { tipo: 'setor'; setorId: UUID | null; nomeDoSetor: string };

/** "grau 5" ou "sem cargo definido" -- o mesmo texto nos dois lugares que
 *  precisam nomear uma faixa em voz (`aoPassarSobre`, abaixo). */
function textoDoGrau(nivel: number | null): string {
  return nivel === null ? 'sem cargo definido' : `grau ${nivel}`;
}

/**
 * Anda de célula em célula, pulando o que a autoridade recusa (Task 5).
 *
 * `droppableContainers` traz todos os `useDroppable` registrados, cada um com
 * o `rect` medido -- `.getEnabled()` (`DroppableContainersMap`, não um array
 * puro) já deixa de fora quem está `disabled`, então nenhuma célula inerte
 * disputa a distância. Em vez de somar pixels (o `coordinateGetter` padrão do
 * dnd-kit anda 25px por tecla -- não chega à célula vizinha nesta grade),
 * achamos a célula VÁLIDA mais próxima na direção pedida -- assim uma coluna
 * estreita e uma larga andam igual, e a célula fora do alcance nem entra na
 * fila. "Pular a recusada" é o Critical da Fase 6 outra vez: oferecer um
 * destino ao teclado e negá-lo só na hora de soltar é pior que nunca
 * oferecer -- por isso `podeCair` filtra ANTES de qualquer candidata entrar
 * na disputa por distância. (Consequência medida ao escrever o teste: uma
 * célula recusada nunca vira `over` por navegação de teclado -- só o mouse
 * alcança essa célula, e é por isso que o terceiro teste do arquivo de teste
 * prova a frase "Recusado" arrastando de mouse, não com as setas.)
 *
 * ⚠️ **`currentCoordinates` é o canto superior esquerdo da ALÇA (24px), não o
 * CENTRO da célula de origem** (`context.current.collisionRect`, que o
 * dnd-kit deriva do `rect` do item arrastado, não do droppable). Numa célula
 * larga com a alça encostada na esquerda, o CENTRO da própria célula de
 * origem cai à DIREITA desse canto -- ou seja, sem excluir a origem, ela
 * "vence" a disputa de distância contra a célula vizinha de verdade sempre
 * que estiver mais perto do canto da alça do que a vizinha está (achado ao
 * escrever o teste: `ArrowRight` "ficava parado" na própria origem). É por
 * isso que quem chama passa em `podeCair` um id que já exclui a origem
 * (`id !== origemId`, na composição feita no componente) -- filtrar por
 * `celulaAceita` sozinho não bastava.
 */
const andarPelasCelulas =
  (podeCair: (id: string) => boolean): KeyboardCoordinateGetter =>
  (evento, { currentCoordinates, context: { droppableContainers } }) => {
    const direcoes: Record<string, [number, number]> = {
      [KeyboardCode.Right]: [1, 0],
      [KeyboardCode.Left]: [-1, 0],
      [KeyboardCode.Down]: [0, 1],
      [KeyboardCode.Up]: [0, -1],
    };
    const passo = direcoes[evento.code];
    if (!passo) return undefined;
    evento.preventDefault();

    const [dx, dy] = passo;

    // `reduce`, não `forEach` + variável mutada por fora: TypeScript não
    // acompanha a reatribuição de uma `let` de dentro de um callback para
    // fins de estreitamento de tipo -- o `melhor` sairia preso ao tipo da
    // DECLARAÇÃO (`null`) na leitura de depois, e `melhor ? melhor.x : ...`
    // vira `never.x`, mesmo com o valor de verdade certo em runtime. `reduce`
    // devolve o tipo do acumulador direto, sem esse problema.
    const melhor = droppableContainers.getEnabled().reduce<{ x: number; y: number; distancia: number } | null>(
      (atual, container) => {
        if (!container.rect.current) return atual;
        if (!podeCair(String(container.id))) return atual;
        const centro = {
          x: container.rect.current.left + container.rect.current.width / 2,
          y: container.rect.current.top + container.rect.current.height / 2,
        };
        const deltaX = centro.x - currentCoordinates.x;
        const deltaY = centro.y - currentCoordinates.y;
        // só o que está de fato na direção pedida
        if (dx !== 0 && Math.sign(deltaX) !== dx) return atual;
        if (dy !== 0 && Math.sign(deltaY) !== dy) return atual;
        // e alinhado no outro eixo, senão "→" saltaria na diagonal
        if (dx !== 0 && Math.abs(deltaY) > container.rect.current.height) return atual;
        if (dy !== 0 && Math.abs(deltaX) > container.rect.current.width) return atual;

        const distancia = Math.hypot(deltaX, deltaY);
        return !atual || distancia < atual.distancia ? { x: centro.x, y: centro.y, distancia } : atual;
      },
      null,
    );

    if (!melhor) return undefined;
    return { x: melhor.x, y: melhor.y };
  };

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

/**
 * O que a faixa "Desfazer" (Task 4) precisa guardar depois de um movimento
 * bem-sucedido. `pessoa` é o MESMO objeto `PessoaNaMatriz` que `moverPessoa`
 * recebeu -- de ANTES do movimento --, guardado inteiro (não recortado em
 * `usuarioId`/`nome`) porque é isso que permite o clique em Desfazer chamar
 * `moverPessoa` de novo, o único caminho de sucesso, sem fabricar uma pessoa
 * falsa só para satisfazer o tipo.
 */
interface EstadoDesfazer {
  pessoa: PessoaNaMatriz;
  setorAnterior: UUID | null;
  cargoAnterior: UUID | null;
  /** "Nome → Setor · Cargo", já pronto para a faixa -- ver `moverPessoa`. */
  texto: string;
}

/** Nome do cargo de destino, para o texto da faixa "Desfazer" -- procura na
 *  MESMA `faixa` que `resolverSoltura` usou para decidir o cargo (nunca uma
 *  segunda busca por id cru numa lista à parte). `null` cobre os dois casos
 *  sem cargo: a faixa "sem cargo definido" e um `cargoId` que não é desta
 *  faixa (não deveria acontecer, mas não é motivo para quebrar a faixa). */
function nomeDoCargoNaFaixa(faixa: FaixaDeGrau, cargoId: UUID | null): string | null {
  if (cargoId === null) return null;
  return faixa.cargos.find((c) => c.id === cargoId)?.nome ?? null;
}

/** O grau (nível) do cargo ATUAL da pessoa, procurado nas faixas da matriz
 *  inteira -- usado só para achar a CÉLULA DE ORIGEM do arrasto
 *  (`aoPegar`/`aoPassarSobre`, Task 5), nunca para decidir autoridade (isso é
 *  `destinosDoArrasto.ts`, que resolve o grau contra a faixa de DESTINO, um
 *  problema diferente). `null` cobre "sem cargo" e "cargo que sumiu da
 *  matriz visível". */
function nivelDaPessoa(pessoa: PessoaNaMatriz, matriz: MatrizDaHierarquia): number | null {
  if (pessoa.cargoId === null) return null;
  for (const faixa of matriz.faixas) {
    if (faixa.cargos.some((c) => c.id === pessoa.cargoId)) return faixa.nivel;
  }
  return null;
}

export function ArrastarNaHierarquia({
  quem,
  espacoId,
  visao,
  matriz,
  children,
}: {
  quem: QuemOlha;
  espacoId: UUID;
  /** Só para saber quando LIMPAR a faixa "Desfazer" -- ver o `useEffect`
   *  abaixo. Este componente não desenha nada diferente por visão; a Grade e
   *  a Lista continuam decisão de `HierarquiaPage`. */
  visao: VisaoDaHierarquia;
  /** Prop nova da Task 5 -- só para o `coordinateGetter` do teclado achar de
   *  volta setor/faixa a partir do `id` do droppable (`idDaCelula`), sem
   *  reimplementar esse índice a partir de uma segunda fonte. `HierarquiaPage`
   *  já tem `matriz` em mãos (de `useMatrizDaHierarquia`). */
  matriz: MatrizDaHierarquia;
  children: React.ReactNode;
}) {
  const definirCargo = useDefinirCargoDoMembro();
  const [pega, setPega] = useState<PessoaNaMatriz | null>(null);
  const [recusa, setRecusa] = useState<string | null>(null);
  const [anuncio, setAnuncio] = useState('');
  // Preenchido no caso 'perguntar'; `DialogoCargoDoDestino` desenha em cima
  // dele. `null` fecha o diálogo -- escolher OU cancelar volta para `null`
  // (ver `aoEscolherCargoDaPergunta`/`aoCancelarPergunta` abaixo), o que
  // também é o que zera o latch `data-pergunta-arrasto` de volta a "nao".
  const [pergunta, setPergunta] = useState<PerguntaDeCargo | null>(null);
  // Preenchido pelo movimento bem-sucedido mais recente (dentro de
  // `moverPessoa`); `null` esconde a faixa. Task 4.
  const [desfazer, setDesfazer] = useState<EstadoDesfazer | null>(null);
  // A célula de onde a pessoa pega partiu (Task 5) -- `aoPassarSobre` usa
  // isto para NÃO anunciar quando `over` ainda é a própria origem (a colisão
  // inicial do dnd-kit já aponta para a célula de origem no instante do
  // pickup, mouse OU teclado, antes de qualquer movimento de verdade; sem
  // este filtro "Sobre X, grau Y" atropelava "Pegou fulano" quase no mesmo
  // tick) -- e o `coordinateGetter` do `KeyboardSensor` (abaixo) usa para
  // NUNCA oferecer a própria origem como "vizinha mais próxima" (docblock de
  // `andarPelasCelulas`).
  //
  // `useRef`, não `useState`: achado ao escrever o teste de `ArrowRight`. O
  // `KeyboardSensor` congela o `coordinateGetter` (e tudo que ele fecha por
  // closure) no instante em que o Espaço ATIVA o arrasto -- reatribuições de
  // estado feitas DEPOIS disso (mesmo dentro do `onDragStart` da MESMA tecla)
  // não chegam a essa closure já capturada; o `coordinateGetter` de uma tecla
  // seguinte (a seta) via sempre `origemId` preso ao valor de ANTES do
  // pickup (`null`). Um `ref` resolve porque é o MESMO objeto mutável em
  // toda closure, capturada antes ou depois -- só a MUTAÇÃO de `.current`
  // precisa acontecer a tempo, nunca uma nova identidade de variável.
  const origemIdRef = useRef<string | null>(null);

  /**
   * A faixa "Desfazer" não sobrevive a uma troca de visão. Este componente
   * fica montado o tempo todo -- é UM SÓ `DndContext` para Grade e Lista
   * (docblock do topo do arquivo), então trocar de visão nunca desmonta nem
   * reseta o estado sozinho. `visao` chega por prop (de `HierarquiaPage`)
   * só para este sinal; a Grade/Lista em si continuam desenhadas por quem
   * chama.
   */
  useEffect(() => {
    setDesfazer(null);
  }, [visao]);

  /**
   * A faixa de recusa (Important 2 da revisão final do A3b): sem isto, ela só
   * era limpa dentro de `aoPegar` (no próximo `onDragStart`) -- quem provoca
   * uma recusa e nunca mais arrasta (clica em outra coisa, abre um painel,
   * navega) via o banner vermelho `fixed bottom-16` preso na tela pelo resto
   * da sessão. A faixa "Desfazer", irmã dela na mesma posição, pelo menos tem
   * um botão de ação -- a de recusa não tem nenhum, então o auto-limpar é o
   * único jeito dela ser transitória.
   *
   * `useEffect` que observa `recusa` (não um `setTimeout` inline dentro de
   * `setRecusa`): é o padrão que já rege `desfazer` duas linhas acima, e evita
   * espalhar `setTimeout` cru pelos quatro lugares que chamam `setRecusa`
   * (`moverPessoa`, `aoSoltar` no `case 'recusado'`, `aoSoltarNaLista` nos
   * dois ramos de recusa). 5s é o mesmo tempo de leitura que toasts do resto
   * do app já usam para uma frase curta -- longo o bastante para ler
   * `ROTULO_RECUSA`, curto o bastante para não virar lixo visual permanente.
   */
  useEffect(() => {
    if (recusa === null) return;
    const id = setTimeout(() => setRecusa(null), 5000);
    return () => clearTimeout(id);
  }, [recusa]);

  // Índice reverso `id do droppable → { setorId, faixa }`, para o
  // `coordinateGetter` (Task 5) achar de volta o que uma célula É a partir do
  // `id` que `idDaCelula` produziu (o MESMO id que `CelulaDaGrade.tsx:43`
  // monta) -- nunca uma segunda leitura do formato da chave.
  const celulasPorId = useMemo(() => {
    const mapa = new Map<string, { setorId: UUID | null; faixa: FaixaDeGrau }>();
    for (const coluna of matriz.colunas) {
      for (const faixa of matriz.faixas) {
        mapa.set(idDaCelula(coluna.setorId, faixa.nivel), { setorId: coluna.setorId, faixa });
      }
    }
    return mapa;
  }, [matriz]);

  const sensores = useSensors(
    // Sem a distância mínima, um clique na alça vira um arrasto de 0px e a
    // pessoa "se move" para onde já estava.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: andarPelasCelulas((id) => {
        // `id !== origemIdRef.current` primeiro: a própria célula de origem
        // SEMPRE passaria em `celulaAceita` (você já está nela) -- sem
        // excluí-la, o `andarPelasCelulas` podia escolhê-la de volta como
        // "vizinha mais próxima" (ver o docblock dele sobre
        // `currentCoordinates`, e o docblock do `useRef` acima sobre por que
        // não é um `useState`).
        if (id === origemIdRef.current) return false;
        const alvo = celulasPorId.get(id);
        return alvo ? celulaAceita(alvo.setorId, alvo.faixa, quem).pode : false;
      }),
    }),
  );

  function aoPegar(evento: DragStartEvent) {
    const pessoa = evento.active.data.current?.pessoa as PessoaNaMatriz | undefined;
    if (!pessoa) return;
    setPega(pessoa);
    setRecusa(null);
    // Mutação direta do `ref` (não `setState`) -- ver o docblock dele: o
    // `KeyboardSensor` que esta MESMA tecla ativa já congelou seu
    // `coordinateGetter`, e só a mutação de `.current` chega à closure presa.
    origemIdRef.current = idDaCelula(pessoa.setorId, nivelDaPessoa(pessoa, matriz));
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

  /**
   * `onDragOver` (Task 5) -- o handler que faltava. Fala pela MESMA voz que
   * os vizinhos (`setAnuncio`), nunca pelo `announcements` do dnd-kit (ver o
   * docblock do topo do arquivo). Cobre os DOIS jeitos de "estar sobre uma
   * célula": o mouse, que sobrevoa QUALQUER célula -- inclusive recusada, é
   * assim que `CelulaDaGrade` já mostra a hachura desde a Task 2 -- e o
   * teclado, cujo `coordinateGetter` (`andarPelasCelulas`, acima) só OFERECE
   * célula aceita. Por isso, andando só de teclado, este handler nunca
   * anuncia "Recusado" -- essa frase só nasce de um `over` que o mouse
   * alcançou (ver o teste correspondente).
   *
   * `origemIdRef` (acima): a colisão do dnd-kit já resolve `over` para a
   * PRÓPRIA célula de origem no instante do pickup, antes de qualquer
   * movimento -- sem este filtro, o primeiro disparo deste handler atropelava
   * "Pegou fulano" com "Sobre X, grau Y" antes de a pessoa ouvir o PEGOU.
   * (Aqui um `useState` teria funcionado -- `onDragOver` é prop de um
   * componente React que recebe closures frescas a cada render, diferente do
   * `KeyboardSensor`, docblock do `ref` acima -- mas o mesmo `ref` serve aos
   * dois lugares, e ter DOIS relógios para "onde a pessoa começou" é o tipo
   * de duplicação que diverge sozinha.)
   *
   * ⚠️ **Task 6**: `over.data.current` agora também pode ser um `AlvoDaLista`
   * (cartão de setor da Lista), que não tem `faixa` nenhuma -- ler
   * `alvo.faixa.nivel` sem checar o discriminador `tipo` quebraria aqui
   * (`TypeError`) assim que alguém pairasse sobre um cartão de setor durante
   * um arrasto. O mesmo discriminador de `aoSoltar` protege este handler.
   */
  function aoPassarSobre(evento: DragOverEvent) {
    const overId = evento.over ? String(evento.over.id) : null;
    if (overId === null || overId === origemIdRef.current) return;
    const bruto = evento.over?.data.current as AlvoDeCelula | AlvoDaLista | undefined;
    if (!bruto) return;

    if ('tipo' in bruto) {
      // Na Lista o eixo é só o setor -- a mesma régua de `aoSoltarNaLista`,
      // extraída para `podeReceberNoSetor` (não há faixa para `celulaAceita`
      // consultar).
      const aceita = podeReceberNoSetor(bruto.setorId, quem);
      setAnuncio(
        aceita
          ? `Sobre ${bruto.nomeDoSetor}. Enter para mover.`
          : `Recusado: ${ROTULO_RECUSA['fora-do-setor']}`,
      );
      return;
    }

    const alvo = bruto;
    const veredito = celulaAceita(alvo.setorId, alvo.faixa, quem);
    setAnuncio(
      veredito.pode
        ? `Sobre ${alvo.nomeDoSetor}, ${textoDoGrau(alvo.faixa.nivel)}. Enter para mover.`
        : `Recusado: ${ROTULO_RECUSA[veredito.motivo!]}`,
    );
  }

  /**
   * O envio de verdade para `definir_cargo_do_membro` -- único lugar que
   * chama a mutação, para o caso `'mover'` direto E para a escolha no
   * `DialogoCargoDoDestino` caírem no MESMO `try/catch`. Antes da Task 3
   * existia uma cópia só (dentro do `case 'mover'`); duplicá-la para o
   * caminho do diálogo era o risco concreto que o brief apontou ("não deixe
   * esse caminho mudo de novo") -- uma segunda cópia diverge em silêncio se
   * `mensagemDoBanco` ou a faixa `recusa` mudarem um dia.
   *
   * Único caminho da fase em que o servidor pode dizer NÃO depois de a UI já
   * ter dito sim (RLS, 42883, conexão caindo…) -- sem o `try/catch` a
   * promessa rejeitava dentro de um handler assíncrono, a pessoa voltava para
   * a origem, e ninguém via aviso nenhum (`useDefinirCargoDoMembro` só tem
   * `onSuccess`, nunca `onError`). `mensagemDoBanco` é a MESMA tradução que
   * `PainelDePessoa.trocar` já usa para este erro -- não inventa texto novo.
   * A faixa `recusa` é o lugar certo: já existe para a mesma frase visual de
   * "não deu".
   *
   * `destino`, quando presente, é o que abastece a faixa "Desfazer" (Task 4):
   * nome do setor/cargo de CHEGADA, já prontos por quem chama (`aoSoltar` e
   * `aoEscolherCargoDaPergunta` já têm essa informação à mão -- não é
   * recalculada aqui). Omitido é o clique em Desfazer chamando de volta este
   * MESMO caminho: um retorno bem-sucedido FECHA a faixa em vez de abrir uma
   * nova -- desfazer o desfazer não é o contrato desta tarefa. Uma recusa do
   * servidor também fecha a faixa (`setDesfazer(null)` no `catch`): duas
   * faixas fixas na mesma posição (`bottom-16`) sobreporiam o texto.
   */
  async function moverPessoa(
    pessoa: PessoaNaMatriz,
    setorId: UUID | null,
    cargoId: UUID | null,
    destino?: { nomeDoSetor: string; nomeDoCargo: string | null },
  ) {
    try {
      await definirCargo.mutateAsync({
        espacoId,
        usuarioId: pessoa.usuarioId,
        // Os DOIS campos, sempre: a RPC não aceita omissão e nulo apaga.
        cargoId,
        setorId,
      });
      setAnuncio(`${pessoa.nome} movida.`);
      setDesfazer(
        destino
          ? {
              pessoa,
              setorAnterior: pessoa.setorId,
              cargoAnterior: pessoa.cargoId,
              texto: `${pessoa.nome} → ${destino.nomeDoSetor}${destino.nomeDoCargo ? ` · ${destino.nomeDoCargo}` : ''}`,
            }
          : null,
      );
    } catch (erro) {
      const mensagem = mensagemDoBanco(erro);
      setRecusa(mensagem);
      setAnuncio(`Não foi possível mover ${pessoa.nome}. ${mensagem}`);
      setDesfazer(null);
    }
  }

  async function aoSoltar(evento: DragEndEvent) {
    const pessoa = pega;
    setPega(null);
    const bruto = evento.over?.data.current as AlvoDeCelula | AlvoDaLista | undefined;
    if (!pessoa || !bruto) {
      setAnuncio('Movimento cancelado.');
      return;
    }

    // Task 6: o alvo da Lista é um formato DIFERENTE (`AlvoDaLista`, sem
    // faixa) -- checado ANTES de `resolverSoltura`, que exige `faixa` e
    // quebraria se recebesse o alvo da Lista. Um `in` SÓ (sem `&&
    // bruto.tipo === 'setor'`): `AlvoDaLista.tipo` só tem o literal
    // `'setor'`, então checar a CHAVE já discrimina por completo -- e é o que
    // deixa o TypeScript estreitar `bruto` para `AlvoDeCelula` no ramo de
    // baixo (`alvo = bruto`). A versão composta com `&&` compila no ramo
    // `true`, mas NÃO estreita o `else` implícito (o `return` acima) --
    // achado ao rodar `tsc -b` (TS2339 em toda leitura de `alvo.faixa`
    // adiante).
    if ('tipo' in bruto) {
      await aoSoltarNaLista(pessoa, bruto);
      return;
    }
    const alvo = bruto;

    const soltura = resolverSoltura(pessoa, alvo.setorId, alvo.faixa, quem);
    switch (soltura.tipo) {
      case 'recusado':
        setRecusa(ROTULO_RECUSA[soltura.motivo]);
        setAnuncio(`Recusado. ${ROTULO_RECUSA[soltura.motivo]}`);
        // Ver o docblock de `moverPessoa`: as duas faixas fixas dividem a
        // mesma posição -- uma recusa fecha um "Desfazer" que sobrou de um
        // movimento anterior.
        setDesfazer(null);
        return;
      case 'sem-efeito':
        setAnuncio(`${pessoa.nome} continua onde estava.`);
        return;
      case 'perguntar':
        setPergunta({
          pessoa,
          setorId: soltura.setorId,
          nomeDoSetor: alvo.nomeDoSetor,
          cargos: soltura.cargos,
          faixa: alvo.faixa,
        });
        setAnuncio(`O grau de destino tem ${soltura.cargos.length} cargos. Escolha um.`);
        return;
      case 'mover':
        await moverPessoa(pessoa, soltura.setorId, soltura.cargoId, {
          nomeDoSetor: alvo.nomeDoSetor,
          nomeDoCargo: nomeDoCargoNaFaixa(alvo.faixa, soltura.cargoId),
        });
        return;
    }
  }

  /**
   * Na Lista o único eixo é o setor -- sem faixa, sem pergunta de cargo. O
   * cargo ATUAL vai junto (nulo apagaria) -- mesmo raciocínio de `moverPessoa`.
   *
   * A autoridade É `podeArrastar` (quem pode ser pego) mais uma checagem de
   * DESTINO simplificada -- não `resolverSoltura`/`celulaAceita`, que giram em
   * torno de uma `faixa` que a Lista não tem. `podeReceberNoSetor`
   * (`destinosDoArrasto.ts`) é a mesma régua que `podeOutorgar` aplicaria com
   * cargo nulo (não há grau para checar, só "este setor é seu"). Reusa
   * `moverPessoa` -- o único caminho de sucesso -- em vez de duplicar o
   * `try/catch`/`mensagemDoBanco`.
   */
  async function aoSoltarNaLista(pessoa: PessoaNaMatriz, alvo: AlvoDaLista) {
    const veredito = podeArrastar(pessoa, quem);
    if (!veredito.pode) {
      setRecusa(ROTULO_RECUSA[veredito.motivo!]);
      setAnuncio(`Recusado. ${ROTULO_RECUSA[veredito.motivo!]}`);
      setDesfazer(null);
      return;
    }
    if (!podeReceberNoSetor(alvo.setorId, quem)) {
      setRecusa(ROTULO_RECUSA['fora-do-setor']);
      setAnuncio(`Recusado. ${ROTULO_RECUSA['fora-do-setor']}`);
      setDesfazer(null);
      return;
    }
    if (alvo.setorId === pessoa.setorId) {
      setAnuncio(`${pessoa.nome} continua onde estava.`);
      return;
    }
    await moverPessoa(pessoa, alvo.setorId, pessoa.cargoId, {
      nomeDoSetor: alvo.nomeDoSetor,
      nomeDoCargo: pessoa.cargoNome,
    });
  }

  /** O clique num cargo do `DialogoCargoDoDestino` -- fecha a pergunta (e o
   *  latch `data-pergunta-arrasto` junto, via o mesmo `pergunta ? 'sim' :
   *  'nao'` que já existia) e só ENTÃO chama a mutação, pelo mesmo caminho de
   *  erro do caso 'mover'. */
  async function aoEscolherCargoDaPergunta(cargoId: UUID) {
    const atual = pergunta;
    if (!atual) return;
    setPergunta(null);
    await moverPessoa(atual.pessoa, atual.setorId, cargoId, {
      nomeDoSetor: atual.nomeDoSetor,
      nomeDoCargo: atual.cargos.find((c) => c.id === cargoId)?.nome ?? null,
    });
  }

  /** Cancelar a pergunta: ninguém se move, nada é chamado -- só fecha. */
  function aoCancelarPergunta() {
    setPergunta(null);
  }

  /**
   * O clique em "Desfazer" -- chama `moverPessoa` de volta para o setor/cargo
   * de ANTES, pelo MESMO caminho de sucesso e de erro (mesma RPC, mesma
   * faixa `recusa` se o servidor recusar o retorno). Sem `destino`: um
   * retorno bem-sucedido fecha a faixa em vez de abrir uma nova (docblock de
   * `moverPessoa`) -- desfazer o desfazer não é o contrato desta tarefa.
   */
  async function aoDesfazer() {
    const atual = desfazer;
    if (!atual) return;
    await moverPessoa(atual.pessoa, atual.setorAnterior, atual.cargoAnterior);
  }

  return (
    <DndContext
      sensors={sensores}
      onDragStart={aoPegar}
      onDragOver={aoPassarSobre}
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
      {/* Marcador oculto do caso 'perguntar', da Task 2 -- criado ANTES de
          `DialogoCargoDoDestino` existir, para provar que a soltura ambígua
          ficava guardada em vez de silenciosamente descartada. Continua útil
          ao lado do diálogo de verdade: é um sinal por atributo, sem
          precisar resolver `getByRole('dialog')` -- e é o que o teste de
          Task 2 já lê. `pergunta ? 'sim' : 'nao'` sempre foi reativo ao
          estado; o bug era `pergunta` nunca voltar a `null` depois de aberto
          -- `aoEscolherCargoDaPergunta`/`aoCancelarPergunta` (acima) fecham
          os dois jeitos de sair do diálogo, e o marcador some junto. */}
      <span data-pergunta-arrasto={pergunta ? 'sim' : 'nao'} aria-hidden="true" className="sr-only" />
      <DialogoCargoDoDestino
        pergunta={pergunta}
        aoEscolher={(cargoId) => void aoEscolherCargoDaPergunta(cargoId)}
        aoFechar={aoCancelarPergunta}
      />
      {recusa ? (
        <p
          data-recusa-arrasto
          role="status"
          className="fixed bottom-16 left-1/2 -translate-x-1/2 rounded-glass border border-negative/40 bg-negative-soft px-4 py-2.5 text-sm text-negative"
        >
          {recusa}
        </p>
      ) : null}
      {/* A faixa "Desfazer" (Task 4) -- independente de `recusa` (uma some ao
          próximo `onDragStart`, a outra ao mover de novo/trocar de
          visão/clicar Desfazer), mas as duas competem pela MESMA posição
          fixa; o docblock de `moverPessoa` explica onde uma fecha a outra.
          Mesma família visual da `recusa` (`fixed bottom-16`, cantos e sombra
          de vidro), com o botão embutido -- canvas `Main`. */}
      {desfazer ? (
        <div
          data-desfazer-arrasto
          className="fixed bottom-16 left-1/2 flex -translate-x-1/2 items-center gap-3.5 rounded-glass border border-border-glass bg-surface py-2.5 pl-4 pr-2.5 shadow-glass-lg"
        >
          <span className="text-sm font-medium text-text-primary">{desfazer.texto}</span>
          <button
            type="button"
            onClick={() => void aoDesfazer()}
            className="h-8 rounded-control border border-accent/35 bg-accent-soft px-3 text-xs font-semibold text-accent-strong transition-colors duration-[var(--duration-fast)] ease-glass hover:brightness-105 focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
          >
            Desfazer
          </button>
        </div>
      ) : null}
      {/* `dropAnimation={null}`: sem isto o dnd-kit anima o cartão em voo de
          volta à origem por ~250ms DEPOIS de `pega` já ter virado `null` --
          um clone fora do controle do React que fica no DOM durante a
          animação. Numa solta recusada, arrastar outra pessoa (ou a mesma) na
          sequência via teclado/mouse rápido monta um SEGUNDO overlay em cima
          do primeiro ainda animando: dois cartões em voo ao mesmo tempo,
          achado ao escrever `arrastar-hierarquia.spec.ts` (a soltura recusada
          seguida de uma soltura permitida, no mesmo teste).

          ⚠️ **Decisão da Task 5**: o rascunho do brief pedia `dropAnimation={
          menosMovimento ? null : undefined}` (só desligar sob
          `prefers-reduced-motion`). NÃO foi isso que entrou -- deixar
          `undefined` no caso comum REABRIRIA o bug do parágrafo acima para
          quem NÃO pediu movimento reduzido, que é a maioria. `null`
          incondicional já satisfaz "respeita `prefers-reduced-motion` na
          animação de arrastar" (spec B6) da forma mais forte possível: não há
          animação nenhuma para a preferência desligar, em nenhum dos dois
          casos. O teste `com movimento reduzido` (Task 5) prova que o GESTO
          continua funcionando sob `reducedMotion: 'reduce'` -- não que a
          animação muda, porque ela nunca existiu. */}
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
