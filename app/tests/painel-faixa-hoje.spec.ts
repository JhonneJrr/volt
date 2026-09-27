/**
 * A faixa Hoje (spec 5.4, 6.10, 8.6, 9.1-9.3, 9.7; D14, D15, D16, D21).
 * Puras e a primeira pintura da vista em Node (D-P6).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { expect, test } from 'playwright/test';
import {
  atualizarFaixaViva,
  itensExibidos,
  limitesDoMesCorrente,
  pendentesAposEnvio,
  reforcarMensagem,
  transicaoDaFaixa,
} from '../src/features/empresa/components/painel/modeloDaFaixa';
import { montarFaixa, placarDoDia, precisaGravarPlacar } from '../src/features/empresa/components/painel/reguaDoHoje';
import { VistaDaFaixa } from '../src/features/empresa/components/painel/vistas/VistaDaFaixa';
import { formatarCentavos } from '../src/features/empresa/components/painel/formatacaoDoPainel';
import type { ItemDoHoje } from '../src/lib/painel/tipos';
import {
  COMPETENCIA_EXEMPLO,
  HOJE_EXEMPLO,
  resumoDeContasExemplo,
  resumoDeFaturamentoExemplo,
  resumoDeSuporteExemplo,
} from './helpers/painelRespostas';
import { renderizar } from './helpers/renderizar';

const fontes = () => [
  { modulo: 'contas' as const, estado: 'pronto' as const, dados: resumoDeContasExemplo(), pendencias: resumoDeContasExemplo().pendencias },
  { modulo: 'faturamento' as const, estado: 'pronto' as const, dados: resumoDeFaturamentoExemplo(), pendencias: resumoDeFaturamentoExemplo().pendencias },
  { modulo: 'suporte' as const, estado: 'pronto' as const, dados: resumoDeSuporteExemplo(), pendencias: resumoDeSuporteExemplo().pendencias },
];

function propsDaVista(extra: Partial<Parameters<typeof VistaDaFaixa>[0]> = {}) {
  const f = fontes();
  const faixa = montarFaixa(f);
  const exibidos = itensExibidos(faixa.itens, f, HOJE_EXEMPLO);
  return {
    carregando: faixa.carregando, vazia: faixa.vazia, falhas: [],
    trilhas: faixa.trilhas.map((t) => ({ trilha: t.trilha, filas: t.filas, itens: exibidos.filter((e) => e.trilha === t.trilha) })),
    resolvidos: [], novas: new Set<ItemDoHoje['id']>(), atravessados: new Map<ItemDoHoje['id'], number>(),
    placar: placarDoDia(null, HOJE_EXEMPLO), mensagem: '',
    ...extra,
  };
}

test('6.10: limites do mes corrente -- fim de setembro e fevereiro bissexto', () => {
  expect(limitesDoMesCorrente('2026-09-27')).toEqual({ inicio: '2026-09-01', fim: '2026-09-30' });
  expect(limitesDoMesCorrente('2028-02-10')).toEqual({ inicio: '2028-02-01', fim: '2028-02-29' });
});

test('5.4/8.6: o item -- nome acessivel completo, o recorte da cobranca e o destino filtrado', () => {
  const f = fontes();
  const e = itensExibidos(montarFaixa(f).itens, f, HOJE_EXEMPLO);
  const pagar = e.find((x) => x.id === 'contas.pagar_vencidos')!;
  expect(pagar.nome).toBe(`Contas: 3 títulos a pagar vencidos, ${formatarCentavos(1_487_040)}. Abrir fila`);
  expect(pagar.destino).toBe('/empresa/contas?aba=pagar&faixa=vencidos#bloco-titulos');
  const cobrancas = e.find((x) => x.id === 'faturamento.cobrancas_a_faturar')!;
  expect(cobrancas.rotulo).toBe('6 cobranças a faturar até 30/09 (inclui 1 de meses anteriores)');
  expect(cobrancas.destino).toBe('/empresa/faturamento?de=2026-08-10&ate=2026-09-30');
  // ANCORA: so quantidade > 0 -- a cartao_vencida (0) nao aparece.
  expect(e.some((x) => x.id === 'contas.cartao_vencida')).toBe(false);
});

test('8.6: aria-live -- primeira carga e troca de mes em silencio; uma frase quando muda; nada quando nao muda', () => {
  const a: ItemDoHoje[] = [{ id: 'suporte.sla_estourado', quantidade: 2, valor_cent: null, referencia: null }];
  const b: ItemDoHoje[] = [{ id: 'suporte.sla_estourado', quantidade: 0, valor_cent: null, referencia: null }];
  const primeira = atualizarFaixaViva(null, a, '2026-09-01');
  expect(primeira.mensagem).toBe('');
  const troca = atualizarFaixaViva(primeira.memoria, b, '2026-08-01');
  expect(troca.mensagem).toBe('');
  expect(troca.mudancas).toEqual([]);
  const volta = atualizarFaixaViva({ itens: a, competencia: '2026-09-01' }, b, '2026-09-01');
  expect(volta.mensagem).toBe('Faixa Hoje: resolvido em Suporte, chamados com SLA estourado.');
  expect(atualizarFaixaViva(volta.memoria, b, '2026-09-01').mensagem).toBe('');
});

test('D14/D15: tres listas rotuladas pela trilha, o selo conta FILAS, cada item e um link com o nome completo', () => {
  const html = renderizar(createElement(VistaDaFaixa, propsDaVista()));
  expect(html).toMatch(/<section[^>]*aria-labelledby="t-faixa-hoje"/);
  expect(html.match(/<ul[^>]*aria-labelledby="t-trilha-/g)).toHaveLength(3);
  expect(html).toContain(`aria-label="Contas: 3 títulos a pagar vencidos, ${formatarCentavos(1_487_040)}. Abrir fila"`);
  // Atrasado: pagar_vencidos, receber_vencidos, sla_estourado = 3 filas (nao 10 itens).
  expect(html).toMatch(/data-trilha="atrasado"[^>]*>.*?Atrasado.*?3/s);
  expect(html).toContain('role="status" aria-live="polite" aria-atomic="true"');
  expect(html).not.toContain('Nada pedindo ação hoje.');
});

test('9.1/9.3: carregando nunca diz "nada pendente"; vazia com todas respondidas diz', () => {
  const carregando = renderizar(createElement(VistaDaFaixa, propsDaVista({ carregando: true, vazia: false, trilhas: [] })));
  expect(carregando).toContain('aria-busy="true"');
  expect(carregando).not.toContain('Nada pedindo ação hoje.');
  const vazia = renderizar(createElement(VistaDaFaixa, propsDaVista({ carregando: false, vazia: true, trilhas: [] })));
  expect(vazia).toContain('Nada pedindo ação hoje.');
});

test('9.2/9.7: fonte em erro -- os itens das outras ficam e a linha diz qual area nao foi conferida', () => {
  const html = renderizar(createElement(VistaDaFaixa, propsDaVista({ falhas: ['Suporte'] })));
  expect(html).toContain('Não consegui conferir Suporte agora.');
  // ANCORA: os itens de Contas continuam.
  expect(html).toContain('títulos a pagar vencidos');
  expect(html).not.toContain('Nada pedindo ação hoje.');
});

test('D21/8.3: placar "x de y", resolvido no lugar, selo "nova" e a trilha calma', () => {
  const placar = placarDoDia(
    { dia: HOJE_EXEMPLO, vistas: ['contas.pagar_vencidos', 'contas.pagar_7d', 'suporte.sla_em_risco'], zeradas: ['contas.pagar_7d'] },
    HOJE_EXEMPLO,
  );
  const base = propsDaVista();
  const resolvido = { ...base.trilhas[1]!.itens[0]!, quantidade: 0 };
  const html = renderizar(createElement(VistaDaFaixa, {
    ...base, placar, resolvidos: [resolvido], novas: new Set(['suporte.sla_estourado' as const]),
    trilhas: base.trilhas.map((t) => (t.trilha === 'na_fila' ? { ...t, itens: [], filas: 0 } : t)),
  }));
  expect(html).toContain('1 de 3 filas resolvidas');
  expect(html).toContain(`data-resolvido="${resolvido.id}"`);
  expect(html).toContain('✓ resolvido');
  expect(html).toContain('>nova<');
  expect(html).toContain('✓ em dia nesta faixa');
});

// ── Fix round 1 (revisão Codex) ──────────────────────────────────────────

test('fix1 (achado 1): zerou recomputa o item resolvido EM ZERO -- nao congela no valor antigo', () => {
  const f = fontes();
  const antes: ItemDoHoje[] = [{ id: 'contas.pagar_vencidos', quantidade: 3, valor_cent: 1_487_040, referencia: '2026-09-10' }];
  const memoriaInicial = transicaoDaFaixa(null, antes, f, HOJE_EXEMPLO, COMPETENCIA_EXEMPLO).memoria;
  const depois: ItemDoHoje[] = [{ id: 'contas.pagar_vencidos', quantidade: 0, valor_cent: 0, referencia: null }];
  const r = transicaoDaFaixa(memoriaInicial, depois, f, HOJE_EXEMPLO, COMPETENCIA_EXEMPLO);
  expect(r.resolvidos).toHaveLength(1);
  // ANCORA: nao e o "3" antigo -- o item resolvido carrega a quantidade FRESCA.
  expect(r.resolvidos[0]!.quantidade).toBe(0);
  expect(r.resolvidos[0]!.rotulo.startsWith('0 ')).toBe(true);
});

test('fix1 (achado 1): diminuiu e aumentou continuam na mensagem viva -- nao ficam "resolvido" nem "nova"', () => {
  const f = fontes();
  const cinco: ItemDoHoje[] = [{ id: 'contas.pagar_vencidos', quantidade: 5, valor_cent: null, referencia: null }];
  const tres: ItemDoHoje[] = [{ id: 'contas.pagar_vencidos', quantidade: 3, valor_cent: null, referencia: null }];
  const primeira = transicaoDaFaixa(null, cinco, f, HOJE_EXEMPLO, COMPETENCIA_EXEMPLO);
  const segunda = transicaoDaFaixa(primeira.memoria, tres, f, HOJE_EXEMPLO, COMPETENCIA_EXEMPLO);
  expect(segunda.mensagem).toContain('caiu de 5 para 3');
  // ANCORA: "diminuiu" nao e "zerou" nem "entrou" -- nao entra em resolvidos/novas.
  expect(segunda.resolvidos).toEqual([]);
  expect(segunda.novas.size).toBe(0);
  const sete: ItemDoHoje[] = [{ id: 'contas.pagar_vencidos', quantidade: 7, valor_cent: null, referencia: null }];
  const terceira = transicaoDaFaixa(segunda.memoria, sete, f, HOJE_EXEMPLO, COMPETENCIA_EXEMPLO);
  expect(terceira.mensagem).toContain('subiu de 3 para 7');
});

test('fix1 (achado 1): o numero do item e odometro (NumeroVivo), nao rotulo em texto seco', () => {
  const html = renderizar(createElement(VistaDaFaixa, propsDaVista()));
  const item = html.match(/data-item-do-hoje="contas\.pagar_vencidos"[\s\S]*?<\/li>/)?.[0];
  expect(item).toBeDefined();
  // ANCORA: sem odometro, este item existe mas nao teria data-odometro.
  expect(item).toContain('data-odometro');
});

test('fix2 (achado 2): placar pendente + refresh identico -- precisaGravarPlacar continua "true" (reenvia)', () => {
  const salvo = null; // a mutate anterior falhou: nada foi confirmado no servidor.
  const pendentes = { vistas: ['contas.pagar_vencidos'] as const, zeradas: [] as const };
  expect(precisaGravarPlacar(salvo, HOJE_EXEMPLO, pendentes)).toBe(true);
  // "refresh identico": a RPC de resumo voltou com as MESMAS quantidades e o
  // placar AINDA nao foi confirmado -- tem de continuar pedindo para reenviar.
  expect(precisaGravarPlacar(salvo, HOJE_EXEMPLO, pendentes)).toBe(true);
});

test('fix2 (achado 2): tripwire -- o efeito depende de algo alem da "chave" de quantidades', () => {
  const src = readFileSync(join(process.cwd(), 'src', 'features', 'empresa', 'components', 'painel', 'FaixaHoje.tsx'), 'utf8');
  // ANCORA: se a dependencia fosse SO [chave, faixa.carregando, hoje, competencia],
  // um refresh com o MESMO dado nunca reexecutaria o efeito e o placar pendente
  // nunca reenviaria (o bug do achado 2). `atualizadoEm` e o sinal de rodada
  // concluida que nao depende do dado ter mudado.
  expect(src).toContain('atualizadoEm');
  expect(src).toMatch(/\}, \[chave, ultimaRodada, faixa\.carregando, hoje, competencia\]\);/);
});

test('fix3 (achado 3): tripwire -- o container chama a pura e manda o placar acumulado ao registrar', () => {
  const src = readFileSync(join(process.cwd(), 'src', 'features', 'empresa', 'components', 'painel', 'FaixaHoje.tsx'), 'utf8');
  expect(src).toContain('transicaoDaFaixa(memoria.current, todas, fontes, hoje, competencia)');
  expect(src).toContain('registrar.mutate(aEnviar');
});

test('fix4 (achado 4, a11y): duas mensagens iguais mudam o DOM -- o marcador invisivel cresce a cada fala', () => {
  const msg = 'Faixa Hoje: resolvido em Suporte, chamados com SLA estourado.';
  const a = reforcarMensagem(msg, 0);
  const b = reforcarMensagem(msg, a.contador);
  // ANCORA: mesmo texto-base, saida DIFERENTE -- o leitor reanuncia.
  expect(a.mensagem).not.toBe(b.mensagem);
  expect(a.mensagem.startsWith(msg)).toBe(true);
  expect(b.mensagem.startsWith(msg)).toBe(true);
  expect(reforcarMensagem('', 5)).toEqual({ mensagem: '', contador: 5 });
});

// ── Fix round 2 (re-revisão Codex; achados 2 e 4 do round 1 ficaram ENDEREÇADOS) ──

test('fix1 round2 (achado 1): vazia com um resolvido em exibicao -- ele aparece e o vazio NAO; sem resolvidos, o vazio aparece', () => {
  const base = propsDaVista();
  const resolvido = { ...base.trilhas[0]!.itens[0]!, quantidade: 0 }; // trilha 'atrasado'
  const trilhasVazias = base.trilhas.map((t) => ({ ...t, itens: [], filas: 0 }));

  const comResolvido = renderizar(createElement(VistaDaFaixa, {
    ...base, carregando: false, vazia: true, trilhas: trilhasVazias, resolvidos: [resolvido],
  }));
  // ANCORA: o resolvido aparece na trilha dele -- e o texto do vazio NAO.
  expect(comResolvido).toContain(`data-resolvido="${resolvido.id}"`);
  expect(comResolvido).toContain('✓ resolvido');
  expect(comResolvido).not.toContain('Nada pedindo ação hoje.');

  const semResolvido = renderizar(createElement(VistaDaFaixa, {
    ...base, carregando: false, vazia: true, trilhas: trilhasVazias, resolvidos: [],
  }));
  expect(semResolvido).toContain('Nada pedindo ação hoje.');
  expect(semResolvido).not.toContain('data-resolvido');
});

test('fix2 round2 (achado 2): pendentesAposEnvio -- sucesso limpa SO o enviado; falha mantem tudo', () => {
  const pendentes = { vistas: ['contas.pagar_vencidos', 'contas.pagar_7d'] as const, zeradas: ['contas.pagar_7d'] as const };
  const enviado = { vistas: ['contas.pagar_vencidos', 'contas.pagar_7d'] as const, zeradas: ['contas.pagar_7d'] as const };
  // ANCORA: sucesso com o MESMO conjunto enviado -- fica tudo limpo.
  expect(pendentesAposEnvio(pendentes, enviado, true)).toEqual({ vistas: [], zeradas: [] });
  // Falha NAO apaga nada -- o defeito exato do achado: trocar `onError` por
  // `onSuccess` ao limpar faria este caso voltar `{ vistas: [], zeradas: [] }`.
  expect(pendentesAposEnvio(pendentes, enviado, false)).toEqual(pendentes);
  // Sucesso limpa SO o que foi enviado -- o que chegou depois (entre o envio
  // e a resposta) fica pendente.
  const comChegadaNova = { vistas: ['contas.pagar_vencidos', 'suporte.sla_estourado'] as const, zeradas: [] as const };
  const parcial = pendentesAposEnvio(comChegadaNova, enviado, true);
  expect(parcial).toEqual({ vistas: ['suporte.sla_estourado'], zeradas: [] });
});

test('fix2 round2 (achado 2): tripwire -- o container chama a pura no onSuccess E no onError', () => {
  const src = readFileSync(join(process.cwd(), 'src', 'features', 'empresa', 'components', 'painel', 'FaixaHoje.tsx'), 'utf8');
  expect(src).toContain('pendentesAposEnvio(');
  // ANCORA: se so o onSuccess chamasse a pura, uma falha limparia por fora
  // dela (ou nao limparia nada) e este par de citacoes literais nao bateria.
  expect(src).toContain('onSuccess: () => aplicarEnvio(true)');
  expect(src).toContain('onError: () => aplicarEnvio(false)');
});
