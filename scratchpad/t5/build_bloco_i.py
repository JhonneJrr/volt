import io, sys

emitir = open('scratchpad/t5/emitir_0060.sql', encoding='utf-8').read()
previa = open('scratchpad/t5/previa_0060.sql', encoding='utf-8').read()


def sub1(texto, alvo, novo, rotulo):
    n = texto.count(alvo)
    if n != 1:
        raise SystemExit('ANCORA %s aparece %d vezes' % (rotulo, n))
    return texto.replace(alvo, novo)


# -- emitir_fatura -----------------------------------------------------------

emitir = sub1(
    emitir,
    "returns jsonb   --  {numero, titulos, parcelas_neutralizadas, parcelas_mantidas, pro_rata}",
    "returns jsonb   --  as SETE chaves: as CINCO da 0060 mais `retencoes` e `titulos_de_retencao`",
    'assinatura de retorno')

emitir = sub1(
    emitir,
    """declare
  --  AS TRES MENSAGENS QUE SO ESTA FUNCAO TEM: a guarda 6 tem DUAS e a 12 tem
  -- UMA. QUINZE (da auxiliar) + TRES = DEZOITO mensagens de 22023, DOZE
  -- guardas.""",
    """declare
  --  AS TRES MENSAGENS QUE SO ESTA FUNCAO TEM: a guarda 6 tem DUAS e a 12 tem
  -- UMA. QUINZE (da auxiliar) + TRES = DEZOITO mensagens de 22023, DOZE
  -- guardas.
  --  E COM A 0062 SAO CATORZE GUARDAS E VINTE MENSAGENS: DOZE PROPRIAS E AS
  -- DUAS HERDADAS de `calcular_tributos_da_fatura` (a 13, parametro em vigor, e
  -- a 14, tomador indefinido). AS DUAS NAO SAO REESCRITAS AQUI, e a ausencia e
  -- a regra: elas moram numa casa so, e a emissao as herda PELO ATO DE CHAMAR a
  -- conta no passo 6.5. A assercao 25 do Bloco M reprova a migration se
  -- qualquer uma das duas mensagens aparecer neste corpo -- copia-las "por
  -- seguranca" e o defeito, porque duas redacoes divergem no primeiro ajuste.""",
    'comentario das tres mensagens')

emitir = sub1(
    emitir,
    """  c_divergencia  constant text :=
    U&'a soma dos itens gravados diverge do total da fatura';
""",
    """  c_divergencia  constant text :=
    U&'a soma dos itens gravados diverge do total da fatura';

  --  A CATEGORIA DO TITULO DE RETENCAO (6.6), find-or-create POR ESPACO na
  -- mesma transacao. Sem ela a despesa cai em "sem categoria" na DRE e o dono
  -- ve um buraco sem nome no mes. ASCII puro: o nome nao tem acento.
  c_cat_retencao constant text := 'Tributos retidos na fonte';
  --  OS CODIGOS DE DARF (7.4), gravados em `origem_metadata` para o 11.5 achar
  -- o que compensar. Eles NAO sao aliquota e NAO entram em conta nenhuma: sao a
  -- guia em que o tomador recolhe. ISS sai NULO -- guia municipal, nao DARF.
  c_darf_irrf    constant text := '1708';
  c_darf_csrf    constant text := '5952';
""",
    'constantes novas')

emitir = sub1(
    emitir,
    """  v_t        record;
  v_g        record;
begin""",
    """  v_t        record;
  v_g        record;

  --  0062 -- O QUE A APURACAO PRECISA. `v_emissao` E A DATA DO FATO GERADOR e
  -- sai de `faturas.emitida_em`, NUNCA de `now()` lido de novo nem de
  -- `p_vencimento`: e ela que escolhe a linha de vigencia (2.1, decisao 2), e
  -- reler o relogio daria duas respostas para a mesma fatura na virada do dia.
  v_emissao  date;
  v_base     jsonb;
  v_cat_ret  uuid;
  v_tx_ret   uuid;
  --  OS DOIS NUMEROS NOVOS DO RETORNO, e eles NAO sao a mesma coisa:
  -- `v_ret_valor` e QUANTO o cliente retem (dinheiro) e `v_ret_titulos` e
  -- QUANTOS lancamentos nasceram no caixa. Zerados na declaracao, como os
  -- contadores da D3.
  v_ret_valor   numeric(14,2) := 0;
  v_ret_titulos integer := 0;
  v_r        record;
begin""",
    'variaveis novas')

emitir = sub1(
    emitir,
    """  values (v_espaco, p_cliente, v_numero, v_primeiro, v_total, p_observacao,
          v_uid, p_contrato_origem)
  returning id into v_fatura;""",
    """  values (v_espaco, p_cliente, v_numero, v_primeiro, v_total, p_observacao,
          v_uid, p_contrato_origem)
  returning id, emitida_em::date into v_fatura, v_emissao;""",
    'returning do insert de faturas')

PASSO65 = """  --  PASSO 6.5 -- 0062 -- A APURACAO E OS TITULOS DE RETENCAO (11.2 e 11.3).
  -- ELE VEM DEPOIS DO PASSO 8 E ANTES DO 9, e a posicao e o desenho: precisa
  -- dos titulos principais ja gravados (e o setor deles que a retencao segue) e
  -- tem de rodar antes da D3, que apaga transacoes.
  --   A CONTA NAO MORA AQUI. `calcular_tributos_da_fatura` (Bloco G) e a UNICA
  -- implementacao, e e por chama-la que esta funcao herda as guardas 13 e 14 --
  -- as duas mensagens de 22023 que a assercao 25 proibe neste corpo.
  --   A BASE VAI POR (vencimento, setor_id), a MESMA tripla do passo 8: a conta
  -- decide SE retem pela soma do VENCIMENTO (o pagamento do tomador, Lei 10.833
  -- arts. 30 e 31 par. 3) e so depois rateia pelos setores. Mandar a base ja
  -- somada por vencimento apagaria o eixo do rateio e jogaria a despesa dos
  -- dois setores na DRE de um so.
  select coalesce(pg_catalog.jsonb_agg(
           pg_catalog.jsonb_build_object('vencimento', g.venc,
                                         'setor_id',   g.setor,
                                         'base',       g.valor)), '[]'::jsonb)
    into v_base
    from (select fi.vencimento as venc, fi.setor_id as setor,
                 sum(fi.valor) as valor
            from public.fatura_itens fi
           where fi.fatura_id = v_fatura
           group by fi.vencimento, fi.setor_id) g;

  --  A GERACAO 1. As CATORZE colunas saem NOMEADAS da funcao, e o `insert` as
  -- copia uma a uma: um `select t.*` dependeria de a ordem das colunas do
  -- `returns table` casar com a da tabela, e no dia em que uma delas mudasse a
  -- aliquota entraria no campo de valor sem erro nenhum.
  insert into public.fatura_tributos
    (espaco_id, fatura_id, geracao, tributo, natureza, vencimento, setor_id,
     base, aliquota, valor, recolhimento, fato_gerador, fato_gerador_regra,
     parametro_id, regime, parametro_vigencia_inicio, explicacao)
  select v_espaco, v_fatura, 1, t.tributo, t.natureza, t.vencimento, t.setor_id,
         t.base, t.aliquota, t.valor, t.recolhimento, t.fato_gerador,
         t.fato_gerador_regra, t.parametro_id, t.regime,
         t.parametro_vigencia_inicio, t.explicacao
    from public.calcular_tributos_da_fatura(
           v_fatura, v_base, v_total, p_cliente, v_espaco, v_emissao) t;

  --  OS TITULOS DE RETENCAO (7.4). SO o retido `devido` vira lancamento:
  -- `dispensado_minimo`, `dispensado_regime` e `informativo` tem NUMERO e NAO
  -- tem DINHEIRO, e o check `fatura_tributos_dispensa_sem_titulo` e a rede.
  --  UM POR LINHA, e nao um agregado: cada retencao tem DARF proprio, prazo
  -- proprio e comprovante proprio, e um lancamento somado seria impossivel de
  -- conciliar com o comprovante que o cliente manda.
  for v_r in
    select ft.id as id, ft.tributo::text as trib, ft.vencimento as venc,
           ft.setor_id as setor, ft.valor as valor
      from public.fatura_tributos ft
     where ft.fatura_id = v_fatura
       and ft.geracao   = 1
       and ft.natureza  = 'retido'
       and ft.recolhimento = 'devido'
     order by ft.vencimento, ft.tributo, ft.setor_id
  loop
    --  A CATEGORIA, PREGUICOSA E DE PROPOSITO: ela so nasce quando ha retencao
    -- de verdade. Criada na emissao do Simples -- que nunca retem nada --, ela
    -- ficaria como categoria vazia na DRE de toda empresa optante.
    --  A BUSCA IGNORA `arquivada` e compara por `lower(btrim(...))`: o dono
    -- pode ter criado a categoria a mao com caixa diferente, e criar uma
    -- segunda partiria a DRE em duas linhas com o mesmo nome (divida 216).
    if v_cat_ret is null then
      select c.id into v_cat_ret
        from public.categorias c
       where c.espaco_id = v_espaco
         and c.tipo = 'despesa'::public.tipo_categoria
         and pg_catalog.lower(pg_catalog.btrim(c.nome))
             = pg_catalog.lower(c_cat_retencao)
       limit 1;
      if v_cat_ret is null then
        insert into public.categorias (espaco_id, nome, icone, cor, tipo)
        values (v_espaco, c_cat_retencao, 'receipt', '#7c3aed',
                'despesa'::public.tipo_categoria)
        returning id into v_cat_ret;
      end if;
    end if;

    --  `'saida'::public.tipo_transacao`, E NUNCA `'despesa'`. `'despesa'` e
    -- valor de `tipo_categoria` -- o enum da CATEGORIA, que aparece tres linhas
    -- acima neste mesmo bloco --, e trocar um pelo outro derruba toda emissao
    -- com retencao em 22P02 em tempo de execucao, com o arquivo continuando a
    -- parecer certo (3.2).
    --  `coalesce(' - ' || v_cliente, '')` E NAO A CONCATENACAO NUA: `'a' ||
    -- null` e NULL em SQL, `transacoes.descricao` e `not null`, e a emissao
    -- morreria em 23502. Molde literal do titulo principal, e a diferenca entre
    -- os dois e uma funcao que ninguem nota faltando.
    --  E O VENCIMENTO VAI NA DESCRICAO pelo mesmo motivo do passo 8: sem ele,
    -- as tres retencoes de IRRF de uma fatura de tres vencimentos ficam
    -- IDENTICAS na tela de Lancamentos e alguem apaga duas achando duplicata.
    insert into public.transacoes
      (espaco_id, conta_id, categoria_id, valor, tipo, descricao, data,
       efetivada, setor_id, criado_por, origem, origem_metadata)
    values (
      v_espaco, p_conta, v_cat_ret, v_r.valor,
      'saida'::public.tipo_transacao,
      'Retencao ' || pg_catalog.upper(v_r.trib) || ' - Fatura #' || v_numero
        || coalesce(' - ' || v_cliente, '')
        || ' (venc. ' || pg_catalog.to_char(v_r.venc, 'DD/MM/YYYY') || ')',
      v_r.venc,
      false,          --  PENDENTE, como o principal: o caixa sente no pagamento.
      v_r.setor,      --  EXPLICITO -- o setor DO TITULO PRINCIPAL daquele grupo.
      v_uid,
      'manual'::public.origem_transacao,
      --  `fonte='retencao_fatura'` E A MARCA DE LEITURA: e por ela que o 11.5
      -- acha o que compensar e que o 0062_down limpa orfao. Quem APAGA (a T6)
      -- usa a FK `fatura_tributos.transacao_id`, nunca esta marca.
      pg_catalog.jsonb_build_object(
        'fonte',     'retencao_fatura',
        'fatura_id', v_fatura,
        'tributo',   v_r.trib,
        'darf',      case v_r.trib
                       when 'irrf' then c_darf_irrf
                       when 'csrf' then c_darf_csrf
                       else null
                     end,
        'geracao',   1))
    returning id into v_tx_ret;

    --  NAO E REDUNDANTE, E A OMISSAO E SILENCIOSA -- molde literal do passo 8.
    -- Com o setor do grupo nulo, `trg_preencher_setor` (0031:143-146) grava o
    -- setor de `auth.uid()`, que aqui e O EMISSOR: toda retencao de item sem
    -- setor cairia na DRE do setor pessoal de quem emitiu, sem excecao e sem
    -- aviso.
    --  E ELE RODA DENTRO DO LACO: um `if` unico, fora, olharia UM setor so e
    -- deixaria os outros titulos com o setor do emissor.
    if v_r.setor is null then
      update public.transacoes set setor_id = null where id = v_tx_ret;
    end if;

    --  A LINHA DA APURACAO APONTA PARA O TITULO. E esta FK, e nao a marca de
    -- `origem_metadata`, que a T6 usa para apagar: um `@>` que erre a forma
    -- apaga ZERO linhas em silencio e deixa a despesa fantasma.
    update public.fatura_tributos ft
       set transacao_id = v_tx_ret
     where ft.id = v_r.id;

    v_ret_titulos := v_ret_titulos + 1;
    v_ret_valor   := v_ret_valor + v_r.valor;
  end loop;

"""

emitir = sub1(
    emitir,
    "  --  PASSO 9 -- A D3 (8.5), POR CONTRATO DOS ITENS (N5). Os contadores",
    PASSO65 + "  --  PASSO 9 -- A D3 (8.5), POR CONTRATO DOS ITENS (N5). Os contadores",
    'ancora do passo 9')

emitir = sub1(
    emitir,
    """  --  PASSO 10 -- AS CINCO CHAVES, E ELAS EXISTEM SEMPRE, inclusive com zero e
  -- `false`. Chave ausente obriga o cliente a um `??` e transforma "nao houve"
  -- em "nao sei".
  return pg_catalog.jsonb_build_object(
    'numero', v_numero,
    'titulos', v_titulos,
    'parcelas_neutralizadas', v_neutralizadas,
    'parcelas_mantidas', v_mantidas,
    'pro_rata', coalesce(v_pro_rata, false));
end $$;""",
    """  --  PASSO 10 -- AS SETE CHAVES, E ELAS EXISTEM SEMPRE, inclusive com zero e
  -- `false`. Chave ausente obriga o cliente a um `??` e transforma "nao houve"
  -- em "nao sei".
  --  AS DUAS NOVAS DA 0062 NAO SAO O MESMO NUMERO: `retencoes` e QUANTO o
  -- cliente retem (dinheiro, e o que falta para o liquido) e
  -- `titulos_de_retencao` e QUANTOS lancamentos nasceram no caixa. Com o piso
  -- de 7.2 os dois divergem de proposito: uma fatura pode ter retencao apurada
  -- e ZERO titulo.
  return pg_catalog.jsonb_build_object(
    'numero', v_numero,
    'titulos', v_titulos,
    'parcelas_neutralizadas', v_neutralizadas,
    'parcelas_mantidas', v_mantidas,
    'pro_rata', coalesce(v_pro_rata, false),
    'retencoes', v_ret_valor,
    'titulos_de_retencao', v_ret_titulos);
end $$;""",
    'passo 10')

COMENTARIO_EMITIR = (
    "comment on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid) is\n"
    "  'Emite a fatura do CLIENTE (10.4, N5): trava a linha do cliente (passo 0, e o UNICO for update da fase), "
    "chama montar_linhas_de_fatura (as DEZ guardas compartilhadas), roda as SUAS DUAS -- a 6 (p_conta) e a 12 "
    "(p_contrato_origem) --, numera por espaco, grava a fatura JA COM O TOTAL, insere os itens da estrutura, "
    "carimba contrato_cobrancas.faturada_em conferindo com get diagnostics (40001), confere a soma gravada (55000), "
    "cria UM TITULO A RECEBER POR (vencimento, setor_id), APURA OS TRIBUTOS no passo 6.5 (geracao 1 de "
    "fatura_tributos, e um titulo de retencao por linha retida devida, tipo saida na categoria Tributos retidos na "
    "fonte) e roda a D3 POR CONTRATO. Devolve jsonb de SETE chaves, todas sempre presentes -- as cinco da 0060 mais "
    "retencoes (quanto o cliente retem) e titulos_de_retencao (quantos lancamentos nasceram). CATORZE guardas: doze "
    "proprias e as duas herdadas de calcular_tributos_da_fatura (a 13, parametro em vigor, e a 14, tomador "
    "indefinido), que esta funcao NAO reescreve -- ela as herda pelo ato de chamar a conta. VINTE mensagens de "
    "22023. Republicada pela 0062 por create or replace, com a assinatura IDENTICA a da 0060.';")

emitir = sub1(
    emitir,
    """comment on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid) is
  'Emite a fatura do CLIENTE (10.4, N5): trava a linha do cliente (passo 0, e o UNICO for update da fase), chama montar_linhas_de_fatura (as DEZ guardas compartilhadas), roda as SUAS DUAS -- a 6 (p_conta) e a 12 (p_contrato_origem) --, numera por espaco, grava a fatura JA COM O TOTAL, insere os itens da estrutura, carimba contrato_cobrancas.faturada_em conferindo com get diagnostics (40001), confere a soma gravada (55000), cria UM TITULO A RECEBER POR (vencimento, setor_id) e roda a D3 POR CONTRATO. Devolve jsonb de CINCO chaves, todas sempre presentes. DOZE guardas, DEZOITO mensagens de 22023.';""",
    COMENTARIO_EMITIR,
    'comment on emitir_fatura')

# -- previa_de_fatura --------------------------------------------------------

previa = sub1(
    previa,
    """  v_c        record;
  v_parcela  record;
  v_t        record;
begin""",
    """  v_c        record;
  v_parcela  record;
  v_t        record;

  --  0062 -- A APURACAO DA PREVIA. `v_base` e a MESMA forma que a emissao
  -- monta: uma entrada por (vencimento, setor_id).
  v_base     jsonb;
  v_tributos jsonb;
  v_retido   numeric;
begin""",
    'variaveis da previa')

METADE5 = """  --  METADE 5 -- 0062 -- OS TRIBUTOS E O LIQUIDO PREVISTO (11.2, 11.3, N6).
  -- PELA MESMA `calcular_tributos_da_fatura` que a emissao chama, e e so por
  -- isso que a previa nao pode divergir dela. E e pelo MESMO ATO que esta
  -- funcao passa a HERDAR as guardas 13 e 14: ela recusa com 22023 o que a
  -- emissao recusaria. Reescreve-las aqui e o defeito, e a assercao 25 do
  -- Bloco M reprova a migration se as mensagens aparecerem neste corpo.
  --
  --  `p_data_emissao := current_date`, ESCRITO ASSIM E SEM ALTERNATIVA (4.10.2).
  -- A assinatura das quatro RPCs nao muda, entao a previa NAO PODE ganhar um
  -- parametro de data; e a conta exige a data do fato gerador, porque e ela que
  -- escolhe a linha de vigencia.
  --  `current_date` E A MESMA DATA QUE A EMISSAO USARIA: `faturas.emitida_em`
  -- nasce `now()` e a emissao passa `emitida_em::date`. Previa e emissao no
  -- mesmo dia leem a MESMA vigencia, que e o que N6 exige.
  --  `p_vencimento` QUEBRARIA N6 EM SILENCIO: um documento simulado hoje com
  -- vencimento no ano que vem buscaria a vigencia do ano que vem, enquanto a
  -- emissao do mesmo documento no mesmo dia usaria a de hoje -- a tela
  -- prometeria um liquido que a emissao nao entrega. E o caso de teste 16.
  --  O RESIDUO ESTA DECLARADO: previa aberta em 31/12 as 23h59 e emitida em
  -- 01/01 as 00h01 leriam vigencias diferentes. So morde na virada, e a
  -- emissao -- que e quem grava -- esta sempre certa. DIVIDA 226.
  select coalesce(pg_catalog.jsonb_agg(
           pg_catalog.jsonb_build_object('vencimento', g.venc,
                                         'setor_id',   g.setor,
                                         'base',       g.valor)), '[]'::jsonb)
    into v_base
    from (select x.vencimento as venc, x.setor_id as setor,
                 sum(x.valor) as valor
            from pg_catalog.jsonb_to_recordset(v_linhas)
              as x(setor_id uuid, vencimento date, valor numeric)
           group by x.vencimento, x.setor_id) g;

  --  `liquido_previsto` = bruto menos os retidos DEVIDOS. `dispensado_regime` e
  -- `dispensado_minimo` NAO entram: eles tem valor e nao viram dinheiro.
  -- Mesmo recorte de `previa_fiscal`, palavra por palavra.
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t)
                    order by t.natureza, t.tributo, t.vencimento, t.setor_id),
                  '[]'::jsonb),
         coalesce(sum(t.valor) filter
                    (where t.natureza = 'retido' and t.recolhimento = 'devido'), 0)
    into v_tributos, v_retido
    from public.calcular_tributos_da_fatura(
           null::uuid, v_base, v_total, p_cliente, v_espaco, current_date) t;

"""

previa = sub1(
    previa,
    "  --  METADE 4 -- A PRIMEIRA VARREDURA DA D3 (8.5), a que SO LE, rodada sem a",
    METADE5 + "  --  METADE 4 -- A PRIMEIRA VARREDURA DA D3 (8.5), a que SO LE, rodada sem a",
    'ancora da metade 4')

previa = sub1(
    previa,
    """  return pg_catalog.jsonb_build_object(
    'total', v_total,
    'itens', v_itens,
    'titulos', v_titulos,
    'parcelas_a_substituir', v_quantas,
    'parcelas', v_parcelas);
end $$;""",
    """  return pg_catalog.jsonb_build_object(
    'total', v_total,
    'itens', v_itens,
    'titulos', v_titulos,
    'parcelas_a_substituir', v_quantas,
    'parcelas', v_parcelas,
    'tributos', v_tributos,
    'liquido_previsto', round(v_total, 2) - v_retido);
end $$;""",
    'return da previa')

COMENTARIO_PREVIA = (
    "comment on function public.previa_de_fatura(uuid, uuid[], jsonb, date) is\n"
    "  'A previa da fatura (8.6, N6), e ela SO LE: as MESMAS dez guardas compartilhadas e as mesmas linhas, pela "
    "MESMA montar_linhas_de_fatura que emitir_fatura chama -- e por isso ela NAO PODE divergir da emissao. Devolve "
    "total + itens (com o pro rata item a item, divida 195), titulos (quantos lancamentos vao nascer e em que datas, "
    "a pergunta que N4 criou), parcelas_a_substituir + parcelas (o que a D3 vai apagar, NOMINALMENTE -- divida 201) "
    "e, desde a 0062, tributos (a lista apurada, linha a linha) e liquido_previsto (o bruto menos os retidos "
    "devidos). A conta vem da MESMA calcular_tributos_da_fatura que a emissao chama, com p_data_emissao := "
    "current_date -- a assinatura das quatro RPCs nao muda e a data do fato gerador tem de sair de algum lugar; "
    "p_vencimento quebraria N6 em silencio (4.10.2, divida 226). E pelo mesmo ato ela HERDA as guardas 13 e 14, que "
    "NAO sao reescritas aqui. NAO numera, NAO grava, NAO carimba, NAO reserva e NAO TRAVA LINHA NENHUMA. A guarda 4 "
    "usa o verbo faturar: quem nao pode emitir nao pode espiar.';")

previa = sub1(
    previa,
    """comment on function public.previa_de_fatura(uuid, uuid[], jsonb, date) is
  'A previa da fatura (8.6, N6), e ela SO LE: as MESMAS dez guardas compartilhadas e as mesmas linhas, pela MESMA montar_linhas_de_fatura que emitir_fatura chama -- e por isso ela NAO PODE divergir da emissao. Devolve total + itens (com o pro rata item a item, divida 195), titulos (quantos lancamentos vao nascer e em que datas, a pergunta que N4 criou) e parcelas_a_substituir + parcelas (o que a D3 vai apagar, NOMINALMENTE -- divida 201). NAO numera, NAO grava, NAO carimba, NAO reserva e NAO TRAVA LINHA NENHUMA. A guarda 4 usa o verbo faturar: quem nao pode emitir nao pode espiar.';""",
    COMENTARIO_PREVIA,
    'comment on previa_de_fatura')

saida = emitir + "\n\n" + previa
with open('scratchpad/t5/bloco_i.sql', 'w', encoding='utf-8', newline='\n') as f:
    f.write(saida)
print('ok', len(saida.splitlines()), 'linhas')
