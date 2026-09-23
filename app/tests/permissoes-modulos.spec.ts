import { expect, test } from 'playwright/test';
import {
  ACOES_SEM_VER,
  MODULOS,
  PERMISSOES,
  ROTULO_PERMISSAO,
  desmarcarModulo,
  fecharCoerencia,
  podeVerModulo,
  temVerbo,
} from '../src/lib/permissoes';
import type { Permissao, VinculoParaModulo } from '../src/lib/permissoes';

const OITO_VERBOS_VER: Permissao[] = [
  'ver_contas', 'ver_orcamento', 'ver_dre_analises', 'ver_comercial',
  'ver_vendas', 'ver_contratos', 'ver_faturamento', 'ver_suporte',
];

test('3.5: os oito verbos de leitura entram no FIM da lista, nesta ordem', () => {
  // Ancora positiva: a lista antiga continua inteira e na frente.
  expect(PERMISSOES[0]).toBe('lancar');
  expect(PERMISSOES[18]).toBe('conciliar_banco');
  expect(PERMISSOES).toHaveLength(27);
  expect(PERMISSOES.slice(19)).toEqual(OITO_VERBOS_VER);
});

test('3.5: os oito verbos tem rotulo em pt-BR, e nenhum e o nome tecnico', () => {
  expect(ROTULO_PERMISSAO.ver_contas).toBe('Ver contas, saldos e títulos');
  expect(ROTULO_PERMISSAO.ver_orcamento).toBe('Ver orçamento');
  expect(ROTULO_PERMISSAO.ver_dre_analises).toBe('Ver DRE e análises');
  expect(ROTULO_PERMISSAO.ver_comercial).toBe('Ver clientes e oportunidades');
  expect(ROTULO_PERMISSAO.ver_vendas).toBe('Ver pedidos');
  expect(ROTULO_PERMISSAO.ver_contratos).toBe('Ver contratos');
  expect(ROTULO_PERMISSAO.ver_faturamento).toBe('Ver faturas');
  expect(ROTULO_PERMISSAO.ver_suporte).toBe('Ver chamados');
});

test('3.1: MODULOS cobre TODO verbo do enum, sem sobra e sem repeticao', () => {
  const vistos = new Set<Permissao>();
  for (const m of MODULOS) {
    if (m.ver !== null) {
      expect(vistos.has(m.ver), `verbo repetido em MODULOS: ${m.ver}`).toBe(false);
      vistos.add(m.ver);
    }
    for (const a of m.acoes) {
      expect(vistos.has(a), `verbo repetido em MODULOS: ${a}`).toBe(false);
      vistos.add(a);
    }
  }
  // Ancora positiva: o mapa tem os doze modulos da spec 4.2...
  expect(MODULOS).toHaveLength(12);
  // ...e cobre exatamente os 27 verbos, nenhum a mais, nenhum a menos.
  expect([...vistos].sort()).toEqual([...PERMISSOES].sort());
});

test('3.1: podeVerModulo -- o dono ve tudo sem nenhum verbo marcado', () => {
  const dono: VinculoParaModulo = { papel: 'dono', permissoes: null };
  // Ancora positiva: ele ve o modulo base...
  expect(podeVerModulo(dono, 'lancamentos')).toBe(true);
  // ...e tambem os que exigem verbo, sem ter verbo nenhum.
  expect(podeVerModulo(dono, 'contratos')).toBe(true);
  expect(podeVerModulo(dono, 'suporte')).toBe(true);
});

test('3.1: podeVerModulo -- cargo so com usar_consultor ve Lancamentos e Consultor, e mais nada', () => {
  const so: VinculoParaModulo = {
    papel: 'membro',
    permissoes: ['lancar', 'anexar_nota', 'editar_proprio', 'usar_consultor'],
  };
  // Ancora positiva: os dois que ele DEVE ver.
  expect(podeVerModulo(so, 'lancamentos')).toBe(true);
  expect(podeVerModulo(so, 'consultor')).toBe(true);
  // E os que ele nao ve.
  for (const id of ['contas', 'orcamento', 'dre_analises', 'comercial', 'vendas',
    'contratos', 'faturamento', 'suporte', 'fiscal', 'equipe'] as const) {
    expect(podeVerModulo(so, id), id).toBe(false);
  }
});

test('3.1: podeVerModulo -- vinculo nulo e fail-closed, menos no modulo base', () => {
  // Ancora positiva: o modulo base nao depende de vinculo nenhum.
  expect(podeVerModulo(null, 'lancamentos')).toBe(true);
  expect(podeVerModulo(null, 'contas')).toBe(false);
  expect(temVerbo(null, 'lancar')).toBe(false);
});

test('3.1: fecharCoerencia marca o `ver` de toda acao marcada', () => {
  const fechado = fecharCoerencia(['faturar', 'aprovar_desconto']);
  // Ancora positiva: as acoes continuam la.
  expect(fechado.has('faturar')).toBe(true);
  expect(fechado.has('aprovar_desconto')).toBe(true);
  // E os `ver` dos modulos delas entraram sozinhos.
  expect(fechado.has('ver_faturamento')).toBe(true);
  expect(fechado.has('ver_vendas')).toBe(true);
  // Nada alem disso.
  expect(fechado.size).toBe(4);
});

test('3.1: fecharCoerencia NAO exige `ver` de Equipe -- nem categorias nem cargos', () => {
  const fechado = fecharCoerencia(['gerir_categorias', 'gerir_cargos']);
  // Ancora positiva: os dois verbos sobreviveram ao fechamento.
  expect(fechado.has('gerir_categorias')).toBe(true);
  expect(fechado.has('gerir_cargos')).toBe(true);
  // E nenhum dos dois arrastou `gerir_pessoas` (o `ver` de Equipe).
  expect(fechado.has('gerir_pessoas')).toBe(false);
  expect(fechado.size).toBe(2);
  expect([...ACOES_SEM_VER]).toEqual(['gerir_categorias', 'gerir_cargos']);
});

test('3.1: desmarcarModulo tira o `ver` E as acoes do modulo, e so dele', () => {
  const antes: Permissao[] = ['lancar', 'ver_faturamento', 'faturar', 'creditar_fatura', 'ver_vendas'];
  const depois = desmarcarModulo(antes, 'faturamento');
  // Ancora positiva: o que e de OUTRO modulo ficou.
  expect(depois.has('lancar')).toBe(true);
  expect(depois.has('ver_vendas')).toBe(true);
  // E o modulo inteiro saiu.
  expect(depois.has('ver_faturamento')).toBe(false);
  expect(depois.has('faturar')).toBe(false);
  expect(depois.has('creditar_fatura')).toBe(false);
});

test('3.1: desmarcarModulo em Equipe tira o `ver` mas MANTEM as acoes de ACOES_SEM_VER', () => {
  const antes: Permissao[] = ['gerir_pessoas', 'gerir_cargos', 'gerir_categorias'];
  // Ancora positiva: os tres estavam marcados antes do desmarque.
  expect(new Set(antes).has('gerir_pessoas')).toBe(true);
  expect(new Set(antes).has('gerir_cargos')).toBe(true);
  expect(new Set(antes).has('gerir_categorias')).toBe(true);
  const depois = desmarcarModulo(antes, 'equipe');
  // O `ver` de Equipe saiu...
  expect(depois.has('gerir_pessoas')).toBe(false);
  // ...mas as duas acoes de ACOES_SEM_VER nunca dependeram dele, e ficaram.
  expect(depois.has('gerir_cargos')).toBe(true);
  expect(depois.has('gerir_categorias')).toBe(true);
});
