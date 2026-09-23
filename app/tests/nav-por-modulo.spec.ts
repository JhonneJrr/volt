import { expect, test } from 'playwright/test';
import { VINCULO_QUE_VE_TUDO, itensParaNav } from '../src/features/empresa/itensDeNavegacao';
import type { VinculoParaModulo } from '../src/lib/permissoes';

const SO_CONSULTOR: VinculoParaModulo = {
  papel: 'membro',
  permissoes: ['lancar', 'anexar_nota', 'editar_proprio', 'usar_consultor'],
};

const SO_VENDAS: VinculoParaModulo = {
  papel: 'membro',
  permissoes: ['lancar', 'ver_vendas'],
};

test('3.5: vinculo que ve tudo -- a barra inteira, com Hierarquia', () => {
  const rotulos = itensParaNav(true, VINCULO_QUE_VE_TUDO).map((i) => i.rotulo);
  // ANCORA POSITIVA: a ordem contratada da barra continua exatamente esta.
  expect(rotulos).toEqual([
    'Painel', 'Lançamentos', 'Contas', 'Comercial', 'Vendas', 'Contratos',
    'Faturamento', 'Suporte', 'DRE', 'Análises', 'Orçamento', 'Consultor',
    'Hierarquia',
  ]);
});

test('7.1: cargo so com Consultor -- Painel, Lancamentos e Consultor, e mais nada', () => {
  const rotulos = itensParaNav(false, SO_CONSULTOR).map((i) => i.rotulo);
  // A prova de aceitacao do dono, literal (spec 2).
  expect(rotulos).toEqual(['Painel', 'Lançamentos', 'Consultor']);
});

test('7.2: cargo com `ver_vendas` -- ganha Vendas e NAO ganha Consultor (D7)', () => {
  const rotulos = itensParaNav(false, SO_VENDAS).map((i) => i.rotulo);
  // ANCORA POSITIVA: o modulo que ele tem aparece.
  expect(rotulos).toContain('Vendas');
  // E o Consultor, que aparecia para todo mundo ate esta fase, some.
  expect(rotulos).not.toContain('Consultor');
  expect(rotulos).toEqual(['Painel', 'Lançamentos', 'Vendas']);
});

test('3.5: vinculo nulo (carregando/erro) -- so o chao do produto', () => {
  const rotulos = itensParaNav(false, null).map((i) => i.rotulo);
  // Fail-closed: nenhum modulo com `ver` aparece antes do vinculo resolver.
  expect(rotulos).toEqual(['Painel', 'Lançamentos']);
});

test('3.5: `ver_dre_analises` abre DRE e Analises de uma vez -- duas abas, um verbo', () => {
  const comDre: VinculoParaModulo = { papel: 'membro', permissoes: ['ver_dre_analises'] };
  const rotulos = itensParaNav(false, comDre).map((i) => i.rotulo);
  // ANCORA POSITIVA: as duas abas do modulo aparecem juntas...
  expect(rotulos).toContain('DRE');
  expect(rotulos).toContain('Análises');
  // ...e Orcamento, que e outro modulo, nao vem de carona.
  expect(rotulos).not.toContain('Orçamento');
});

test('3.5: Hierarquia continua sendo decidida pela RPC, nao por verbo do vinculo', () => {
  // ANCORA POSITIVA: com o veredito da RPC, ela aparece mesmo para um vinculo
  // que nao tem `gerir_pessoas` na lista (o dono, por exemplo, nao tem cargo).
  expect(itensParaNav(true, SO_CONSULTOR).map((i) => i.rotulo)).toContain('Hierarquia');
  // E sem o veredito ela some, mesmo para quem ve tudo.
  expect(itensParaNav(false, VINCULO_QUE_VE_TUDO).map((i) => i.rotulo)).not.toContain('Hierarquia');
});

test('3.5: exatamente dez itens sao condicionados, e tres sao o chao do produto', () => {
  const itens = itensParaNav(true, VINCULO_QUE_VE_TUDO);
  const comModulo = itens.filter((i) => i.modulo !== undefined);
  // ANCORA POSITIVA: a maioria dos itens E condicionada -- se esta contagem
  // cair para zero, o filtro deixou de existir e o teste acima passaria vazio.
  expect(comModulo).toHaveLength(10);
  // Painel, Lancamentos e Hierarquia sao os tres SEM `modulo`.
  expect(itens.filter((i) => i.modulo === undefined).map((i) => i.rotulo))
    .toEqual(['Painel', 'Lançamentos', 'Hierarquia']);
});
