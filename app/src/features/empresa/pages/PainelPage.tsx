import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LayoutGroup } from 'motion/react';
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
import { useSlotDaTopbar } from '../slotDaTopbar';
import { LIMITE_MESES_FUTURO, useMesAtivo } from '../mesAtivoContexto';
import { MESES_CURTOS } from '../components/painel/formulasDoPainel';
import { anoMesDeISO, janelaDoRio, marcaDeHojeNaRegua, nomeDoMes, reguaDoAno, saudacaoDaHora } from '../components/painel/barraDoPainel';
import { BarraDeStatusDoPainel } from '../components/painel/BarraDeStatusDoPainel';
import { BarraDoPainel } from '../components/painel/BarraDoPainel.tsx';
import { IcAjustes } from '../components/painel/iconesB2';
import { useContagemDaFaixa } from '../components/painel/usoDaFaixa';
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
  const { ano, mes, competencia, periodo, irPara, anterior, proximo, podeAvancar } = useMesAtivo();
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
  const corrente = hojeDoEspaco === null ? null : anoMesDeISO(hojeDoEspaco);
  const meses = corrente === null ? [] : reguaDoAno({ ano, mes }, corrente, LIMITE_MESES_FUTURO);
  const marcaDeHoje = hojeDoEspaco === null ? null : marcaDeHojeNaRegua(hojeDoEspaco, ano);
  const ehMesCorrente = corrente !== null && corrente.ano === ano && corrente.mes === mes;
  //  A barra de status vive na topbar do Volt (portal no vão dela, `slotDaTopbar.ts`).
  const topbar = useSlotDaTopbar();
  const faixa = useContagemDaFaixa(modulosDaFaixa);
  const sincronizadoEm =
    faixa.atualizadoEm > 0 ? new Date(faixa.atualizadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : null;

  const [personalizando, setPersonalizando] = useState(false);
  const botaoPersonalizar = useRef<HTMLButtonElement>(null);
  const sairDoModo = () => {
    setPersonalizando(false);
    //  §8.6: Concluir/Cancelar devolvem o foco ao Personalizar.
    window.requestAnimationFrame(() => botaoPersonalizar.current?.focus());
  };
  const botao = layout.mostrarPersonalizar && !personalizando ? (
    <button ref={botaoPersonalizar} type="button" className="btn" onClick={() => setPersonalizando(true)}>
      <IcAjustes /> Personalizar
    </button>
  ) : null;

  return (
    <ProvedorDeMovimento>
      <LayoutGroup>
        <FrenteDoTempo mes={{ ano, mes }}>
          <div data-painel>
            {topbar?.slot
              ? createPortal(
                  <BarraDeStatusDoPainel
                    nomeDaEmpresa={nomeDoEspaco ?? 'Empresa'}
                    periodo={`${(MESES_CURTOS[mes - 1] ?? '').toUpperCase()}/${ano}`}
                    visao={`${vinculo?.papel === 'dono' ? 'dono' : (vinculo?.cargoNome ?? 'membro')} · ${efetiva.visiveis.length} de ${aoAlcance.length} blocos`}
                    pendenciasHoje={layout.mostrarFaixa ? (faixa.carregando ? null : faixa.total) : undefined}
                    sincronizadoEm={sincronizadoEm}
                    lancamentos={totais.data?.mes.quantidade ?? null}
                  />,
                  topbar.slot,
                )
              : null}
            <BarraDoPainel
              saudacao={saudacaoDaHora(new Date().getHours())}
              nomeDoMes={nomeDoMes(mes)}
              rotuloDoMes={periodo.rotulo.replace(' de ', ' ')}
              janelaDoRio={janelaDoRio({ ano, mes })}
              comProjecao={ehMesCorrente}
              meses={meses}
              marcaDeHoje={marcaDeHoje}
              podeVoltar
              podeAvancar={podeAvancar}
              aoAnterior={anterior}
              aoProximo={proximo}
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
