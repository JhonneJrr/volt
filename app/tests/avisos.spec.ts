/**
 * O store de avisos (toast) do Volt Empresa — spec
 * `docs/superpowers/specs/2026-09-01-avisos-feedback-de-gravacao-design.md` §3.1.
 * Puro Node: o relógio é injetado, nenhum timer real dispara aqui.
 */
import { expect, test } from 'playwright/test';
import {
  avisar,
  dispensar,
  DURACAO_MS,
  JANELA_DEDUPE_MS,
  lerAvisos,
  LIMITE_DE_AVISOS,
  limpar,
  pausarExpiracao,
  usarRelogio,
  type Relogio,
} from '../src/lib/avisos';

/** Relógio determinístico: `avancar(ms)` dispara, em ordem, o que vencer até lá. */
function relogioFalso(): Relogio & { avancar(ms: number): void; pendentes(): number } {
  let t = 0;
  let n = 0;
  const fila: { em: number; id: number; fn: () => void }[] = [];
  return {
    agora: () => t,
    agendar(fn, ms) {
      const id = ++n;
      fila.push({ em: t + ms, id, fn });
      return () => {
        const i = fila.findIndex((x) => x.id === id);
        if (i >= 0) fila.splice(i, 1);
      };
    },
    avancar(ms) {
      const alvo = t + ms;
      for (;;) {
        fila.sort((a, b) => a.em - b.em || a.id - b.id);
        const proximo = fila[0];
        if (!proximo || proximo.em > alvo) break;
        t = proximo.em;
        fila.shift();
        proximo.fn();
      }
      t = alvo;
    },
    pendentes: () => fila.length,
  };
}

let relogio: ReturnType<typeof relogioFalso>;

test.beforeEach(() => {
  relogio = relogioFalso();
  usarRelogio(relogio);
  limpar();
});

test.afterEach(() => {
  limpar();
  usarRelogio(null);
});

test('avisar devolve um id e o aviso aparece no snapshot com tipo, texto e criadoEm', () => {
  relogio.avancar(1_000);
  const id = avisar.sucesso('Conta criada');
  const lista = lerAvisos();
  expect(lista).toHaveLength(1);
  expect(lista[0]).toMatchObject({ id, tipo: 'sucesso', texto: 'Conta criada', criadoEm: 1_000 });
});

test('o snapshot é estável entre leituras sem mudança (contrato do useSyncExternalStore)', () => {
  avisar.sucesso('Conta criada');
  const a = lerAvisos();
  const b = lerAvisos();
  expect(a).toBe(b);
  avisar.erro('falhou');
  expect(lerAvisos()).not.toBe(a);
});

test(`limite de ${LIMITE_DE_AVISOS}: o quarto entra e o mais antigo sai, sem esperar expirar`, () => {
  avisar.sucesso('um');
  relogio.avancar(JANELA_DEDUPE_MS + 1);
  avisar.sucesso('dois');
  relogio.avancar(JANELA_DEDUPE_MS + 1);
  avisar.sucesso('tres');
  relogio.avancar(JANELA_DEDUPE_MS + 1);
  avisar.sucesso('quatro');
  const textos = lerAvisos().map((a) => a.texto);
  expect(textos).toEqual(['dois', 'tres', 'quatro']);
});

test('sucesso expira em 4000 ms e erro em 8000 ms — aos 3999 ainda está, aos 4000 não', () => {
  avisar.sucesso('Conta criada');
  avisar.erro('falhou');
  relogio.avancar(DURACAO_MS.sucesso - 1);
  expect(lerAvisos().map((a) => a.texto)).toEqual(['Conta criada', 'falhou']);
  relogio.avancar(1);
  expect(lerAvisos().map((a) => a.texto)).toEqual(['falhou']);
  relogio.avancar(DURACAO_MS.erro - DURACAO_MS.sucesso - 1);
  expect(lerAvisos().map((a) => a.texto)).toEqual(['falhou']);
  relogio.avancar(1);
  expect(lerAvisos()).toEqual([]);
});

test('pausa preserva o tempo RESTANTE: pausado aos 3000, despausado, expira aos +1000 (não aos +4000)', () => {
  avisar.sucesso('Conta criada');
  relogio.avancar(3_000);
  pausarExpiracao(true);
  relogio.avancar(10_000); // pausado: nada expira
  expect(lerAvisos()).toHaveLength(1);
  pausarExpiracao(false);
  relogio.avancar(999);
  expect(lerAvisos()).toHaveLength(1); // ainda faltava 1 ms
  relogio.avancar(1);
  expect(lerAvisos()).toHaveLength(0);
});

test(`dedupe: mesmo texto e tipo em menos de ${JANELA_DEDUPE_MS} ms colapsam num só; depois disso, dois`, () => {
  const a = avisar.sucesso('Lançamento salvo');
  relogio.avancar(JANELA_DEDUPE_MS - 1);
  const b = avisar.sucesso('Lançamento salvo');
  expect(b).toBe(a);
  expect(lerAvisos()).toHaveLength(1);
  relogio.avancar(1);
  const c = avisar.sucesso('Lançamento salvo');
  expect(c).not.toBe(a);
  expect(lerAvisos()).toHaveLength(2);
  // Tipo diferente com o mesmo texto NÃO colapsa.
  avisar.erro('Lançamento salvo');
  expect(lerAvisos()).toHaveLength(3);
});

test('dispensar(id) remove só aquele; limpar() remove todos e cancela os timers', () => {
  const a = avisar.sucesso('um');
  relogio.avancar(JANELA_DEDUPE_MS + 1);
  avisar.sucesso('dois');
  dispensar(a);
  expect(lerAvisos().map((x) => x.texto)).toEqual(['dois']);
  limpar();
  expect(lerAvisos()).toEqual([]);
  expect(relogio.pendentes()).toBe(0); // nenhum timer sobrou
  // Um timer cancelado nunca dispara: avançar não recria nada.
  relogio.avancar(60_000);
  expect(lerAvisos()).toEqual([]);
});

test('achado 3 (revisão final): a fila esvaziar por dispensar() destrava a pausa -- aviso seguinte expira sozinho', () => {
  // Reproduz o cenário real: hover/foco pausa (`pausarExpiracao(true)`), e o
  // elemento com foco é removido do DOM sem disparar blur (ex.: Enter/Espaço
  // no botão × que se apaga a si mesmo) -- então `pausarExpiracao(false)`
  // NUNCA roda. `dispensar` de tudo esvazia a fila; sem o conserto, `pausado`
  // ficava travado em `true` e o próximo `avisar()` nascia com `cancelar:
  // null` (nenhum timer armado), nunca expirando sozinho.
  const a = avisar.sucesso('um');
  pausarExpiracao(true);
  dispensar(a);
  expect(lerAvisos()).toEqual([]); // fila vazia, a pausa deveria ter zerado sozinha

  // Âncora positiva: um aviso emitido DEPOIS da fila esvaziar recebe um
  // timer de verdade e expira no tempo esperado -- não fica preso pra
  // sempre.
  avisar.sucesso('depois');
  expect(lerAvisos()).toHaveLength(1);
  relogio.avancar(DURACAO_MS.sucesso - 1);
  expect(lerAvisos()).toHaveLength(1); // ainda não expirou
  relogio.avancar(1);
  expect(lerAvisos()).toEqual([]); // expirou sozinho -- a pausa não travou
});

test('achado 3 (revisão final): limpar() também zera a pausa', () => {
  avisar.sucesso('um');
  pausarExpiracao(true);
  limpar();
  expect(lerAvisos()).toEqual([]);

  avisar.sucesso('depois');
  relogio.avancar(DURACAO_MS.sucesso);
  expect(lerAvisos()).toEqual([]); // expirou sozinho
});
