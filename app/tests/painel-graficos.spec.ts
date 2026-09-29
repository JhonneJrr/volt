/**
 * Os seis graficos pequenos do Painel (spec 8.3, 8.6, 9.3). Puras de escala
 * em Node e a primeira pintura de cada grafico (renderizacao em Node, D-P6).
 */
import { createElement } from 'react';
import { expect, test } from 'playwright/test';
import {
  alturasDaProjecao,
  atrasoDoPulso,
  fracaoDoMaximo,
  fracoesDaPilha,
  posicaoNaRegua,
  rotuloDeEstouro,
} from '../src/features/empresa/components/graficos/escalas';
import { BarrasPorSetor } from '../src/features/empresa/components/graficos/BarrasPorSetor';
import { FunilDoPainel } from '../src/features/empresa/components/graficos/FunilDoPainel';
import { OrcadoPorCentro } from '../src/features/empresa/components/graficos/OrcadoPorCentro';
import { PilhaDeSla } from '../src/features/empresa/components/graficos/PilhaDeSla';
import { Projecao13Semanas } from '../src/features/empresa/components/graficos/Projecao13Semanas';
import { ReguaDe90Dias } from '../src/features/empresa/components/graficos/ReguaDe90Dias';
import { formatarCentavos } from '../src/features/empresa/components/painel/formatacaoDoPainel';
import { renderizar } from './helpers/renderizar';

const n = (cent: number) => ({ valor: cent, texto: formatarCentavos(cent) });

test('8.3: escalas -- fracao presa entre 0 e 1; maximo zero nao divide; saldo negativo desce', () => {
  expect(fracaoDoMaximo(50, 200)).toBe(0.25);
  expect(fracaoDoMaximo(300, 200)).toBe(1);
  expect(fracaoDoMaximo(5, 0)).toBe(0);
  expect(alturasDaProjecao([100, -50, 0])).toEqual([
    { fracao: 1, negativa: false }, { fracao: 0.5, negativa: true }, { fracao: 0, negativa: false },
  ]);
  expect(posicaoNaRegua(45)).toBe(0.5);
  expect(posicaoNaRegua(120)).toBe(1);
  expect(fracoesDaPilha([2, 3, 5, 0])).toEqual([0.2, 0.3, 0.5, 0]);
  expect(fracoesDaPilha([0, 0])).toEqual([0, 0]);
  expect(rotuloDeEstouro(1.07)).toBe('+7%');
  expect(rotuloDeEstouro(0.9)).toBeNull();
});

test('8.3: o pulso do SLA em risco -- dois relogios com restos DIFERENTES tem atrasos diferentes; em fase quando o resto e o mesmo', () => {
  // Restos diferentes (500 e 1.500) -- uma funcao constante (ex.: sempre -1000) fica vermelha aqui.
  expect(atrasoDoPulso(500, 2_000)).toBe(-500);
  expect(atrasoDoPulso(1_500, 2_000)).toBe(-1_500);
  // Dois relogios que diferem por EXATAMENTE um periodo (mesmo resto) pulsam em FASE.
  expect(atrasoDoPulso(500 + 2_000, 2_000)).toBe(atrasoDoPulso(500, 2_000));
});

test('8.6: projecao de 13 semanas -- um item navegavel por semana, com o nome completo', () => {
  const semanas = Array.from({ length: 13 }, (_, i) => ({ inicio: `2026-10-${String(1 + i).padStart(2, '0')}`, saldo_cent: 1000 - i * 200 }));
  const html = renderizar(createElement(Projecao13Semanas, { semanas }));
  expect(html.match(/role="option"/g)).toHaveLength(13);
  expect(html).toContain(`Semana de 01/10: saldo projetado ${formatarCentavos(1000)}`);
  // Saldo negativo: nome com o menos tipografico.
  expect(html).toContain(`saldo projetado ${formatarCentavos(-1400)}`);
  expect(html).toContain('role="listbox"');
});

test('9.3: funil vazio explica e convida -- "Abrir Comercial"', () => {
  const html = renderizar(createElement(FunilDoPainel, {
    funil: [{ estagio: 'lead', rotulo: 'Lead', quantidade: 0, valor: n(0) }], vazio: true,
  }));
  expect(html).toContain('Nenhuma oportunidade no funil.');
  expect(html).toMatch(/<a[^>]*href="\/empresa\/comercial\?aba=oportunidades"[^>]*>Abrir Comercial<\/a>/);
  // ANCORA: com dado, as tres barras e sem o vazio.
  const cheio = renderizar(createElement(FunilDoPainel, {
    funil: [
      { estagio: 'lead', rotulo: 'Lead', quantidade: 12, valor: n(100) },
      { estagio: 'qualificado', rotulo: 'Qualificado', quantidade: 5, valor: n(50) },
      { estagio: 'proposta', rotulo: 'Proposta', quantidade: 3, valor: n(30) },
    ],
    vazio: false,
  }));
  expect(cheio).not.toContain('Nenhuma oportunidade no funil.');
  expect(cheio.match(/data-fracao=/g)).toHaveLength(3);
});

test('A2: gasto por setor -- escopo setor mostra "Voce ve o setor X"; vazio explica o recorte', () => {
  const html = renderizar(createElement(BarrasPorSetor, {
    linhas: [{ chave: 's1', nome: 'Comercial', total: n(700), fracao: 1 }], setorDoRecorte: 'Comercial',
  }));
  expect(html).toContain('data-testid="gasto-por-setor-rodape"');
  expect(html).toContain('Você vê o setor Comercial');
  const vazio = renderizar(createElement(BarrasPorSetor, { linhas: [], setorDoRecorte: 'Comercial' }));
  expect(vazio).toContain('data-testid="estado-vazio-recorte"');
  expect(vazio).toContain('Nenhuma saída lançada neste mês.');
  // ANCORA: escopo amplo nao inventa recorte.
  const amplo = renderizar(createElement(BarrasPorSetor, { linhas: [{ chave: 's1', nome: 'Comercial', total: n(700), fracao: 1 }], setorDoRecorte: null }));
  expect(amplo).not.toContain('gasto-por-setor-rodape');
});

test('6.11: orcado por centro -- o estouro diz quanto passou', () => {
  const html = renderizar(createElement(OrcadoPorCentro, {
    centros: [
      { chave: 'a', nome: 'Operações', orcado: n(1_500_000), realizado: n(1_600_000), fracao: 1.0667, estourou: true },
      { chave: 'b', nome: 'Comercial', orcado: n(900_000), realizado: n(400_000), fracao: 0.4444, estourou: false },
    ],
  }));
  //  B2: o selo do percentual diz quanto passou (107%), vermelho; o dentro-do-teto nao leva `neg`.
  expect(html).toContain('107%');
  expect(html).toMatch(/selo neg">107%/);
  expect(html).not.toMatch(/selo neg">44%/);
  expect(html).toContain(`Operações: realizado ${formatarCentavos(1_600_000)} de ${formatarCentavos(1_500_000)} orçado, acima do teto`);
});

test('6.9/9.3: pilha de SLA -- quatro segmentos com dado; nenhum aberto explica', () => {
  const segmentos = [
    { id: 'estourado' as const, rotulo: 'Estourado', quantidade: 2 },
    { id: 'em_risco' as const, rotulo: 'Em risco', quantidade: 3 },
    { id: 'no_prazo' as const, rotulo: 'No prazo', quantidade: 5 },
    { id: 'pausado' as const, rotulo: 'Aguardando cliente', quantidade: 1 },
  ];
  const html = renderizar(createElement(PilhaDeSla, { segmentos, total: 11 }));
  expect(html.match(/data-segmento=/g)).toHaveLength(4);
  // SO o segmento em risco pulsa (nao os outros tres) -- contagem literal, nao so presenca.
  expect(html.match(/data-pulso=/g)).toHaveLength(1);
  expect(html).toContain('data-pulso="em_risco"');
  const totalVazio = renderizar(createElement(PilhaDeSla, { segmentos: segmentos.map((s) => ({ ...s, quantidade: 0 })), total: 0 }));
  expect(totalVazio).toContain('Nenhum chamado aberto.');
  // ANCORA: pilha NAO vazia, sem risco (em_risco com quantidade 0, os outros com dado) --
  // os outros segmentos estao la (positivo) e nenhum pulsa (negativo). Com total 0 a pilha
  // nem chega a renderizar segmento algum, e a ausencia de "data-pulso" seria trivial.
  const segmentosSemRisco = [
    { id: 'estourado' as const, rotulo: 'Estourado', quantidade: 1 },
    { id: 'em_risco' as const, rotulo: 'Em risco', quantidade: 0 },
    { id: 'no_prazo' as const, rotulo: 'No prazo', quantidade: 6 },
    { id: 'pausado' as const, rotulo: 'Aguardando cliente', quantidade: 0 },
  ];
  const semRisco = renderizar(createElement(PilhaDeSla, { segmentos: segmentosSemRisco, total: 7 }));
  expect(semRisco.match(/data-segmento=/g)).toHaveLength(2);
  expect(semRisco).toContain('data-segmento="estourado"');
  expect(semRisco).toContain('data-segmento="no_prazo"');
  expect(semRisco).not.toContain('data-pulso');
});

test('6.7: regua de 90 dias -- um marcador por contrato, com nome completo', () => {
  const html = renderizar(createElement(ReguaDe90Dias, {
    contratos: [{ id: 'k-1', rotulo: '#12 Manutenção Acme', data_fim: '05/10', dias: 8 }],
  }));
  expect(html).toContain('#12 Manutenção Acme: vence em 05/10, em 8 dias');
  expect(html).toContain('data-posicao="0.0889"');
});

test('onda final #3 (D9): regua de 90 dias com "menos movimento" aparece PRONTA -- sem opacidade 0 no marcador', () => {
  const contratos = [{ id: 'k-1', rotulo: '#12 Manutenção Acme', data_fim: '05/10', dias: 8 }];
  const semMenos = renderizar(createElement(ReguaDe90Dias, { contratos }), { menosMovimento: false });
  expect(semMenos).toMatch(/style="[^"]*opacity:0/);
  // ANCORA da regressao (mesmo achado do Codex em BlocoDoPainel): sem o gate
  // de `entradaDaCascata`, o marcador ficaria em opacidade 0 pelo atraso da
  // cascata mesmo com "reduzir movimento" ligado.
  const comMenos = renderizar(createElement(ReguaDe90Dias, { contratos }), { menosMovimento: true });
  expect(comMenos).not.toMatch(/style="[^"]*opacity:0/);
});

// NOTA (onda final #3, D9): `BarraAnimada` também foi corrigida (a mesma
// `entradaDaCascata` que os testes de `movimento-tokens.spec.ts` provam),
// mas não dá pra flagrar a diferença por SSR aqui -- o `animate` dela
// depende de `useApareceu` (IntersectionObserver), que fica sempre `false`
// em `renderToStaticMarkup` (sem browser real). `initial=false` e
// `animate={scaleX:0}` colapsam no MESMO `scaleX(0)`, com ou sem "menos" --
// então a prova real da correção é a de `entradaDaCascata`, não uma
// renderização desta view.
