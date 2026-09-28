import { useMemo, useRef, useState } from 'react';
import { LayoutGroup } from 'motion/react';
import { SlidersHorizontal } from 'lucide-react';
import { Button, GlassCard } from '../../../components/ui';
import { ProvedorDeMovimento } from '../../../components/ui/movimento';
import {
  useHojeDoEspaco,
  useMeuVinculo,
  usePreferenciasDoPainel,
  useRecolhidosDoPainel,
  useSalvarOrdemDoPainel,
  useTotaisDoPainel,
} from '../../../lib/hooks';
import { useNomeDoEspacoAtivo } from '../../espacos/useNomeDoEspacoAtivo';
import { LIMITE_MESES_FUTURO, useMesAtivo } from '../mesAtivoContexto';
import { anoMesDeISO, mesesDaRegua } from '../components/painel/barraDoPainel';
import { BarraDoPainel } from '../components/painel/BarraDoPainel.tsx';
import { modulosDaFaixaAoAlcance } from '../components/painel/destinosDoHoje';
import { FaixaHoje } from '../components/painel/FaixaHoje';
import { FrenteDoTempo } from '../components/painel/FrenteDoTempo.tsx';
import { GavetaDeEscondidos } from '../components/painel/GavetaDeEscondidos';
import { ListaDeBlocos } from '../components/painel/ListaDeBlocos';
import { ModoPersonalizar } from '../components/painel/ModoPersonalizar';
import {
  blocosAoAlcance,
  definicaoDe,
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
  //  A régua usa o hoje DO ESPAÇO (fuso da empresa), nunca `new Date()` local
  //  (onda final, achado do Codex): perto de virada de mês, os dois fusos podem
  //  discordar sobre em que mês estamos. Sem o hoje ainda, a régua NÃO inventa.
  const { hoje: hojeDoEspaco } = useHojeDoEspaco();

  const aoAlcance = useMemo(() => blocosAoAlcance(vinculo, vinculoPendente), [vinculo, vinculoPendente]);
  const efetiva = ordemEfetiva(aoAlcance, preferencias.data ?? null);
  const modulosDaFaixa = modulosDaFaixaAoAlcance(vinculo, vinculoPendente);
  const layout = layoutDoPainel({ vinculoPendente, aoAlcance, modulosDaFaixa, visiveis: efetiva.visiveis });
  const preferenciaPronta = !preferencias.isPending || preferencias.isError;
  const todosRecolhidos = efetiva.visiveis.length > 0 && efetiva.visiveis.every((id) => recolhidos.has(id));
  //  Sem o hoje do espaço ainda (fuso em voo), a régua fica vazia -- não
  //  inventa mês nenhum a partir do relógio local.
  const meses = hojeDoEspaco === null ? [] : mesesDaRegua({ ano, mes }, anoMesDeISO(hojeDoEspaco), LIMITE_MESES_FUTURO);

  const [personalizando, setPersonalizando] = useState(false);
  const botaoPersonalizar = useRef<HTMLButtonElement>(null);
  const sairDoModo = () => {
    setPersonalizando(false);
    //  §8.6: Concluir/Cancelar devolvem o foco ao Personalizar.
    window.requestAnimationFrame(() => botaoPersonalizar.current?.focus());
  };
  const botao = layout.mostrarPersonalizar && !personalizando ? (
    <Button ref={botaoPersonalizar} type="button" size="md" variant="secondary" onClick={() => setPersonalizando(true)}>
      <SlidersHorizontal size={16} aria-hidden /> Personalizar
    </Button>
  ) : null;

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
              personalizar={botao}
            />

            {layout.mostrarFaixa ? <FaixaHoje modulos={modulosDaFaixa} /> : null}

            {preferencias.isError ? (
              <p role="status" className="text-xs text-text-muted">
                Não consegui guardar suas preferências agora.
              </p>
            ) : null}

            {!preferenciaPronta ? (
              <div aria-busy="true" className="h-40 rounded-glass bg-surface-sunken" />
            ) : personalizando ? (
              <ModoPersonalizar
                aoAlcance={aoAlcance}
                salvo={{ ordem: efetiva.ordem, escondidos: efetiva.escondidos }}
                recolhidos={recolhidos}
                aoAlternar={alternar}
                mostrarLancar={layout.mostrarLancar}
                aoSair={sairDoModo}
              />
            ) : layout.todosEscondidos ? (
              <GlassCard data-todos-escondidos className="flex flex-col items-start gap-3">
                <p className="text-sm text-text-secondary">Todos os blocos estão escondidos.</p>
                <div className="flex flex-wrap gap-2">
                  {botao}
                  <Button type="button" size="md" variant="secondary" onClick={() => salvarOrdem.mutate(paraGravar(restaurarPadrao(aoAlcance)))}>
                    Restaurar padrão
                  </Button>
                </div>
              </GlassCard>
            ) : (
              <>
                <ListaDeBlocos visiveis={efetiva.visiveis} recolhidos={recolhidos} aoAlternar={alternar} mostrarLancar={layout.mostrarLancar} />
                <GavetaDeEscondidos escondidos={efetiva.escondidos.map((id) => ({ id, titulo: definicaoDe(id).titulo }))} />
              </>
            )}
          </div>
        </FrenteDoTempo>
      </LayoutGroup>
    </ProvedorDeMovimento>
  );
}
