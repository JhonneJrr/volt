/**
 * `supabase/functions/consultar-cnpj/normalizar.ts` — heurística de nome e os
 * cinco leitores de fonte.
 *
 * A Edge Function em si (Deno + rede) não roda aqui; a lógica que decide o que
 * o usuário vê, sim — e ela foi extraída para um módulo puro exatamente por
 * isso (mesma separação de `consultor-ia/espaco.ts`).
 *
 * Os casos âncora não são inventados: são as respostas OBSERVADAS em 01/08/2026
 * contra as APIs reais, registradas na nota `06-cliente-e-fornecedor` do vault.
 * O achado que este arquivo protege é um só — **`nome_fantasia` da Receita não
 * serve como nome de exibição**:
 *   · Carrefour        → fantasia VAZIO
 *   · Banco do Brasil  → fantasia "DIRECAO GERAL"
 *   · Petrobras        → fantasia "PETROBRAS - EDISE" (o prédio da sede)
 * Se alguém "simplificar" `nomeSugerido` para devolver o fantasia cru, os três
 * primeiros testes caem.
 */
import { test, expect } from 'playwright/test';
import {
  lerBrasilApi,
  lerCnpja,
  lerCnpjWs,
  lerOpenCnpj,
  lerReceitaWs,
  nomeSugerido,
  normalizarSituacao,
} from '../../supabase/functions/consultar-cnpj/normalizar';

// ── A heurística de nome ────────────────────────────────────────────────────

test('Carrefour: fantasia vazio → razão social sem o ramo e sem LTDA', () => {
  expect(nomeSugerido('CARREFOUR COMERCIO E INDUSTRIA LTDA', '')).toBe('Carrefour');
  expect(nomeSugerido('CARREFOUR COMERCIO E INDUSTRIA LTDA', null)).toBe('Carrefour');
});

test('Banco do Brasil: fantasia "DIRECAO GERAL" é lixo e NÃO vira nome', () => {
  const nome = nomeSugerido('BANCO DO BRASIL SA', 'DIRECAO GERAL');
  expect(nome).toBe('Banco do Brasil');
  expect(nome.toUpperCase()).not.toContain('DIRECAO');
});

test('Petrobras: fantasia legítimo (mesmo estranho) é preservado', () => {
  // "EDISE" é o prédio-sede, mas a heurística não tem como saber — e não deve
  // adivinhar: o campo é editável na tela. O que importa é não estragar um
  // fantasia que o usuário PODE reconhecer.
  expect(nomeSugerido('PETROLEO BRASILEIRO S A PETROBRAS', 'PETROBRAS - EDISE')).toBe(
    'Petrobras - Edise',
  );
});

test('sem fantasia, os sufixos societários caem e o ramo é cortado', () => {
  expect(nomeSugerido('MAGAZINE LUIZA S/A', null)).toBe('Magazine Luiza');
  expect(nomeSugerido('PADARIA DOIS IRMAOS ME', null)).toBe('Padaria Dois Irmaos');
  expect(nomeSugerido('JOAO DA SILVA EIRELI', null)).toBe('Joao da Silva');
  expect(nomeSugerido('ZAP TECNOLOGIA LTDA ME', null)).toBe('Zap Tecnologia');
});

test('o corte de ramo NÃO apaga o nome quando o ramo vem primeiro', () => {
  // "COMERCIAL ZAFFARI" começa com uma palavra de ramo. Cortar no índice 0
  // devolveria string vazia — é o caso que o `corte > 0` protege.
  expect(nomeSugerido('COMERCIAL ZAFFARI LTDA', null)).toBe('Comercial Zaffari');
  expect(nomeSugerido('INDUSTRIA DE MOVEIS RIO LTDA', null)).toBe('Industria de Moveis Rio');
});

test('acento sobrevive: o nome vai para a TELA, não para uma comparação', () => {
  expect(nomeSugerido('PADARIA PÃO QUENTE LTDA', null)).toBe('Padaria Pão Quente');
  expect(nomeSugerido('CONSTRUÇÕES ANDRÉ LTDA', null)).toBe('Construções André');
});

test('sigla curta continua em caixa alta; palavra curta com vogal, não', () => {
  expect(nomeSugerido('JBS SA', null)).toBe('JBS');
  expect(nomeSugerido('BRF SA', null)).toBe('BRF');
  expect(nomeSugerido('BAR DO ZE LTDA', null)).toBe('Bar do Ze');
});

test('fantasia igual à razão social não conta como fantasia', () => {
  // Várias fontes repetem a razão social no campo fantasia. Se isso contasse,
  // o LTDA voltaria para a tela.
  expect(nomeSugerido('CARREFOUR COMERCIO E INDUSTRIA LTDA', 'Carrefour Comercio e Industria Ltda'))
    .toBe('Carrefour');
});

// ── Situação cadastral ──────────────────────────────────────────────────────

test('normalizarSituacao aceita texto de qualquer fonte e o código da Receita', () => {
  expect(normalizarSituacao('ATIVA')).toBe('ativa');
  expect(normalizarSituacao('Ativa')).toBe('ativa');
  expect(normalizarSituacao('BAIXADA')).toBe('baixada');
  expect(normalizarSituacao('Inapta')).toBe('inapta');
  expect(normalizarSituacao('SUSPENSA')).toBe('suspensa');
  expect(normalizarSituacao('NULA')).toBe('nula');
  expect(normalizarSituacao(2)).toBe('ativa'); // código 2 = ATIVA
  expect(normalizarSituacao(8)).toBe('baixada');
  expect(normalizarSituacao('coisa nova que a fonte inventou')).toBe('desconhecida');
  expect(normalizarSituacao(null)).toBe('desconhecida');
  expect(normalizarSituacao(undefined)).toBe('desconhecida');
});

// ── Os cinco leitores ───────────────────────────────────────────────────────
//
// Cada payload abaixo tem o FORMATO da fonte real (campos observados), com
// dados recortados. O que se prova é que os cinco formatos diferentes chegam no
// mesmo registro — e que formato inesperado devolve `null` para a cascata
// continuar, em vez de virar cadastro com nome em branco.

test('BrasilAPI: campos na raiz, situação por descrição', () => {
  expect(
    lerBrasilApi({
      razao_social: 'CARREFOUR COMERCIO E INDUSTRIA LTDA',
      nome_fantasia: '',
      descricao_situacao_cadastral: 'ATIVA',
      uf: 'SP',
      municipio: 'SAO PAULO',
    }),
  ).toEqual({
    razao_social: 'CARREFOUR COMERCIO E INDUSTRIA LTDA',
    nome_sugerido: 'Carrefour',
    situacao: 'ativa',
    uf: 'SP',
    municipio: 'SAO PAULO',
  });
});

test('OpenCNPJ: mesmos nomes de campo, situação já em texto capitalizado', () => {
  expect(
    lerOpenCnpj({
      razao_social: 'BANCO DO BRASIL SA',
      nome_fantasia: 'DIRECAO GERAL',
      situacao_cadastral: 'Ativa',
      uf: 'DF',
      municipio: 'BRASILIA',
    }),
  ).toEqual({
    razao_social: 'BANCO DO BRASIL SA',
    nome_sugerido: 'Banco do Brasil',
    situacao: 'ativa',
    uf: 'DF',
    municipio: 'BRASILIA',
  });
});

test('CNPJá Open: formato próprio (company.name, alias, status, address)', () => {
  expect(
    lerCnpja({
      company: { name: 'PETROLEO BRASILEIRO S A PETROBRAS' },
      alias: 'PETROBRAS - EDISE',
      status: { id: 2, text: 'Ativa' },
      address: { state: 'RJ', city: 'Rio de Janeiro' },
    }),
  ).toEqual({
    razao_social: 'PETROLEO BRASILEIRO S A PETROBRAS',
    nome_sugerido: 'Petrobras - Edise',
    situacao: 'ativa',
    uf: 'RJ',
    municipio: 'Rio de Janeiro',
  });
});

test('CNPJ.ws: quase tudo pendurado em `estabelecimento`', () => {
  expect(
    lerCnpjWs({
      razao_social: 'MAGAZINE LUIZA S/A',
      estabelecimento: {
        nome_fantasia: 'MAGAZINE LUIZA',
        situacao_cadastral: 'Ativa',
        estado: { sigla: 'SP' },
        cidade: { nome: 'Franca' },
      },
    }),
  ).toEqual({
    razao_social: 'MAGAZINE LUIZA S/A',
    nome_sugerido: 'Magazine Luiza',
    situacao: 'ativa',
    uf: 'SP',
    municipio: 'Franca',
  });
});

test('ReceitaWS: nomes de campo diferentes de todo mundo', () => {
  expect(
    lerReceitaWs({
      status: 'OK',
      nome: 'ZAP TECNOLOGIA LTDA',
      fantasia: '',
      situacao: 'BAIXADA',
      uf: 'SP',
      municipio: 'SAO PAULO',
    }),
  ).toEqual({
    razao_social: 'ZAP TECNOLOGIA LTDA',
    nome_sugerido: 'Zap Tecnologia',
    situacao: 'baixada',
    uf: 'SP',
    municipio: 'SAO PAULO',
  });
});

test('ReceitaWS: HTTP 200 com `status: ERROR` é falha, não cadastro vazio', () => {
  // Ela responde 200 mesmo quando o CNPJ não existe ou o limite de 3/min
  // estourou. Sem este tratamento, a cascata pararia numa resposta de erro.
  expect(lerReceitaWs({ status: 'ERROR', message: 'CNPJ inválido' })).toBeNull();
});

test('formato inesperado → null, para a cascata continuar', () => {
  // O contrato: fonte sem razão social não serve. Melhor a próxima da fila do
  // que um cadastro de empresa com o nome em branco.
  expect(lerBrasilApi({})).toBeNull();
  expect(lerBrasilApi(null)).toBeNull();
  expect(lerBrasilApi('erro do gateway')).toBeNull();
  expect(lerOpenCnpj({ razao_social: '   ' })).toBeNull();
  expect(lerCnpja({ alias: 'só o fantasia' })).toBeNull();
  expect(lerCnpjWs({ estabelecimento: { nome_fantasia: 'X' } })).toBeNull();
});

test('campos ausentes viram null, sem derrubar a leitura', () => {
  expect(lerBrasilApi({ razao_social: 'EMPRESA NOVA LTDA' })).toEqual({
    razao_social: 'EMPRESA NOVA LTDA',
    nome_sugerido: 'Empresa Nova',
    situacao: 'desconhecida',
    uf: null,
    municipio: null,
  });
});
