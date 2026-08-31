import { expect, test } from 'playwright/test';
import { mensagemDaLeitura } from '../src/features/empresa/analises/promptDaLeitura';
import { montarFatosDoPeriodo, numerosVisiveis, type EntradaDosFatos } from '../src/features/empresa/analises/fatosDoPeriodo';
import type { Transacao } from '../src/types';

// ⚠️ Copie VERBATIM as funções `t` e `entrada` do Step 1 desta mesma task
// (`app/tests/fatos-do-periodo.spec.ts`). São 25 linhas duplicadas de
// propósito: um helper compartilhado que só dois specs usam custa um arquivo
// e um import a mais em troca de nada, e os dois specs precisam poder
// divergir no fixture sem quebrar o vizinho.

function t(p: Partial<Transacao>): Transacao {
  return {
    id: 'x', espaco_id: 'e', conta_id: 'c', categoria_id: null, valor: 0, tipo: 'saida',
    descricao: '', data: '2026-08-10', origem: 'manual', origem_metadata: null,
    boleto_url: null, efetivada: true, setor_id: null, criado_por: null,
    criado_em: '', atualizado_em: '', ...p,
  } as Transacao;
}

function entrada(p: Partial<EntradaDosFatos> = {}): EntradaDosFatos {
  return {
    rotuloPeriodo: 'Agosto de 2026',
    rotuloAnterior: 'julho',
    itens: [
      t({ tipo: 'entrada', valor: 100000, setor_id: 'com' }),
      t({ tipo: 'saida', valor: 40000, setor_id: 'com' }),
    ],
    itensAnteriores: [t({ tipo: 'entrada', valor: 50000 }), t({ tipo: 'saida', valor: 20000 })],
    pendentes: [],
    orcamentos: [],
    serie: [],
    nomeDoSetor: (id) => (id === null ? 'Sem setor' : id === 'com' ? 'Comercial' : 'Setor removido'),
    dataInicio: '2026-08-01',
    dataFim: '2026-08-31',
    hojeISO: '2026-08-20',
    ...p,
  };
}

test('o prompt manda EXPLICITAMENTE nao calcular nada', () => {
  const p = mensagemDaLeitura(montarFatosDoPeriodo(entrada()));
  expect(p.toLowerCase()).toContain('não calcule');
});

test('o prompt carrega o periodo, para a leitura nao ficar orfa', () => {
  expect(mensagemDaLeitura(montarFatosDoPeriodo(entrada()))).toContain('Agosto de 2026');
});

test('cada numero do prompt esta visivel no painel de fatos — a regra dura de D5', () => {
  const f = montarFatosDoPeriodo(entrada());
  const prompt = mensagemDaLeitura(f);
  const visiveis = new Set(numerosVisiveis(f));

  // Todo token que parece dinheiro ou porcentagem no prompt.
  const tokens = prompt.match(/R\$\s?[\d.]+,\d{2}|-?[\d.]+,\d+%/g) ?? [];
  // Ancora positiva ANTES do laco: o prompt tem numero de verdade, senao
  // este teste passaria contra um prompt vazio.
  expect(tokens.length).toBeGreaterThan(3);
  for (const token of tokens) {
    expect(visiveis.has(token.trim()), `"${token}" esta no prompt mas nao no painel de fatos`).toBe(true);
  }
});

test('o prompt nao pede acao nenhuma — a leitura nao propoe lancamento', () => {
  const p = mensagemDaLeitura(montarFatosDoPeriodo(entrada()));
  // Ancora positiva primeiro: o prompt existe e pede interpretacao.
  expect(p.toLowerCase()).toContain('interprete');
  expect(p.toLowerCase()).not.toContain('crie um lançamento');
});

test('setor e centro entram nomeados, nunca por uuid', () => {
  const p = mensagemDaLeitura(montarFatosDoPeriodo(entrada()));
  expect(p).toContain('Comercial');
  expect(p).not.toContain('com'.padEnd(36, '-')); // nenhum uuid vazou
});
