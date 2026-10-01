import io

CAM = 'supabase/migrations/0062_fiscal.sql'
DOWN = 'supabase/migrations/rollback/0062_down.sql'

sql = open(CAM, encoding='utf-8').read()
bloco_i = open('scratchpad/t5/bloco_i.sql', encoding='utf-8').read()


def sub1(texto, alvo, novo, rotulo):
    n = texto.count(alvo)
    if n != 1:
        raise SystemExit('ANCORA %s aparece %d vezes' % (rotulo, n))
    return texto.replace(alvo, novo)


# =========================================================================
# 1. Bloco I -- as duas RPCs republicadas
# =========================================================================

ANCORA_I = """-- 42883, levando a 0062 inteira.


-- === Bloco J: RLS ==========================================================="""

NOVO_I = """-- 42883, levando a 0062 inteira.
--
--  O MARCADOR `-- 0062 ` MORA NO CORPO DE CADA UMA, e ele e a defesa do MAIOR
-- RISCO DESTA FASE: se alguem reaplicar a 0060 DEPOIS da 0062, as quatro voltam
-- a versao SEM TRIBUTO, a migration aplica VERDE e o Volt volta a criar titulos
-- pelo bruto. A assercao 6 do Bloco M le `pg_get_functiondef` das republicadas
-- e aborta se qualquer uma nao tiver o marcador. O ESPACO DEPOIS DO `0062` E
-- PARTE DELE: sem o espaco, o proprio nome do arquivo (`0062_fiscal.sql`) num
-- comentario casaria e a assercao ficaria verde sobre qualquer coisa.
--
--  AS ASSINATURAS SAO IDENTICAS AS DA 0060, TIPO POR TIPO, e isso NAO e para
-- evitar o `drop`: o dado que a retencao precisa NAO PERTENCE A CHAMADA (4.10.1)
-- -- QUEM sofre retencao mora em `clientes` e em `cliente_documentos`, QUANTO
-- mora em `parametros_fiscais`, QUANDO sai de `faturas`. Passar qualquer um por
-- parametro seria deixar A TELA escolher a aliquota, e uma tela desatualizada
-- calcularia com a do ano passado. A CONTA E DO SERVIDOR, INTEIRA.
--  E ERRAR UM TIPO NAO DA ERRO: `create or replace` com a lista de parametros
-- diferente CRIA FUNCAO NOVA e deixa a antiga VIVA, chamavel, com a regra
-- antiga e com o grant antigo. O pre-voo (Bloco 0) recusa antes; o `revoke`
-- explicito do Bloco K e o cinto; a assercao 5 e a 10 sao a prova.

""" + bloco_i.rstrip('\n') + """


--  >>> A T6 ESCREVE `cancelar_fatura` E `emitir_credito_de_fatura` AQUI. <<<
--  Ate la as duas seguem no corpo da 0060 -- por isso as assercoes 6, 10 e 14
-- do Bloco M sao PARCIAIS: aferi-las agora leria o corpo antigo e derrubaria a
-- migration por um fato VERDADEIRO NA HORA ERRADA (docs/HARNESS.md:165-181).


-- === Bloco J: RLS ==========================================================="""

sql = sub1(sql, ANCORA_I, NOVO_I, 'Bloco I')


# =========================================================================
# 2. Bloco K -- o revoke/grant das duas
# =========================================================================

ANCORA_K = """--  OS GRANTS DE FUNCAO das QUATRO RPCs da 0060 entram na T5 e na T6, junto com
-- as funcoes que eles governam.
"""

NOVO_K = """--  OS GRANTS DE FUNCAO DAS RPCs DA 0060 REPUBLICADAS NESTA TAREFA (T5).
--  ASSINATURA IDENTICA PRESERVA O GRANT -- o objeto e o mesmo `oid` e o
-- `EXECUTE` sobrevive ao `create or replace`. ESTAS QUATRO LINHAS EXISTEM ASSIM
-- MESMO, e nao sao redundancia: se alguem TIVER mudado a assinatura, o
-- `create or replace` virou `create` de SOBRECARGA SILENCIOSA e a funcao
-- original ficou ABERTA AO PUBLIC. Foi uma assinatura errada numa linha de
-- `revoke` que derrubou a 0055 em 04/09.
--  `revoke` ANTES do `grant`, e a ASSINATURA COMPLETA EM CADA LINHA: assinatura
-- errada nao acha nada, sai em silencio e deixa a funcao aberta. A assercao 10
-- do Bloco M le o catalogo por `oid` depois -- e por isso uma linha que errou o
-- alvo aparece la como "a funcao perdeu o execute", e nao como grant a mais.
--  AS OUTRAS DUAS (`cancelar_fatura` e `emitir_credito_de_fatura`) ENTRAM NA
-- T6, junto com as funcoes que elas governam.
revoke all on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid)
  from public, anon, authenticated;
revoke all on function public.previa_de_fatura(uuid, uuid[], jsonb, date)
  from public, anon, authenticated;

grant execute on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid)
  to authenticated;
grant execute on function public.previa_de_fatura(uuid, uuid[], jsonb, date)
  to authenticated;
"""

sql = sub1(sql, ANCORA_K, NOVO_K, 'Bloco K')


# =========================================================================
# 3. Bloco M -- cabecalho, variavel nova e as assercoes 5, 6, 10, 14 e 25
# =========================================================================

ANCORA_CAB = """--  ESTE BLOCO CONTINUA PARCIAL, E O PORQUE E ESTE: as assercoes 5, 6, 10 e 14
-- entram nas tarefas seguintes (T5 e T6), quando as QUATRO RPCs da 0060 forem
-- republicadas. Migration e UMA TRANSACAO: uma assercao que afere o que ainda
-- nao foi escrito derruba o arquivo inteiro e apaga o sinal de TODOS os casos --
-- nenhuma tabela nasce, e todos ficam vermelhos pelo mesmo motivo. Ver
-- docs/HARNESS.md:165-181, que declara esta excecao.
--
--  SAO VINTE E DUAS AQUI, e elas vao DO MENOS PARA O MAIS CARO: 1, 2, 3, 4,
-- 7 (COMPLETA na T4 -- as QUATRO policies republicadas E as SETE funcoes da
-- fase), 8, 9, 11, 12, 13, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
-- 25 (PARCIAL -- ver a nota nela) e 26. TODA MENSAGEM DIZ O NUMERO ACHADO,
-- nunca so "falhou": na passada em que o bloco aborta, o que sobra e a mensagem."""

NOVO_CAB = """--  AS VINTE E SEIS ESTAO AQUI, E TRES DELAS SAO PARCIAIS: a 6, a 10 e a 14
-- aferem SO as duas RPCs que a T5 republicou (`emitir_fatura` e
-- `previa_de_fatura`). `cancelar_fatura` e `emitir_credito_de_fatura` so entram
-- na T6, e afer-las agora leria o corpo da 0060 e derrubaria a migration por um
-- fato VERDADEIRO NA HORA ERRADA. Migration e UMA TRANSACAO: uma assercao que
-- afere o que ainda nao foi escrito derruba o arquivo inteiro e apaga o sinal de
-- TODOS os casos -- nenhuma tabela nasce, e todos ficam vermelhos pelo mesmo
-- motivo. Ver docs/HARNESS.md:165-181, que declara esta excecao.
--
--  SAO VINTE E SEIS, e elas vao DO MENOS PARA O MAIS CARO: 1, 2, 3, 4,
-- 5, 6 (PARCIAL), 7 (COMPLETA na T4 -- as QUATRO policies republicadas E as
-- SETE funcoes da fase), 8, 9, 10 (PARCIAL), 11, 12, 13, 14 (PARCIAL), 15, 16,
-- 17, 18, 19, 20, 21, 22, 23, 24, 25 (COMPLETA na T5) e 26. TODA MENSAGEM DIZ O
-- NUMERO ACHADO, nunca so "falhou": na passada em que o bloco aborta, o que
-- sobra e a mensagem."""

sql = sub1(sql, ANCORA_CAB, NOVO_CAB, 'cabecalho do Bloco M')

sql = sub1(
    sql,
    """  v_nome  text;
  v_bool  boolean;
begin""",
    """  v_nome  text;
  v_bool  boolean;
  --  O corpo/comentario da funcao da vez nas assercoes 6 e 14. Ele e SEMPRE
  -- reatribuido antes de ser lido, e nunca sobrevive a uma assercao.
  v_com   text;
begin""",
    'declare do Bloco M')

# ---- 5 e 6, logo depois da 4 ----

ANCORA_56 = """  --  7 (PARCIAL). NENHUMA CHAMADA A `posso_no_setor` SEM `coalesce` NAS QUATRO"""

NOVO_56 = """  --  5. AS QUATRO RPCs DA 0060 TEM EXATAMENTE UMA ASSINATURA CADA. E a
  --    assercao que pega a SOBRECARGA SILENCIOSA: `create or replace` com um
  --    tipo errado na lista de parametros NAO substitui nada -- ele CRIA UMA
  --    SEGUNDA funcao e deixa a original VIVA, chamavel, com a regra antiga e
  --    com o grant antigo. O pre-voo (Bloco 0) recusa ANTES; esta le o catalogo
  --    DEPOIS, que e o unico momento em que o efeito ja e fato.
  --     AS QUATRO, e nao so as duas desta tarefa: a contagem por nome vale para
  --    quem ainda nao foi republicada tambem, e o dia em que ela deixar de valer
  --    e o dia em que alguem criou uma sobrecarga.
  foreach v_tab in array array['emitir_fatura', 'cancelar_fatura',
                               'emitir_credito_de_fatura', 'previa_de_fatura'] loop
    select count(*) into v_n
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_tab;
    if v_n <> 1 then
      raise exception
        '0062: % tem % assinaturas, esperava 1 -- sobrecarga silenciosa: a original ficou viva com a regra antiga e o grant antigo', v_tab, v_n;
    end if;
  end loop;

  --  6 (PARCIAL). O MARCADOR `-- 0062 ` NO CORPO DAS REPUBLICADAS, E ELA E A
  --    DEFESA DO MAIOR RISCO DESTA FASE: se alguem reaplicar a 0060 DEPOIS da
  --    0062, as quatro voltam a versao SEM TRIBUTO, a migration aplica VERDE e
  --    o Volt volta a criar titulos pelo bruto -- sem erro, sem log, e com o
  --    numero da fatura continuando plausivel.
  --     O ESPACO DEPOIS DO `0062` E PARTE DO MARCADOR. Sem ele, o proprio nome
  --    do arquivo dentro de um comentario (`0062_fiscal.sql`) casaria, e a
  --    assercao ficaria verde sobre qualquer corpo.
  --     PARCIAL: `cancelar_fatura` e `emitir_credito_de_fatura` so sao
  --    republicadas na T6.
  foreach v_tab in array array['emitir_fatura', 'previa_de_fatura'] loop
    select pg_catalog.pg_get_functiondef(p.oid) into v_com
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_tab;
    if v_com is null or v_com not like '%-- 0062 %' then
      raise exception
        '0062: % nao foi republicada -- o marcador "-- 0062 " nao esta no corpo. A 0060 rodou DEPOIS da 0062?', v_tab;
    end if;
  end loop;

  --  7 (PARCIAL). NENHUMA CHAMADA A `posso_no_setor` SEM `coalesce` NAS QUATRO"""

sql = sub1(sql, ANCORA_56, NOVO_56, 'assercoes 5 e 6')

# ---- 10, logo depois da 9 ----

ANCORA_10 = """  --  11. OS PRIVILEGIOS DAS TABELAS, COM AS DUAS PERNAS. E ela que sustenta a"""

NOVO_10 = """  --  10 (PARCIAL). AS RPCs DA 0060 CONTINUAM COM `execute` PARA `authenticated`
  --    DEPOIS DO REPLACE, E COM ZERO LINHAS PARA PUBLIC/anon.
  --     ASSINATURA IDENTICA PRESERVA O GRANT -- E ISSO SE CONFERE, NAO SE
  --    PRESUME. Ela le o catalogo POR `oid`, e nao por texto: uma linha de
  --    `revoke`/`grant` que errou a assinatura nao acha nada, sai em silencio, e
  --    aparece AQUI como "a funcao perdeu o execute". E assim que se distingue
  --    erro de assinatura de erro de grant.
  --     PARCIAL: as outras duas entram na T6, com o `revoke`/`grant` delas.
  foreach v_tab in array array['emitir_fatura', 'previa_de_fatura'] loop
    select p.oid into v_oid
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_tab;
    if not has_function_privilege('authenticated', v_oid, 'execute') then
      raise exception
        '0062: % perdeu o execute para authenticated no replace -- a tela leva 42501 em runtime', v_tab;
    end if;
    select count(*) into v_n
      from pg_proc p, aclexplode(p.proacl) a
     where p.oid = v_oid and a.privilege_type = 'EXECUTE'
       and (a.grantee = 0 or a.grantee = 'anon'::regrole);
    if v_n <> 0 then
      raise exception
        '0062 repetiu o erro da 0046: % com EXECUTE para PUBLIC/anon depois do replace (% linhas)', v_tab, v_n;
    end if;
  end loop;

  --  11. OS PRIVILEGIOS DAS TABELAS, COM AS DUAS PERNAS. E ela que sustenta a"""

sql = sub1(sql, ANCORA_10, NOVO_10, 'assercao 10')

# ---- 14, logo depois da 13 ----

ANCORA_14 = """  --  15. O SEED DE `simples_faixas`: as SEIS faixas de cada anexo na vigencia"""

NOVO_14 = """  --  14 (PARCIAL). OS COMENTARIOS DAS REPUBLICADAS BATEM COM O QUE ELAS FAZEM.
  --    `comment on` NAO ACOMPANHA `create or replace`: quem nao reescrever fica
  --    com a FUNCAO NOVA e o CONTRATO ANTIGO, e a migration aplica verde.
  --    Comentario que mente e pior que comentario ausente -- ele e lido como
  --    contrato por quem for mexer na funcao depois.
  --     A REGEX PROCURA A FRASE INTEIRA, E NAO A PALAVRA SOLTA. O comentario
  --    novo diz "doze proprias e as duas herdadas", entao um `\\mdoze\\M` sozinho
  --    reprovaria a migration POR PROSA -- exatamente a rodada vermelha que a
  --    assercao 24 pagou com a seta `->` de um comentario. O que nao pode
  --    sobreviver e o PAR: "cinco chaves", "doze guardas", "dezoito mensagens".
  --     E `~*`, NAO `~`: o comentario escreve os numeros em CAIXA ALTA e a
  --    regex esta em minusculas -- com `~` ela nunca dispararia, e seria mais um
  --    verde falso da familia da assercao 7.
  --     PARCIAL: os comentarios de `cancelar_fatura` e de
  --    `emitir_credito_de_fatura` entram na T6.
  select pg_catalog.obj_description(p.oid, 'pg_proc') into v_com
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'emitir_fatura';
  if v_com is null then
    raise exception
      '0062: emitir_fatura ficou SEM comment on function -- o contrato dela sumiu junto com o replace';
  end if;
  foreach v_tab in array array['cinco[[:space:]]+chaves',
                               'doze[[:space:]]+guardas',
                               'dezoito[[:space:]]+mensagens'] loop
    if v_com ~* ('\\m' || v_tab) then
      raise exception
        '0062: o comentario de emitir_fatura ainda casa "%" -- o numero velho sobreviveu ao replace e o contrato passou a mentir', v_tab;
    end if;
  end loop;
  --      E A ANCORA POSITIVA, na mesma assercao: os numeros NOVOS estao la.
  --     Sem ela, APAGAR o comentario inteiro passaria na perna de cima.
  foreach v_tab in array array['sete[[:space:]]+chaves',
                               'catorze[[:space:]]+guardas',
                               'vinte[[:space:]]+mensagens'] loop
    if v_com !~* ('\\m' || v_tab) then
      raise exception
        '0062: o comentario de emitir_fatura nao casa "%" -- ele nao foi reescrito para a funcao que a 0062 publicou', v_tab;
    end if;
  end loop;
  --      E `previa_de_fatura` NOMEIA AS DUAS CHAVES NOVAS. Ela nao tem numero
  --     velho a perder: o comentario da 0060 nao conta nada.
  select pg_catalog.obj_description(p.oid, 'pg_proc') into v_com
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'previa_de_fatura';
  foreach v_tab in array array['tributos', 'liquido_previsto'] loop
    if v_com is null or v_com !~ ('\\m' || v_tab || '\\M') then
      raise exception
        '0062: o comentario de previa_de_fatura nao nomeia % -- a chave nova nao entrou no contrato', v_tab;
    end if;
  end loop;

  --  15. O SEED DE `simples_faixas`: as SEIS faixas de cada anexo na vigencia"""

sql = sub1(sql, ANCORA_14, NOVO_14, 'assercao 14')

# ---- 25 COMPLETA ----

ANCORA_25A = """  --  25 (PARCIAL). AS DUAS GUARDAS BLOQUEANTES TEM UMA CASA SO, E AS PORTAS
  --     CHAMAM A CONTA (4.10.3). E a assercao da PARIDADE, e ela tem as DUAS
  --     metades -- prosa nao segura isso, porque tres copias da mesma guarda
  --     aplicam VERDE e a divergencia so aparece no dia em que alguem edita uma
  --     das tres.
  --      ELA NASCE PARCIAL AQUI E FICA COMPLETA NA T5: nesta passada afere
  --     `calcular_tributos_da_fatura` e `previa_fiscal`. `emitir_fatura` e
  --     `previa_de_fatura` so entram quando forem REPUBLICADAS (Bloco I) --
  --     aferi-las agora leria o corpo da 0060, que nao chama a funcao nenhuma, e
  --     a assercao derrubaria a migration por um fato VERDADEIRO NA HORA ERRADA."""

NOVO_25A = """  --  25 (COMPLETA NA T5). AS DUAS GUARDAS BLOQUEANTES TEM UMA CASA SO, E AS
  --     TRES PORTAS CHAMAM A CONTA (4.10.3). E a assercao da PARIDADE, e ela tem
  --     as DUAS metades -- prosa nao segura isso, porque tres copias da mesma
  --     guarda aplicam VERDE e a divergencia so aparece no dia em que alguem
  --     edita uma das tres.
  --      ELA NASCEU PARCIAL NA T3 e FECHA AQUI: com `emitir_fatura` e
  --     `previa_de_fatura` republicadas (Bloco I), as TRES portas ja existem no
  --     corpo da 0062 e as duas metades podem ser aferidas nas tres."""

sql = sub1(sql, ANCORA_25A, NOVO_25A, 'cabecalho da assercao 25')

ANCORA_25B = """  --      (a) METADE NEGATIVA -- a porta nao pode ser mais RIGIDA: reescrever a
  --     guarda aqui cria uma segunda redacao, e duas redacoes divergem no
  --     primeiro ajuste.
  if pg_catalog.strpos(v_def2, 'esta empresa ainda n') > 0
     or pg_catalog.strpos(v_def2, 'para saber se') > 0 then
    raise exception
      '0062: previa_fiscal reescreveu a guarda 13 ou a 14 -- a previa e a emissao podem divergir';
  end if;
  --      (b) METADE POSITIVA -- e ela nao e enfeite: SEM ELA, uma porta que
  --     parasse de calcular passaria na metade (a) EXATAMENTE POR NAO TER MAIS
  --     NADA ESCRITO. E o molde das assercoes 13 e 20.
  if v_def2 !~ '\\mcalcular_tributos_da_fatura\\M' then
    raise exception
      '0062: previa_fiscal nao chama calcular_tributos_da_fatura -- de onde sai a conta?';
  end if;"""

NOVO_25B = """  --      AS TRES PORTAS, NUM LACO SO -- nunca tres blocos copiados. Tres blocos
  --     copiados e exatamente como a terceira porta ficou de fora ate 08/09.
  for v_nome, v_pred in
    select p.proname, pg_catalog.pg_get_functiondef(p.oid)
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('emitir_fatura', 'previa_de_fatura', 'previa_fiscal')
  loop
    --      (a) METADE NEGATIVA -- a porta nao pode ser mais RIGIDA: reescrever
    --     a guarda nela cria uma segunda redacao, e duas redacoes divergem no
    --     primeiro ajuste.
    if pg_catalog.strpos(v_pred, 'esta empresa ainda n') > 0
       or pg_catalog.strpos(v_pred, 'para saber se') > 0 then
      raise exception
        '0062: % reescreveu a guarda 13 ou a 14 -- a previa e a emissao podem divergir', v_nome;
    end if;
    --      (b) METADE POSITIVA -- e ela nao e enfeite: SEM ELA, uma porta que
    --     parasse de calcular passaria na metade (a) EXATAMENTE POR NAO TER
    --     MAIS NADA ESCRITO. E o molde das assercoes 13 e 20.
    if v_pred !~ '\\mcalcular_tributos_da_fatura\\M' then
      raise exception
        '0062: % nao chama calcular_tributos_da_fatura -- de onde sai a conta?', v_nome;
    end if;
  end loop;
  --      E A CONTAGEM: as TRES tem de ter sido lidas. Um nome digitado errado
  --     na lista acima faria o laco rodar sobre DUAS portas e a assercao
  --     passaria sem aferir a terceira -- que e o defeito que ela existe para
  --     nao repetir.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('emitir_fatura', 'previa_de_fatura', 'previa_fiscal');
  if v_n <> 3 then
    raise exception
      '0062: a assercao 25 achou % das TRES portas -- uma delas nao existe com esse nome', v_n;
  end if;"""

sql = sub1(sql, ANCORA_25B, NOVO_25B, 'corpo da assercao 25')

with open(CAM, 'w', encoding='utf-8', newline='\n') as f:
    f.write(sql)

# =========================================================================
# 4. O rollback -- as duas RPCs de volta ao corpo da 0060, COPIADO
# =========================================================================

down = open(DOWN, encoding='utf-8').read()
emitir60 = open('scratchpad/t5/emitir_0060.sql', encoding='utf-8').read().rstrip('\n')
previa60 = open('scratchpad/t5/previa_0060.sql', encoding='utf-8').read().rstrip('\n')

ANCORA_DOWN = """-- >>> A T5 E A T6 ESCREVEM AS QUATRO RPCs RESTAURADAS ACIMA DESTA LINHA. <<<"""

NOVO_DOWN = """--  AS DUAS RPCs DA T5, DE VOLTA AO CORPO DA 0060 -- COPIADO, e nao
-- referenciado: um `down` que dependa de outro arquivo nao roda quando mais
-- precisa. Elas voltam SEM o passo 6.5 e SEM as chaves novas, que e o estado em
-- que a producao estava antes desta fase.
--  E O `comment on` VOLTA JUNTO. `comment on` nao acompanha `create or
-- replace`: sem estas duas linhas o banco ficaria com a funcao da 0060 e o
-- contrato da 0062, dizendo SETE chaves sobre uma funcao que devolve cinco.
--  ELAS VEM ANTES DOS `drop function` das auxiliares: as versoes da 0062
-- CHAMAM `calcular_tributos_da_fatura`, e derrubar a auxiliar primeiro deixaria
-- as duas apontando para funcao inexistente ate o `create or replace` rodar.

""" + emitir60 + """


""" + previa60 + """


-- >>> A T6 ESCREVE `cancelar_fatura` E `emitir_credito_de_fatura` RESTAURADAS
--     ACIMA DESTA LINHA. <<<"""

down = sub1(down, ANCORA_DOWN, NOVO_DOWN, 'marcador do down')

with open(DOWN, 'w', encoding='utf-8', newline='\n') as f:
    f.write(down)

print('ok')
