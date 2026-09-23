import { useMemo } from 'react';
import { useEspacoAtivo } from '../espacoAtivoContexto';
import { useCargos, useSetores } from './useHierarquia';
import { useVinculos } from './useEspacoGestao';
import type { Escopo, Permissao } from '../permissoes';
import type { DataHoraISO, PapelEspaco, UUID } from '../../types';

/**
 * O PRÓPRIO vínculo de quem está olhando a tela — papel, setor e o escopo de
 * visibilidade que o cargo dele dá (Task 6, Onda B). Consumido por
 * `GastoPorSetor`/`EstadoVazioRecorte` para explicar, na própria tela, POR
 * QUE um recorte apareceu ("você vê o setor X") — honestidade do recorte que
 * o RLS já aplicou no servidor.
 *
 * ── Composição, não porta nova ──────────────────────────────────────────────
 * Nenhuma query nova: `useVinculos` (leitura direta de `espaco_membros`, já
 * usada por `HierarquiaPage` para achar "minha linha") dá `papel`/`cargo_id`/
 * `setor_id`; `useSetores`/`useCargos` (já usados por `OrcadoCompacto` e pela
 * própria `HierarquiaPage`) dão os NOMES e o `escopo` do cargo. Mesmo padrão
 * de `HierarquiaPage.tsx:72-77` (`meuVinculo`/`souDono`/`meuCargo`), só que
 * embalado num hook para os consumidores desta task não repetirem o
 * `.find()` triplo.
 *
 * O DONO passa por cima de toda hierarquia por desenho (0029/0032) — ele
 * pode não ter `cargo_id` nenhum (a `HierarquiaPage` nem usa `meuCargo` para
 * decidir `souDono`, só `papel === 'dono'`), então o escopo dele é sempre
 * `'tudo'`, nunca o do cargo (que seria `null` sem cargo atribuído).
 *
 * `isPending` cobre as TRÊS queries — mesma disciplina defensiva de
 * `obterPerfilAcesso`: enquanto qualquer uma está em voo, `vinculo` fica
 * `null` em vez de um objeto pela metade (nome do setor ainda não resolvido
 * lido como "sem setor").
 *
 * `isError` (achado #4 da revisão final, mesma classe de bug já corrigida no
 * Mini-DRE): cobre as MESMAS três queries, checado ANTES do `isPending` —
 * sem isto, se `useCargos`/`useSetores`/`useVinculos` falhar (rede, RLS), o
 * hook devolvia um `vinculo` montado com o que resolveu, indistinguível de
 * "genuinamente sem setor/cargo". Dois consumidores dependem dessa
 * distinção: `MenuAvatar.tsx` (renderizaria "— · —" como fato) e
 * `GastoPorSetor.tsx` (a frase "você vê o setor X" desapareceria sem
 * explicação exatamente para o funcionário que ela deveria tranquilizar).
 *
 * `permissoes` (Fase C, Task 4) espelha `cargo?.permissoes` — mesmo padrão de
 * `escopo` logo abaixo. Existe para telas em `features/` decidirem se MOSTRAM
 * um botão de ação de verbo (ex.: "Analisar este período" em `LeituraDaIA`),
 * nunca para decidir AUTORIZAÇÃO de verdade: quem decide isso é sempre o
 * servidor (RLS ou, no caso de `usar_consultor`, `consultor-ia/permissao.ts`
 * chamando `espacos_onde_posso`). `null` quando não há cargo (dono sem cargo
 * atribuído, ou vínculo ainda sem cargo).
 */
export interface MeuVinculo {
  papel: PapelEspaco | null;
  setorId: UUID | null;
  setorNome: string | null;
  cargoNome: string | null;
  escopo: Escopo | null;
  permissoes: Permissao[] | null;
  /** `espaco_membros.criado_em` — "na empresa desde" (fase Perfil). `null` se o select não trouxe. */
  desde: DataHoraISO | null;
}

export function useMeuVinculo(): { vinculo: MeuVinculo | null; isPending: boolean; isError: boolean } {
  const { espacoId, usuarioId } = useEspacoAtivo();
  const vinculos = useVinculos(espacoId);
  const setores = useSetores(espacoId);
  const cargos = useCargos(espacoId);

  const isError = vinculos.isError || setores.isError || cargos.isError;
  const isPending = vinculos.isPending || setores.isPending || cargos.isPending;

  // Fix round 1 (Minor da revisão): sem `useMemo`, este hook devolvia um
  // objeto NOVO a cada render, mesmo com os MESMOS dados -- `PaletaComandos.tsx`
  // depende da referência de `vinculo` no `useMemo` que monta a lista de
  // ações, e um objeto novo por render derrotava aquele memo em silêncio
  // (recalculava a lista inteira a cada render, sem nunca aparecer como bug
  // funcional). As dependências são os dados/estados CRUS das três queries e
  // `usuarioId`, nunca o `vinculo` de um render anterior.
  return useMemo(() => {
    if (isError) return { vinculo: null, isPending: false, isError: true };
    if (isPending) return { vinculo: null, isPending: true, isError: false };

    // Ausência de linha (usuário sem vínculo achado, ou sem sessão) é o mesmo
    // sinal defensivo de `obterPerfilAcesso`: `null`, nunca um vínculo
    // fabricado com defaults.
    const meu = vinculos.data?.find((v) => v.usuario_id === usuarioId) ?? null;
    if (!meu) return { vinculo: null, isPending: false, isError: false };

    const cargo = cargos.data?.find((c) => c.id === meu.cargo_id) ?? null;
    const setor = setores.data?.find((s) => s.id === meu.setor_id) ?? null;

    const vinculo: MeuVinculo = {
      papel: meu.papel,
      setorId: meu.setor_id,
      setorNome: setor?.nome ?? null,
      cargoNome: cargo?.nome ?? null,
      escopo: meu.papel === 'dono' ? 'tudo' : (cargo?.escopo ?? null),
      permissoes: cargo?.permissoes ?? null,
      desde: meu.criado_em ?? null,
    };
    return { vinculo, isPending: false, isError: false };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `isPending` já cobre os três `.isPending` e `isError` os três `.isError`; os `.data` são a superfície real que muda o resultado.
  }, [isError, isPending, vinculos.data, cargos.data, setores.data, usuarioId]);
}
