CAM = 'supabase/migrations/0062_fiscal.sql'
s = open(CAM, encoding='utf-8').read()


def sub1(texto, alvo, novo, rotulo):
    n = texto.count(alvo)
    if n != 1:
        raise SystemExit('ANCORA %s aparece %d vezes' % (rotulo, n))
    return texto.replace(alvo, novo)


# =========================================================================
# IMPORTANT 1 -- o DARF do IRRF de 1% e NULO, nao '1708'
# =========================================================================

s = sub1(
    s,
    """  --  OS CODIGOS DE DARF (7.4), gravados em `origem_metadata` para o 11.5 achar
  -- o que compensar. Eles NAO sao aliquota e NAO entram em conta nenhuma: sao a
  -- guia em que o tomador recolhe. ISS sai NULO -- guia municipal, nao DARF.
  c_darf_irrf    constant text := '1708';
  c_darf_csrf    constant text := '5952';
""",
    """  --  OS CODIGOS DE DARF (7.4), gravados em `origem_metadata` para o 11.5 achar
  -- o que compensar. Eles NAO sao aliquota e NAO entram em conta nenhuma: sao a
  -- guia em que o tomador recolhe. ISS sai NULO -- guia municipal, nao DARF.
  c_darf_irrf    constant text := '1708';
  c_darf_csrf    constant text := '5952';
  --  E O 1708 SO VALE PARA OS SERVICOS PROFISSIONAIS (RIR/2018 art. 714), que
  -- sao os de 1,5%. Os do art. 716 -- limpeza, vigilancia, locacao de mao de
  -- obra --, que retem 1%, recolhem em OUTROS codigos, por natureza. Escrever
  -- 1708 para eles NAO e um palpite: e uma AFIRMACAO FALSA, e o 11.5 vai le-la
  -- como verdade na hora de compensar. Dinheiro na guia errada.
  --   FAIL-CLOSED: fora da aliquota de servicos profissionais o codigo sai
  -- NULO e o metadado leva a frase que diz o que fazer. Nulo e "nao sei,
  -- pergunte ao contador"; um codigo errado e pior que codigo nenhum.
  --   POR QUE O NUMERO MORA AQUI E NAO EM `calcular_tributos_da_fatura`: la ele
  -- seria uma ALIQUOTA -- ela MULTIPLICA, e uma constante no corpo reescreveria
  -- a historia das faturas antigas no dia em que a lei mudasse; a assercao 16
  -- do Bloco M derruba a migration se qualquer uma das quatro aparecer naquele
  -- corpo, e com razao. Aqui o numero NAO entra em conta nenhuma: ele so
  -- COMPARA, para escolher a GUIA. Nenhum valor desta funcao muda por causa
  -- dele.
  --   A SAIDA LIMPA E UMA COLUNA `irrf_codigo_darf` EM `parametros_fiscais` --
  -- mudanca de schema fora desta tarefa, registrada como divida no fecho da
  -- fase. Ate la, o fail-closed.
  c_irrf_servicos constant numeric := 0.015;
  c_darf_incerto constant text :=
    U&'confirme o c\\00F3digo do DARF com o contador';
""",
    'constantes de DARF')

s = sub1(
    s,
    """    select ft.id as id, ft.tributo::text as trib, ft.vencimento as venc,
           ft.setor_id as setor, ft.valor as valor
      from public.fatura_tributos ft""",
    """    select ft.id as id, ft.tributo::text as trib, ft.vencimento as venc,
           ft.setor_id as setor, ft.valor as valor, ft.aliquota as aliquota
      from public.fatura_tributos ft""",
    'cursor do laco de retencao')

s = sub1(
    s,
    """        'darf',      case v_r.trib
                       when 'irrf' then c_darf_irrf
                       when 'csrf' then c_darf_csrf
                       else null
                     end,
        'geracao',   1))""",
    """        --  O `darf` E O `darf_observacao` SAO UM PAR, e sempre um dos dois e
        -- nulo: ou o codigo e conhecido, ou a frase diz que nao e. ISS fica com
        -- os DOIS nulos -- guia MUNICIPAL, e mandar "confirme o DARF" ali seria
        -- falar do documento errado.
        'darf',      case
                       when v_r.trib = 'csrf' then c_darf_csrf
                       when v_r.trib = 'irrf'
                            and v_r.aliquota = c_irrf_servicos then c_darf_irrf
                       else null
                     end,
        'darf_observacao',
                     case
                       when v_r.trib = 'irrf'
                            and v_r.aliquota <> c_irrf_servicos
                       then c_darf_incerto
                       else null
                     end,
        'geracao',   1))""",
    'darf no origem_metadata')

# =========================================================================
# MINOR 3 -- a base da previa e a soma dos itens JA ARREDONDADOS
# =========================================================================

s = sub1(
    s,
    """    from (select x.vencimento as venc, x.setor_id as setor,
                 --  `round(..., 2)`, o MESMO da emissao: `montar_linhas_de_fatura`
                 -- devolve `valor` numa coluna de `returns table`, e plpgsql NAO
                 -- aplica o typmod dela -- um avulso de `10000` continua
                 -- `10000` aqui, enquanto a emissao le o mesmo numero de
                 -- `fatura_itens.valor numeric(14,2)` e diz `10000.00`. Sem esta
                 -- linha as duas concordam no VALOR e divergem no TEXTO.
                 round(sum(x.valor), 2) as valor""",
    """    from (select x.vencimento as venc, x.setor_id as setor,
                 --  `round(sum(round(v, 2)), 2)` -- E O `round` DE DENTRO QUE
                 -- IMPORTA, e ele espelha o typmod da COLUNA. A emissao soma
                 -- `fatura_itens.valor numeric(14,2)`, isto e, valores JA
                 -- ARREDONDADOS um a um; aqui as linhas vem cruas de
                 -- `montar_linhas_de_fatura`, que NAO arredonda o avulso
                 -- (0060:993, ao contrario do pro rata em 959). Sem o `round`
                 -- de dentro, `sum(round(v))` <> `round(sum(v))` e as duas
                 -- portas dao BASES DIFERENTES por grupo com avulso de
                 -- sub-centavo.
                 --  E A CONFERENCIA DO PASSO 7 NAO PEGA ISSO: quando os erros
                 -- de dois grupos se cancelam no TOTAL, ela passa e os grupos
                 -- divergem em silencio -- a tela mostrando um liquido e o caixa
                 -- outro, que e o defeito que esta fase inteira existe para
                 -- impedir. Caso de teste 40.
                 --  O `round` de FORA fica: `sum()` de `numeric` nao herda
                 -- typmod, e sem ele a previa diria `base: 10000` onde a emissao
                 -- diz `10000.00` -- mesmo valor, texto diferente.
                 round(sum(round(x.valor, 2)), 2) as valor""",
    'base da previa')

open(CAM, 'w', encoding='utf-8', newline='\n').write(s)
print('ok')
