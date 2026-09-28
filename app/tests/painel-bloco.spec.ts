/**
 * A casca de bloco do Painel (spec 5.3, 5.6, 6.0a, 8.6) renderizada em Node.
 */
import { createElement } from 'react';
import { expect, test } from 'playwright/test';
import { BlocoDoPainel } from '../src/features/empresa/components/painel/BlocoDoPainel';
import { MarcaDeHoje } from '../src/features/empresa/components/terminal/MarcaDeHoje';
import { NumeroLider } from '../src/features/empresa/components/terminal/NumeroLider';
import { renderizar } from './helpers/renderizar';

const base = {
  bloco: 'caixa' as const, titulo: 'Caixa', rotulo: { codigo: '12.1–12.5', texto: 'contas' },
  recolhido: false, aoAlternar: () => undefined, resumo: { estado: 'pronto' as const, texto: 'Em contas R$ 1,00' },
  chave: 'R$ 1,00', indiceDeChegada: 0, totalNaChegada: 1,
};

test('5.3: com destino, o TITULO e link; o cartao inteiro nao e link', () => {
  const html = renderizar(createElement(BlocoDoPainel, { ...base, destino: '/empresa/contas' }, createElement('p', null, 'corpo')));
  expect(html).toMatch(/<h2[^>]*id="t-painel-caixa"[^>]*><a[^>]*href="\/empresa\/contas"/);
  expect(html).toContain('data-bloco-painel="caixa"');
  expect(html).not.toMatch(/<a[^>]*data-bloco-painel/);
});

test('5.3: sem o verbo do destino, o titulo e TEXTO -- nunca um clique morto', () => {
  const html = renderizar(createElement(BlocoDoPainel, { ...base, destino: null }, createElement('p', null, 'corpo')));
  expect(html).toMatch(/<h2[^>]*id="t-painel-caixa"[^>]*>Caixa<\/h2>/);
  expect(html).not.toContain('href="/empresa/contas"');
});

test('8.6: o disclosure da fase 1 -- botao com aria-expanded e aria-controls da regiao', () => {
  const html = renderizar(createElement(BlocoDoPainel, { ...base, destino: null }, createElement('p', null, 'corpo')));
  expect(html).toMatch(/<button[^>]*data-recolher="caixa"[^>]*aria-expanded="true"[^>]*aria-controls="regiao-painel-caixa"/);
});

test('6.0a: a marca HOJE -- com o mes ativo diferente, destaque e o texto de leitor completo', () => {
  const html = renderizar(createElement(MarcaDeHoje, { hoje: '2026-09-27', mesAtivo: { ano: 2026, mes: 8 } }));
  expect(html).toContain('HOJE · 27/09');
  expect(html).toContain('de hoje, 27/09 — não segue o mês de agosto');
  expect(html).toContain('data-marca-hoje="destacada"');
  const corrente = renderizar(createElement(MarcaDeHoje, { hoje: '2026-09-27', mesAtivo: { ano: 2026, mes: 9 } }));
  expect(corrente).toContain('data-marca-hoje="normal"');
});

test('5.3/9.6: o numero-lider e link so com destino, e mostra o texto final ao leitor', () => {
  const html = renderizar(createElement(NumeroLider, {
    valor: 100, formatar: () => 'R$ 1,00', dinheiro: true, rotulo: 'Em contas', destino: '/empresa/contas',
    metrica: 'em_contas', idDaChave: 'chave-caixa', mostrarChave: true, segueOMes: false, testId: 'painel-caixa-lider',
  }));
  expect(html).toMatch(/<a[^>]*href="\/empresa\/contas"/);
  expect(html).toContain('<span class="sr-only" data-testid="painel-caixa-lider">R$ 1,00</span>');
  const semDestino = renderizar(createElement(NumeroLider, {
    valor: 100, formatar: () => 'R$ 1,00', rotulo: 'Em contas', destino: null,
    metrica: 'em_contas', idDaChave: 'chave-caixa', mostrarChave: true, segueOMes: false,
  }));
  expect(semDestino).not.toContain('<a');
});

test('onda final #3 (D9): com "menos movimento", o bloco aparece PRONTO -- sem opacidade 0 presa no atraso da cascata', () => {
  const emCascata = { ...base, indiceDeChegada: 2, totalNaChegada: 8 };
  const semMenos = renderizar(createElement(BlocoDoPainel, { ...emCascata, destino: null }, createElement('p', null, 'corpo')), { menosMovimento: false });
  expect(semMenos).toMatch(/style="opacity:0/);
  // ANCORA da regressao (achado do Codex): `MotionConfig reducedMotion="always"`
  // corta so o `y` -- sem `entradaDaCascata`, a opacidade 0 e o atraso da
  // cascata continuariam aqui mesmo com "reduzir movimento" ligado.
  const comMenos = renderizar(createElement(BlocoDoPainel, { ...emCascata, destino: null }, createElement('p', null, 'corpo')), { menosMovimento: true });
  expect(comMenos).not.toMatch(/style="opacity:0/);
});
