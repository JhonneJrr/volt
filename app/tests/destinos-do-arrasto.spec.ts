import { test, expect } from 'playwright/test';
import {
  podeArrastar,
  celulaAceita,
  resolverSoltura,
  idDaCelula,
  ROTULO_RECUSA,
  type QuemOlha,
} from '../src/features/empresa/hierarquia/destinosDoArrasto';
import type { PessoaNaMatriz, FaixaDeGrau } from '../src/features/empresa/hierarquia/montarMatriz';
import type { Cargo } from '../src/lib/services/hierarquia';
import type { UUID } from '../src/types';

const cargo = (id: string, nome: string, nivel: number, escopo: Cargo['escopo'], permissoes: Cargo['permissoes']): Cargo =>
  ({ id: id as UUID, nome, nivel, escopo, permissoes });

const DIRETORA = cargo('c-dir', 'Diretora', 1, 'tudo', ['lancar', 'gerir_pessoas', 'gerir_cargos']);
const GERENTE = cargo('c-ger', 'Gerente Comercial', 2, 'setor', ['lancar', 'gerir_pessoas']);
const COORD = cargo('c-coord', 'Coordenadora', 3, 'setor', ['lancar']);
const ANALISTA = cargo('c-ana', 'Analista', 5, 'proprios', ['lancar']);
const ANALISTA_FIN = cargo('c-anafin', 'Analista Financeiro', 5, 'proprios', ['lancar']);

const faixa = (nivel: number | null, cargos: Cargo[]): FaixaDeGrau => ({
  nivel,
  posicao: 1,
  totalDeFaixas: 4,
  cargos,
  quantidadePorCargo: new Map(),
});

const pessoa = (over: Partial<PessoaNaMatriz> = {}): PessoaNaMatriz => ({
  usuarioId: 'u-carla' as UUID,
  nome: 'Carla Mendes',
  avatarUrl: null,
  cargoId: COORD.id,
  cargoNome: COORD.nome,
  setorId: 's-com' as UUID,
  ativo: true,
  papel: 'membro',
  ...over,
});

const DONO: QuemOlha = {
  souDono: true,
  meuUsuarioId: 'u-otavio' as UUID,
  meuCargo: null,
  meuSetorId: null,
};
const GERENTE_OLHANDO: QuemOlha = {
  souDono: false,
  meuUsuarioId: 'u-bruno' as UUID,
  meuCargo: GERENTE,
  meuSetorId: 's-com' as UUID,
};

test('o dono arrasta uma colega comum', () => {
  const r = podeArrastar(pessoa(), DONO);
  expect(r.pode).toBe(true);
  expect(r.motivo).toBeNull();
});

test('ninguem arrasta a pessoa DONA do espaco -- nem o proprio dono', () => {
  const r = podeArrastar(pessoa({ usuarioId: 'u-otavio' as UUID, papel: 'dono' }), DONO);
  expect(r.pode).toBe(false);
  expect(r.motivo).toBe('dono');
  // âncora positiva: a MESMA regra deixa passar quem não é dono
  expect(podeArrastar(pessoa(), DONO).pode).toBe(true);
});

test('ninguem administra a propria linha', () => {
  const r = podeArrastar(pessoa({ usuarioId: 'u-bruno' as UUID }), GERENTE_OLHANDO);
  expect(r.pode).toBe(false);
  expect(r.motivo).toBe('voce-mesmo');
  expect(podeArrastar(pessoa(), GERENTE_OLHANDO).pode).toBe(true);
});

test('o gerente nao arrasta gente de outro setor', () => {
  const r = podeArrastar(pessoa({ setorId: 's-ope' as UUID }), GERENTE_OLHANDO);
  expect(r.pode).toBe(false);
  expect(r.motivo).toBe('fora-do-setor');
  expect(podeArrastar(pessoa({ setorId: 's-com' as UUID }), GERENTE_OLHANDO).pode).toBe(true);
});

test('a celula do PROPRIO setor aceita; a de outro setor nao', () => {
  const dentro = celulaAceita('s-com' as UUID, faixa(5, [ANALISTA]), GERENTE_OLHANDO);
  const fora = celulaAceita('s-ope' as UUID, faixa(5, [ANALISTA]), GERENTE_OLHANDO);
  expect(dentro.pode).toBe(true);
  expect(fora.pode).toBe(false);
  expect(fora.motivo).toBe('fora-do-setor');
});

test('a celula cujo cargo o gerente nao outorga e recusada', () => {
  // ⚠️ A régua NÃO é o grau. `podeOutorgar` compara ESCOPO e PERMISSÕES:
  // Diretora tem `gerir_cargos` (que o Gerente não tem) e escopo `tudo` (mais
  // largo que `setor`) — é isso que a barra, não o `nivel` 1 dela.
  const acima = celulaAceita('s-com' as UUID, faixa(1, [DIRETORA]), GERENTE_OLHANDO);
  expect(acima.pode).toBe(false);
  expect(acima.motivo).toBe('cargo-acima');
  expect(celulaAceita('s-com' as UUID, faixa(5, [ANALISTA]), GERENTE_OLHANDO).pode).toBe(true);
});

test('um cargo de grau MAIS FORTE, mas dentro do meu alcance, e aceito', () => {
  // A prova de que grau e outorga são eixos separados: Coordenadora é grau 3
  // (mais forte que o Analista de grau 5) e passa, porque escopo `setor` e
  // permissões `['lancar']` cabem no que o Gerente tem.
  expect(celulaAceita('s-com' as UUID, faixa(3, [COORD]), GERENTE_OLHANDO).pode).toBe(true);
});

test('para o dono, toda celula com cargo aceita', () => {
  expect(celulaAceita('s-com' as UUID, faixa(1, [DIRETORA]), DONO).pode).toBe(true);
  expect(celulaAceita(null, faixa(5, [ANALISTA]), DONO).pode).toBe(true);
});

test('a faixa "sem cargo definido" aceita e LIMPA o cargo', () => {
  const r = resolverSoltura(pessoa(), 's-com' as UUID, faixa(null, []), DONO);
  expect(r.tipo).toBe('mover');
  if (r.tipo !== 'mover') return;
  expect(r.cargoId).toBeNull();
  expect(r.setorId).toBe('s-com');
});

test('grau com UM cargo move direto, sem perguntar', () => {
  const r = resolverSoltura(pessoa(), 's-fin' as UUID, faixa(3, [COORD]), DONO);
  expect(r.tipo).toBe('mover');
  if (r.tipo !== 'mover') return;
  expect(r.cargoId).toBe(COORD.id);
  expect(r.setorId).toBe('s-fin');
});

test('grau com DOIS cargos pergunta, e so oferece o que da para outorgar', () => {
  const paraDono = resolverSoltura(pessoa(), 's-fin' as UUID, faixa(5, [ANALISTA, ANALISTA_FIN]), DONO);
  expect(paraDono.tipo).toBe('perguntar');
  if (paraDono.tipo !== 'perguntar') return;
  expect(paraDono.cargos.map((c) => c.nome)).toEqual(['Analista', 'Analista Financeiro']);
  // âncora positiva do outro lado: com UM cargo, a mesma chamada NÃO pergunta
  expect(resolverSoltura(pessoa(), 's-fin' as UUID, faixa(3, [COORD]), DONO).tipo).toBe('mover');
});

test('trocar so de COLUNA mantem o cargo atual -- nao apaga e nao pergunta', () => {
  // A armadilha da RPC: `cargoId` nulo APAGA o cargo. Mesmo grau, outro setor,
  // grau ambíguo: não há o que perguntar, o cargo dela continua valendo.
  const r = resolverSoltura(pessoa({ cargoId: ANALISTA.id, cargoNome: ANALISTA.nome }), 's-fin' as UUID, faixa(5, [ANALISTA, ANALISTA_FIN]), DONO);
  expect(r.tipo).toBe('mover');
  if (r.tipo !== 'mover') return;
  expect(r.cargoId).toBe(ANALISTA.id);
  expect(r.setorId).toBe('s-fin');
});

test('soltar exatamente onde ja estava nao e movimento', () => {
  const r = resolverSoltura(pessoa(), 's-com' as UUID, faixa(3, [COORD]), DONO);
  expect(r.tipo).toBe('sem-efeito');
});

test('o id da celula distingue "sem setor" e "sem cargo" de um id de verdade', () => {
  expect(idDaCelula('s-com' as UUID, 3)).toBe('s-com::3');
  expect(idDaCelula(null, 5)).toBe('@sem-setor::5');
  expect(idDaCelula('s-com' as UUID, null)).toBe('s-com::@sem-cargo');
  expect(idDaCelula(null, null)).toBe('@sem-setor::@sem-cargo');
});

test('soltura recusada devolve o motivo, e ele tem rotulo em portugues', () => {
  const r = resolverSoltura(pessoa(), 's-ope' as UUID, faixa(5, [ANALISTA]), GERENTE_OLHANDO);
  expect(r.tipo).toBe('recusado');
  if (r.tipo !== 'recusado') return;
  expect(ROTULO_RECUSA[r.motivo]).toBe('Você só move gente dentro do seu setor.');
  expect(ROTULO_RECUSA['cargo-acima']).toBe('Esse cargo está acima do que você pode outorgar.');
});
