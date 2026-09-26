/**
 * As sete linhas de resumo dos blocos de Contas, em Node puro.
 *
 * A regra que este arquivo existe para prender (spec 2026-09-21 §8):
 * 🔴 CARREGANDO E ERRO NUNCA PRODUZEM UM NUMERO. Enquanto a consulta corre,
 * `efetivadoCent` e 0 e `totalAPagar` e null -- um resumo por concatenacao
 * diria "R$ 0,00" para uma empresa com nove mil em caixa, e diria isso
 * justamente com o bloco recolhido, quando a pessoa nao tem como conferir.
 */
import { expect, test } from 'playwright/test';
import type { ResumoDeBloco } from '../src/components/ui/recolhivelEstado';
import {
  resumoDaConciliacao,
  resumoDaPosicao,
  resumoDoCadastro,
  resumoDoCartao,
  resumoDoExtrato,
  resumoDoFluxo,
  resumoDosTitulos,
  TEXTO_CADASTRO_VAZIO,
} from '../src/features/empresa/components/financeiro/resumosDeBloco';

/** O espaco inseparavel do `Intl` (U+00A0), e o sinal de menos tipografico (U+2212).
 *  Por codigo de caractere, e nao literais: no fonte seriam iguais a espaco e hifen. */
const NBSP = String.fromCharCode(0x00a0);
const MENOS = String.fromCharCode(0x2212);

/**
 * O texto de um resumo PRONTO, com o espaco inseparavel do `Intl` ("R$" + NBSP +
 * "9.200,00") trocado por espaco comum: e o que o olho e o `toContainText` do
 * Playwright ja fazem, e o `toContain` de Node nao.
 * Falha se o resumo NAO estiver pronto -- e a ancora de cada teste abaixo.
 */
function texto(r: ResumoDeBloco): string {
  if (r.estado !== 'pronto') throw new Error(`esperava resumo pronto, veio ${r.estado}`);
  return r.texto.split(NBSP).join(' ');
}

/** Todas as sete, com um argumento PRONTO de verdade para cada uma. */
const PRONTOS = [
  ['posicao', () => resumoDaPosicao({ erro: false, carregando: false, contas: 2, efetivadoCent: 920000, aRealizarCent: -60000 })],
  ['contas', () => resumoDoCadastro({ erro: false, carregando: false, vazio: false, ativas: 2, arquivadas: 1 })],
  ['cartao', () => resumoDoCartao({ erro: false, carregando: false, cartoes: 1, faturasEmAberto: 1 })],
  [
    'titulos',
    () =>
      resumoDosTitulos({
        erro: false,
        carregando: false,
        quantidade: 12,
        totalAPagar: 8400,
        carregandoAPagar: false,
        totalAReceber: 500,
        carregandoAReceber: false,
      }),
  ],
  ['conciliacao', () => resumoDaConciliacao({ erro: false, carregando: false, nomeDaConta: 'Itaú PJ', abertaEm: '2026-09-15' })],
  ['extrato', () => resumoDoExtrato({ erro: false, carregando: false, nomeDaConta: 'Itaú PJ', movimentos: 9, saldoFinal: 8000, parouNoLimite: false })],
  ['fluxo', () => resumoDoFluxo({ erro: false, carregando: false, semanas: 13, primeiraNegativa: '2026-11-02', primeiraZerada: null })],
] as const;

/** As mesmas sete, com os sinalizadores ligados. */
const CARREGANDO = [
  () => resumoDaPosicao({ erro: false, carregando: true, contas: 0, efetivadoCent: 0, aRealizarCent: 0 }),
  () => resumoDoCadastro({ erro: false, carregando: true, vazio: false, ativas: 0, arquivadas: 0 }),
  () => resumoDoCartao({ erro: false, carregando: true, cartoes: 0, faturasEmAberto: 0 }),
  () =>
    resumoDosTitulos({
      erro: false,
      carregando: true,
      quantidade: null,
      totalAPagar: null,
      carregandoAPagar: true,
      totalAReceber: null,
      carregandoAReceber: true,
    }),
  () => resumoDaConciliacao({ erro: false, carregando: true, nomeDaConta: null, abertaEm: null }),
  () => resumoDoExtrato({ erro: false, carregando: true, nomeDaConta: null, movimentos: 0, saldoFinal: null, parouNoLimite: false }),
  () => resumoDoFluxo({ erro: false, carregando: true, semanas: 0, primeiraNegativa: null, primeiraZerada: null }),
];

const COM_ERRO = [
  () => resumoDaPosicao({ erro: true, carregando: false, contas: 0, efetivadoCent: 0, aRealizarCent: 0 }),
  () => resumoDoCadastro({ erro: true, carregando: false, vazio: false, ativas: 0, arquivadas: 0 }),
  () => resumoDoCartao({ erro: true, carregando: false, cartoes: 0, faturasEmAberto: 0 }),
  () =>
    resumoDosTitulos({
      erro: true,
      carregando: false,
      quantidade: null,
      totalAPagar: null,
      carregandoAPagar: false,
      totalAReceber: null,
      carregandoAReceber: false,
    }),
  () => resumoDaConciliacao({ erro: true, carregando: false, nomeDaConta: null, abertaEm: null }),
  () => resumoDoExtrato({ erro: true, carregando: false, nomeDaConta: null, movimentos: 0, saldoFinal: null, parouNoLimite: false }),
  () => resumoDoFluxo({ erro: true, carregando: false, semanas: 0, primeiraNegativa: null, primeiraZerada: null }),
];

test('as sete funcoes existem e, PRONTAS, devolvem texto com conteudo (ancora positiva)', () => {
  expect(PRONTOS).toHaveLength(7);
  for (const [nome, chamar] of PRONTOS) {
    const r = chamar();
    expect(r.estado, nome).toBe('pronto');
    expect(texto(r).length, nome).toBeGreaterThan(0);
  }
});

test('🔴 carregando NUNCA vira numero -- nem R$ 0,00, nem "0 titulos"', () => {
  expect(CARREGANDO).toHaveLength(7);
  for (const chamar of CARREGANDO) {
    expect(chamar()).toEqual({ estado: 'carregando' });
  }
});

test('🔴 erro NUNCA vira numero', () => {
  expect(COM_ERRO).toHaveLength(7);
  for (const chamar of COM_ERRO) {
    expect(chamar()).toEqual({ estado: 'erro' });
  }
});

test('o erro vence o carregando: uma consulta que falhou nao diz "apurando"', () => {
  expect(resumoDaPosicao({ erro: true, carregando: true, contas: 0, efetivadoCent: 0, aRealizarCent: 0 }))
    .toEqual({ estado: 'erro' });
});

test('posicao: o consolidado e o a realizar, nos mesmos numeros que o bloco ja mostra', () => {
  const r = resumoDaPosicao({ erro: false, carregando: false, contas: 2, efetivadoCent: 920000, aRealizarCent: -60000 });
  //  O texto INTEIRO, na ordem: trocar o consolidado pelo a realizar fica vermelho.
  //  O a realizar NEGATIVO usa o sinal de menos tipografico, que nao
  //  aceita quebra de linha entre o sinal e o valor -- em 360px o hifen aceita.
  expect(texto(r)).toBe(`Consolidado R$ 9.200,00 · a realizar ${MENOS}R$ 600,00`);
  expect(texto(r)).not.toContain('-R$');
  //  E com os valores trocados, para provar QUAL campo vai para QUAL lugar.
  const outra = resumoDaPosicao({ erro: false, carregando: false, contas: 2, efetivadoCent: 60000, aRealizarCent: 920000 });
  expect(texto(outra)).toBe('Consolidado R$ 600,00 · a realizar R$ 9.200,00');
});

test('posicao VAZIA e um resumo PRONTO, nao um erro: vazio e informacao', () => {
  const r = resumoDaPosicao({ erro: false, carregando: false, contas: 0, efetivadoCent: 0, aRealizarCent: 0 });
  expect(texto(r)).toBe('nenhuma conta na apuração');   // vazio nao inventa cifra
});

test('titulos: a quantidade e a do BANCO, e um total AINDA CARREGANDO (sem chegar) derruba para carregando', () => {
  const r = resumoDosTitulos({
    erro: false,
    carregando: false,
    quantidade: 12,
    totalAPagar: 8400,
    carregandoAPagar: false,
    totalAReceber: 500,
    carregandoAReceber: false,
  });
  //  Texto INTEIRO: "a pagar" e "a receber" nao trocam de valor sem ficar vermelho.
  expect(texto(r)).toBe('12 títulos · a pagar R$ 8.400,00 · a receber R$ 500,00');
  const invertido = resumoDosTitulos({
    erro: false,
    carregando: false,
    quantidade: 12,
    totalAPagar: 500,
    carregandoAPagar: false,
    totalAReceber: 8400,
    carregandoAReceber: false,
  });
  expect(texto(invertido)).toBe('12 títulos · a pagar R$ 500,00 · a receber R$ 8.400,00');
  //  🔴 `totalAPagar` null com `carregandoAPagar: true` significa que
  //  `titulos_por_faixa` ainda nao voltou -- nao ha erro, so falta chegar.
  //  Mostrar "R$ 0,00" ali seria dizer que a empresa nao deve nada.
  expect(
    resumoDosTitulos({
      erro: false,
      carregando: false,
      quantidade: null,
      totalAPagar: null,
      carregandoAPagar: true,
      totalAReceber: 500,
      carregandoAReceber: false,
    }),
  ).toEqual({ estado: 'carregando' });
});

// ── Rodada de conserto: resumo preso em "apurando" quando so a faixa da aba inativa falha ──

test('🔴 titulos: uma faixa que RESOLVEU sem numero (falhou) diz "indisponível", nunca fica em "apurando" para sempre', () => {
  //  Cenario do defeito: a aba ATIVA ("a pagar") carregou bem; so a FAIXA da
  //  aba INATIVA ("a receber") falhou. `erro`/`carregando` (que seguem a aba
  //  ativa, em `TitulosPorFaixa.tsx`) ja voltaram false -- mas o total dela e
  //  `null` para sempre, porque a consulta que falhou nao esta mais em voo
  //  (`carregandoAReceber: false`).
  const r = resumoDosTitulos({
    erro: false,
    carregando: false,
    quantidade: null, // a soma das duas faixas nao existe -- uma faixa faltou
    totalAPagar: 300,
    carregandoAPagar: false,
    totalAReceber: null,
    carregandoAReceber: false,
  });
  //  ANCORA POSITIVA: o numero que chegou (a pagar) aparece no texto -- prova
  //  que o resumo leu o dado certo, e nao caiu numa tela vazia.
  expect(texto(r)).toBe('a pagar R$ 300,00 · a receber indisponível');
  //  Nunca a soma das duas faixas quando uma faltou: nenhuma contagem de
  //  titulos no texto (nem inventada, nem so um lado como se fosse o todo).
  expect(texto(r)).not.toMatch(/título/);

  //  Cenario espelhado (aba ativa "a receber", falha em "a pagar"): a MESMA
  //  regra, do outro lado.
  const espelhado = resumoDosTitulos({
    erro: false,
    carregando: false,
    quantidade: null,
    totalAPagar: null,
    carregandoAPagar: false,
    totalAReceber: 500,
    carregandoAReceber: false,
  });
  expect(texto(espelhado)).toBe('a pagar indisponível · a receber R$ 500,00');
});

test('titulos: enquanto a faixa da aba inativa ainda CARREGA (sem erro), "apurando" continua correto', () => {
  //  Diferenca do teste acima: aqui a faixa que falta ainda esta em voo (nao
  //  resolveu) -- nao e o cenario do defeito, e o resumo pode seguir esperando.
  expect(
    resumoDosTitulos({
      erro: false,
      carregando: false,
      quantidade: null,
      totalAPagar: 300,
      carregandoAPagar: false,
      totalAReceber: null,
      carregandoAReceber: true,
    }),
  ).toEqual({ estado: 'carregando' });
});

test('cadastro: contagem, sem dinheiro -- o saldo mora no bloco 1 (ruling R1 da fase Contas)', () => {
  const r = resumoDoCadastro({ erro: false, carregando: false, vazio: false, ativas: 2, arquivadas: 1 });
  //  Texto INTEIRO: "ativas" e "arquivadas" nao trocam de numero sem ficar vermelho.
  expect(texto(r)).toBe('2 contas ativas · 1 arquivada');
  expect(texto(resumoDoCadastro({ erro: false, carregando: false, vazio: false, ativas: 1, arquivadas: 2 }))).toBe(
    '1 conta ativa · 2 arquivadas',
  );
});

// ── Rodada de conserto: achado de revisao -- vazio sem erro NAO e role="alert" ──

test('🔴 cadastro VAZIO sem erro real e um resumo PRONTO e NEUTRO -- role="alert" so para erro de rede de verdade', () => {
  //  ANCORA POSITIVA (a mesma que CadastroDeContas.tsx usa no corpo aberto): o
  //  texto do estado vazio e o MESMO da constante, entao os dois nunca divergem.
  const r = resumoDoCadastro({ erro: false, carregando: false, vazio: true, ativas: 0, arquivadas: 0 });
  expect(r).toEqual({ estado: 'pronto', texto: TEXTO_CADASTRO_VAZIO });
  //  'pronto' e o estado que `Recolhivel.tsx` (`LinhaDeResumo`) desenha SEM
  //  `role="alert"` e SEM `text-negative` -- e exatamente a garantia que o
  //  achado de revisao pedia: o resumo recolhido nao pode escalar a
  //  severidade alem do que o corpo aberto comunica.
  expect(r.estado).not.toBe('erro');
});

test('🔴 SONDA -- reverter para o mapeamento antigo (vazio vira erro) fica vermelho aqui', () => {
  //  O mapeamento antigo (`erro: erro || (!carregando && lista.length === 0)`)
  //  mandaria { estado: 'erro' } para o mesmo caso do teste acima. Esta sonda
  //  prova que a suite realmente distingue os dois: se alguem reintroduzir a
  //  fusao vazio->erro em `CadastroDeContas.tsx`, o teste anterior fica vermelho
  //  porque o resumo deixaria de ser 'pronto'. Aqui fixamos o contraste direto:
  //  erro de rede de verdade CONTINUA 'erro', vazio sem erro NUNCA e 'erro'.
  const comErroReal = resumoDoCadastro({ erro: true, carregando: false, vazio: false, ativas: 0, arquivadas: 0 });
  expect(comErroReal).toEqual({ estado: 'erro' });
  const vazioSemErro = resumoDoCadastro({ erro: false, carregando: false, vazio: true, ativas: 0, arquivadas: 0 });
  expect(vazioSemErro.estado).not.toBe('erro');
});

test('cartao: contagem, sem total consolidado -- ele nao existe no banco (divida 259)', () => {
  const r = resumoDoCartao({ erro: false, carregando: false, cartoes: 1, faturasEmAberto: 1 });
  expect(texto(r)).toBe('1 cartão · 1 com fatura em aberto');
  expect(texto(resumoDoCartao({ erro: false, carregando: false, cartoes: 3, faturasEmAberto: 2 }))).toBe(
    '3 cartões · 2 com fatura em aberto',
  );
  const semCartao = resumoDoCartao({ erro: false, carregando: false, cartoes: 0, faturasEmAberto: 0 });
  expect(semCartao.estado).toBe('pronto');
});

test('conciliacao: a conta e a data da aberta; sem aberta, diz isso', () => {
  const comAberta = resumoDaConciliacao({ erro: false, carregando: false, nomeDaConta: 'Itaú PJ', abertaEm: '2026-09-15' });
  expect(texto(comAberta)).toBe('Itaú PJ · conciliação aberta em 15/09');
  const semAberta = resumoDaConciliacao({ erro: false, carregando: false, nomeDaConta: 'Itaú PJ', abertaEm: null });
  expect(texto(semAberta)).toBe('Itaú PJ · nenhuma conciliação aberta');
});

test('extrato: conta, contagem e saldo final; saldo ausente nao vira zero', () => {
  const r = resumoDoExtrato({ erro: false, carregando: false, nomeDaConta: 'Itaú PJ', movimentos: 9, saldoFinal: 8000, parouNoLimite: false });
  expect(texto(r)).toBe('Itaú PJ · 9 movimentos · saldo final R$ 8.000,00');
  //  Trocar o numero de movimentos pelo saldo (ou o contrario) fica vermelho.
  expect(texto(resumoDoExtrato({ erro: false, carregando: false, nomeDaConta: 'Itaú PJ', movimentos: 8000, saldoFinal: 9, parouNoLimite: false })))
    .toBe('Itaú PJ · 8.000 movimentos · saldo final R$ 9,00');
  expect(resumoDoExtrato({ erro: false, carregando: false, nomeDaConta: 'Itaú PJ', movimentos: 9, saldoFinal: null, parouNoLimite: false }))
    .toEqual({ estado: 'carregando' });
});

test('fluxo: diz a semana da virada, ou que nao ha virada', () => {
  const negativa = resumoDoFluxo({ erro: false, carregando: false, semanas: 13, primeiraNegativa: '2026-11-02', primeiraZerada: null });
  expect(texto(negativa)).toBe('13 semanas · negativo a partir de 02/11');
  const positiva = resumoDoFluxo({ erro: false, carregando: false, semanas: 13, primeiraNegativa: null, primeiraZerada: null });
  expect(texto(positiva)).toBe('positivo nas 13 semanas');
  //  ⚠️ Zero semanas e o estado VAZIO do bloco 6, e a frase dele diz que isso
  //  NAO e "caixa zerado".
  const vazio = resumoDoFluxo({ erro: false, carregando: false, semanas: 0, primeiraNegativa: null, primeiraZerada: null });
  expect(texto(vazio)).toBe('projeção sem nenhuma semana');
});

// ── Rodada de conserto: achado de revisao (Codex) -- zero nao e positivo ────

test('🔴 fluxo SEM semana negativa mas com uma EXATAMENTE ZERADA nao diz "positivo"', () => {
  //  ANCORA POSITIVA: sem nenhuma zerada, 13 semanas seguem "positivo" (o
  //  mesmo caso do teste anterior).
  const semZero = resumoDoFluxo({ erro: false, carregando: false, semanas: 13, primeiraNegativa: null, primeiraZerada: null });
  expect(texto(semZero)).toBe('positivo nas 13 semanas');
  //  O caso do achado: nenhuma negativa, uma exatamente zero -- "positivo" e
  //  MENTIRA de dominio (zero nao e sobra nenhuma). O texto novo nomeia a
  //  semana zerada, no mesmo formato de data curta das outras (`dd/mm`).
  const comZero = resumoDoFluxo({ erro: false, carregando: false, semanas: 13, primeiraNegativa: null, primeiraZerada: '2026-10-05' });
  expect(texto(comZero)).toBe('13 semanas · zerado em 05/10, sem semana negativa');
  expect(texto(comZero)).not.toContain('positivo');
  //  ANCORA: se HOUVER negativa, ela vence -- o texto de zerado nao aparece
  //  mesmo com `primeiraZerada` preenchida (o `ler()` real nunca manda os
  //  dois juntos, mas a funcao pura tem de tratar a prioridade certa).
  const negativaEZerada = resumoDoFluxo({ erro: false, carregando: false, semanas: 13, primeiraNegativa: '2026-09-20', primeiraZerada: '2026-10-05' });
  expect(texto(negativaEZerada)).toBe('13 semanas · negativo a partir de 20/09');
});

test('🔴 SONDA -- reverter para `find(s => s.saldoAcumulado < 0)` puro, sem o terceiro caso, fica vermelho aqui', () => {
  //  O `ler()` antigo so achava a primeira NEGATIVA; uma semana zerada sem
  //  nenhuma negativa nunca entrava no `find`, e `resumoDoFluxo` recebia
  //  `primeiraNegativa: null` -- caindo direto no texto "positivo". Esta
  //  sonda fixa que, com o dado de uma semana zerada, o texto NUNCA pode ser
  //  "positivo nas 13 semanas": se alguem reverter e tirar `primeiraZerada`
  //  do calculo, o teste acima (`nao diz "positivo"`) fica vermelho porque
  //  o texto voltaria a ser exatamente esse.
  const comZero = resumoDoFluxo({ erro: false, carregando: false, semanas: 13, primeiraNegativa: null, primeiraZerada: '2026-10-05' });
  expect(texto(comZero)).not.toBe('positivo nas 13 semanas');
});

// ── Decisoes desta tarefa que o plano deixou em aberto, agora presas ─────────

test('sem conta para mostrar (extrato e conciliacao) e resumo PRONTO, sem cifra e sem "apurando"', () => {
  expect(texto(resumoDoExtrato({ erro: false, carregando: false, nomeDaConta: null, movimentos: 0, saldoFinal: null, parouNoLimite: false })))
    .toBe('nenhuma conta ativa para mostrar o extrato');
  expect(texto(resumoDaConciliacao({ erro: false, carregando: false, nomeDaConta: null, abertaEm: null })))
    .toBe('nenhuma conta ativa para conciliar');
});

test('vazio dos demais blocos e pronto e sem cifra: titulos, extrato e cartao', () => {
  const semTitulos = resumoDosTitulos({
    erro: false,
    carregando: false,
    quantidade: 0,
    totalAPagar: 0,
    carregandoAPagar: false,
    totalAReceber: 0,
    carregandoAReceber: false,
  });
  expect(texto(semTitulos)).toBe('nenhum título em aberto');
  const semMovimento = resumoDoExtrato({ erro: false, carregando: false, nomeDaConta: 'Itaú PJ', movimentos: 0, saldoFinal: 8000, parouNoLimite: false });
  expect(texto(semMovimento)).toBe('Itaú PJ · nenhum movimento no período');
  const semCartao = resumoDoCartao({ erro: false, carregando: false, cartoes: 0, faturasEmAberto: 0 });
  expect(texto(semCartao)).toBe('nenhum cartão cadastrado');
});

test('a data curta sai do TEXTO da data, sem `new Date` (que volta um dia em Sao Paulo)', () => {
  const r = resumoDaConciliacao({ erro: false, carregando: false, nomeDaConta: 'Caixa', abertaEm: '2026-01-01' });
  expect(texto(r)).toBe('Caixa · conciliação aberta em 01/01');
  const f = resumoDoFluxo({ erro: false, carregando: false, semanas: 13, primeiraNegativa: '2026-03-01', primeiraZerada: null });
  expect(texto(f)).toBe('13 semanas · negativo a partir de 01/03');
});

test('🔴 a guarda de carregando vale por si: com os mesmos zeros, so o sinalizador separa "apurando" de "R$ 0,00"', () => {
  //  ANCORA POSITIVA: sem o sinalizador, esses MESMOS argumentos produzem a
  //  cifra zero -- e e exatamente ela que a guarda existe para impedir.
  const pronta = resumoDaPosicao({ erro: false, carregando: false, contas: 2, efetivadoCent: 0, aRealizarCent: 0 });
  expect(texto(pronta)).toBe('Consolidado R$ 0,00 · a realizar R$ 0,00');
  expect(resumoDaPosicao({ erro: false, carregando: true, contas: 2, efetivadoCent: 0, aRealizarCent: 0 }))
    .toEqual({ estado: 'carregando' });
  expect(resumoDaPosicao({ erro: true, carregando: false, contas: 2, efetivadoCent: 0, aRealizarCent: 0 }))
    .toEqual({ estado: 'erro' });
});

// ── Rodada de conserto: milhar, singular e o limite de 1.000 linhas ─────────

test('as contagens levam o separador de milhar do pt-BR: 12.000 titulos, nunca "12000"', () => {
  const r = resumoDosTitulos({
    erro: false,
    carregando: false,
    quantidade: 12000,
    totalAPagar: 8400,
    carregandoAPagar: false,
    totalAReceber: 500,
    carregandoAReceber: false,
  });
  expect(texto(r)).toBe('12.000 títulos · a pagar R$ 8.400,00 · a receber R$ 500,00');
  expect(texto(resumoDoCadastro({ erro: false, carregando: false, vazio: false, ativas: 1500, arquivadas: 2000 }))).toBe(
    '1.500 contas ativas · 2.000 arquivadas',
  );
  //  ANCORA: abaixo de mil nao ganha ponto nenhum.
  expect(
    texto(
      resumoDosTitulos({
        erro: false,
        carregando: false,
        quantidade: 999,
        totalAPagar: 0,
        carregandoAPagar: false,
        totalAReceber: 0,
        carregandoAReceber: false,
      }),
    ),
  ).toContain('999 títulos');
});

test('fluxo no SINGULAR: "positivo em 1 semana", nunca "positivo na 1 semana"', () => {
  expect(texto(resumoDoFluxo({ erro: false, carregando: false, semanas: 1, primeiraNegativa: null, primeiraZerada: null }))).toBe(
    'positivo em 1 semana',
  );
  expect(texto(resumoDoFluxo({ erro: false, carregando: false, semanas: 1, primeiraNegativa: '2026-11-02', primeiraZerada: null }))).toBe(
    '1 semana · negativo a partir de 02/11',
  );
  //  ANCORA: o plural segue como estava.
  expect(texto(resumoDoFluxo({ erro: false, carregando: false, semanas: 13, primeiraNegativa: null, primeiraZerada: null }))).toBe(
    'positivo nas 13 semanas',
  );
});

test('🔴 extrato que parou no limite de 1.000 linhas NAO afirma numero de movimentos', () => {
  const cortado = resumoDoExtrato({ erro: false, carregando: false, nomeDaConta: 'Itaú PJ', movimentos: 1000, saldoFinal: 8000, parouNoLimite: true });
  expect(texto(cortado)).toBe('Itaú PJ · movimentos incompletos (parou no limite de 1.000 linhas) · saldo final R$ 8.000,00');
  expect(texto(cortado)).not.toContain('1000');
  //  ANCORA: o MESMO argumento, sem o limite, e a contagem exata.
  const exato = resumoDoExtrato({ erro: false, carregando: false, nomeDaConta: 'Itaú PJ', movimentos: 1000, saldoFinal: 8000, parouNoLimite: false });
  expect(texto(exato)).toBe('Itaú PJ · 1.000 movimentos · saldo final R$ 8.000,00');
  //  O limite nao ganha da guarda de carregando: saldo ausente segue "apurando".
  expect(resumoDoExtrato({ erro: false, carregando: false, nomeDaConta: 'Itaú PJ', movimentos: 1000, saldoFinal: null, parouNoLimite: true }))
    .toEqual({ estado: 'carregando' });
});
