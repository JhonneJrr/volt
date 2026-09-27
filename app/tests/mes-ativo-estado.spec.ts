/**
 * `derivarValorMesAtivo` — a navegação de mês da casca de Empresa, em Node
 * puro (função pura, sem React).
 *
 * Achado do dono (27/08/2026): um lançamento datado pro mês seguinte nunca
 * aparecia em Lançamentos, porque `proximo()` era NO-OP assim que o mês
 * ativo chegava no mês corrente — não existia jeito de navegar pra frente
 * pra ver o que tinha sido lançado lá. Esta suíte trava o comportamento
 * corrigido: `proximo()` pode avançar até `LIMITE_MESES_FUTURO` meses além
 * do mês corrente real, não mais zero.
 */
import { test, expect } from 'playwright/test';
import { derivarValorMesAtivo, mesCorrente } from '../src/features/empresa/mesAtivoContexto';

function comCaptura() {
  let estado = mesCorrente();
  const setAnoMes = (atualizar: (atual: { ano: number; mes: number }) => { ano: number; mes: number }) => {
    estado = atualizar(estado);
  };
  return {
    setAnoMes,
    ler: () => estado,
  };
}

test('no mês corrente, podeAvancar é true e proximo() avança um mês', () => {
  const { ano, mes } = mesCorrente();
  const { setAnoMes, ler } = comCaptura();
  const valor = derivarValorMesAtivo(ano, mes, setAnoMes);

  expect(valor.ehMesCorrente).toBe(true);
  expect(valor.podeAvancar).toBe(true);

  valor.proximo();
  const esperado = mes === 12 ? { ano: ano + 1, mes: 1 } : { ano, mes: mes + 1 };
  expect(ler()).toEqual(esperado);
});

test('proximo() avança até o limite de meses no futuro, depois vira NO-OP', () => {
  const { ano, mes } = mesCorrente();
  const { setAnoMes, ler } = comCaptura();

  // Avança o máximo permitido, um passo de cada vez, cada `derivarValorMesAtivo`
  // recalculado a partir do estado real (como o componente faz a cada render).
  const LIMITE = 2; // mesmo valor de LIMITE_MESES_FUTURO em mesAtivoContexto.ts
  for (let i = 0; i < LIMITE; i += 1) {
    const atual = ler();
    const valor = derivarValorMesAtivo(atual.ano, atual.mes, setAnoMes);
    expect(valor.podeAvancar, `passo ${i}`).toBe(true);
    valor.proximo();
  }

  // No limite: podeAvancar vira false, e proximo() não muda mais nada.
  const noLimite = ler();
  const valorNoLimite = derivarValorMesAtivo(noLimite.ano, noLimite.mes, setAnoMes);
  expect(valorNoLimite.podeAvancar).toBe(false);
  valorNoLimite.proximo();
  expect(ler()).toEqual(noLimite); // NO-OP confirmado
});

test('anterior() continua sem limite inferior', () => {
  const { ano, mes } = mesCorrente();
  const { setAnoMes, ler } = comCaptura();
  const valor = derivarValorMesAtivo(ano, mes, setAnoMes);

  for (let i = 0; i < 24; i += 1) {
    const atual = ler();
    derivarValorMesAtivo(atual.ano, atual.mes, setAnoMes).anterior();
  }
  // 24 meses atrás não trava em lugar nenhum — só confirma que mudou.
  expect(ler()).not.toEqual({ ano, mes });
  void valor;
});

test('mesReferencia e periodo continuam corretos com o mês avançado', () => {
  const { ano, mes } = mesCorrente();
  const { setAnoMes, ler } = comCaptura();
  const valor = derivarValorMesAtivo(ano, mes, setAnoMes);
  valor.proximo();

  const { ano: anoDepois, mes: mesDepois } = ler();
  const valorDepois = derivarValorMesAtivo(anoDepois, mesDepois, setAnoMes);
  expect(valorDepois.mesReferencia).toBe(`${anoDepois}-${String(mesDepois).padStart(2, '0')}`);
  expect(valorDepois.ehMesCorrente).toBe(false);
});

test('D28: irPara leva a um mes qualquer do passado e expoe a competencia do dia 1', () => {
  const { ano, mes } = mesCorrente();
  const { setAnoMes, ler } = comCaptura();
  const valor = derivarValorMesAtivo(ano, mes, setAnoMes);
  expect(valor.competencia).toBe(`${ano}-${String(mes).padStart(2, '0')}-01`);
  valor.irPara(ano - 1, 3);
  expect(ler()).toEqual({ ano: ano - 1, mes: 3 });
});

test('D28: irPara respeita o limite de meses no futuro e recusa mes fora de 1..12', () => {
  const { ano, mes } = mesCorrente();
  const { setAnoMes, ler } = comCaptura();
  const valor = derivarValorMesAtivo(ano, mes, setAnoMes);
  const doisAFrente = new Date(ano, mes - 1 + 2, 1);
  valor.irPara(doisAFrente.getFullYear(), doisAFrente.getMonth() + 1);
  // ANCORA: dois a frente e permitido (LIMITE_MESES_FUTURO = 2).
  expect(ler()).toEqual({ ano: doisAFrente.getFullYear(), mes: doisAFrente.getMonth() + 1 });
  const tresAFrente = new Date(ano, mes - 1 + 3, 1);
  const noLimite = derivarValorMesAtivo(ler().ano, ler().mes, setAnoMes);
  noLimite.irPara(tresAFrente.getFullYear(), tresAFrente.getMonth() + 1);
  expect(ler()).toEqual({ ano: doisAFrente.getFullYear(), mes: doisAFrente.getMonth() + 1 });
  noLimite.irPara(ano, 13);
  expect(ler()).toEqual({ ano: doisAFrente.getFullYear(), mes: doisAFrente.getMonth() + 1 });
});
