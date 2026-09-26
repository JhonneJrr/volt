import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, erroDe } from './helpers/pglite-rls';
import { espacoComTresAtores } from './helpers/hierarquia-fabricas';
import type { TresAtores } from './helpers/hierarquia-fabricas';

type Pg = import('@electric-sql/pglite').PGlite;

/**
 * A politica de SLA PADRAO do espaco -- ela ja existe. MEDIDO em 22/09: o
 * gatilho `trg_semear_suporte_do_espaco` (0064:4672-4674) e
 * `after insert on public.espacos`, e semeia o calendario de expediente, a
 * politica padrao e as quatro metas dela. Como `espacoComTresAtores` insere
 * direto em `public.espacos`, o cenario ja nasce com tudo isso -- nao ha o que
 * semear, so o que achar.
 */
async function politicaPadraoDo(db: Pg, a: TresAtores): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `select id from public.politicas_sla where espaco_id = $1 and padrao`,
    [a.espaco],
  );
  if (rows.length !== 1) throw new Error('o espaco nao nasceu com politica de SLA padrao');
  return rows[0].id;
}

/**
 * Um contrato qualquer do espaco. `consumo_de_horas` devolve
 * `{"tem_pacote": false}` quando `horas_franquia_periodo` e nula (0064:2246-2248)
 * -- e isso basta como ancora positiva: o que se prova aqui e que ela RESPONDE
 * para quem tem `ver_suporte` e LEVANTA para quem nao tem, nao o calculo de
 * horas (que `suporte.spec.ts` ja cobre).
 */
async function semearContrato(db: Pg, a: TresAtores): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.contratos (espaco_id, cliente_id, setor_id, criado_por, titulo, valor_periodo)
     values ($1, $2, $3, $4, 'Contrato de teste', 1000) returning id`,
    [a.espaco, a.cliente, a.setor, a.dono],
  );
  return rows[0].id;
}

test('12.5: posicao_de_caixa recusa com 42501 quem nao tem `ver_contas`', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme rpc caixa', ver: 'ver_contas' });

  // ANCORA POSITIVA: quem TEM o verbo recebe a linha da conta.
  const comVerbo = await comoUsuario(db, a.comVer, async () => {
    const { rows } = await db.query<{ conta_id: string }>(
      `select conta_id from public.posicao_de_caixa($1)`, [a.espaco],
    );
    return rows.length;
  });
  expect(comVerbo).toBe(1);

  // E quem nao tem leva 42501 -- aqui a RPC LEVANTA, porque e `security
  // definer` e a RLS nao a alcanca.
  //  O CODIGO SOZINHO NAO SEPARA A GUARDA NOVA DA VELHA, e e por isso que a
  // mensagem tambem entra: `posicao_de_caixa` ja levantava 42501 por outros
  // motivos, entao `code === '42501'` ficaria verde com a perna do BLOCO D
  // apagada. So a guarda do verbo escreve `ver_contas` na mensagem -- mesma
  // forma dos casos de Suporte/Faturamento abaixo e de 0068-agregacoes:460-461.
  const erro = await comoUsuario(db, a.semVer, () =>
    erroDe(() => db.query(`select * from public.posicao_de_caixa($1)`, [a.espaco])),
  );
  expect(erro.code).toBe('42501');
  expect(erro.message).toContain('ver_contas');
  await db.close();
});

test('12.1: titulos_por_faixa e projecao_de_caixa recusam sem `ver_contas`', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme rpc faixa', ver: 'ver_contas' });

  // ANCORA POSITIVA: as duas respondem para quem tem o verbo.
  const ok = await comoUsuario(db, a.comVer, async () => {
    await db.query(`select * from public.titulos_por_faixa($1, 'saida')`, [a.espaco]);
    await db.query(`select * from public.projecao_de_caixa($1, 4)`, [a.espaco]);
    return true;
  });
  expect(ok).toBe(true);

  const e1 = await comoUsuario(db, a.semVer, () =>
    erroDe(() => db.query(`select * from public.titulos_por_faixa($1, 'saida')`, [a.espaco])),
  );
  const e2 = await comoUsuario(db, a.semVer, () =>
    erroDe(() => db.query(`select * from public.projecao_de_caixa($1, 4)`, [a.espaco])),
  );
  // O CODIGO E A MENSAGEM, pelo motivo do caso acima: so a guarda do BLOCO D
  // nomeia `ver_contas`, e e isso que distingue este 42501 dos outros.
  expect(e1.code).toBe('42501');
  expect(e1.message).toContain('ver_contas');
  expect(e2.code).toBe('42501');
  expect(e2.message).toContain('ver_contas');
  await db.close();
});

test('12.5: as tres RPCs de caixa continuam recusando espaco NULO com 22023 (doutrina do nulo)', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme rpc nulo', ver: 'ver_contas' });

  // ANCORA POSITIVA: com o espaco preenchido, quem tem o verbo passa.
  const ok = await comoUsuario(db, a.comVer, async () => {
    await db.query(`select * from public.posicao_de_caixa($1)`, [a.espaco]);
    return true;
  });
  expect(ok).toBe(true);

  // A guarda de NULO vem PRIMEIRO: se ela viesse depois da guarda de verbo,
  // `null in (select ...)` seria NULL, `if not NULL` nao entraria no ramo e a
  // funcao seguiria com espaco nulo -- o molde do fail-open medido em 09/09.
  for (const chamada of [
    'select * from public.posicao_de_caixa(null)',
    "select * from public.titulos_por_faixa(null, 'saida')",
    'select * from public.projecao_de_caixa(null, 4)',
  ]) {
    const erro = await comoUsuario(db, a.comVer, () => erroDe(() => db.query(chamada)));
    expect(erro.code, chamada).toBe('22023');
  }
  await db.close();
});

test('12.1: saldo_efetivado_da_conta FILTRA -- devolve 0 sem `ver_contas`, e nao levanta', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme rpc saldo', ver: 'ver_contas' });
  await db.query(`update public.contas set saldo_inicial = 250 where id = $1`, [a.conta]);

  const ler = (uid: string) =>
    comoUsuario(db, uid, async () => {
      const { rows } = await db.query<{ saldo: string }>(
        `select public.saldo_efetivado_da_conta($1, date '2026-12-31')::text as saldo`,
        [a.conta],
      );
      return Number(rows[0].saldo);
    });

  // ANCORA POSITIVA: quem tem o verbo ve os 250 -- a funcao responde de verdade.
  expect(await ler(a.dono)).toBe(250);
  expect(await ler(a.comVer)).toBe(250);
  // E quem nao tem recebe 0, sem erro: ela e o ESPELHO da policy, e policy
  // filtra. Ver o comentario da 0068:703.
  expect(await ler(a.semVer)).toBe(0);
  await db.close();
});

test('8.6/10.5: as TRES RPCs de Suporte e Faturamento recusam sem o verbo do modulo', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme rpc suporte', ver: 'ver_suporte' });
  const politica = await politicaPadraoDo(db, a);
  const contrato = await semearContrato(db, a);

  // QUEM SEPARA A GUARDA NOVA DA VELHA E A MENSAGEM, NAO O SQLSTATE. As tres
  // RPCs ja levantavam `42501` por outros motivos (vinculo; e, na terceira, a
  // alcada `faturar` de 0064:2660-2663), entao `code === '42501'` sozinho passa
  // verde com a perna nova apagada. Por isso cada assercao negativa afere o
  // codigo E o NOME DO VERBO na mensagem -- `ver_suporte` / `ver_faturamento`,
  // que so a guarda do BLOCO D escreve. As mensagens velhas ("voce nao participa
  // desta empresa", "voce nao tem alcada para emitir faturas nesta empresa") nao
  // citam verbo nenhum, entao nao ha como confundir.
  //  O ator negativo e o cargo SIMPLES, sem o `ver_` do modulo e sem a alcada
  // velha: cargo semeado torto (acao sem o `ver`) e gambiarra de teste -- o
  // gatilho de coerencia da Task 7 existe justamente para esse cargo nao
  // existir, e desliga-lo para semear provaria a RPC num estado que o produto
  // nao alcanca.

  // -- `previa_de_vencimentos` e `consumo_de_horas` ---------------------------
  const okSuporte = await comoUsuario(db, a.comVer, async () => {
    await db.query(`select public.previa_de_vencimentos($1, now())`, [politica]);
    await db.query(`select public.consumo_de_horas($1, date '2026-02-01')`, [contrato]);
    return true;
  });
  expect(okSuporte).toBe(true); // ANCORA POSITIVA: com `ver_suporte`, as duas respondem.

  const e1 = await comoUsuario(db, a.semVer, () =>
    erroDe(() => db.query(`select public.previa_de_vencimentos($1, now())`, [politica])),
  );
  const e2 = await comoUsuario(db, a.semVer, () =>
    erroDe(() => db.query(`select public.consumo_de_horas($1, date '2026-02-01')`, [contrato])),
  );
  expect(e1.code).toBe('42501');
  expect(e1.message).toContain('ver_suporte');
  expect(e2.code).toBe('42501');
  expect(e2.message).toContain('ver_suporte');

  // -- `horas_a_faturar` -----------------------------------------------------
  // ANCORA POSITIVA: o DONO. Ele nao tem cargo nenhum, e passa pelas quatro
  // guardas vigentes e pela nova: `espacos_onde_posso` curto-circuita para dono
  // (0032:108-109) e `posso_no_setor` tem a perna `espacos_meus_como_dono`
  // (0060:604-606). Nenhum cargo do cenario tem `ver_faturamento`, entao o dono
  // e a unica ancora honesta aqui.
  const okFat = await comoUsuario(db, a.dono, async () => {
    await db.query(`select public.horas_a_faturar($1)`, [a.espaco]);
    return true;
  });
  expect(okFat).toBe(true);

  // E o cargo sem `ver_faturamento` leva 42501 DA GUARDA NOVA -- a mensagem
  // nomeia o verbo. A ordem do BLOCO D (guarda nova ANTES da alcada velha) e o
  // que garante que seja esta a que levanta.
  const e3 = await comoUsuario(db, a.semVer, () =>
    erroDe(() => db.query(`select public.horas_a_faturar($1)`, [a.espaco])),
  );
  expect(e3.code).toBe('42501');
  expect(e3.message).toContain('ver_faturamento');
  await db.close();
});

test('3.5: as nove funcoes carregam o marcador `-- 0071 ` e nao viraram sobrecarga', async () => {
  const db = await bancoComMigrationsReais();
  const NOMES = [
    'saldo_efetivado_da_conta', 'posicao_de_caixa', 'titulos_por_faixa',
    'projecao_de_caixa', 'previa_de_vencimentos', 'consumo_de_horas',
    'horas_a_faturar', 'comissoes_do_espaco', 'periodos_a_fechar',
  ];
  const { rows } = await db.query<{ proname: string; n: number; marcada: boolean }>(
    `select p.proname,
            count(*)::int as n,
            bool_and(p.prosrc like '%-- 0071 %') as marcada
       from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
      where ns.nspname = 'public' and p.proname = any ($1::text[])
      group by p.proname
      order by p.proname`,
    [NOMES],
  );
  // ANCORA POSITIVA: as nove existem.
  expect(rows).toHaveLength(9);
  for (const r of rows) {
    // UMA por nome -- assinatura errada teria criado sobrecarga.
    expect(r.n, `${r.proname} virou sobrecarga`).toBe(1);
    expect(r.marcada, `${r.proname} sem o marcador -- 0071 `).toBe(true);
  }
  await db.close();
});

test('3.5: a checagem de verbo das RPCs esta em CODIGO, nao em comentario', async () => {
  const db = await bancoComMigrationsReais();
  // `prosrc ilike '%...%'` MEDE COMENTARIO junto do codigo (sexto verde falso
  // da fase Contas). Aqui o recorte e linha a linha, jogando fora o que comeca
  // com `--`.
  const { rows } = await db.query<{ proname: string; tem: boolean }>(
    `select p.proname,
            exists (select 1 from regexp_split_to_table(p.prosrc, E'\\n') as linha
                     where linha ~ 'espacos_onde_posso' and linha !~ '^\\s*--') as tem
       from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
      where ns.nspname = 'public'
        and p.proname = any (array['posicao_de_caixa','titulos_por_faixa',
                                   'projecao_de_caixa','saldo_efetivado_da_conta',
                                   'previa_de_vencimentos','consumo_de_horas',
                                   'horas_a_faturar','comissoes_do_espaco',
                                   'periodos_a_fechar'])
      order by p.proname`,
  );
  // ANCORA POSITIVA: as nove foram encontradas.
  expect(rows).toHaveLength(9);
  for (const r of rows) {
    expect(r.tem, `${r.proname} nao consulta espacos_onde_posso em codigo`).toBe(true);
  }
  await db.close();
});

// ─── A ONDA DE CONSERTO (24/09) -- as duas RPCs fora do inventario ───────────

test('5.6: comissoes_do_espaco recusa com 42501 quem nao tem `ver_vendas`', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme rpc comissao', ver: 'ver_vendas' });

  // ANCORA POSITIVA: quem TEM o verbo recebe resposta -- a RPC responde de
  // verdade, e nao por acidente de lista vazia.
  const ok = await comoUsuario(db, a.comVer, async () => {
    await db.query(`select * from public.comissoes_do_espaco($1)`, [a.espaco]);
    return true;
  });
  expect(ok).toBe(true);
  //  E o DONO tambem, sem cargo nenhum: `espacos_onde_posso` curto-circuita para
  // dono (0032:108-109).
  const okDono = await comoUsuario(db, a.dono, async () => {
    await db.query(`select * from public.comissoes_do_espaco($1)`, [a.espaco]);
    return true;
  });
  expect(okDono).toBe(true);

  //  QUEM SEPARA A GUARDA NOVA DA VELHA E A MENSAGEM, NAO O SQLSTATE: a RPC ja
  // levantava 42501 na guarda de VINCULO, e `code === '42501'` sozinho ficaria
  // verde com a perna nova apagada. So a guarda do verbo escreve `ver_vendas`.
  const erro = await comoUsuario(db, a.semVer, () =>
    erroDe(() => db.query(`select * from public.comissoes_do_espaco($1)`, [a.espaco])),
  );
  expect(erro.code).toBe('42501');
  expect(erro.message).toContain('ver_vendas');
  await db.close();
});

test('5.6: comissoes_do_espaco recusa espaco NULO com 42501 de VINCULO, nao com fail-open', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme rpc comissao nulo', ver: 'ver_vendas' });

  // ANCORA POSITIVA: com o espaco preenchido, quem tem o verbo passa.
  const ok = await comoUsuario(db, a.comVer, async () => {
    await db.query(`select * from public.comissoes_do_espaco($1)`, [a.espaco]);
    return true;
  });
  expect(ok).toBe(true);

  //  A DOUTRINA DO NULO, do lado desta RPC: a guarda de VINCULO ja barra o
  // espaco nulo (nenhuma linha de `espaco_membros` casa com NULL), e a do verbo
  // vem DEPOIS dela -- e dentro de `coalesce(..., false)`, para o caso de a
  // ordem mudar um dia. O que NAO pode acontecer e a chamada PASSAR.
  const erro = await comoUsuario(db, a.comVer, () =>
    erroDe(() => db.query(`select * from public.comissoes_do_espaco(null)`)),
  );
  expect(erro.code).toBe('42501');
  await db.close();
});

test('7.4: periodos_a_fechar recusa com 42501 quem nao tem `ver_suporte`', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme rpc periodos', ver: 'ver_suporte' });
  const contrato = await semearContrato(db, a);

  // ANCORA POSITIVA: quem TEM o verbo recebe resposta (o contrato do cenario nao
  // tem pacote de horas, entao a lista vem vazia -- o que se prova e que ela
  // RESPONDE, como no caso de `consumo_de_horas` acima).
  const ok = await comoUsuario(db, a.comVer, async () => {
    await db.query(`select * from public.periodos_a_fechar($1)`, [contrato]);
    return true;
  });
  expect(ok).toBe(true);

  //  O CODIGO E A MENSAGEM: esta RPC ja levantava `P0002` (contrato nao
  // encontrado) e o 42501 e novo, mas a mensagem entra pelo mesmo motivo das
  // irmas -- e ela que nomeia o verbo.
  const erro = await comoUsuario(db, a.semVer, () =>
    erroDe(() => db.query(`select * from public.periodos_a_fechar($1)`, [contrato])),
  );
  expect(erro.code).toBe('42501');
  expect(erro.message).toContain('ver_suporte');
  await db.close();
});

test('7.4: periodos_a_fechar continua recusando contrato NULO com 22023 (doutrina do nulo)', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme rpc periodos nulo', ver: 'ver_suporte' });
  const contrato = await semearContrato(db, a);

  // ANCORA POSITIVA: com o contrato preenchido, quem tem o verbo passa.
  const ok = await comoUsuario(db, a.comVer, async () => {
    await db.query(`select * from public.periodos_a_fechar($1)`, [contrato]);
    return true;
  });
  expect(ok).toBe(true);

  //  A guarda de PARAMETRO vem PRIMEIRO, antes da de contrato e da do verbo: se
  // a do verbo viesse antes, `null` faria `v_ct.espaco_id` ser NULL, `if not
  // NULL` nao entraria no ramo e a funcao seguiria -- o molde do fail-open.
  const erro = await comoUsuario(db, a.comVer, () =>
    erroDe(() => db.query(`select * from public.periodos_a_fechar(null)`)),
  );
  expect(erro.code).toBe('22023');
  await db.close();
});
