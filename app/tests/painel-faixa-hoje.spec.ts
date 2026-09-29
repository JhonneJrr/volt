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
  proximoEstadoDaFaixa,
  reforcarMensagem,
  transicaoDaFaixa,
} from '../src/features/empresa/components/painel/modeloDaFaixa';
import { montarFaixa, placarDoDia, precisaGravarPlacar } from '../src/features/empresa/components/painel/reguaDoHoje';
import { VistaDaFaixa } from '../src/features/empresa/components/painel/vistas/VistaDaFaixa';
import { ItemDoHoje as VistaDoItemDoHoje } from '../src/features/empresa/components/painel/ItemDoHoje';
import type { ItemExibido } from '../src/features/empresa/components/painel/modeloDaFaixa';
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
  //  B2: os dois numeros do placar sao <span class="odo">; o texto corrido continua o mesmo.
  expect(html.replace(/<[^>]+>/g, '')).toContain('1 de 3 filas resolvidas');
  // ANCORA: e a celula zerada fica marcada (a cor da trilha vira verde so nela).
  expect(html).toMatch(/data-zerada="true"/);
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

test('fix2 (achado 2): tripwire -- a rodada (e o efeito do placar) nao depende so da "chave" de quantidades', () => {
  const src = readFileSync(join(process.cwd(), 'src', 'features', 'empresa', 'components', 'painel', 'FaixaHoje.tsx'), 'utf8');
  // ANCORA: se `rodadaId` fosse SO `chave`, um refresh com o MESMO dado nunca
  // trocaria de rodada e o placar pendente nunca reenviaria (o bug do achado
  // 2). `atualizadoEm` e o sinal de rodada concluida que nao depende do dado
  // ter mudado -- e o efeito do placar depende de `estado.rodadaId`, que o
  // incorpora.
  expect(src).toContain('atualizadoEm');
  expect(src).toContain('const rodadaId = `${chave}::${ultimaRodada}`;');
  expect(src).toMatch(/\}, \[estado\.rodadaId\]\);/);
});

test('fix3 (achado 3): tripwire -- o container chama a pura e manda o placar acumulado ao registrar', () => {
  const src = readFileSync(join(process.cwd(), 'src', 'features', 'empresa', 'components', 'painel', 'FaixaHoje.tsx'), 'utf8');
  // Fix round 4: a chamada mudou de `transicaoDaFaixa(...)` direto para
  // `proximoEstadoDaFaixa(...)` (o passo inteiro, ver achado 1 do round 4).
  expect(src).toContain('proximoEstadoDaFaixa(rodadaId, memoria.current, todas, fontes, hoje, competencia, menos)');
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

// ── Fix round 3 (re-revisão Codex; achado 3 ENDEREÇADO, achado 1 parcial -- ordem de render) ──

function fonteUnica(quantidade: number) {
  return [
    {
      modulo: 'contas' as const,
      estado: 'pronto' as const,
      dados: resumoDeContasExemplo(),
      pendencias: [
        {
          id: 'contas.pagar_vencidos' as const,
          quantidade,
          valor_cent: quantidade > 0 ? 1_487_040 : 0,
          referencia: quantidade > 0 ? '2026-09-10' : null,
        },
      ],
    },
  ];
}

test('fix1 round3 (achado 1): 3->0 com uma pendencia so -- grade com o resolvido, nao o vazio (decisao de CONTEUDO, nao so de UI)', () => {
  const antes = fonteUnica(3);
  const faixaAntes = montarFaixa(antes);
  // ANCORA: com 1 pendencia (3), a faixa NAO estava vazia.
  expect(faixaAntes.vazia).toBe(false);

  const memoriaAntes = transicaoDaFaixa(null, antes[0]!.pendencias, antes, HOJE_EXEMPLO, COMPETENCIA_EXEMPLO).memoria;

  const depois = fonteUnica(0);
  const faixaDepois = montarFaixa(depois);
  // "vazia" SOZINHA diria vazio -- a UNICA pendencia da faixa zerou.
  expect(faixaDepois.vazia).toBe(true);

  const transicaoDepois = transicaoDaFaixa(memoriaAntes, depois[0]!.pendencias, depois, HOJE_EXEMPLO, COMPETENCIA_EXEMPLO);
  expect(transicaoDepois.resolvidos).toHaveLength(1);
  expect(transicaoDepois.resolvidos[0]!.quantidade).toBe(0);

  // A decisao final: as DUAS peças (vazia + resolvido) vem da MESMA chamada
  // de dados -- e por isso podem estar disponiveis no MESMO render. Se o
  // contêiner calculasse `resolvidos` um render depois (dentro de um
  // `useEffect`), o commit que o usuario ve primeiro teria `vazia=true` e
  // `resolvidos=[]` -- exatamente o `mostraVazio` abaixo, mas errado.
  const mostraVazio = faixaDepois.vazia && transicaoDepois.resolvidos.length === 0;
  expect(mostraVazio).toBe(false);
});

test('fix1 round3 (achado 1): tripwire -- a transicao roda ANTES do primeiro useEffect (nao preenche "resolvidos" dentro dele)', () => {
  const src = readFileSync(join(process.cwd(), 'src', 'features', 'empresa', 'components', 'painel', 'FaixaHoje.tsx'), 'utf8');
  // Fix round 4: a chamada mudou de `transicaoDaFaixa(...)` direto para
  // `proximoEstadoDaFaixa(...)` (o passo inteiro, ver achado 1 do round 4).
  const indiceDaChamada = src.indexOf('proximoEstadoDaFaixa(rodadaId, memoria.current, todas, fontes, hoje, competencia, menos)');
  const indiceDoPrimeiroEfeito = src.indexOf('useEffect(');
  expect(indiceDaChamada).toBeGreaterThan(-1);
  expect(indiceDoPrimeiroEfeito).toBeGreaterThan(-1);
  // ANCORA: se a chamada da pura estivesse DENTRO de um useEffect, o texto
  // `useEffect(` que a envolve apareceria ANTES dela no arquivo -- aqui ela
  // precisa vir ANTES do primeiro `useEffect(` (calculada no corpo da
  // funcao, durante o render, nunca dentro de um efeito).
  expect(indiceDaChamada).toBeLessThan(indiceDoPrimeiroEfeito);
});

// ── Fix round 4 (re-revisão Codex; achado 1: o resultado da transicao tem ──
// ──   de chegar ao setEstado, nao so ficar na posicao certa; achado 2: ──
// ──   "menos" (prefers-reduced-motion) nunca arma as flags de exibicao) ──

test('fix1 round4 (achado 1): a pura devolve o passo inteiro -- resolvido chega ao estado com a quantidade fresca (0)', () => {
  const antes = fonteUnica(3);
  const passo1 = proximoEstadoDaFaixa('rodada-1', null, antes[0]!.pendencias, antes, HOJE_EXEMPLO, COMPETENCIA_EXEMPLO, false);
  const depois = fonteUnica(0);
  const passo2 = proximoEstadoDaFaixa('rodada-2', passo1.memoria, depois[0]!.pendencias, depois, HOJE_EXEMPLO, COMPETENCIA_EXEMPLO, false);
  expect(passo2.estado.rodadaId).toBe('rodada-2');
  expect(passo2.estado.mostrarResolvidos).toBe(true);
  expect(passo2.estado.transicao?.resolvidos).toHaveLength(1);
  // ANCORA: e a quantidade FRESCA (0), nao a antiga (3) -- mesma prova do
  // round 1/3, agora contra o retorno que vai DIRETO ao setEstado.
  expect(passo2.estado.transicao?.resolvidos[0]!.quantidade).toBe(0);
});

test('fix1 round4 (achado 1): tripwire -- o RETORNO da pura chega ao setEstado, nao uma variavel que uma mutacao possa descartar', () => {
  const src = readFileSync(join(process.cwd(), 'src', 'features', 'empresa', 'components', 'painel', 'FaixaHoje.tsx'), 'utf8');
  const indiceDaChamada = src.indexOf('proximoEstadoDaFaixa(rodadaId, memoria.current, todas, fontes, hoje, competencia, menos)');
  const indiceDoSetEstado = src.indexOf('setEstado(proximo.estado)');
  const indiceDoPrimeiroEfeito = src.indexOf('useEffect(');
  expect(indiceDaChamada).toBeGreaterThan(-1);
  expect(indiceDoSetEstado).toBeGreaterThan(-1);
  expect(indiceDoPrimeiroEfeito).toBeGreaterThan(-1);
  // ANCORA: a mutacao do achado (`void r` no lugar do `setEstado({...})` do
  // round anterior) mantinha a POSICAO da chamada da pura intacta -- por
  // isso a prova exige as DUAS citacoes literais (a chamada da pura E o
  // `setEstado` que usa o retorno dela, pela mesma variavel `proximo`), as
  // duas antes do primeiro `useEffect(` e o `setEstado` depois da chamada.
  expect(indiceDaChamada).toBeLessThan(indiceDoPrimeiroEfeito);
  expect(indiceDoSetEstado).toBeLessThan(indiceDoPrimeiroEfeito);
  expect(indiceDoSetEstado).toBeGreaterThan(indiceDaChamada);
});

test('fix2 round4 (achado 2): "menos" e entrada da pura -- false arma quando ha transicao, true NUNCA arma (troca seca)', () => {
  const antes = fonteUnica(3);
  const depois = fonteUnica(0);

  const p1False = proximoEstadoDaFaixa('r1', null, antes[0]!.pendencias, antes, HOJE_EXEMPLO, COMPETENCIA_EXEMPLO, false);
  const p2False = proximoEstadoDaFaixa('r2', p1False.memoria, depois[0]!.pendencias, depois, HOJE_EXEMPLO, COMPETENCIA_EXEMPLO, false);
  expect(p2False.estado.mostrarResolvidos).toBe(true);

  const p1True = proximoEstadoDaFaixa('r1', null, antes[0]!.pendencias, antes, HOJE_EXEMPLO, COMPETENCIA_EXEMPLO, true);
  const p2True = proximoEstadoDaFaixa('r2', p1True.memoria, depois[0]!.pendencias, depois, HOJE_EXEMPLO, COMPETENCIA_EXEMPLO, true);
  // ANCORA: com menos=true, NENHUMA flag arma -- mesmo com a MESMA transicao
  // (o dado de resolvidos e igual nos dois casos; so a flag de exibicao muda).
  expect(p2True.estado.mostrarResolvidos).toBe(false);
  expect(p2True.estado.mostrarNovas).toBe(false);
  expect(p2True.estado.mostrarTravessias).toBe(false);
  expect(p2True.estado.transicao?.resolvidos).toEqual(p2False.estado.transicao?.resolvidos);
});

test('fix2 round4 (achado 2): uma transicao ocorrida com "menos" ligado nao tem flag para reaparecer quando a preferencia desliga', () => {
  // Reproduz o cenario do achado: a rodada que zera a pendencia acontece com
  // `menos=true` (preferencia ligada). A flag nasce falsa NESTA rodada -- nao
  // existe estado armado esperando um `useEffect` reagir a troca de `menos`
  // depois. Sem uma rodada NOVA, nao ha como a UI reexibir nada.
  const antes = fonteUnica(3);
  const passo1 = proximoEstadoDaFaixa('r1', null, antes[0]!.pendencias, antes, HOJE_EXEMPLO, COMPETENCIA_EXEMPLO, true);
  const depois = fonteUnica(0);
  const passo2 = proximoEstadoDaFaixa('r2', passo1.memoria, depois[0]!.pendencias, depois, HOJE_EXEMPLO, COMPETENCIA_EXEMPLO, true);
  expect(passo2.estado.transicao?.resolvidos).toHaveLength(1); // o dado existe...
  expect(passo2.estado.mostrarResolvidos).toBe(false); // ...mas nada foi armado para mostrar.
});

test('onda final #3 (D9): ItemDoHoje com "menos movimento" aparece PRONTO -- sem opacidade 0 pendurada no atraso da cascata', () => {
  const item: ItemExibido = {
    id: 'contas.pagar_vencidos', trilha: 'em_risco', area: 'Contas', codigo: '12.4', caminho: 'ABRIR FILA › Contas',
    rotulo: '3 títulos a pagar vencidos', restoDoRotulo: 'títulos a pagar vencidos', valor: null,
    nome: '3 títulos a pagar vencidos. Abrir fila', destino: '/empresa/contas?faixa=vencidos', quantidade: 3,
  };
  const props = { item, indice: 3, nova: false, resolvido: false, atravessou: null };
  // Sem "menos": a entrada nasce em opacidade 0 (whileInView ainda nao rodou
  // no servidor) -- e o de sempre.
  const semMenos = renderizar(createElement(VistaDoItemDoHoje, props), { menosMovimento: false });
  expect(semMenos).toMatch(/style="opacity:0/);
  // ANCORA da regressao (achado do Codex): com "menos", a MotionConfig sozinha
  // so cortaria o `y` -- sem o gate desta pura, a opacidade 0 e o atraso da
  // cascata (indice=3 -> 180ms) continuariam presos aqui. O item tem de
  // nascer PRONTO (sem opacity:0 no style inicial).
  const comMenos = renderizar(createElement(VistaDoItemDoHoje, props), { menosMovimento: true });
  expect(comMenos).not.toMatch(/style="opacity:0/);
});
