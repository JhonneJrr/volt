CAM = 'app/tests/migration-0062.spec.ts'
s = open(CAM, encoding='utf-8').read()


def sub1(texto, alvo, novo, rotulo):
    n = texto.count(alvo)
    if n != 1:
        raise SystemExit('ANCORA %s aparece %d vezes' % (rotulo, n))
    return texto.replace(alvo, novo)


# -- `darf_observacao` entra no tipo e na leitura ----------------------------

s = sub1(
    s,
    """  tributo: string;
  darf: string | null;
  geracao: string;
};""",
    """  tributo: string;
  darf: string | null;
  darf_observacao: string | null;
  geracao: string;
};""",
    'tipo Retencao')

s = sub1(
    s,
    """            t.origem_metadata ->> 'darf'    as darf,
            t.origem_metadata ->> 'geracao' as geracao""",
    """            t.origem_metadata ->> 'darf'    as darf,
            t.origem_metadata ->> 'darf_observacao' as darf_observacao,
            t.origem_metadata ->> 'geracao' as geracao""",
    'select de retencoesDa')

# -- caso 4 ganha a segunda metade do DARF ----------------------------------

s = sub1(
    s,
    """  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);
  const cliente = await clienteComDocumento(db, c.espaco, 'Padaria Central PJ', { tipo: 'cnpj' });
  const venc = await dia(db, 10);""",
    """  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  //  A vigencia comeca no mes passado para caber a SEGUNDA, que entra hoje na
  // metade do DARF de 1% -- duas vigencias no mesmo dia colidiriam em
  // `uq_parametros_fiscais_vigencia`.
  await semearParametros(db, c.espaco, { vigenciaExpr: `current_date - interval '30 days'` });
  const cliente = await clienteComDocumento(db, c.espaco, 'Padaria Central PJ', { tipo: 'cnpj' });
  const venc = await dia(db, 10);""",
    'fixture do caso 4')

s = sub1(
    s,
    """  expect(irrf.valor).toBe('150.00');
  expect(irrf.darf).toBe('1708');
  expect(csrf.valor).toBe('465.00');
  expect(csrf.darf).toBe('5952');
});""",
    """  expect(irrf.valor).toBe('150.00');
  expect(csrf.valor).toBe('465.00');
  expect(csrf.darf).toBe('5952');

  //  O DARF DO IRRF, NAS DUAS METADES -- e e a DIFERENCA entre elas que e a
  // regra. O codigo 1708 e dos SERVICOS PROFISSIONAIS (RIR/2018 art. 714), que
  // retem 1,5%.
  expect(irrf.darf).toBe('1708');
  expect(irrf.darf_observacao).toBeNull();

  //  A OUTRA METADE: com `irrf_aliquota = 0.01` -- os servicos do art. 716
  // (limpeza, vigilancia, locacao de mao de obra) -- o codigo NAO e 1708, e o
  // que se grava e o NULO mais a frase. Um codigo errado nao e um palpite: e
  // uma afirmacao falsa que o 11.5 leria como verdade na hora de compensar.
  await semearParametros(db, c.espaco, {
    vigenciaExpr: `current_date`,
    irrfAliquota: 0.01,
  });
  await emitir(db, c, c.dono, {
    cliente,
    avulsos: [{ descricao: 'Limpeza predial', valor: 10000 }],
  });
  const ret2 = await retencoesDa(db, await faturaPorNumero(db, c, 2));
  const irrf2 = ret2.find((x) => x.tributo === 'irrf')!;
  const csrf2 = ret2.find((x) => x.tributo === 'csrf')!;
  expect(irrf2.valor).toBe('100.00');
  expect(irrf2.darf).toBeNull();
  expect(irrf2.darf_observacao).toBe('confirme o código do DARF com o contador');
  //  E O CSRF NAO MUDA -- o 5952 nao depende de aliquota nenhuma. Sem esta
  // linha, um `darf` nulo em TODA retencao passaria nas duas de cima.
  expect(csrf2.darf).toBe('5952');
  expect(csrf2.darf_observacao).toBeNull();
});""",
    'segunda metade do caso 4')

# -- caso 40 -----------------------------------------------------------------

CASO40 = """

// ── caso 40 (fora da spec -- achado na revisao da T5) ───────────────────────

test('caso 40: a base por titulo e a soma dos itens JA ARREDONDADOS -- previa e emissao nao divergem por sub-centavo', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });
  const v1 = await dia(db, 10);
  const v2 = await dia(db, 40);

  //  DOIS GRUPOS DE SUB-CENTAVO CUJOS ERROS SE CANCELAM NO TOTAL, e e por isso
  // que este caso existe: `montar_linhas_de_fatura` NAO arredonda o avulso
  // (0060:993, ao contrario do pro rata em 959), entao a emissao soma valores
  // JA arredondados pela coluna `fatura_itens.valor numeric(14,2)` e a previa
  // somaria os crus.
  //   Grupo 1 (venc. v1): 1000,005 + 1000,005
  //     item a item -> 1000,01 + 1000,01 = 2000,02
  //     somando cru -> round(2000,010)   = 2000,01      erro +0,01
  //   Grupo 2 (venc. v2): 1000,004 + 1000,004
  //     item a item -> 1000,00 + 1000,00 = 2000,00
  //     somando cru -> round(2000,008)   = 2000,01      erro -0,01
  //   NO TOTAL os dois se cancelam -- 4000,02 pelos dois caminhos --, entao a
  // conferencia do passo 7 (55000) PASSA e a divergencia por grupo fica MUDA.
  // E divergencia de BASE, que e a base da retencao: a tela prometeria um
  // liquido e o caixa entregaria outro.
  const avulsos = [
    { descricao: 'A1', valor: 1000.005, vencimento: v1 },
    { descricao: 'A2', valor: 1000.005, vencimento: v1 },
    { descricao: 'B1', valor: 1000.004, vencimento: v2 },
    { descricao: 'B2', valor: 1000.004, vencimento: v2 },
  ];

  const previa = await previaDeFatura(db, c, c.dono, {
    cliente,
    avulsos,
    vencimentoExpr: `date '${v1}'`,
  });
  await emitir(db, c, c.dono, { cliente, avulsos, vencimentoExpr: `date '${v1}'` });
  const fatura = await faturaPorNumero(db, c, 1);
  const gravado = await tributosDa(db, fatura);

  //  A ANCORA DE QUE A ARMADILHA ESTA ARMADA -- sem ela o caso passaria sobre
  // um arranjo em que os dois caminhos coincidem por acaso.
  const { rows: grupos } = await db.query<{ venc: string; base: string }>(
    `select fi.vencimento::text as venc, sum(fi.valor)::text as base
       from public.fatura_itens fi where fi.fatura_id = $1
      group by fi.vencimento order by fi.vencimento`,
    [fatura],
  );
  expect(grupos.map((g) => g.base)).toEqual(['2000.02', '2000.00']);
  const { rows: tot } = await db.query<{ t: string }>(
    `select total::text as t from public.faturas where id = $1`,
    [fatura],
  );
  // O TOTAL BATE: a conferencia do passo 7 nao tem o que reclamar.
  expect(tot[0].t).toBe('4000.02');

  //  E AS DUAS PORTAS CONCORDAM LINHA A LINHA, inclusive na BASE de cada
  // vencimento. Sem o `round` de dentro, a previa diria 2000,01 nos DOIS.
  expect(comparavel(previa.tributos)).toEqual(comparavel(gravado));
  const csrfPrevia = tributosDe(previa.tributos, 'csrf').sort((a, b) =>
    String(a.vencimento).localeCompare(String(b.vencimento)),
  );
  expect(csrfPrevia.map((l) => l.base)).toEqual(['2000.02', '2000.00']);
  expect(previa.cab.liquido_previsto).toBe(await liquidoGravado(db, fatura));
});
"""

s = s.rstrip('\n') + '\n' + CASO40

open(CAM, 'w', encoding='utf-8', newline='\n').write(s)
print('ok')
