import { useMemo } from 'react';
import { LayoutGroup } from 'motion/react';
import { Button, GlassCard } from '../../../components/ui';
import { ProvedorDeMovimento } from '../../../components/ui/movimento';
import {
  useMeuVinculo,
  usePreferenciasDoPainel,
  useRecolhidosDoPainel,
  useSalvarOrdemDoPainel,
  useTotaisDoPainel,
} from '../../../lib/hooks';
import { useNomeDoEspacoAtivo } from '../../espacos/useNomeDoEspacoAtivo';
import { LIMITE_MESES_FUTURO, mesCorrente, useMesAtivo } from '../mesAtivoContexto';
import { mesesDaRegua } from '../components/painel/barraDoPainel';
import { BarraDoPainel } from '../components/painel/BarraDoPainel.tsx';
import { modulosDaFaixaAoAlcance } from '../components/painel/destinosDoHoje';
import { FaixaHoje } from '../components/painel/FaixaHoje';
import { FrenteDoTempo } from '../components/painel/FrenteDoTempo.tsx';
import { ListaDeBlocos } from '../components/painel/ListaDeBlocos';
import {
  blocosAoAlcance,
  layoutDoPainel,
  ordemEfetiva,
  paraGravar,
  restaurarPadrao,
} from '../components/painel/registroDeBlocos';

/**
 * Painel (microprocessos `12.5` fluxo de caixa e `2.5` forecast — ver
 * `docs/MAPA-DE-PROCESSOS.md`), spec `2026-09-26-painel-novo-design.md`.
 *
 * Em cima, a faixa Hoje (o que pede ação em todas as áreas, só dos módulos
 * que o cargo vê — sem nenhum, ela não aparece, §9.4); embaixo, os onze
 * blocos do registro (`registroDeBlocos.ts`), cada um
 * somado NO BANCO por uma função que devolve um `jsonb` (0073), na ordem do
 * vínculo × preferências da pessoa (`preferencias_do_painel`, 0072).
 *
 * 🔴 Bloco sem verbo não monta e não busca (D3). Com o vínculo em voo, só o
 * bloco 1 (sem verbo) monta, e o atalho "Lançar" não pisca (§9.1).
 * 🔴 O mês ativo é o GLOBAL (`useMesAtivo`, o mesmo da topbar); a régua chama
 * `irPara` (D28). O mês desliza; o hoje fica (§6.0a).
 */
export function PainelPage() {
  const { ano, mes, competencia, periodo, irPara } = useMesAtivo();
  const nomeDoEspaco = useNomeDoEspacoAtivo();
  const { vinculo, isPending: vinculoPendente } = useMeuVinculo();
  const preferencias = usePreferenciasDoPainel();
  const salvarOrdem = useSalvarOrdemDoPainel();
  const { recolhidos, alternar, definirTodos } = useRecolhidosDoPainel();
  //  A contagem da barra: a MESMA consulta do bloco 1 (mesma chave, uma chamada).
  const totais = useTotaisDoPainel(competencia);

  const aoAlcance = useMemo(() => blocosAoAlcance(vinculo, vinculoPendente), [vinculo, vinculoPendente]);
  const efetiva = ordemEfetiva(aoAlcance, preferencias.data ?? null);
  const modulosDaFaixa = modulosDaFaixaAoAlcance(vinculo, vinculoPendente);
  const layout = layoutDoPainel({ vinculoPendente, aoAlcance, modulosDaFaixa, visiveis: efetiva.visiveis });
  const preferenciaPronta = !preferencias.isPending || preferencias.isError;
  const todosRecolhidos = efetiva.visiveis.length > 0 && efetiva.visiveis.every((id) => recolhidos.has(id));
  const meses = mesesDaRegua({ ano, mes }, mesCorrente(), LIMITE_MESES_FUTURO);

  return (
    <ProvedorDeMovimento>
      <LayoutGroup>
        <FrenteDoTempo mes={{ ano, mes }}>
          <div data-painel className="flex flex-col gap-6 p-6 lg:p-8">
            <BarraDoPainel
              nomeDaEmpresa={nomeDoEspaco ?? 'Empresa'}
              rotuloDoMes={periodo.rotulo}
              quantidade={totais.data?.mes.quantidade ?? null}
              meses={meses}
              aoIrPara={irPara}
              podeRecolher={efetiva.visiveis.length > 0}
              todosRecolhidos={todosRecolhidos}
              aoAlternarTodos={() => definirTodos(efetiva.visiveis, !todosRecolhidos)}
            />

            {layout.mostrarFaixa ? <FaixaHoje modulos={modulosDaFaixa} /> : null}

            {preferencias.isError ? (
              <p role="status" className="text-xs text-text-muted">
                Não consegui guardar suas preferências agora.
              </p>
            ) : null}

            {!preferenciaPronta ? (
              <div aria-busy="true" className="h-40 rounded-glass bg-surface-sunken" />
            ) : layout.todosEscondidos ? (
              <GlassCard data-todos-escondidos className="flex flex-col items-start gap-3">
                <p className="text-sm text-text-secondary">Todos os blocos estão escondidos.</p>
                <Button type="button" size="md" variant="secondary" onClick={() => salvarOrdem.mutate(paraGravar(restaurarPadrao(aoAlcance)))}>
                  Restaurar padrão
                </Button>
              </GlassCard>
            ) : (
              <ListaDeBlocos
                visiveis={efetiva.visiveis}
                recolhidos={recolhidos}
                aoAlternar={alternar}
                mostrarLancar={layout.mostrarLancar}
              />
            )}
          </div>
        </FrenteDoTempo>
      </LayoutGroup>
    </ProvedorDeMovimento>
  );
}
