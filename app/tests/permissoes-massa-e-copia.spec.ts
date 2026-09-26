/**
 * A caixa-mae "Ver todos os modulos" e "Copiar permissoes de outro cargo"
 * (spec 2026-09-24-tela-de-cargo-folha, §5.3 e §6.2) -- a regra inteira mora
 * em funcoes puras; a tela so desenha.
 */
import { expect, test } from 'playwright/test';
import {
  MODULOS,
  PERMISSOES,
  copiarPermissoesDe,
  desligarTodosOsVer,
  ehVerboDeLeitura,
  estadoDaCaixaMae,
  fecharCoerencia,
  ligarTodosOsVer,
  modulosDaCaixaMae,
} from '../src/lib/permissoes';
import type { Permissao } from '../src/lib/permissoes';

function mesmoConjunto(a: Iterable<Permissao>, b: Iterable<Permissao>) {
  expect([...a].sort()).toEqual([...b].sort());
}

// ── A caixa-mae ──────────────────────────────────────────────────────────

test('sem restricao, a caixa-mae alcanca so os 8 modulos de leitura pura (D-P2)', () => {
  expect(modulosDaCaixaMae(null).map((m) => m.id)).toEqual([
    'contas',
    'orcamento',
    'dre_analises',
    'comercial',
    'vendas',
    'contratos',
    'faturamento',
    'suporte',
  ]);
});

test('a caixa-mae de um delegado alcanca so os `ver_*` que ele tem', () => {
  const alcance: Permissao[] = ['lancar', 'ver_contas', 'ver_faturamento', 'faturar', 'gerir_pessoas'];
  expect(modulosDaCaixaMae(alcance).map((m) => m.id)).toEqual(['contas', 'faturamento']);
});

test('estadoDaCaixaMae: nenhum, parcial e todos -- contados sobre o alcance', () => {
  expect(estadoDaCaixaMae(new Set<Permissao>(['lancar']), null)).toEqual({ estado: 'nenhum', ligados: 0, total: 8 });
  expect(estadoDaCaixaMae(new Set<Permissao>(['ver_contas']), null)).toEqual({ estado: 'parcial', ligados: 1, total: 8 });
  const alcance: Permissao[] = ['ver_contas', 'ver_faturamento'];
  expect(estadoDaCaixaMae(new Set<Permissao>(['ver_contas', 'ver_faturamento']), alcance)).toEqual({
    estado: 'todos',
    ligados: 2,
    total: 2,
  });
});

test('estadoDaCaixaMae sem nenhum modulo ao alcance: total 0 e estado nenhum', () => {
  expect(estadoDaCaixaMae(new Set<Permissao>(['lancar']), ['lancar'])).toEqual({ estado: 'nenhum', ligados: 0, total: 0 });
});

test('ligarTodosOsVer liga SO o ver -- nenhuma acao, e nunca Fiscal, Consultor ou Equipe', () => {
  const saida = ligarTodosOsVer(['lancar'], null);
  mesmoConjunto(saida, ['lancar', ...PERMISSOES.filter(ehVerboDeLeitura)]);
  expect(saida.has('gerir_pessoas')).toBe(false);
  expect(saida.has('parametrizar_fiscal')).toBe(false);
  expect(saida.has('usar_consultor')).toBe(false);
});

test('ligarTodosOsVer de um delegado nunca liga ver fora do alcance', () => {
  mesmoConjunto(ligarTodosOsVer(['lancar'], ['lancar', 'ver_contas']), ['lancar', 'ver_contas']);
});

test('desligarTodosOsVer leva as acoes junto e preserva Lancamentos e os modulos de entrada-acao', () => {
  const antes: Permissao[] = ['lancar', 'ver_faturamento', 'faturar', 'gerir_pessoas', 'gerir_cargos', 'parametrizar_fiscal'];
  mesmoConjunto(desligarTodosOsVer(antes, null), ['lancar', 'gerir_pessoas', 'gerir_cargos', 'parametrizar_fiscal']);
});

test('desligarTodosOsVer de um delegado nao mexe no que esta fora do alcance dele', () => {
  const antes: Permissao[] = ['lancar', 'ver_contas', 'baixar_titulo', 'ver_faturamento', 'faturar'];
  mesmoConjunto(desligarTodosOsVer(antes, ['lancar', 'ver_contas', 'baixar_titulo']), [
    'lancar',
    'ver_faturamento',
    'faturar',
  ]);
});

// ── A copia ──────────────────────────────────────────────────────────────

test('copiar como dono traz tudo da origem, na ordem de PERMISSOES', () => {
  const r = copiarPermissoesDe(
    { escopo: 'tudo', permissoes: ['faturar', 'lancar', 'ver_faturamento'] },
    { permissoes: null, escopos: null },
    'proprios',
  );
  expect([...r.permissoes]).toEqual(['lancar', 'faturar', 'ver_faturamento']);
  expect(r.deFora).toEqual([]);
  expect(r.escopo).toBe('tudo');
  expect(r.escopoMantido).toBe(false);
});

test('copiar como delegado: so o que ele alcanca entra; o resto sai listado, na ordem de PERMISSOES', () => {
  const r = copiarPermissoesDe(
    { escopo: 'setor', permissoes: ['lancar', 'faturar', 'ver_faturamento', 'ver_contratos', 'gerir_contratos'] },
    { permissoes: ['lancar', 'ver_contratos', 'gerir_contratos'], escopos: ['proprios', 'setor'] },
    'proprios',
  );
  expect([...r.permissoes]).toEqual(['lancar', 'gerir_contratos', 'ver_contratos']);
  expect(r.deFora).toEqual(['faturar', 'ver_faturamento']);
  expect(r.escopo).toBe('setor');
  expect(r.escopoMantido).toBe(false);
});

test('escopo da origem fora do alcance: o atual fica, e o resultado diz isso', () => {
  const r = copiarPermissoesDe(
    { escopo: 'tudo', permissoes: ['lancar'] },
    { permissoes: null, escopos: ['proprios', 'setor'] },
    'setor',
  );
  expect(r.escopo).toBe('setor');
  expect(r.escopoMantido).toBe(true);
});

/**
 * O SENSOR da interseção. O alcance `['faturar']` é INCOERENTE de propósito
 * (em produção o gatilho da 0071 não deixa existir): se alguém tirar a
 * interseção, `ver_faturamento` entra; se alguém "consertar" a cópia chamando
 * `fecharCoerencia` depois, `ver_faturamento` também entra. Nos dois casos o
 * resultado sai do alcance, e este teste fica vermelho.
 */
test('a copia nunca devolve verbo fora do alcance -- nem para fechar coerencia', () => {
  const r = copiarPermissoesDe(
    { escopo: 'proprios', permissoes: ['faturar', 'ver_faturamento'] },
    { permissoes: ['faturar'], escopos: null },
    'proprios',
  );
  for (const p of r.permissoes) expect(['faturar']).toContain(p);
  expect(r.deFora).toEqual(['ver_faturamento']);
});

/**
 * A matemática que torna a regra acima segura em produção (spec §6.2): a
 * interseção de dois conjuntos COERENTES é coerente. Este teste NÃO é o
 * sensor (passaria também com `fecharCoerencia` chamado depois) -- ele
 * documenta a garantia, ação por ação, contra origens que CORTAM de verdade.
 *
 * B4 (onda final): a versão anterior fazia `origem = cheio(a) ∪ cheio(b)` e
 * `alcance = ['lancar', ...cheio(b)]` -- o laço em `a` não mudava o
 * resultado de forma que o teste exercitasse. Agora o alcance é o fecho de
 * UMA ação só (`fecharCoerencia([acaoDoAlcance])`), e a origem soma esse
 * MESMO fecho com o de uma SEGUNDA ação (`acaoDaOrigem`) -- sempre que as
 * duas ações diferem, a origem carrega verbos que o alcance não cobre, e a
 * interseção corta de verdade (a origem nunca é ⊆ do alcance por acidente).
 */
test('a interseção de dois cargos coerentes é coerente -- toda ação, contra uma origem que corta de verdade', () => {
  const todasAsAcoes = MODULOS.flatMap((m) => [...(m.ver ? [m.ver] : []), ...m.acoes]);
  for (const acaoDoAlcance of todasAsAcoes) {
    const alcance = [...fecharCoerencia([acaoDoAlcance])];
    for (const acaoDaOrigem of todasAsAcoes) {
      const origem = [...fecharCoerencia([acaoDaOrigem, acaoDoAlcance])];
      const r = copiarPermissoesDe(
        { escopo: 'proprios', permissoes: origem },
        { permissoes: alcance, escopos: null },
        'proprios',
      );
      mesmoConjunto(fecharCoerencia(r.permissoes), r.permissoes);
    }
  }
});
