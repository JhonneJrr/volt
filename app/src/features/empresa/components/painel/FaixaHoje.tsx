/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { useEffect, useRef, useState } from 'react';
import { useHojeDoEspaco, useMeuVinculo, usePreferenciasDoPainel, useRegistrarPlacar, useFaixaHoje } from '../../../../lib/hooks';
import type { IdDoItemDoHoje, ModuloDoHoje, PlacarDoDia } from '../../../../lib/painel/tipos';
import { useMenosMovimento } from '../../../../components/ui/useMenosMovimento';
import { useMesAtivo } from '../../mesAtivoContexto';
import { itemAoAlcance } from './destinosDoHoje';
import { AREA_DO_MODULO, itensExibidos, pendentesAposEnvio, transicaoDaFaixa } from './modeloDaFaixa';
import type { ItemExibido, MemoriaViva, PendentesDoPlacar } from './modeloDaFaixa';
import { montarFaixa, novidadesDoPlacar, placarDoDia, precisaGravarPlacar, unirPlacarLocal } from './reguaDoHoje';
import { VistaDaFaixa } from './vistas/VistaDaFaixa';

const TEMPO_DA_NOVA_MS = 4_000;
const TEMPO_DO_RESOLVIDO_MS = 1_600;
const TEMPO_DA_TRAVESSIA_MS = 1_800;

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
  //  RPC volte com as MESMAS quantidades. Sem isso, uma falha do placar nunca
  //  reenviava enquanto o refresh de 60 s trouxesse números iguais (a `chave`
  //  não mudava, o efeito não rodava de novo).
  const ultimaRodada = Math.max(0, ...fontes.map((f) => f.atualizadoEm));
  const exibidos = hoje === null ? [] : itensExibidos(faixa.itens, fontes, hoje);

  const memoria = useRef<MemoriaViva | null>(null);
  const pendentes = useRef<{ dia: string | null; vistas: Set<IdDoItemDoHoje>; zeradas: Set<IdDoItemDoHoje> }>({
    dia: null,
    vistas: new Set(),
    zeradas: new Set(),
  });
  const [mensagem, setMensagem] = useState('');
  const [novas, setNovas] = useState<ReadonlySet<IdDoItemDoHoje>>(new Set());
  const [resolvidos, setResolvidos] = useState<ItemExibido[]>([]);
  const [atravessados, setAtravessados] = useState<ReadonlyMap<IdDoItemDoHoje, number>>(new Map());
  const [placarLocal, setPlacarLocal] = useState<PlacarDoDia | null>(null);

  useEffect(() => {
    if (faixa.carregando || hoje === null) return;
    //  A transição (fix round 1, achado 1 e 3): PURA, extraída para
    //  `modeloDaFaixa.transicaoDaFaixa` -- resolve os itens que ZERARAM em
    //  ZERO (não congelados no valor antigo) e reforça a mensagem viva para
    //  o aria-live sempre mudar de texto (achado 4).
    const anteriorItens = memoria.current?.base.itens ?? null;
    const r = transicaoDaFaixa(memoria.current, todas, fontes, hoje, competencia);
    memoria.current = r.memoria;
    setMensagem(r.mensagem);

    if (!menos) {
      if (r.novas.size > 0) {
        setNovas(r.novas);
        window.setTimeout(() => setNovas(new Set()), TEMPO_DA_NOVA_MS);
      }
      if (r.resolvidos.length > 0) {
        setResolvidos(r.resolvidos);
        window.setTimeout(() => setResolvidos([]), TEMPO_DO_RESOLVIDO_MS);
      }
      if (r.travessias.size > 0) {
        setAtravessados(r.travessias);
        window.setTimeout(() => setAtravessados(new Map()), TEMPO_DA_TRAVESSIA_MS);
      }
    }

    //  O placar (D21): acumula o que ainda não foi gravado; retenta a cada
    //  rodada concluída ENQUANTO houver pendente (achado 2), mesmo que a
    //  tentativa anterior tenha falhado e o dado desta rodada seja igual.
    if (pendentes.current.dia !== hoje) pendentes.current = { dia: hoje, vistas: new Set(), zeradas: new Set() };
    const novidades = novidadesDoPlacar(anteriorItens, todas);
    for (const id of novidades.vistas) pendentes.current.vistas.add(id);
    for (const id of novidades.zeradas) pendentes.current.zeradas.add(id);
    const aEnviar = { vistas: [...pendentes.current.vistas], zeradas: [...pendentes.current.zeradas] };
    const salvo = preferencias.data?.placar_do_dia ?? null;
    if (precisaGravarPlacar(salvo, hoje, aEnviar)) {
      setPlacarLocal((antes) => unirPlacarLocal(antes ?? salvo, hoje, aEnviar));
      //  Fix round 2, achado 2: a memória de pendências é a PURA
      //  `pendentesAposEnvio` -- sucesso limpa SÓ o que foi enviado (o que
      //  chegou depois de `aEnviar` fica); falha mantém tudo, para o
      //  próximo refresh reenviar (achado 2 do fix round 1). Chamada nos
      //  DOIS desfechos, nunca só no sucesso.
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
  }, [chave, ultimaRodada, faixa.carregando, hoje, competencia]);

  const salvo = preferencias.data?.placar_do_dia ?? null;
  const exibido = hoje !== null && placarLocal !== null && placarLocal.dia === hoje ? unirPlacarLocal(salvo, hoje, placarLocal) : salvo;
  const placar = hoje === null ? { resolvidas: 0, total: 0, celulas: [] } : placarDoDia(exibido, hoje);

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
