/**
 * O registro de blocos do Painel (spec 5.2, 5.5, 9.4, 9.5; D2, D5). Fonte
 * unica: o verbo sai de MODULOS, e podeVerModulo decide.
 */
import { expect, test } from 'playwright/test';
import { PERMISSOES } from '../src/lib/permissoes';
import type { VinculoParaModulo } from '../src/lib/permissoes';
import {
  IDS_DOS_BLOCOS,
  REGISTRO_DE_BLOCOS,
  blocosAoAlcance,
  definicaoDe,
  layoutDoPainel,
  linkDoBloco,
  moverBloco,
  ordemEfetiva,
} from '../src/features/empresa/components/painel/registroDeBlocos';

const DONO: VinculoParaModulo = { papel: 'dono', permissoes: null };
const SO_CONSULTOR: VinculoParaModulo = { papel: 'membro', permissoes: ['lancar', 'usar_consultor'] };
const SEM_MODULO: VinculoParaModulo = { papel: 'membro', permissoes: ['lancar'] };

test('D2: os onze blocos na ordem do fluxo, com o 2.3 no Resultado', () => {
  expect(REGISTRO_DE_BLOCOS.map((b) => b.id)).toEqual([...IDS_DOS_BLOCOS]);
  expect(IDS_DOS_BLOCOS).toEqual([
    'resultado_caixa', 'caixa', 'resultado', 'comercial', 'vendas', 'contratos',
    'faturamento', 'suporte', 'orcamento', 'consultor', 'lancamentos',
  ]);
  expect(definicaoDe('resultado').microprocessos).toEqual(['2.3']);
  expect(definicaoDe('resultado_caixa').modulo).toBeNull();
  expect(definicaoDe('lancamentos').modulo).toBe('dre_analises');
});

test('D5: dono ve os 11; so Consultor ve resultado_caixa + consultor; vinculo em voo so o bloco 1', () => {
  expect(blocosAoAlcance(DONO, false)).toEqual([...IDS_DOS_BLOCOS]);
  expect(blocosAoAlcance(SO_CONSULTOR, false)).toEqual(['resultado_caixa', 'consultor']);
  // Fica vermelha se o bloco com modulo piscar enquanto o vinculo voa.
  expect(blocosAoAlcance(DONO, true)).toEqual(['resultado_caixa']);
  // Todos os verbos: os mesmos 11 do dono.
  expect(blocosAoAlcance({ papel: 'membro', permissoes: [...PERMISSOES] }, false)).toHaveLength(11);
});

test('5.5: id desconhecido cai, verbo tirado cai, bloco novo entra na posicao padrao', () => {
  const aoAlcance = blocosAoAlcance(DONO, false);
  const r = ordemEfetiva(aoAlcance, {
    ordem: ['suporte', 'bloco_que_morreu', 'caixa', 'resultado_caixa'],
    escondidos: [],
  });
  // `suporte`, `caixa`, `resultado_caixa` na ordem da pessoa; cada um dos
  // outros oito entra no indice = quantos blocos ja na lista vem antes dele
  // na ordem padrao ("a posicao padrao, contada entre os que ja estao").
  expect(r.ordem).toEqual([
    'suporte', 'caixa', 'resultado', 'comercial', 'vendas', 'contratos', 'faturamento',
    'resultado_caixa', 'orcamento', 'consultor', 'lancamentos',
  ]);
  expect(r.ordem).not.toContain('bloco_que_morreu');
  // Verbo tirado: o bloco some da ordem (ancora: com o verbo ele estava acima).
  const semSuporte = ordemEfetiva(aoAlcance.filter((id) => id !== 'suporte'), { ordem: r.ordem, escondidos: [] });
  expect(semSuporte.ordem).not.toContain('suporte');
  expect(semSuporte.ordem).toHaveLength(10);
});

test('5.5: escondido vai para a gaveta; sem verbo NAO vai para a gaveta', () => {
  const r = ordemEfetiva(blocosAoAlcance(SO_CONSULTOR, false), { ordem: [], escondidos: ['consultor', 'suporte'] });
  expect(r.escondidos).toEqual(['consultor']);
  expect(r.visiveis).toEqual(['resultado_caixa']);
});

test('5.5: sem linha no banco -- ordem padrao, nada escondido', () => {
  const r = ordemEfetiva(blocosAoAlcance(DONO, false), null);
  expect(r.ordem).toEqual([...IDS_DOS_BLOCOS]);
  expect(r.escondidos).toEqual([]);
});

test('8.6: mover para cima e para baixo; nas pontas nao sai do lugar', () => {
  const ordem = ['a_bloco', 'b_bloco', 'c_bloco'] as unknown as Parameters<typeof moverBloco>[0];
  expect(moverBloco(ordem, ordem[1]!, -1)).toEqual(['b_bloco', 'a_bloco', 'c_bloco']);
  expect(moverBloco(ordem, ordem[1]!, 1)).toEqual(['a_bloco', 'c_bloco', 'b_bloco']);
  expect(moverBloco(ordem, ordem[0]!, -1)).toEqual(ordem);
  expect(moverBloco(ordem, ordem[2]!, 1)).toEqual(ordem);
});

test('9.4/9.5: faixa, Lancar, Personalizar e "todos escondidos"', () => {
  const dono = layoutDoPainel({ vinculoPendente: false, aoAlcance: [...IDS_DOS_BLOCOS], modulosDaFaixa: ['contas'], visiveis: ['caixa'] });
  expect(dono).toEqual({ mostrarFaixa: true, mostrarLancar: false, mostrarPersonalizar: true, todosEscondidos: false });
  // So Consultor: bloco 1 + Consultor, sem faixa e SEM Lancar (o codigo aprovado, PainelPage.tsx:140-141).
  const consultor = layoutDoPainel({ vinculoPendente: false, aoAlcance: ['resultado_caixa', 'consultor'], modulosDaFaixa: [], visiveis: ['resultado_caixa', 'consultor'] });
  expect(consultor).toEqual({ mostrarFaixa: false, mostrarLancar: false, mostrarPersonalizar: true, todosEscondidos: false });
  // Nenhum modulo: so o bloco 1 e o atalho Lancar, sem Personalizar.
  const enxuto = layoutDoPainel({ vinculoPendente: false, aoAlcance: blocosAoAlcance(SEM_MODULO, false), modulosDaFaixa: [], visiveis: ['resultado_caixa'] });
  expect(enxuto).toEqual({ mostrarFaixa: false, mostrarLancar: true, mostrarPersonalizar: false, todosEscondidos: false });
  const tudoEscondido = layoutDoPainel({ vinculoPendente: false, aoAlcance: [...IDS_DOS_BLOCOS], modulosDaFaixa: ['contas'], visiveis: [] });
  expect(tudoEscondido.todosEscondidos).toBe(true);
  // Vinculo em voo: nada de faixa nem de Lancar piscando.
  const emVoo = layoutDoPainel({ vinculoPendente: true, aoAlcance: ['resultado_caixa'], modulosDaFaixa: [], visiveis: ['resultado_caixa'] });
  expect(emVoo).toEqual({ mostrarFaixa: false, mostrarLancar: false, mostrarPersonalizar: false, todosEscondidos: false });
});

test('5.3: o bloco 1 e link so para quem ve Analises; bloco sem destino visivel vira texto', () => {
  expect(linkDoBloco(definicaoDe('resultado_caixa'), DONO, false)).toBe('/empresa/analises');
  expect(linkDoBloco(definicaoDe('resultado_caixa'), SO_CONSULTOR, false)).toBeNull();
  expect(linkDoBloco(definicaoDe('comercial'), DONO, false)).toBe('/empresa/comercial?aba=oportunidades');
  expect(linkDoBloco(definicaoDe('lancamentos'), SEM_MODULO, false)).toBe('/empresa/lancamentos');
  expect(linkDoBloco(definicaoDe('resultado_caixa'), DONO, true)).toBeNull();
});
