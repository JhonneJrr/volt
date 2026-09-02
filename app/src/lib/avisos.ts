import { useSyncExternalStore } from 'react';

/**
 * Store dos avisos flutuantes ("toast") — spec
 * `docs/superpowers/specs/2026-09-01-avisos-feedback-de-gravacao-design.md` §3.1.
 *
 * Módulo PURO: nada de DOM. Quem renderiza é `components/ui/Avisos.tsx`,
 * montado só no `AppShellEmpresa` — é ISSO que limita o escopo ao lado
 * empresa (D-1 do spec). Um `avisar()` sem renderer montado é inofensivo.
 *
 * O relógio é injetável (`usarRelogio`) para o teste em Node não depender
 * de tempo real. Fora de teste, nunca chame `usarRelogio`.
 */

export type TipoAviso = 'sucesso' | 'erro';

export interface Aviso {
  id: string;
  tipo: TipoAviso;
  texto: string;
  /** `relogio.agora()` no momento da emissão — a hora exibida no cartão. */
  criadoEm: number;
}

export interface Relogio {
  agora(): number;
  /** Agenda `fn` para daqui a `ms`; devolve a função que cancela. */
  agendar(fn: () => void, ms: number): () => void;
}

export const LIMITE_DE_AVISOS = 3;
export const DURACAO_MS: Readonly<Record<TipoAviso, number>> = { sucesso: 4_000, erro: 8_000 };
export const JANELA_DEDUPE_MS = 500;

const relogioReal: Relogio = {
  agora: () => Date.now(),
  agendar: (fn, ms) => {
    const t = setTimeout(fn, ms);
    return () => clearTimeout(t);
  },
};
let relogio: Relogio = relogioReal;

/** Só para teste. `null` volta ao relógio real. */
export function usarRelogio(novo: Relogio | null): void {
  relogio = novo ?? relogioReal;
}

interface Entrada {
  aviso: Aviso;
  /** Quanto falta para expirar — congelado enquanto pausado. */
  restanteMs: number;
  /** Quando o timer atual foi armado (para descontar ao pausar). */
  armadoEm: number;
  cancelar: (() => void) | null;
}

let entradas: Entrada[] = [];
let snapshot: readonly Aviso[] = [];
let pausado = false;
let proximoId = 0;
const ouvintes = new Set<() => void>();

function publicar(): void {
  snapshot = entradas.map((e) => e.aviso);
  for (const ouvinte of ouvintes) ouvinte();
}

function armar(entrada: Entrada): void {
  entrada.armadoEm = relogio.agora();
  entrada.cancelar = relogio.agendar(() => dispensar(entrada.aviso.id), entrada.restanteMs);
}

function desarmar(entrada: Entrada): void {
  entrada.cancelar?.();
  entrada.cancelar = null;
  entrada.restanteMs = Math.max(0, entrada.restanteMs - (relogio.agora() - entrada.armadoEm));
}

function emitir(tipo: TipoAviso, texto: string): string {
  const agora = relogio.agora();
  // Dedupe: a linha rápida com Enter repetido não empilha três "Lançamento salvo".
  const repetido = entradas.find(
    (e) => e.aviso.tipo === tipo && e.aviso.texto === texto && agora - e.aviso.criadoEm < JANELA_DEDUPE_MS,
  );
  if (repetido) return repetido.aviso.id;

  proximoId += 1;
  const entrada: Entrada = {
    aviso: { id: `aviso-${proximoId}`, tipo, texto, criadoEm: agora },
    restanteMs: DURACAO_MS[tipo],
    armadoEm: agora,
    cancelar: null,
  };
  // FIFO: o mais antigo sai quando o limite estoura, sem esperar expirar.
  while (entradas.length >= LIMITE_DE_AVISOS) {
    const saiu = entradas.shift();
    saiu?.cancelar?.();
  }
  entradas.push(entrada);
  if (!pausado) armar(entrada);
  publicar();
  return entrada.aviso.id;
}

export const avisar = {
  sucesso: (texto: string): string => emitir('sucesso', texto),
  erro: (texto: string): string => emitir('erro', texto),
};

export function dispensar(id: string): void {
  const i = entradas.findIndex((e) => e.aviso.id === id);
  if (i < 0) return;
  entradas[i].cancelar?.();
  entradas.splice(i, 1);
  // Achado 3 da revisão final de branch inteiro (Task 7): se o elemento com
  // foco for removido do DOM (ex.: Enter/Espaço no botão × que se apaga a si
  // mesmo), o Chrome não dispara `blur`/`focusout` -- `onBlurCapture` nunca
  // roda e `pausado` ficaria `true` para sempre, travando o timer de
  // qualquer aviso adicionado depois. Zera aqui sempre que a fila esvazia:
  // é o momento em que não há mais nada para "estar em hover/foco".
  if (entradas.length === 0) pausado = false;
  publicar();
}

export function limpar(): void {
  for (const e of entradas) e.cancelar?.();
  entradas = [];
  pausado = false;
  publicar();
}

/** Ponteiro/foco sobre a pilha congela a expiração; ao sair, cada aviso retoma o tempo que lhe restava. */
export function pausarExpiracao(novoPausado: boolean): void {
  if (novoPausado === pausado) return;
  pausado = novoPausado;
  for (const e of entradas) {
    if (pausado) desarmar(e);
    else armar(e);
  }
}

export function lerAvisos(): readonly Aviso[] {
  return snapshot;
}

function subscrever(ouvinte: () => void): () => void {
  ouvintes.add(ouvinte);
  return () => ouvintes.delete(ouvinte);
}

export function useAvisos(): readonly Aviso[] {
  return useSyncExternalStore(subscrever, lerAvisos, lerAvisos);
}
