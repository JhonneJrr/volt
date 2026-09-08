import { expect, test } from 'playwright/test';
import {
  acimaDaPolitica,
  cadastroEstaCompleto,
  estadoDoDocumento,
  modoDoCampoDeDocumento,
  normalizarCep,
  percentualDoCampo,
  podeAbrirProjeto,
  rotuloDoBeneficiario,
  somarComissoes,
  type LinhaDeComissao,
} from '../src/lib/vendas';

/**
 * As OITO funcoes puras da fase Vendas 2 (setor 5, `5.2` conferencia da
 * politica, `5.5` cadastro definitivo, `5.6` apuracao de comissao, `5.7`
 * handoff). Nada de React, nada de Supabase -- e o que torna o teste barato.
 * Molde: `vendas.spec.ts` (fase 1).
 */

test('acimaDaPolitica: 12 > 10 e true, 10 > 10 e false (a borda inclui), e teto nulo e sempre false', () => {
  expect(acimaDaPolitica(12, 10)).toBe(true);
  // A borda da igualdade: "ate 10%" INCLUI 10 -- nao esta acima.
  expect(acimaDaPolitica(10, 10)).toBe(false);
  expect(acimaDaPolitica(12, null)).toBe(false);
  // Ancora: sem teto nao muda o caso que tem teto, na mesma prova.
  expect(acimaDaPolitica(12, 10)).toBe(true);
});

test('somarComissoes: descarta as canceladas, e uma cancelada ENTRE duas validas nao muda a soma delas', () => {
  const linhas: LinhaDeComissao[] = [
    {
      pedido_id: 'p1',
      numero: 1,
      cliente: 'Cliente 1',
      beneficiario_id: 'u1',
      base: 30000,
      percentual: 5,
      valor: 1500,
      liberado: 1000,
      acima_da_politica: false,
      cancelada_em: null,
    },
    {
      pedido_id: 'p2',
      numero: 2,
      cliente: 'Cliente 2',
      beneficiario_id: 'u1',
      base: 100,
      percentual: 10,
      valor: 10,
      liberado: 10,
      acima_da_politica: false,
      cancelada_em: '2026-09-04T00:00:00.000Z',
    },
    {
      pedido_id: 'p3',
      numero: 3,
      cliente: 'Cliente 3',
      beneficiario_id: 'u2',
      base: 20000,
      percentual: 3,
      valor: 600,
      liberado: 300,
      acima_da_politica: false,
      cancelada_em: null,
    },
  ];

  // A cancelada (p2) fica de fora -- so p1 + p3 entram.
  expect(somarComissoes(linhas)).toEqual({ devidoCent: 210000, liberadoCent: 130000 });

  // Ancora: as duas validas sozinhas (sem a cancelada) dao a MESMA soma.
  expect(somarComissoes([linhas[0], linhas[2]])).toEqual({ devidoCent: 210000, liberadoCent: 130000 });
});

test('rotuloDoBeneficiario: id que casa vira nome; id ausente e null viram "beneficiario removido"', () => {
  const membros = [
    { usuario_id: 'u1', nome: 'Ana' },
    { usuario_id: 'u2', nome: 'Bruno' },
  ];

  expect(rotuloDoBeneficiario('u3', membros)).toBe('beneficiário removido');
  expect(rotuloDoBeneficiario(null, membros)).toBe('beneficiário removido');
  // Ancora: o caso que casa continua devolvendo o nome na mesma prova.
  expect(rotuloDoBeneficiario('u1', membros)).toBe('Ana');
});

test('percentualDoCampo: vazio e branco viram null, "0" vira 0, virgula vira ponto, texto invalido vira null', () => {
  expect(percentualDoCampo('')).toBeNull();
  expect(percentualDoCampo('  ')).toBeNull();
  // A PROVA INTEIRA: '' e '0' tem de divergir. Number('') e 0, e zero != "sem teto".
  expect(percentualDoCampo('0')).toBe(0);
  expect(percentualDoCampo('12,5')).toBe(12.5);
  expect(percentualDoCampo('abc')).toBeNull();
});

test('estadoDoDocumento: as quatro combinacoes, com a quarta (impossivel) caindo no lado conservador', () => {
  expect(estadoDoDocumento(false, null)).toBe('sem-cadastro');
  expect(estadoDoDocumento(true, { documento: '12345678909', tipo: 'cpf' })).toBe('visivel');
  expect(estadoDoDocumento(true, null)).toBe('sem-acesso');
  // A quarta combinacao, impossivel pelo gatilho: false com linha presente. Lado conservador.
  expect(estadoDoDocumento(false, { documento: '12345678909', tipo: 'cpf' })).toBe('sem-acesso');
});

test('modoDoCampoDeDocumento: as sete linhas da tabela do §8.7, com as duas de sem-acesso no mesmo it', () => {
  // null (cliente ainda nao salvo): sem-registro nos dois valores de podeEditarCliente.
  expect(modoDoCampoDeDocumento(null, true)).toBe('sem-registro');
  expect(modoDoCampoDeDocumento(null, false)).toBe('sem-registro');
  // 'visivel': edicao para quem pode editar, leitura para quem nao pode.
  expect(modoDoCampoDeDocumento('visivel', true)).toBe('edicao');
  expect(modoDoCampoDeDocumento('visivel', false)).toBe('leitura');
  // 'sem-cadastro': mesma regra de 'visivel'.
  expect(modoDoCampoDeDocumento('sem-cadastro', true)).toBe('edicao');
  expect(modoDoCampoDeDocumento('sem-cadastro', false)).toBe('leitura');
  // 'sem-acesso' e o par que da sentido as duas: quem tem o verbo escreve as
  // cegas (cega), quem nao tem nem sabe que o campo existe (oculto).
  expect(modoDoCampoDeDocumento('sem-acesso', true)).toBe('cega');
  expect(modoDoCampoDeDocumento('sem-acesso', false)).toBe('oculto');
});

test('cadastroEstaCompleto: exige documento E municipio -- falta qualquer um e incompleto', () => {
  expect(cadastroEstaCompleto({ tem_documento: false, municipio: 'Sao Paulo' })).toBe(false);
  expect(cadastroEstaCompleto({ tem_documento: true, municipio: null })).toBe(false);
  expect(cadastroEstaCompleto({ tem_documento: true, municipio: undefined })).toBe(false);
  expect(cadastroEstaCompleto({ tem_documento: undefined, municipio: 'Sao Paulo' })).toBe(false);
  // Ancora: os dois presentes dao completo.
  expect(cadastroEstaCompleto({ tem_documento: true, municipio: 'Sao Paulo' })).toBe(true);
});

test('normalizarCep: tira o traco, mantem o sem-mascara igual, e vazio vira null', () => {
  expect(normalizarCep('01310-100')).toBe('01310100');
  expect(normalizarCep('01310100')).toBe('01310100');
  expect(normalizarCep('')).toBeNull();
});

test('podeAbrirProjeto: o vendedor comum no pedido dele com desconto 0 e false -- e o par decisivo', () => {
  const pedidoAprovado = { status: 'aprovado', setor_id: 's1' };
  const pedidoRascunho = { status: 'rascunho', setor_id: 's1' };

  const vendedorSemVerbo = {
    papel: 'membro',
    permissoes: [] as string[],
    escopo: 'setor',
    setorId: 's1',
  };
  const vendedorComVerbo = {
    papel: 'membro',
    permissoes: ['aprovar_desconto'],
    escopo: 'setor',
    setorId: 's1',
  };
  const dono = {
    papel: 'dono',
    permissoes: [] as string[],
    escopo: 'tudo',
    setorId: null,
  };
  const gerenteOutroSetor = {
    papel: 'membro',
    permissoes: ['aprovar_desconto'],
    escopo: 'setor',
    setorId: 's2',
  };

  // O PAR DECISIVO: vendedor comum, pedido aprovado, DESCONTO 0 -- false.
  // `podeAgirSobrePedido` (PedidosDoEspaco.tsx:152-162) devolveria TRUE aqui
  // pela terceira perna (autoria + desconto zero) -- perna que esta funcao NAO tem.
  expect(podeAbrirProjeto(vendedorSemVerbo, pedidoAprovado)).toBe(false);
  // Ancora: o mesmo vendedor, agora COM o verbo, consegue.
  expect(podeAbrirProjeto(vendedorComVerbo, pedidoAprovado)).toBe(true);
  expect(podeAbrirProjeto(dono, pedidoAprovado)).toBe(true);
  // Gerente com o verbo, mas em pedido de OUTRO setor -- false.
  expect(podeAbrirProjeto(gerenteOutroSetor, pedidoAprovado)).toBe(false);
  // Pedido em rascunho -- false, mesmo para quem teria alcada.
  expect(podeAbrirProjeto(vendedorComVerbo, pedidoRascunho)).toBe(false);
});
