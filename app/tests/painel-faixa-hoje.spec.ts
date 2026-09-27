/**
 * A faixa Hoje (spec 5.4, 6.10, 8.6, 9.1-9.3, 9.7; D14, D15, D16, D21).
 * Puras e a primeira pintura da vista em Node (D-P6).
 */
import { createElement } from 'react';
import { expect, test } from 'playwright/test';
import {
  atualizarFaixaViva,
  itensExibidos,
  limitesDoMesCorrente,
} from '../src/features/empresa/components/painel/modeloDaFaixa';
import { montarFaixa, placarDoDia } from '../src/features/empresa/components/painel/reguaDoHoje';
import { VistaDaFaixa } from '../src/features/empresa/components/painel/vistas/VistaDaFaixa';
import { formatarCentavos } from '../src/features/empresa/components/painel/formatacaoDoPainel';
import type { ItemDoHoje } from '../src/lib/painel/tipos';
import {
  HOJE_EXEMPLO,
  resumoDeContasExemplo,
  resumoDeFaturamentoExemplo,
  resumoDeSuporteExemplo,
} from './helpers/painelRespostas';
import { renderizar } from './helpers/renderizar';

const fontes = () => [
  { modulo: 'contas' as const, estado: 'pronto' as const, dados: resumoDeContasExemplo(), pendencias: resumoDeContasExemplo().pendencias },
  { modulo: 'faturamento' as const, estado: 'pronto' as const, dados: resumoDeFaturamentoExemplo(), pendencias: resumoDeFaturamentoExemplo().pendencias },
  { modulo: 'suporte' as const, estado: 'pronto' as const, dados: resumoDeSuporteExemplo(), pendencias: resumoDeSuporteExemplo().pendencias },
];

function propsDaVista(extra: Partial<Parameters<typeof VistaDaFaixa>[0]> = {}) {
  const f = fontes();
  const faixa = montarFaixa(f);
  const exibidos = itensExibidos(faixa.itens, f, HOJE_EXEMPLO);
  return {
    carregando: faixa.carregando, vazia: faixa.vazia, falhas: [],
    trilhas: faixa.trilhas.map((t) => ({ trilha: t.trilha, filas: t.filas, itens: exibidos.filter((e) => e.trilha === t.trilha) })),
    resolvidos: [], novas: new Set<ItemDoHoje['id']>(), atravessados: new Map<ItemDoHoje['id'], number>(),
    placar: placarDoDia(null, HOJE_EXEMPLO), mensagem: '',
    ...extra,
  };
}

test('6.10: limites do mes corrente -- fim de setembro e fevereiro bissexto', () => {
  expect(limitesDoMesCorrente('2026-09-27')).toEqual({ inicio: '2026-09-01', fim: '2026-09-30' });
  expect(limitesDoMesCorrente('2028-02-10')).toEqual({ inicio: '2028-02-01', fim: '2028-02-29' });
});

test('5.4/8.6: o item -- nome acessivel completo, o recorte da cobranca e o destino filtrado', () => {
  const f = fontes();
  const e = itensExibidos(montarFaixa(f).itens, f, HOJE_EXEMPLO);
  const pagar = e.find((x) => x.id === 'contas.pagar_vencidos')!;
  expect(pagar.nome).toBe(`Contas: 3 títulos a pagar vencidos, ${formatarCentavos(1_487_040)}. Abrir fila`);
  expect(pagar.destino).toBe('/empresa/contas?aba=pagar&faixa=vencidos#bloco-titulos');
  const cobrancas = e.find((x) => x.id === 'faturamento.cobrancas_a_faturar')!;
  expect(cobrancas.rotulo).toBe('6 cobranças a faturar até 30/09 (inclui 1 de meses anteriores)');
  expect(cobrancas.destino).toBe('/empresa/faturamento?de=2026-08-10&ate=2026-09-30');
  // ANCORA: so quantidade > 0 -- a cartao_vencida (0) nao aparece.
  expect(e.some((x) => x.id === 'contas.cartao_vencida')).toBe(false);
});

test('8.6: aria-live -- primeira carga e troca de mes em silencio; uma frase quando muda; nada quando nao muda', () => {
  const a: ItemDoHoje[] = [{ id: 'suporte.sla_estourado', quantidade: 2, valor_cent: null, referencia: null }];
  const b: ItemDoHoje[] = [{ id: 'suporte.sla_estourado', quantidade: 0, valor_cent: null, referencia: null }];
  const primeira = atualizarFaixaViva(null, a, '2026-09-01');
  expect(primeira.mensagem).toBe('');
  const troca = atualizarFaixaViva(primeira.memoria, b, '2026-08-01');
  expect(troca.mensagem).toBe('');
  expect(troca.mudancas).toEqual([]);
  const volta = atualizarFaixaViva({ itens: a, competencia: '2026-09-01' }, b, '2026-09-01');
  expect(volta.mensagem).toBe('Faixa Hoje: resolvido em Suporte, chamados com SLA estourado.');
  expect(atualizarFaixaViva(volta.memoria, b, '2026-09-01').mensagem).toBe('');
});

test('D14/D15: tres listas rotuladas pela trilha, o selo conta FILAS, cada item e um link com o nome completo', () => {
  const html = renderizar(createElement(VistaDaFaixa, propsDaVista()));
  expect(html).toMatch(/<section[^>]*aria-labelledby="t-faixa-hoje"/);
  expect(html.match(/<ul[^>]*aria-labelledby="t-trilha-/g)).toHaveLength(3);
  expect(html).toContain(`aria-label="Contas: 3 títulos a pagar vencidos, ${formatarCentavos(1_487_040)}. Abrir fila"`);
  // Atrasado: pagar_vencidos, receber_vencidos, sla_estourado = 3 filas (nao 10 itens).
  expect(html).toMatch(/data-trilha="atrasado"[^>]*>.*?Atrasado.*?3/s);
  expect(html).toContain('role="status" aria-live="polite" aria-atomic="true"');
  expect(html).not.toContain('Nada pedindo ação hoje.');
});

test('9.1/9.3: carregando nunca diz "nada pendente"; vazia com todas respondidas diz', () => {
  const carregando = renderizar(createElement(VistaDaFaixa, propsDaVista({ carregando: true, vazia: false, trilhas: [] })));
  expect(carregando).toContain('aria-busy="true"');
  expect(carregando).not.toContain('Nada pedindo ação hoje.');
  const vazia = renderizar(createElement(VistaDaFaixa, propsDaVista({ carregando: false, vazia: true, trilhas: [] })));
  expect(vazia).toContain('Nada pedindo ação hoje.');
});

test('9.2/9.7: fonte em erro -- os itens das outras ficam e a linha diz qual area nao foi conferida', () => {
  const html = renderizar(createElement(VistaDaFaixa, propsDaVista({ falhas: ['Suporte'] })));
  expect(html).toContain('Não consegui conferir Suporte agora.');
  // ANCORA: os itens de Contas continuam.
  expect(html).toContain('títulos a pagar vencidos');
  expect(html).not.toContain('Nada pedindo ação hoje.');
});

test('D21/8.3: placar "x de y", resolvido no lugar, selo "nova" e a trilha calma', () => {
  const placar = placarDoDia(
    { dia: HOJE_EXEMPLO, vistas: ['contas.pagar_vencidos', 'contas.pagar_7d', 'suporte.sla_em_risco'], zeradas: ['contas.pagar_7d'] },
    HOJE_EXEMPLO,
  );
  const base = propsDaVista();
  const resolvido = { ...base.trilhas[1]!.itens[0]!, quantidade: 0 };
  const html = renderizar(createElement(VistaDaFaixa, {
    ...base, placar, resolvidos: [resolvido], novas: new Set(['suporte.sla_estourado' as const]),
    trilhas: base.trilhas.map((t) => (t.trilha === 'na_fila' ? { ...t, itens: [], filas: 0 } : t)),
  }));
  expect(html).toContain('1 de 3 filas resolvidas');
  expect(html).toContain(`data-resolvido="${resolvido.id}"`);
  expect(html).toContain('✓ resolvido');
  expect(html).toContain('>nova<');
  expect(html).toContain('✓ em dia nesta faixa');
});
