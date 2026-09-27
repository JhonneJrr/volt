/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { useEffect, useRef, useState } from 'react';
import { useHojeDoEspaco, useMeuVinculo, usePreferenciasDoPainel, useRegistrarPlacar, useFaixaHoje } from '../../../../lib/hooks';
import type { IdDoItemDoHoje, ItemDoHoje, ModuloDoHoje, PlacarDoDia } from '../../../../lib/painel/tipos';
import { useMenosMovimento } from '../../../../components/ui/useMenosMovimento';
import { useMesAtivo } from '../../mesAtivoContexto';
import { itemAoAlcance } from './destinosDoHoje';
import { AREA_DO_MODULO, itensExibidos, pendentesAposEnvio, transicaoDaFaixa } from './modeloDaFaixa';
import type { MemoriaViva, PendentesDoPlacar, TransicaoDaFaixa } from './modeloDaFaixa';
import { montarFaixa, novidadesDoPlacar, placarDoDia, precisaGravarPlacar, unirPlacarLocal } from './reguaDoHoje';
import { VistaDaFaixa } from './vistas/VistaDaFaixa';

const TEMPO_DA_NOVA_MS = 4_000;
const TEMPO_DO_RESOLVIDO_MS = 1_600;
const TEMPO_DA_TRAVESSIA_MS = 1_800;

interface EstadoVivo {
  rodadaId: string | null;
  transicao: TransicaoDaFaixa | null;
  mostrarNovas: boolean;
  mostrarResolvidos: boolean;
  mostrarTravessias: boolean;
}

const ESTADO_INICIAL: EstadoVivo = { rodadaId: null, transicao: null, mostrarNovas: false, mostrarResolvidos: false, mostrarTravessias: false };

/**
 * A faixa Hoje (spec §5.4): os MESMOS resumos dos blocos (`useFaixaHoje`,
 * `useQueries`), só dos módulos que o cargo vê. Viva a cada resposta (§8.3),
 * fala uma vez por atualização (§8.6) e guarda o placar do dia no banco (D21).
 */
export function FaixaHoje({ modulos }: { modulos: readonly ModuloDoHoje[] }) {
  const { competencia } = useMesAtivo();
  const { hoje } = useHojeDoEspaco();
  const { vinculo } = useMeuVinculo();
  const menos = useMenosMovimento();
  const fontes = useFaixaHoje(modulos, competencia);
  const preferencias = usePreferenciasDoPainel();
  const registrar = useRegistrarPlacar();

  const aoAlcance = (id: IdDoItemDoHoje) => itemAoAlcance(vinculo, id);
  const faixa = montarFaixa(fontes, aoAlcance);
  //  TODOS os tipos (inclusive zero): é o zero que diz "resolvido" (§5.4).
  const todas = fontes.flatMap((f) => f.pendencias ?? []).filter((i) => aoAlcance(i.id));
  const chave = todas.map((i) => `${i.id}:${i.quantidade}`).join('|');
  //  Fix round 1, achado 2: o SINAL de rodada concluída, independente do dado
  //  ter mudado -- `dataUpdatedAt` avança a cada busca resolvida, mesmo que a
  //  RPC volte com as MESMAS quantidades.
  const ultimaRodada = Math.max(0, ...fontes.map((f) => f.atualizadoEm));
  const rodadaId = `${chave}::${ultimaRodada}`;
  const exibidos = hoje === null ? [] : itensExibidos(faixa.itens, fontes, hoje);

  const memoria = useRef<MemoriaViva | null>(null);
  const itensAntesRef = useRef<readonly ItemDoHoje[] | null>(null);
  const pendentes = useRef<{ dia: string | null; vistas: Set<IdDoItemDoHoje>; zeradas: Set<IdDoItemDoHoje> }>({
    dia: null,
    vistas: new Set(),
    zeradas: new Set(),
  });
  const [placarLocal, setPlacarLocal] = useState<PlacarDoDia | null>(null);
  const [estado, setEstado] = useState<EstadoVivo>(ESTADO_INICIAL);

  /**
   * Fix round 3, achado 1: a transição precisa estar disponível NO MESMO
   * render em que a pendência zera. Antes, `resolvidos` só era preenchido
   * dentro de um `useEffect` -- o PRIMEIRO commit já trocava a grade pelo
   * vazio (`faixa.vazia`, calculado aqui em cima, síncrono) e desmontava o
   * `NumeroVivo`; o efeito remontava o item resolvido DEPOIS, já em zero,
   * sem o valor anterior para o odômetro contar até lá.
   *
   * O padrão é o de "ajustar estado durante a renderização" (React): compara
   * a `rodadaId` desta passada com a última PROCESSADA (guardada no próprio
   * estado); se mudou, calcula a pura `transicaoDaFaixa` AGORA -- antes do
   * JSX -- e ajusta o estado nesta MESMA chamada de render. React descarta a
   * saída desta passada e roda a função de novo com o estado novo, sem
   * pintar o intermediário: o commit que o usuário vê já sai com o item
   * resolvido na mesma `key`, e o odômetro (montado, não remontado) rola do
   * valor anterior até zero.
   */
  if (!faixa.carregando && hoje !== null && rodadaId !== estado.rodadaId) {
    itensAntesRef.current = memoria.current?.base.itens ?? null;
    const r = transicaoDaFaixa(memoria.current, todas, fontes, hoje, competencia);
    memoria.current = r.memoria;
    setEstado({
      rodadaId,
      transicao: r,
      mostrarNovas: r.novas.size > 0,
      mostrarResolvidos: r.resolvidos.length > 0,
      mostrarTravessias: r.travessias.size > 0,
    });
  }

  //  Efeitos: SÓ o que é efeito -- o timer que fecha a janela do selo
  //  ("nova"/"resolvido"/"+N") depois que ela já apareceu no commit acima.
  useEffect(() => {
    if (estado.transicao === null || menos) return;
    const rodada = estado.rodadaId;
    const r = estado.transicao;
    const timers: number[] = [];
    if (r.novas.size > 0) {
      timers.push(window.setTimeout(() => setEstado((e) => (e.rodadaId === rodada ? { ...e, mostrarNovas: false } : e)), TEMPO_DA_NOVA_MS));
    }
    if (r.resolvidos.length > 0) {
      timers.push(window.setTimeout(() => setEstado((e) => (e.rodadaId === rodada ? { ...e, mostrarResolvidos: false } : e)), TEMPO_DO_RESOLVIDO_MS));
    }
    if (r.travessias.size > 0) {
      timers.push(window.setTimeout(() => setEstado((e) => (e.rodadaId === rodada ? { ...e, mostrarTravessias: false } : e)), TEMPO_DA_TRAVESSIA_MS));
    }
    return () => timers.forEach((t) => window.clearTimeout(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado.rodadaId, menos]);

  //  Efeitos: o placar (D21) -- acumula o que ainda não foi gravado; retenta
  //  a cada rodada concluída ENQUANTO houver pendente (fix round 1, achado 2).
  useEffect(() => {
    if (faixa.carregando || hoje === null || estado.rodadaId === null) return;
    if (pendentes.current.dia !== hoje) pendentes.current = { dia: hoje, vistas: new Set(), zeradas: new Set() };
    const novidades = novidadesDoPlacar(itensAntesRef.current, todas);
    for (const id of novidades.vistas) pendentes.current.vistas.add(id);
    for (const id of novidades.zeradas) pendentes.current.zeradas.add(id);
    const aEnviar = { vistas: [...pendentes.current.vistas], zeradas: [...pendentes.current.zeradas] };
    const salvo = preferencias.data?.placar_do_dia ?? null;
    if (precisaGravarPlacar(salvo, hoje, aEnviar)) {
      setPlacarLocal((antes) => unirPlacarLocal(antes ?? salvo, hoje, aEnviar));
      //  Fix round 2, achado 2: a memória de pendências é a PURA
      //  `pendentesAposEnvio` -- sucesso limpa SÓ o que foi enviado; falha
      //  mantém tudo, para o próximo refresh reenviar. Chamada nos DOIS
      //  desfechos, nunca só no sucesso.
      const aplicarEnvio = (sucesso: boolean) => {
        const dia = pendentes.current.dia;
        const atual: PendentesDoPlacar = { vistas: [...pendentes.current.vistas], zeradas: [...pendentes.current.zeradas] };
        const proximo = pendentesAposEnvio(atual, aEnviar, sucesso);
        pendentes.current = { dia, vistas: new Set(proximo.vistas), zeradas: new Set(proximo.zeradas) };
      };
      registrar.mutate(aEnviar, {
        onSuccess: () => aplicarEnvio(true),
        onError: () => aplicarEnvio(false),
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado.rodadaId]);

  const salvo = preferencias.data?.placar_do_dia ?? null;
  const exibido = hoje !== null && placarLocal !== null && placarLocal.dia === hoje ? unirPlacarLocal(salvo, hoje, placarLocal) : salvo;
  const placar = hoje === null ? { resolvidas: 0, total: 0, celulas: [] } : placarDoDia(exibido, hoje);
  //  Movimento reduzido: troca seca (§8.3) -- sem selo temporário nenhum.
  const resolvidos = !menos && estado.mostrarResolvidos ? estado.transicao?.resolvidos ?? [] : [];
  const novas = !menos && estado.mostrarNovas ? estado.transicao?.novas ?? new Set<IdDoItemDoHoje>() : new Set<IdDoItemDoHoje>();
  const atravessados = !menos && estado.mostrarTravessias ? estado.transicao?.travessias ?? new Map<IdDoItemDoHoje, number>() : new Map<IdDoItemDoHoje, number>();
  const mensagem = estado.transicao?.mensagem ?? '';

  return (
    <VistaDaFaixa
      carregando={faixa.carregando || hoje === null}
      vazia={faixa.vazia}
      falhas={faixa.fontesComFalha.map((m) => AREA_DO_MODULO[m])}
      trilhas={faixa.trilhas.map((t) => ({ trilha: t.trilha, filas: t.filas, itens: exibidos.filter((e) => e.trilha === t.trilha) }))}
      resolvidos={resolvidos}
      novas={novas}
      atravessados={atravessados}
      placar={placar}
      mensagem={mensagem}
    />
  );
}
