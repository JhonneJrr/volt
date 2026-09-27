/** @jsxImportSource react */
import { useEffect, useRef, useState } from 'react';
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import type { Announcements, DragEndEvent } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { useSalvarOrdemDoPainel } from '../../../../lib/hooks';
import { BarraDoPersonalizar } from './BarraDoPersonalizar';
import { GavetaDeEscondidos } from './GavetaDeEscondidos';
import { ItemOrdenavel } from './ItemOrdenavel';
import { ListaDeBlocos } from './ListaDeBlocos';
import {
  INSTRUCOES_DO_ARRASTO,
  arrastarPara,
  esconder,
  focoDepoisDeEsconder,
  mensagemDoArrasto,
  moverVisivel,
  posicaoVisivel,
  trazerDeVolta,
  visiveisDe,
} from './personalizar';
import { definicaoDe, paraGravar, reconciliarRascunho, restaurarPadrao } from './registroDeBlocos';
import type { IdDoBloco, RascunhoDeOrdem } from './registroDeBlocos';

function comoIdDeBloco(v: string | number, lista: readonly IdDoBloco[]): IdDoBloco | null {
  return lista.find((id) => id === v) ?? null;
}

/**
 * O modo Personalizar (spec §5.5; D7, D8): rascunho local até Concluir;
 * Cancelar e Esc descartam; o salvo que muda por outro aparelho NÃO atropela
 * o rascunho aberto (`reconciliarRascunho`).
 */
export function ModoPersonalizar({
  aoAlcance,
  salvo,
  recolhidos,
  aoAlternar,
  mostrarLancar,
  aoSair,
}: {
  aoAlcance: readonly IdDoBloco[];
  salvo: RascunhoDeOrdem;
  recolhidos: ReadonlySet<string>;
  aoAlternar: (id: IdDoBloco) => void;
  mostrarLancar: boolean;
  aoSair: () => void;
}) {
  const salvar = useSalvarOrdemDoPainel();
  const [rascunho, setRascunho] = useState<RascunhoDeOrdem>(salvo);
  const [arrastando, setArrastando] = useState(false);
  const [focoPendente, setFocoPendente] = useState<IdDoBloco | 'gaveta' | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const alcas = useRef(new Map<IdDoBloco, HTMLButtonElement>());

  const atual = reconciliarRascunho(rascunho, salvo, true, aoAlcance);
  const visiveis = visiveisDe(atual);
  const nome = (id: IdDoBloco) => definicaoDe(id).titulo;

  useEffect(() => {
    titulo.current?.focus();
  }, []);

  useEffect(() => {
    if (focoPendente === null) return;
    if (focoPendente === 'gaveta') document.querySelector<HTMLElement>('[data-gaveta-de-escondidos]')?.focus();
    else alcas.current.get(focoPendente)?.focus();
    setFocoPendente(null);
  }, [focoPendente, atual]);

  function cancelar() {
    aoSair();
  }
  function concluir() {
    salvar.mutate(paraGravar(atual));
    aoSair();
  }

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !arrastando) cancelar();
    };
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrastando]);

  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const anuncios: Announcements = {
    onDragStart: ({ active }) => {
      const id = comoIdDeBloco(active.id, visiveis);
      if (id === null) return undefined;
      const p = posicaoVisivel(atual, id);
      return mensagemDoArrasto('pegou', nome(id), p.posicao, p.total);
    },
    onDragOver: ({ active, over }) => {
      const id = comoIdDeBloco(active.id, visiveis);
      const alvo = over ? comoIdDeBloco(over.id, visiveis) : null;
      if (id === null || alvo === null) return undefined;
      return mensagemDoArrasto('moveu', nome(id), visiveis.indexOf(alvo) + 1, visiveis.length);
    },
    onDragEnd: ({ active, over }) => {
      const id = comoIdDeBloco(active.id, visiveis);
      const alvo = over ? comoIdDeBloco(over.id, visiveis) : null;
      if (id === null || alvo === null) return undefined;
      return mensagemDoArrasto('soltou', nome(id), visiveis.indexOf(alvo) + 1, visiveis.length);
    },
    onDragCancel: ({ active }) => {
      const id = comoIdDeBloco(active.id, visiveis);
      if (id === null) return undefined;
      const p = posicaoVisivel(atual, id);
      return mensagemDoArrasto('cancelou', nome(id), p.posicao, p.total);
    },
  };

  function aoSoltar(e: DragEndEvent) {
    setArrastando(false);
    const ativo = comoIdDeBloco(e.active.id, visiveis);
    const alvo = e.over ? comoIdDeBloco(e.over.id, visiveis) : null;
    if (ativo !== null && alvo !== null) setRascunho(arrastarPara(atual, ativo, alvo));
  }

  return (
    <div data-modo-personalizar className="flex flex-col gap-4">
      <BarraDoPersonalizar
        refDoTitulo={titulo}
        aoRestaurar={() => setRascunho(restaurarPadrao(aoAlcance))}
        aoCancelar={cancelar}
        aoConcluir={concluir}
      />
      <DndContext
        sensors={sensores}
        collisionDetection={closestCenter}
        accessibility={{ announcements: anuncios, screenReaderInstructions: { draggable: INSTRUCOES_DO_ARRASTO } }}
        onDragStart={() => setArrastando(true)}
        onDragCancel={() => setArrastando(false)}
        onDragEnd={aoSoltar}
      >
        <SortableContext items={visiveis} strategy={verticalListSortingStrategy}>
          <ListaDeBlocos
            visiveis={visiveis}
            recolhidos={recolhidos}
            aoAlternar={aoAlternar}
            mostrarLancar={mostrarLancar}
            envolver={(id, i, conteudo) => (
              <ItemOrdenavel
                id={id}
                titulo={nome(id)}
                primeiro={i === 0}
                ultimo={i === visiveis.length - 1}
                aoSubir={() => setRascunho(moverVisivel(atual, id, -1))}
                aoDescer={() => setRascunho(moverVisivel(atual, id, 1))}
                aoEsconder={() => {
                  const proximo = focoDepoisDeEsconder(visiveis, id);
                  setRascunho(esconder(atual, id));
                  setFocoPendente(proximo ?? 'gaveta');
                }}
                refDaAlca={(el) => {
                  if (el) alcas.current.set(id, el);
                  else alcas.current.delete(id);
                }}
              >
                {conteudo}
              </ItemOrdenavel>
            )}
          />
        </SortableContext>
      </DndContext>
      <GavetaDeEscondidos
        escondidos={atual.escondidos.map((id) => ({ id, titulo: nome(id) }))}
        aoTrazerDeVolta={(id) => {
          setRascunho(trazerDeVolta(atual, id));
          setFocoPendente(id);
        }}
      />
    </div>
  );
}
