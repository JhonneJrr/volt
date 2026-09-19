import { expect, test } from 'playwright/test';
import {
  agregarPorCategoria,
  gastoPorSetor,
  nomeDoCentro,
  projecaoFimDoMes,
  resultado,
  serieMensal,
} from '../src/lib/agregacao';
import type { Transacao } from '../src/types';

function t(p: Partial<Transacao>): Transacao {
  return { id: 'x', espaco_id: 'e', conta_id: 'c', categoria_id: null, valor: 0, tipo: 'saida', descricao: '', data: '2026-08-01', origem: 'manual', origem_metadata: null, boleto_url: null, efetivada: true, setor_id: null, criado_por: null, criado_em: '', atualizado_em: '', ...p } as Transacao;
}

test('soma receita e despesa por categoria, sem misturar', () => {
  const linhas = agregarPorCategoria([
    t({ categoria_id: 'a', tipo: 'entrada', valor: 100 }),
    t({ categoria_id: 'a', tipo: 'saida', valor: 30 }),
    t({ categoria_id: 'b', tipo: 'saida', valor: 70 }),
  ]);
  expect(linhas.find((l) => l.categoriaId === 'a')).toMatchObject({ receita: 100, despesa: 30, saldo: 70 });
  expect(linhas.find((l) => l.categoriaId === 'b')).toMatchObject({ receita: 0, despesa: 70, saldo: -70 });
});

test('centavos: 0.1 + 0.2 nao pode virar 0.30000000000000004', () => {
  const r = resultado([t({ tipo: 'entrada', valor: 0.1 }), t({ tipo: 'entrada', valor: 0.2 })]);
  expect(r.receita).toBe(0.3);
});

test('categoria nula tem linha propria, nao some', () => {
  const linhas = agregarPorCategoria([t({ categoria_id: null, tipo: 'saida', valor: 5 })]);
  expect(linhas).toHaveLength(1);
  expect(linhas[0]?.categoriaId).toBe(null);
});

// Task 19 (divida 18): o rotulo do setor nulo NAO pode voltar a ser
// "Empresa inteira" -- quem chama esta funcao (OrcadoXRealizado,
// AddOrcamentoDialog) so soma/mostra as transacoes do MESMO setor_id, nulo
// incluso, nunca o total da empresa. "Sem centro definido" e o termo
// unificado com AddMetaDialog.tsx (Task 11).
test('nomeDoCentro do setor nulo diz "Sem centro definido", nunca "Empresa inteira"', () => {
  expect(nomeDoCentro(null, [], false)).toBe('Sem centro definido');
  expect(nomeDoCentro(null, undefined, false)).not.toBe('Empresa inteira');
});

test('nomeDoCentro devolve o nome do setor quando ha um id valido', () => {
  const setores = [{ id: 's1', nome: 'Comercial' }];
  expect(nomeDoCentro('s1', setores, false)).toBe('Comercial');
});

test('nomeDoCentro devolve "Centro removido" para um id que sumiu do cadastro', () => {
  const setores = [{ id: 's1', nome: 'Comercial' }];
  expect(nomeDoCentro('setor-que-nao-existe-mais', setores, false)).toBe('Centro removido');
});

// Task 6 (Onda C): serieMensal alimenta o RioFluxo (grafico "rio" do painel
// da empresa) -- 6 meses terminando em `fim`, um ponto por mes, sempre em
// ordem cronologica (mais antigo primeiro).
test('serieMensal: janela de 6 meses termina em `fim`, em ordem cronologica', () => {
  const serie = serieMensal([], { ano: 2026, mes: 8 });
  expect(serie.map((p) => p.mesRef)).toEqual([
    '2026-03',
    '2026-04',
    '2026-05',
    '2026-06',
    '2026-07',
    '2026-08',
  ]);
});

test('serieMensal: rotulo do mes eh abreviado em pt-BR, tipo "ago" para agosto', () => {
  const serie = serieMensal([], { ano: 2026, mes: 8 });
  expect(serie.at(-1)?.rotulo).toBe('ago');
});

test('serieMensal: transacao fora da janela de 6 meses eh ignorada', () => {
  const serie = serieMensal(
    [{ data: '2025-01-15', valor: 999, tipo: 'entrada' }],
    { ano: 2026, mes: 8 },
  );
  const totalEntradas = serie.reduce((acc, p) => acc + p.entradas, 0);
  expect(totalEntradas).toBe(0);
});

test('serieMensal: soma em centavos inteiros -- 0.1 + 0.2 nao pode virar 0.30000000000000004', () => {
  const serie = serieMensal(
    [
      { data: '2026-08-05', valor: 0.1, tipo: 'entrada' },
      { data: '2026-08-10', valor: 0.2, tipo: 'entrada' },
    ],
    { ano: 2026, mes: 8 },
  );
  expect(serie.at(-1)?.entradas).toBe(0.3);
});

test('serieMensal: mes sem transacao vem zerado no array, nunca ausente', () => {
  const serie = serieMensal(
    [{ data: '2026-08-01', valor: 50, tipo: 'entrada' }],
    { ano: 2026, mes: 8 },
  );
  expect(serie).toHaveLength(6);
  expect(serie[0]).toMatchObject({ mesRef: '2026-03', entradas: 0, saidas: 0 });
});

test('serieMensal: aceita `meses` customizado, mantendo o fim fixo', () => {
  const serie = serieMensal([], { ano: 2026, mes: 8 }, 3);
  expect(serie.map((p) => p.mesRef)).toEqual(['2026-06', '2026-07', '2026-08']);
});

// Task 6 (Onda B): gastoPorSetor alimenta o bloco "por setor" do Painel-hub.
test('gastoPorSetor soma SO saidas, ignorando entradas', () => {
  const linhas = gastoPorSetor([
    t({ setor_id: 's1', tipo: 'entrada', valor: 1000 }),
    t({ setor_id: 's1', tipo: 'saida', valor: 300 }),
  ]);
  expect(linhas).toEqual([{ setorId: 's1', total: 300 }]);
});

test('gastoPorSetor agrupa por setor_id, com balde null para "Sem setor"', () => {
  const linhas = gastoPorSetor([
    t({ setor_id: 's1', tipo: 'saida', valor: 100 }),
    t({ setor_id: null, tipo: 'saida', valor: 50 }),
    t({ setor_id: 's1', tipo: 'saida', valor: 20 }),
  ]);
  expect(linhas).toHaveLength(2);
  expect(linhas.find((l) => l.setorId === 's1')?.total).toBe(120);
  expect(linhas.find((l) => l.setorId === null)?.total).toBe(50);
});

test('gastoPorSetor soma em centavos inteiros -- 0.1 + 0.2 nao pode virar 0.30000000000000004', () => {
  const linhas = gastoPorSetor([
    t({ setor_id: 's1', tipo: 'saida', valor: 0.1 }),
    t({ setor_id: 's1', tipo: 'saida', valor: 0.2 }),
  ]);
  expect(linhas[0]?.total).toBe(0.3);
});

test('gastoPorSetor ordena desc por total', () => {
  const linhas = gastoPorSetor([
    t({ setor_id: 's1', tipo: 'saida', valor: 50 }),
    t({ setor_id: 's2', tipo: 'saida', valor: 200 }),
    t({ setor_id: null, tipo: 'saida', valor: 100 }),
  ]);
  expect(linhas.map((l) => l.setorId)).toEqual(['s2', null, 's1']);
});

// Task 7 (Onda B): projecaoFimDoMes alimenta a linha "projetado p/ fim do
// mes" do hero do Painel e o 7o ponto tracejado do RioFluxo. Decisao do spec
// 11.4: pendente VENCIDA (data < inicio do mes ativo) continua contando -- e'
// caixa que ainda vai sair/entrar, so ainda nao foi efetivado.
//
// Fix desta rodada (dupla contagem): `saldoAtual` (o hero de hoje) ja vem de
// `transacoesDoMes`, que busca por `dataInicio..dataFim` SEM filtrar
// `efetivada` -- entao uma pendencia datada DENTRO do mes ativo ja esta
// somada no `saldoAtual`. `projecaoFimDoMes` agora recebe `dataInicio` e
// ignora qualquer pendente com `data >= dataInicio`, pra nao soma-la de novo.
// So entra pendente com `data < dataInicio` (divida/credito carregado de
// meses anteriores).
test('projecaoFimDoMes ignora efetivada:true -- ja esta dentro do saldo atual', () => {
  const p = projecaoFimDoMes(
    [{ saldo: 500, tipo: 'entrada', data: '2026-07-10', efetivada: true }],
    1000,
    '2026-08-01',
    '2026-08-31',
  );
  expect(p).toEqual({ saldoProjetado: 1000, aReceber: 0, aPagar: 0 });
});

test('projecaoFimDoMes ignora pendente com data depois do fim do mes', () => {
  const p = projecaoFimDoMes(
    [{ saldo: 500, tipo: 'entrada', data: '2026-09-05', efetivada: false }],
    1000,
    '2026-08-01',
    '2026-08-31',
  );
  expect(p).toEqual({ saldoProjetado: 1000, aReceber: 0, aPagar: 0 });
});

test('projecaoFimDoMes INCLUI pendente vencida de mes anterior (data < inicio do mes ativo, ainda nao efetivada)', () => {
  const p = projecaoFimDoMes(
    [{ saldo: 300, tipo: 'saida', data: '2026-07-05', efetivada: false }], // venceu em julho, ainda pendente
    1000,
    '2026-08-01',
    '2026-08-31',
  );
  expect(p).toEqual({ saldoProjetado: 700, aReceber: 0, aPagar: 300 });
});

// REGRESSAO: pendencia datada DENTRO do mes ativo ja esta somada em
// `saldoAtual` (via `transacoesDoMes`, que nao filtra `efetivada`). Sem este
// corte, projecaoFimDoMes a somaria de novo -- dupla contagem confirmada
// nesta rodada de fix.
test('projecaoFimDoMes EXCLUI pendente datada dentro do mes ativo -- ja esta no saldoAtual, nao pode contar de novo', () => {
  const p = projecaoFimDoMes(
    [{ saldo: 300, tipo: 'saida', data: '2026-08-03', efetivada: false }], // dentro do mes ativo (>= dataInicio)
    1000,
    '2026-08-01',
    '2026-08-31',
  );
  expect(p).toEqual({ saldoProjetado: 1000, aReceber: 0, aPagar: 0 });
});

test('projecaoFimDoMes soma em centavos inteiros -- 0.1 + 0.2 nao pode virar 0.30000000000000004', () => {
  const p = projecaoFimDoMes(
    [
      { saldo: 0.1, tipo: 'entrada', data: '2026-07-10', efetivada: false },
      { saldo: 0.2, tipo: 'entrada', data: '2026-07-15', efetivada: false },
    ],
    0,
    '2026-08-01',
    '2026-08-31',
  );
  expect(p.aReceber).toBe(0.3);
});

test('projecaoFimDoMes: caso completo, a receber e a pagar juntos (ambos de mes anterior ao ativo)', () => {
  const p = projecaoFimDoMes(
    [
      { saldo: 2000, tipo: 'entrada', data: '2026-07-20', efetivada: false },
      { saldo: 800, tipo: 'saida', data: '2026-07-25', efetivada: false },
    ],
    5000,
    '2026-08-01',
    '2026-08-31',
  );
  expect(p).toEqual({ saldoProjetado: 6200, aReceber: 2000, aPagar: 800 });
});

// ── Fase Contas (0067): a projecao passa a somar SALDO, nunca o valor de face.
test('12.5: projecaoFimDoMes soma o SALDO -- titulo de 1000 com 300 baixados entra por 700', () => {
  //  A linha da view (`TituloEmAberto`) traz face E saldo lado a lado.
  const titulo = { valor: 1000, saldo: 700, tipo: 'entrada' as const, data: '2026-08-10', efetivada: false };
  const p = projecaoFimDoMes([titulo], 0, '2026-09-01', '2026-09-30');
  //  ANCORA POSITIVA: o titulo ENTROU na janela (senao tudo seria zero e o
  // teste passaria sobre o nada).
  expect(p.aReceber).toBe(700);
  expect(p.saldoProjetado).toBe(700);
  //  ...e nao pelo valor de face.
  expect(p.aReceber).not.toBe(1000);
});

test('12.5: projecaoFimDoMes ignora a perna de transferencia -- ela ja esta no saldo', () => {
  //  ANCORA POSITIVA: um pendente comum ENTRA...
  const base = { tipo: 'saida' as const, data: '2026-08-10', efetivada: false };
  expect(projecaoFimDoMes([{ ...base, saldo: 200 }], 0, '2026-09-01', '2026-09-30').aPagar)
    .toBe(200);
  //  ...e a perna de transferencia nem chega aqui: quem a recorta e a leitura
  // (`listarTitulosEmAberto` filtra `transferencia_id is null`, e a RPC
  // `projecao_de_caixa` faz o mesmo no banco). Esta funcao soma o que recebe.
  expect(projecaoFimDoMes([], 1000, '2026-09-01', '2026-09-30'))
    .toEqual({ saldoProjetado: 1000, aReceber: 0, aPagar: 0 });
});
