import subprocess, sys

CAM = 'supabase/migrations/0062_fiscal.sql'
BOM = 'scratchpad/t5/0062.bom'

SONDAS = {
    # MINOR 3 -- volta a somar os valores CRUS na previa.
    'c40': ('round(sum(round(x.valor, 2)), 2) as valor',
            'round(sum(x.valor), 2) as valor',
            'caso 40:'),
    # IMPORTANT 1 -- volta a afirmar 1708 para TODO IRRF.
    'c4': ("""                       when v_r.trib = 'irrf'
                            and v_r.aliquota = c_irrf_servicos then c_darf_irrf""",
           """                       when v_r.trib = 'irrf' then c_darf_irrf""",
           'caso 4:'),
}

nome = sys.argv[1]
alvo, novo, grep = SONDAS[nome]
bom = open(BOM, encoding='utf-8').read()
if bom.count(alvo) != 1:
    print('ANCORA aparece %d vezes' % bom.count(alvo)); sys.exit(2)
open(CAM, 'w', encoding='utf-8', newline='\n').write(bom.replace(alvo, novo))
try:
    r = subprocess.run(['npx.cmd', 'playwright', 'test', '--project=unit',
                        'tests/migration-0062.spec.ts', '--reporter=line', '-g', grep],
                       cwd='app', capture_output=True, text=True, timeout=600)
    saida = r.stdout + r.stderr
finally:
    open(CAM, 'w', encoding='utf-8', newline='\n').write(bom)
print('===== SONDA %s (%s) =====' % (nome, grep))
guardar = False
for l in saida.splitlines():
    t = l.strip()
    if t.startswith('Error:') or 'Expected' in t or 'Received' in t or 'passed' in t or 'failed' in t or t.startswith('-   ') or t.startswith('+   '):
        print(t[:220])
