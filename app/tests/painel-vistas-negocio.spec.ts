/**
 * As vistas de Orcamento, Comercial, Vendas e Contratos (spec 6.5-6.7, 6.11,
 * 6.0a, 9.3), renderizadas em Node (D-P6).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { expect, test } from 'playwright/test';
import { VistaComercial } from '../src/features/empresa/components/painel/vistas/VistaComercial';
import { VistaContratos } from '../src/features/empresa/components/painel/vistas/VistaContratos';
import { VistaOrcamento } from '../src/features/empresa/components/painel/vistas/VistaOrcamento';
import { VistaVendas } from '../src/features/empresa/components/painel/vistas/VistaVendas';
import { MarcaDeHoje } from '../src/features/empresa/components/terminal/MarcaDeHoje';
import {
  modeloComercial,
  modeloContratos,
  modeloOrcamento,
  modeloVendas,
} from '../src/features/empresa/components/painel/modelosDosBlocos';
import { formatarCentavos } from '../src/features/empresa/components/painel/formatacaoDoPainel';
import {
  orcadoExemplo,
  resumoComercialExemplo,
  resumoDeContratosExemplo,
  resumoDeVendasExemplo,
} from './helpers/painelRespostas';
import { renderizar } from './helpers/renderizar';

const PRONTO = { estado: 'pronto' as const };
const base = { destino: null, recolhido: false, aoTentarDeNovo: () => undefined };

test('6.11: orcamento -- "1 de 4" acima do orcado (a chave), os centros com nome, o aviso dos 4 maiores', () => {
  const html = renderizar(createElement(VistaOrcamento, {
    ...base, estado: PRONTO, modelo: modeloOrcamento(orcadoExemplo(), 'setembro'),
    nomeDoSetor: (id: string | null) => (id === null ? 'Sem setor' : id.replace('setor-', '')),
  }));
  expect(html).toContain('<span class="sr-only" data-testid="painel-orcamento-lider">1 de 4</span>');
  expect(html).toContain('acima do orçado');
  expect(html).toContain('maior desvio: operacoes, 107%');
  expect(html).toContain('operacoes: realizado');
  expect(html).toContain('4 maiores de 5 centros');
  expect(html).toContain('data-segue-o-mes');
});

test('9.3: orcamento sem centro -- "Nenhum orcamento para setembro. Planejar", sem numero-lider', () => {
  const html = renderizar(createElement(VistaOrcamento, {
    ...base, estado: PRONTO, modelo: modeloOrcamento({ ...orcadoExemplo(), centros: [] }, 'setembro'), nomeDoSetor: () => '',
  }));
  expect(html).toContain('Nenhum orçamento para setembro.');
  expect(html).toMatch(/<a[^>]*href="\/empresa\/orcamento"[^>]*>Planejar<\/a>/);
  expect(html).not.toContain('painel-orcamento-lider');
});

test('6.5/6.0a: comercial -- em aberto e funil DE HOJE (marca, sem variacao), ganhos e taxa do mes SEM linha de variacao (B2)', () => {
  const html = renderizar(createElement(VistaComercial, {
    ...base, estado: PRONTO, modelo: modeloComercial(resumoComercialExemplo()),
    marcaDeHoje: createElement(MarcaDeHoje, { hoje: '2026-09-27', mesAtivo: { ano: 2026, mes: 9 } }),
  }));
  expect(html).toContain(`<span class="sr-only" data-testid="painel-comercial-em-aberto">${formatarCentavos(48_000_000)}</span>`);
  expect(html).toContain('HOJE · 27/09');
  // Taxa de ganho: 3 ganhos e 1 perdida.
  expect(html).toContain('75,0%');
  //  B2 (canvas Claro-3): as linhas (b) e (c) do Comercial nao levam variacao -- o "3 de 4" da taxa e o "3 negocios" ficam no lugar dela.
  expect(html).not.toContain('data-variacao');
  expect(html).toContain('3 de 4');
  expect(html).toContain('3 negócios');
  // 🔴 O `data-segue-o-mes` mora no WRAPPER do numero: ancora ONDE ele aparece,
  // nao so que aparece em algum lugar da pagina -- trocar `segueOMes` entre o
  // lider "em aberto" (de hoje) e os ganhos/taxa (do mes) ficaria verde sem
  // isto (achado da revisao round 1, Codex).
  // O lider "em aberto" e DE HOJE: o wrapper do NumeroLider (`class="flex flex-col gap-1"`)
  // nao leva o atributo -- so ele existe nesta vista, entao a ausencia aqui e ANCORADA no elemento certo.
  expect(html).toContain('<div data-tom="acc" class="kpi kpi-lider">');
  expect(html).not.toContain('<div data-segue-o-mes="true" data-tom="acc" class="kpi kpi-lider">');
  // Os ganhos do mes LEVAM o atributo, bem junto do proprio numero (nao em outro lugar da tela).
  expect(html).toContain(
    '<span data-segue-o-mes="true"><span class="relative inline-flex tabular-nums"><span class="sr-only" data-testid="painel-comercial-ganhos">',
  );
  // A taxa de ganho (tambem do mes) leva o mesmo atributo.
  expect(html).toContain('<span data-segue-o-mes="true">75,0%</span>');
});

test('6.6: vendas -- aprovado, ticket e comissoes com variacao; sem pedido o ticket e "—"', () => {
  const html = renderizar(createElement(VistaVendas, { ...base, estado: PRONTO, modelo: modeloVendas(resumoDeVendasExemplo()) }));
  expect(html).toContain(`<span class="sr-only" data-testid="painel-vendas-aprovado">${formatarCentavos(21_000_000)}</span>`);
  expect(html).toContain(formatarCentavos(3_000_000));
  //  B2 (`DEF.vendas.vars`): a variacao mora no valor aprovado e no ticket medio -- so essas duas.
  expect(html.match(/data-variacao/g)?.length).toBe(2);
  // ANCORA: a aliquota efetiva da comissao (comissoes / aprovado) aparece antes do valor.
  expect(html).toContain('5%');
  const vazio = { ...resumoDeVendasExemplo(), mes: { aprovados_quantidade: 0, aprovados_valor_cent: 0, comissoes_cent: 0 } };
  const semPedido = renderizar(createElement(VistaVendas, { ...base, estado: PRONTO, modelo: modeloVendas(vazio) }));
  expect(semPedido).toMatch(/data-testid="painel-vendas-ticket"[^>]*>—</);
});

test('6.7/6.0a: contratos -- DE HOJE (sem data-segue-o-mes, sem variacao), recorrente, a vencer e a regua', () => {
  const html = renderizar(createElement(VistaContratos, { ...base, estado: PRONTO, modelo: modeloContratos(resumoDeContratosExemplo()) }));
  expect(html).toContain(`<span class="sr-only" data-testid="painel-contratos-recorrente">${formatarCentavos(5_400_000)}</span>`);
  expect(html).toContain('#12 Manutenção Acme: vence em 05/10, em 8 dias');
  expect(html).not.toContain('data-segue-o-mes');
  expect(html).not.toContain('data-variacao');
  const semAVencer = { ...resumoDeContratosExemplo(), a_vencer_90: { quantidade: 0, recorrente_cent: 0, contratos: [] } };
  expect(renderizar(createElement(VistaContratos, { ...base, estado: PRONTO, modelo: modeloContratos(semAVencer) })))
    .toContain('Nenhum contrato vence nos próximos 90 dias.');
});

// ── TRIPWIRE (Task 17 revisao round 2, achado 2) ────────────────────────────
//
// `CorpoOrcamento.tsx` importa `lib/hooks` (que carrega `lib/supabase`, que
// nao roda em Node, D-P6): a LIGACAO entre as duas consultas e o gate do
// `modelo` nao tem vista que a exercite aqui. Sem este tripwire, trocar
// `combinarEstados(estadoDaFonte(consulta), estadoDaFonte(setores))` por
// `estadoDaFonte(consulta)` sozinho -- ou tirar o `estado.estado === 'pronto'`
// do gate do `modelo` -- passaria calado (nenhuma pura, nenhum teste, pega).
// Molde: `tests/guarda-de-periodo-fechado.spec.ts` (le o arquivo como texto).
test('TRIPWIRE: CorpoOrcamento combina as DUAS consultas e o modelo so nasce com o estado pronto', () => {
  const caminho = fileURLToPath(
    new URL('../src/features/empresa/components/painel/CorpoOrcamento.tsx', import.meta.url),
  );
  const codigo = readFileSync(caminho, 'utf8');
  // ANCORA POSITIVA: o arquivo existe e tem corpo de verdade -- sem isto, um
  // caminho errado devolveria string vazia e os `toMatch` abaixo passariam
  // por vacuidade (nunca acenderiam luz nenhuma).
  expect(codigo).toContain('export function CorpoOrcamento');
  expect(codigo.length).toBeGreaterThan(500);
  // O estado do bloco combina a consulta do orcamento COM a de setores --
  // nao so a do orcamento.
  expect(codigo).toMatch(/combinarEstados\(\s*estadoDaFonte\(consulta\)\s*,\s*estadoDaFonte\(setores\)\s*\)/);
  // O `modelo` (o que libera "Setor removido" como rotulo confiavel) exige o
  // estado combinado PRONTO -- nao so `consulta.data`.
  expect(codigo).toMatch(/estado\.estado === 'pronto'/);
});
