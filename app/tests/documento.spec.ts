// CPF/CNPJ: os helpers `gerarCPFValido`/`gerarCNPJValido` abaixo reimplementam o
// cálculo do dígito verificador de forma INDEPENDENTE do módulo testado — se o
// módulo tivesse o mesmo bug nos dois lados, um helper importado não pegaria.
import { test, expect } from 'playwright/test';
import {
  formatarCNPJ,
  formatarCPF,
  normalizarDocumento,
  tipoDoDocumento,
  validarCNPJ,
  validarCPF,
} from '../src/lib/documento';

// PRNG determinístico simples (LCG) — só para gerar amostras reprodutíveis, sem
// depender de bibliotecas externas.
function criarGerador(seedInicial: number) {
  let estado = seedInicial >>> 0;
  return () => {
    estado = (Math.imul(estado, 1103515245) + 12345) >>> 0;
    return estado;
  };
}

function digitoVerificadorIndependente(valores: number[], pesos: number[]): number {
  let soma = 0;
  for (let i = 0; i < valores.length; i++) soma += valores[i] * pesos[i];
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

/** Gera um CPF válido a partir de um seed — 9 dígitos pseudo-aleatórios + DV1/DV2 calculados aqui, não no módulo. */
function gerarCPFValido(seed: number): string {
  const prox = criarGerador(seed);
  const base = Array.from({ length: 9 }, () => prox() % 10);
  const dv1 = digitoVerificadorIndependente(base, [10, 9, 8, 7, 6, 5, 4, 3, 2]);
  const dv2 = digitoVerificadorIndependente([...base, dv1], [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  return [...base, dv1, dv2].join('');
}

const ALFABETO_CNPJ = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Gera um CNPJ válido a partir de um seed. Com `alfanumerico`, as 12 primeiras posições podem sortear letras. */
function gerarCNPJValido(seed: number, alfanumerico: boolean): string {
  const prox = criarGerador(seed);
  const caracteres: string[] = [];
  for (let i = 0; i < 12; i++) {
    const c = alfanumerico ? ALFABETO_CNPJ[prox() % ALFABETO_CNPJ.length] : String(prox() % 10);
    caracteres.push(c);
  }
  const valores = caracteres.map((c) => c.charCodeAt(0) - 48);
  const dv1 = digitoVerificadorIndependente(valores, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const dv2 = digitoVerificadorIndependente(
    [...valores, dv1],
    [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
  );
  return `${caracteres.join('')}${dv1}${dv2}`;
}

// ---------------------------------------------------------------------------
// normalizarDocumento
// ---------------------------------------------------------------------------

test('normalizarDocumento remove máscara e maiuscula', () => {
  expect(normalizarDocumento('529.982.247-25')).toBe('52998224725');
  expect(normalizarDocumento('52998224725')).toBe('52998224725');
  expect(normalizarDocumento('12.abc.345/01de-35')).toBe('12ABC34501DE35');
  expect(normalizarDocumento('  33.000.167/0001-01  ')).toBe('33000167000101');
});

// ---------------------------------------------------------------------------
// validarCPF — casos fixos
// ---------------------------------------------------------------------------

test('CPF fixo conhecido: 529.982.247-25 é válido', () => {
  // Clássico da documentação; DV conferido à parte com implementação independente (2, 5).
  expect(validarCPF('529.982.247-25')).toBe(true);
  expect(validarCPF('52998224725')).toBe(true);
});

test('CPFs válidos gerados programaticamente (sementes fixas)', () => {
  for (let seed = 1; seed <= 5; seed++) {
    const cpf = gerarCPFValido(seed);
    expect(validarCPF(cpf)).toBe(true);
  }
});

test('CPF inválido: DV errado', () => {
  expect(validarCPF('529.982.247-26')).toBe(false);
  expect(validarCPF('529.982.247-24')).toBe(false);
});

test('CPF inválido: tamanho errado', () => {
  expect(validarCPF('5299822472')).toBe(false); // 10 dígitos
  expect(validarCPF('529982247255')).toBe(false); // 12 dígitos
  expect(validarCPF('')).toBe(false);
});

test('CPF inválido: os 10 repetidos', () => {
  for (let d = 0; d <= 9; d++) {
    expect(validarCPF(String(d).repeat(11))).toBe(false);
  }
});

test('CPF inválido: contém letras', () => {
  expect(validarCPF('529982247A5')).toBe(false);
  expect(validarCPF('ABCDEFGHIJK')).toBe(false);
});

// ---------------------------------------------------------------------------
// validarCNPJ — numéricos reais (públicos)
// ---------------------------------------------------------------------------

test('CNPJs numéricos reais são válidos', () => {
  expect(validarCNPJ('33.000.167/0001-01')).toBe(true); // Petrobras
  expect(validarCNPJ('00.000.000/0001-91')).toBe(true); // Banco do Brasil
  expect(validarCNPJ('45.543.915/0001-81')).toBe(true); // Carrefour
});

test('CNPJ numérico inválido: DV errado', () => {
  expect(validarCNPJ('33.000.167/0001-02')).toBe(false);
});

test('CNPJ inválido: tamanho errado', () => {
  expect(validarCNPJ('3300016700010')).toBe(false); // 13
  expect(validarCNPJ('330001670001011')).toBe(false); // 15
});

test('CNPJ inválido: todos os caracteres iguais', () => {
  expect(validarCNPJ('00000000000000')).toBe(false);
  expect(validarCNPJ('AAAAAAAAAAAAAA')).toBe(false);
});

// ---------------------------------------------------------------------------
// validarCNPJ — alfanumérico (IN RFB 2.229/2024)
// ---------------------------------------------------------------------------

test('CNPJ alfanumérico fixo (calculado à mão no helper): 12.ABC.345/01DE-35', () => {
  // Base "12ABC34501DE" -> valores via charCodeAt-48 -> DV1=3, DV2=5 (conferido
  // com digitoVerificadorIndependente antes de fixar o literal aqui).
  expect(validarCNPJ('12.ABC.345/01DE-35')).toBe(true);
  expect(validarCNPJ('12ABC34501DE35')).toBe(true);
});

test('CNPJs alfanuméricos válidos gerados programaticamente (sementes fixas)', () => {
  for (let seed = 1; seed <= 5; seed++) {
    const cnpj = gerarCNPJValido(seed, true);
    expect(validarCNPJ(cnpj)).toBe(true);
  }
});

test('CNPJ alfanumérico: mudar 1 caractere invalida', () => {
  const cnpj = gerarCNPJValido(42, true);
  expect(cnpj).toBe('BS1I3K1QZKP697');
  expect(validarCNPJ(cnpj)).toBe(true);
  // '0' tem valor (0) de resíduo mod 11 diferente do de 'B' (charCodeAt-48 =
  // 18, 18%11=7) — troca "segura", sem cair na colisão de resíduo descrita
  // no bloco de Propriedade 1 abaixo.
  const alterado = `0${cnpj.slice(1)}`;
  expect(validarCNPJ(alterado)).toBe(false);
});

test('CNPJ com letra na posição de DV é rejeitado', () => {
  const cnpj = gerarCNPJValido(7, false); // numérico, DVs numéricos
  const comLetraNoDV = `${cnpj.slice(0, 12)}A${cnpj.slice(13)}`;
  expect(validarCNPJ(comLetraNoDV)).toBe(false);
  const cnpjAlfa = gerarCNPJValido(7, true);
  const alfaComLetraNoDV = `${cnpjAlfa.slice(0, 13)}Z`;
  expect(validarCNPJ(alfaComLetraNoDV)).toBe(false);
});

// ---------------------------------------------------------------------------
// Propriedade 1 e 2 — erro de caractere único / transposição adjacente
//
// ACHADO ao escrever este teste (comportamento real do algoritmo oficial, não
// bug do módulo — confirmado com uma reimplementação independente abaixo,
// `statusCPFIndependente`/`statusCNPJIndependente`, que reproduz o cálculo
// puro sem chamar `documento.ts`):
//
// 1) CPF: a regra "resto<2 ? 0 : 11-resto" funde resto=0 e resto=1 no mesmo
//    dígito. Isso significa que uma mudança de dígito cujo delta desloca o
//    resto exatamente entre 0 e 1 pode, por coincidência, preservar os dois
//    DVs. É raro (medido: ~0,14% dos pares posição×dígito num teste
//    exaustivo com 50 CPFs), mas existe — ex.: CPF gerado da seed 3,
//    "01238909000", trocando a posição 0 de '0' para '1' continua válido.
//
// 2) CNPJ alfanumérico: valor de caractere = charCodeAt-48 cobre 0..42, mas o
//    checksum é sempre mod 11. Como esse intervalo cabe ~3,3 vezes em 11,
//    MUITOS pares de caracteres têm o MESMO resíduo mod 11 (ex.: '5', 'K' e
//    'V' → 5, 27, 38 → todos ≡ 5 mod 11) e trocar um pelo outro NÃO muda a
//    soma ponderada mod 11 em nenhuma posição — os dois DVs permanecem
//    idênticos. Isso não é raro: medido em ~6,8% dos pares posição×caractere
//    num teste exaustivo com 40 CNPJs (20 numéricos + 20 alfanuméricos).
//
// Por isso a propriedade testada abaixo não é "trocar 1 caractere sempre
// invalida" (matematicamente falsa para o algoritmo oficial), e sim:
// "validarCPF/validarCNPJ concorda, para TODA alteração de 1 caractere ou
// transposição adjacente, com uma segunda implementação do mesmo algoritmo
// escrita de forma independente" — um teste diferencial que pega qualquer
// divergência real entre o módulo e o algoritmo oficial, sem depender de uma
// propriedade que o próprio algoritmo não garante.
// ---------------------------------------------------------------------------

function statusCPFIndependente(doc: string): boolean {
  if (!/^[0-9]{11}$/.test(doc)) return false;
  if (/^(\d)\1{10}$/.test(doc)) return false;
  const d = doc.split('').map(Number);
  const dv1 = digitoVerificadorIndependente(d.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]);
  if (dv1 !== d[9]) return false;
  const dv2 = digitoVerificadorIndependente(d.slice(0, 10), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  return dv2 === d[10];
}

function statusCNPJIndependente(doc: string): boolean {
  if (doc.length !== 14) return false;
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(doc)) return false;
  if (/^(.)\1{13}$/.test(doc)) return false;
  const v = doc.split('').map((c) => c.charCodeAt(0) - 48);
  const dv1 = digitoVerificadorIndependente(v.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  if (dv1 !== v[12]) return false;
  const dv2 = digitoVerificadorIndependente(
    v.slice(0, 13),
    [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
  );
  return dv2 === v[13];
}

test('propriedade: erro de 1 dígito num CPF válido — validarCPF concorda com a implementação independente (>=50 amostras exaustivas)', () => {
  let colisoesEsperadas = 0;
  let total = 0;
  for (let seed = 1; seed <= 50; seed++) {
    const cpf = gerarCPFValido(seed);
    expect(validarCPF(cpf)).toBe(true);
    for (let pos = 0; pos < cpf.length; pos++) {
      const original = cpf[pos];
      for (let d = 0; d <= 9; d++) {
        const novo = String(d);
        if (novo === original) continue;
        total++;
        const alterado = cpf.slice(0, pos) + novo + cpf.slice(pos + 1);
        const esperado = statusCPFIndependente(alterado);
        expect(validarCPF(alterado)).toBe(esperado);
        if (esperado) colisoesEsperadas++;
      }
    }
  }
  // A esmagadora maioria invalida de fato; o punhado de colisões restante é o
  // efeito da fusão resto 0/1 descrito acima, não falha de detecção.
  expect(colisoesEsperadas / total).toBeLessThan(0.01);
});

test('propriedade: erro de 1 caractere num CNPJ válido — validarCNPJ concorda com a implementação independente (>=20 numéricos + >=20 alfanuméricos, exaustivo no alfabeto)', () => {
  const amostras = [
    ...Array.from({ length: 20 }, (_, i) => gerarCNPJValido(100 + i, false)),
    ...Array.from({ length: 20 }, (_, i) => gerarCNPJValido(200 + i, true)),
  ];
  let colisoesEsperadas = 0;
  let total = 0;
  for (const cnpj of amostras) {
    expect(validarCNPJ(cnpj)).toBe(true);
    for (let pos = 0; pos < cnpj.length; pos++) {
      const original = cnpj[pos];
      for (const c of ALFABETO_CNPJ) {
        if (c === original) continue;
        total++;
        const alterado = cnpj.slice(0, pos) + c + cnpj.slice(pos + 1);
        const esperado = statusCNPJIndependente(alterado);
        expect(validarCNPJ(alterado)).toBe(esperado);
        if (esperado) colisoesEsperadas++;
      }
    }
  }
  // Aqui a colisão por resíduo mod 11 compartilhado é comum (ver nota acima) —
  // o teto é mais alto que o do CPF, mas ainda confirma que a maioria invalida.
  expect(colisoesEsperadas / total).toBeLessThan(0.1);
});

test('propriedade: transpor par adjacente diferente num CPF válido — validarCPF concorda com a implementação independente (>=50 amostras)', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const cpf = gerarCPFValido(seed);
    for (let pos = 0; pos < cpf.length - 1; pos++) {
      const a = cpf[pos];
      const b = cpf[pos + 1];
      if (a === b) continue;
      const transposto = cpf.slice(0, pos) + b + a + cpf.slice(pos + 2);
      expect(validarCPF(transposto)).toBe(statusCPFIndependente(transposto));
    }
  }
});

test('propriedade: transpor par adjacente diferente num CNPJ válido — validarCNPJ concorda com a implementação independente (>=20 numéricos + >=20 alfanuméricos)', () => {
  const amostras = [
    ...Array.from({ length: 20 }, (_, i) => gerarCNPJValido(300 + i, false)),
    ...Array.from({ length: 20 }, (_, i) => gerarCNPJValido(400 + i, true)),
  ];
  for (const cnpj of amostras) {
    for (let pos = 0; pos < cnpj.length - 1; pos++) {
      const a = cnpj[pos];
      const b = cnpj[pos + 1];
      if (a === b) continue;
      const transposto = cnpj.slice(0, pos) + b + a + cnpj.slice(pos + 2);
      expect(validarCNPJ(transposto)).toBe(statusCNPJIndependente(transposto));
    }
  }
});

test('regressão documentada: colisão real por fusão resto 0/1 no CPF (seed 3, posição 0)', () => {
  // '01238909000' -> trocar a posição 0 de '0' para '1' preserva os dois DVs.
  // Confirmado tanto pelo módulo quanto pela implementação independente —
  // não é bug, é o algoritmo oficial (ver nota acima da Propriedade 1).
  const original = gerarCPFValido(3);
  expect(original).toBe('01238909000');
  const alterado = `1${original.slice(1)}`;
  expect(validarCPF(alterado)).toBe(true);
  expect(statusCPFIndependente(alterado)).toBe(true);
});

test('regressão documentada: colisão real por resíduo mod 11 compartilhado no CNPJ ("5" e "K"/"V")', () => {
  // charCodeAt-48: '5'=5, 'K'=27, 'V'=38 — todos ≡ 5 (mod 11). Trocar um
  // caractere de valor 5 por outro de mesmo resíduo não muda nenhum DV.
  expect('K'.charCodeAt(0) - 48).toBe(27);
  expect('V'.charCodeAt(0) - 48).toBe(38);
  expect(27 % 11).toBe(5);
  expect(38 % 11).toBe(5);

  // CNPJ numérico válido achado durante a investigação, cujo 1º caractere é '5'.
  const base = '58341894529628';
  expect(statusCNPJIndependente(base)).toBe(true);
  expect(validarCNPJ(base)).toBe(true);

  const trocaPorK = `K${base.slice(1)}`;
  const trocaPorV = `V${base.slice(1)}`;
  expect(validarCNPJ(trocaPorK)).toBe(true);
  expect(validarCNPJ(trocaPorV)).toBe(true);
  expect(statusCNPJIndependente(trocaPorK)).toBe(true);
  expect(statusCNPJIndependente(trocaPorV)).toBe(true);
});

// ---------------------------------------------------------------------------
// Normalização e formatação
// ---------------------------------------------------------------------------

test('normalização: com ou sem máscara, o resultado da validação é o mesmo', () => {
  expect(validarCPF('529.982.247-25')).toBe(validarCPF('52998224725'));
  expect(validarCNPJ('33.000.167/0001-01')).toBe(validarCNPJ('33000167000101'));
});

test('normalização: minúsculas viram maiúsculas no CNPJ alfanumérico', () => {
  expect(validarCNPJ('12.abc.345/01de-35')).toBe(true);
  expect(normalizarDocumento('12abc34501de35')).toBe('12ABC34501DE35');
});

test('formatação: CPF ida e volta', () => {
  const cpf = gerarCPFValido(9);
  const formatado = formatarCPF(cpf);
  expect(formatado).toMatch(/^\d{3}\.\d{3}\.\d{3}-\d{2}$/);
  expect(normalizarDocumento(formatado)).toBe(cpf);
});

test('formatação: CNPJ ida e volta (numérico e alfanumérico)', () => {
  const numerico = gerarCNPJValido(11, false);
  const formatadoNum = formatarCNPJ(numerico);
  expect(formatadoNum).toMatch(/^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/);
  expect(normalizarDocumento(formatadoNum)).toBe(numerico);

  const alfa = gerarCNPJValido(12, true);
  const formatadoAlfa = formatarCNPJ(alfa);
  expect(formatadoAlfa).toMatch(/^[0-9A-Z]{2}\.[0-9A-Z]{3}\.[0-9A-Z]{3}\/[0-9A-Z]{4}-\d{2}$/);
  expect(normalizarDocumento(formatadoAlfa)).toBe(alfa);

  expect(formatarCNPJ('12ABC34501DE35')).toBe('12.ABC.345/01DE-35');
});

test('formatação: tamanho errado devolve a entrada normalizada sem máscara', () => {
  expect(formatarCPF('123')).toBe('123');
  expect(formatarCNPJ('abc')).toBe('ABC');
});

// ---------------------------------------------------------------------------
// tipoDoDocumento
// ---------------------------------------------------------------------------

test('tipoDoDocumento classifica só pelo tamanho normalizado', () => {
  expect(tipoDoDocumento('529.982.247-25')).toBe('cpf');
  expect(tipoDoDocumento('33.000.167/0001-01')).toBe('cnpj');
  expect(tipoDoDocumento('123')).toBeNull();
  expect(tipoDoDocumento('')).toBeNull();
  // Tamanho 11 mas DV inválido ainda classifica como 'cpf' — tipo não valida.
  expect(tipoDoDocumento('11111111111')).toBe('cpf');
});
