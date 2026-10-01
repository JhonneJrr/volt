"""Sonda de falso verde: muta a 0062, roda `caso 1` e devolve a saida.

Uso: python scratchpad/t5/sonda.py <nome-da-sonda>
Cada sonda desfaz a mutacao ANTES de sair, mesmo se o teste explodir.
"""
import subprocess
import sys

CAM = 'supabase/migrations/0062_fiscal.sql'
BOM = 'scratchpad/t5/0062.bom'

COMENTARIO_VELHO = (
    "comment on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid) is\n"
    "  'Devolve jsonb de CINCO chaves, todas sempre presentes. DOZE guardas, DEZOITO mensagens de 22023.';"
)

SONDAS = {
    # A6 -- apaga o marcador `-- 0062 ` do corpo de emitir_fatura, SO DELE.
    'a6': [(
        '  --  PASSO 6.5 -- 0062 -- A APURACAO E OS TITULOS DE RETENCAO',
        '  --  PASSO 6.5 -- A APURACAO E OS TITULOS DE RETENCAO',
    )],
    # A5 -- erra UM tipo na assinatura: `create or replace` vira `create` de
    #       sobrecarga silenciosa e a original fica viva.
    'a5': [(
        '  p_vencimento date, p_observacao text, p_contrato_origem uuid)\nreturns jsonb   --  as SETE chaves',
        '  p_vencimento date, p_observacao text, p_contrato_origem text)\nreturns jsonb   --  as SETE chaves',
    )],
    # A10 -- tira o `grant execute` de emitir_fatura (o `revoke` fica).
    'a10': [(
        'grant execute on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid)\n  to authenticated;\n',
        '',
    )],
    # A14-neg -- devolve o comentario ANTIGO, com os numeros velhos.
    'a14neg': [('COMENTARIO_NOVO', COMENTARIO_VELHO)],
    # A14-pos -- apaga o `liquido_previsto` do comentario de previa_de_fatura.
    'a14pos': [('e liquido_previsto (o bruto menos os retidos', 'e o liquido (o bruto menos os retidos')],
    # A25-neg -- reescreve a guarda 14 dentro de emitir_fatura ("por seguranca").
    'a25neg': [(
        "  c_darf_irrf    constant text := '1708';",
        "  c_zelo_indevido constant text := 'nao da para saber se este cliente e PF ou PJ';\n"
        "  c_darf_irrf    constant text := '1708';",
    )],
    # A25-pos -- previa_de_fatura para de chamar a conta.
    'a25pos': [(
        '    from public.calcular_tributos_da_fatura(\n'
        '           null::uuid, v_base, v_total, p_cliente, v_espaco, current_date) t;',
        '    from public.previa_sem_conta_inexistente(v_base) t;',
    )],
}


def alvo_comentario_novo(sql: str) -> str:
    i = sql.index('comment on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid) is')
    j = sql.index("';", i) + 2
    return sql[i:j]


def main() -> int:
    nome = sys.argv[1]
    bom = open(BOM, encoding='utf-8').read()
    sql = bom
    for alvo, novo in SONDAS[nome]:
        if alvo == 'COMENTARIO_NOVO':
            alvo = alvo_comentario_novo(sql)
        if sql.count(alvo) != 1:
            print('ANCORA aparece %d vezes -- sonda %s' % (sql.count(alvo), nome))
            return 2
        sql = sql.replace(alvo, novo)
    open(CAM, 'w', encoding='utf-8', newline='\n').write(sql)
    try:
        r = subprocess.run(
            ['npx.cmd', 'playwright', 'test', '--project=unit',
             'tests/migration-0062.spec.ts', '--reporter=line', '-g', 'caso 1:'],
            cwd='app', capture_output=True, text=True, timeout=600)
        saida = r.stdout + r.stderr
    finally:
        open(CAM, 'w', encoding='utf-8', newline='\n').write(bom)
    linhas = [l for l in saida.splitlines()
              if '0062:' in l or 'passed' in l or 'failed' in l or 'Error' in l]
    print('===== SONDA %s =====' % nome)
    for l in linhas[:12]:
        print(l.strip()[:300])
    return 0


sys.exit(main())
