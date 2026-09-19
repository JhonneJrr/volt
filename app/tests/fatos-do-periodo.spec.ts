import { expect, test } from 'playwright/test';
import {
  assinaturaDosFatos,
  montarFatosDoPeriodo,
  numerosVisiveis,
  type EntradaDosFatos,
} from '../src/features/empresa/analises/fatosDoPeriodo';
import { formatBRL, formatPercent } from '../src/lib/format';
import type { TituloEmAberto, Transacao } from '../src/types';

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

test('o veredito e receita, despesa, saldo e margem do mes ativo', () => {
  const f = montarFatosDoPeriodo(entrada());
  expect(f.receita).toBe(100000);
  expect(f.despesa).toBe(40000);
  expect(f.saldo).toBe(60000);
  expect(f.margem).toBeCloseTo(0.6, 5);
});

test('margem com receita zero e nula, nunca Infinity nem NaN', () => {
  const f = montarFatosDoPeriodo(entrada({ itens: [t({ tipo: 'saida', valor: 500 })] }));
  // Ancora positiva junto: a despesa foi somada, entao os fatos existem.
  expect(f.despesa).toBe(500);
  expect(f.margem).toBeNull();
});

test('a variacao do saldo usa o modulo do anterior: piorar prejuizo e negativo', () => {
  const f = montarFatosDoPeriodo(
    entrada({
      itens: [t({ tipo: 'saida', valor: 3340 })],           // saldo -3340
      itensAnteriores: [t({ tipo: 'saida', valor: 2252 })], // saldo -2252
    }),
  );
  expect(f.variacaoDoSaldo).toBeCloseTo(-0.4831, 4);
});

test('o setor nulo entra como "Sem setor", nunca e descartado', () => {
  const f = montarFatosDoPeriodo(
    entrada({ itens: [t({ tipo: 'saida', valor: 10, setor_id: null }), t({ tipo: 'entrada', valor: 20, setor_id: 'com' })] }),
  );
  expect(f.porSetor).toHaveLength(2);
  expect(f.porSetor.map((s) => s.nome)).toContain('Sem setor');
});

test('o orcado por centro usa a conta do Orcamento, casando setor E categoria', () => {
  // O defeito que isto conserta (spec D1.3): a Analises somava bruto e dava
  // um numero DIFERENTE do da aba Orcamento para a mesma pergunta.
  const f = montarFatosDoPeriodo(
    entrada({
      itens: [
        t({ tipo: 'saida', valor: 800, setor_id: 'com', categoria_id: 'cat' }),
        t({ tipo: 'saida', valor: 999, setor_id: 'fin', categoria_id: 'cat' }), // outro centro
      ],
      orcamentos: [{ setor_id: 'com', categoria_id: 'cat', limite: 1000 }],
    }),
  );
  expect(f.porCentro).toHaveLength(1);
  expect(f.porCentro[0]).toMatchObject({ nome: 'Comercial', orcado: 1000, realizado: 800 });
  expect(f.porCentro[0]!.pctUsado).toBeCloseTo(0.8, 5);
});

test('a assinatura muda quando um numero muda, e NAO muda quando nada muda', () => {
  const a = montarFatosDoPeriodo(entrada());
  const b = montarFatosDoPeriodo(entrada());
  expect(assinaturaDosFatos(a)).toBe(assinaturaDosFatos(b));

  const c = montarFatosDoPeriodo(
    entrada({ itens: [t({ tipo: 'entrada', valor: 100001, setor_id: 'com' }), t({ tipo: 'saida', valor: 40000, setor_id: 'com' })] }),
  );
  expect(assinaturaDosFatos(c)).not.toBe(assinaturaDosFatos(a));
});

test('numerosVisiveis usa a MESMA forma que o painel e o prompt pintam na variacao', () => {
  // Achado 2 da revisao final: o painel mostrava a variacao COM sinal
  // (`{ sinal: true }`, "+12,3%") enquanto `numerosVisiveis` E o prompt
  // (`promptDaLeitura.ts`) usavam a forma SEM sinal ("12,3%") -- strings
  // DIFERENTES para o MESMO numero, o que deixava a garantia D5 (todo numero
  // do prompt tem que estar visivel no painel) sem valer de verdade. Fix:
  // `PainelDeFatos.tsx` tambem passou a usar a forma sem sinal (a cor do selo
  // ja comunica o sentido) -- as tres fontes convergem nesta forma.
  const f = montarFatosDoPeriodo(entrada()); // saldo 60.000, anterior 30.000 -> 100,0%
  expect(f.variacaoDoSaldo).not.toBeNull();
  const visiveis = numerosVisiveis(f);
  const formaSemSinal = formatPercent(f.variacaoDoSaldo!);
  const formaComSinal = formatPercent(f.variacaoDoSaldo!, { sinal: true });
  expect(visiveis).toContain(formaSemSinal);
  expect(visiveis).not.toContain(formaComSinal);
});

test('numerosVisiveis lista o que a tela pinta, formatado em pt-BR', () => {
  const f = montarFatosDoPeriodo(entrada());
  const visiveis = numerosVisiveis(f);
  expect(visiveis.length).toBeGreaterThan(3);
  expect(visiveis.some((v) => v.includes('100.000'))).toBe(true);
  expect(visiveis.some((v) => v.includes('60.000'))).toBe(true);
});

// ── T16 (0067): o aging e a projecao das Analises leem SALDO, nunca face ──────
// O cenario da prova: titulo de R$ 1.000 que ja recebeu R$ 300 -- deve R$ 700.
function tituloParcial(p: Partial<TituloEmAberto> = {}): TituloEmAberto {
  return {
    id: 'tp', espaco_id: 'e', setor_id: null, conta_id: 'c', tipo: 'entrada',
    data: '2026-07-10', descricao: 'Cliente X', valor: 1000, saldo: 700,
    efetivada: false, fornecedor_id: null, transferencia_id: null, ...p,
  };
}

test('T16: o aging soma o SALDO -- titulo de 1000 com 300 baixados cai na faixa por 700', () => {
  const f = montarFatosDoPeriodo(entrada({ pendentes: [tituloParcial()] }));
  //  ANCORA POSITIVA: o titulo ENTROU numa faixa (senao o total seria de nada).
  expect(f.faixas).toHaveLength(1);
  expect(f.faixas[0].quantidade).toBe(1);
  expect(f.faixas[0].total).toBe(700);
  //  ...e nao pelo valor de face.
  expect(f.faixas[0].total).not.toBe(1000);
});

test('T16: a projecao das Analises soma o SALDO, e o numero visivel e 700', () => {
  //  Venceu em julho, antes do mes ativo (agosto): e a janela que a projecao conta.
  const f = montarFatosDoPeriodo(entrada({ pendentes: [tituloParcial()] }));
  expect(f.aReceber).toBe(700);
  const visiveis = numerosVisiveis(f);
  //  ANCORA POSITIVA: o saldo aparece na lista do que a tela pinta...
  expect(visiveis).toContain(formatBRL(700));
  //  ...e o valor de face nao aparece em lugar nenhum.
  expect(visiveis).not.toContain(formatBRL(1000));
});
