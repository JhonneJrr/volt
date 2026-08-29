import { useMemo } from 'react';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { useCargos, useMembros, useSetores, useVinculos } from '../../../lib/hooks';
import type { UUID } from '../../../types';
import { montarMatriz, type MatrizDaHierarquia } from './montarMatriz';
import { cargosVisiveis, membrosVisiveis, setoresVisiveis } from './recortePorQuemOlha';

export interface ResultadoDaMatrizDaHierarquia {
  matriz: MatrizDaHierarquia;
  carregando: boolean;
  erro: unknown;
}

/**
 * Extraído de `HierarquiaPage.tsx` (Tarefa 2 do plano A2) — era um `useMemo`
 * de ~50 linhas ali dentro, chamado só pelo branch `visao === 'grade'`. A
 * página fica com o alternador e o branch de render; este hook encapsula as
 * QUATRO queries (setores/membros/vínculos/cargos) e o recorte por quem
 * olha.
 *
 * `espacoId` é o único parâmetro — `usuarioId` vem de `useEspacoAtivo()`
 * aqui dentro, do mesmo jeito que `HierarquiaPage` já fazia. Isto DUPLICA a
 * derivação de `meuVinculo`/`souDono`/`meuCargo` que a página também calcula
 * para as abas Cargos/Setores (permissão de editar) — é intencional: a
 * interface pública do hook é só `espacoId`, e a página segue precisando da
 * própria cópia para `possoMexerEm`/`possoCriarCargo`, que não têm nada a
 * ver com a grade. As duas cópias usam a MESMA fórmula (`papel === 'dono'`),
 * então não há regra duplicada — só a leitura.
 */
export function useMatrizDaHierarquia(espacoId: UUID | null): ResultadoDaMatrizDaHierarquia {
  const { usuarioId } = useEspacoAtivo();

  const vinculos = useVinculos(espacoId);
  const cargos = useCargos(espacoId);
  // ⚠️ Não é de graça em toda aba (mesma ressalva que valia em
  // `HierarquiaPage` antes da extração): estas duas só têm outro consumidor
  // nas abas Pessoas/Setores, então na aba Cargos elas disparam rede que a
  // aba sozinha não pediria. Dívida ACEITA, registrada no ledger da
  // campanha — ver o histórico de `HierarquiaPage.tsx` para o raciocínio
  // completo.
  const setores = useSetores(espacoId);
  const membros = useMembros(espacoId);

  const meuVinculo = vinculos.data?.find((v) => v.usuario_id === usuarioId) ?? null;
  const souDono = meuVinculo?.papel === 'dono';
  const meuCargo = cargos.data?.find((c) => c.id === meuVinculo?.cargo_id) ?? null;

  const matriz = useMemo(() => {
    // MESMOS dados que as abas já carregaram — nenhuma consulta nova: o
    // cruzamento é o mesmo que `PessoasPage.tsx:472-475` já faz (achar o
    // vínculo de cada membro por `usuario_id`).
    const vinculoPorUsuario = new Map((vinculos.data ?? []).map((v) => [v.usuario_id, v]));
    const meuSetorId = meuVinculo?.setor_id ?? null;

    // Recorte por quem olha (correção pós-review da Tarefa 6): a grade usava
    // as listas BRUTAS de setores/membros, então um gerente delegado via mais
    // gente/setor na Grade do que via nas abas — a UI passava a expor mais do
    // que expunha ontem, sem o dono ter decidido isso. As MESMAS funções que
    // `AbaSetores`/`PessoasPage` usam (`recortePorQuemOlha.ts`) valem aqui,
    // para o mesmo usuário ver o MESMO conjunto em qualquer uma das duas
    // visões.
    const setoresParaGrade = setoresVisiveis(setores.data ?? [], souDono, meuSetorId);
    const membrosParaGrade = membrosVisiveis(membros.data ?? [], vinculoPorUsuario, souDono, meuSetorId);

    // Cargos: `montarMatriz` recebe a lista CHEIA (correção pós-review 2), não
    // `cargosVisiveis` — ela recorta pelo eixo de GERENCIAR (o que este cargo
    // pode editar/atribuir), não pelo eixo de LER o rótulo de um colega. Se um
    // gerente delegado de grau 3 tem uma colega Diretora (grau 1) no mesmo
    // setor, `cargosVisiveis` removeria "Diretora" da lista, `montarMatriz`
    // não acharia o `cargoId` dela e, pela regra de nunca sumir com ninguém,
    // jogaria a colega em "Sem cargo definido": uma mentira pior que não
    // mostrar nada. `PessoasPage.textoDaCelulaDeCargo` já resolve o nome do
    // cargo pela lista CHEIA por este mesmo motivo — a grade segue a mesma
    // regra para RÓTULOS.
    const cargosParaGrade = cargos.data ?? [];

    // Mas a ruling acima tinha um buraco (achado da revisão, correção
    // pós-review 3): "lista cheia para rótulo" não é "lista cheia para
    // DESENHAR toda faixa/placa" — `montarMatriz` cria uma faixa para TODO
    // grau que QUALQUER cargo usa, inclusive um cargo que ninguém visível
    // ocupa. Sem este segundo filtro, um gerente delegado veria na grade uma
    // placa "Diretora · 0" que a aba Cargos esconde dele — reabrindo
    // exatamente o vazamento que a ruling acima fechou, só que para um cargo
    // vazio em vez de ocupado. A REGRA COMPLETA: uma placa de cargo só
    // aparece se (a) está em `cargosVisiveis` (ele pode gerenciar) OU (b)
    // alguém em `membrosParaGrade` a ocupa (ele já vê essa pessoa, então
    // esconder o cargo dela seria a MESMA mentira da ruling acima). Isto NÃO
    // reabre `cargosVisiveis` como filtro de `montarMatriz` — ela segue
    // recebendo a lista cheia para os RÓTULOS; o filtro abaixo só decide
    // quais placas a `GradeHierarquia` desenha.
    const cargosPodeGerenciar = new Set(cargosVisiveis(cargosParaGrade, souDono, meuCargo).map((c) => c.id));
    const cargosOcupados = new Set(
      membrosParaGrade
        .map((m) => vinculoPorUsuario.get(m.usuario_id)?.cargo_id ?? null)
        .filter((id): id is UUID => id !== null),
    );

    const base = montarMatriz({
      setores: setoresParaGrade,
      cargos: cargosParaGrade,
      pessoas: membrosParaGrade.map((m) => {
        const vinculo = vinculoPorUsuario.get(m.usuario_id);
        return {
          usuarioId: m.usuario_id,
          nome: m.nome ?? 'Sem nome ainda',
          avatarUrl: m.avatar_url ?? null,
          cargoId: vinculo?.cargo_id ?? null,
          setorId: vinculo?.setor_id ?? null,
          ativo: vinculo?.ativo ?? true,
          papel: m.papel,
        };
      }),
    });

    // E a faixa que sobra VAZIA DOS DOIS LADOS some (achado Important 3 da
    // revisão final — o último resíduo do mesmo vazamento). `montarMatriz`
    // deriva `niveisUsados` da lista CHEIA de cargos, então um grau usado só
    // por cargo oculto ainda desenhava a `<tr>` inteira: barra, numeral e
    // células vazias, sem placa nenhuma. Para o gerente delegado — boa parte
    // do público da grade — isso é uma linha de ruído permanente no topo.
    //
    // A condição é "não renderiza NADA": nenhuma placa depois do filtro E
    // nenhuma pessoa em coluna nenhuma. A regra do spec "cargo sem ninguém
    // aparece na faixa para poder receber gente" continua de pé — um cargo
    // gerenciável e vazio segue em `cargosPodeGerenciar`, então `cargos` não
    // fica vazio e a faixa dele NÃO some.
    //
    // `posicao`/`totalDeFaixas` ficam INTOCADOS de propósito: eles alimentam
    // só a escala visual de `escalaDaFaixa` (rank denso), e recontá-los depois
    // do filtro mudaria a espessura da barra e o tamanho do numeral das faixas
    // que sobraram — deslocamento visual que este achado não pede.
    const faixasFiltradas = base.faixas
      .map((faixa) => ({
        ...faixa,
        cargos: faixa.cargos.filter((c) => cargosPodeGerenciar.has(c.id) || cargosOcupados.has(c.id)),
      }))
      .filter(
        (faixa) =>
          faixa.cargos.length > 0 ||
          base.colunas.some((coluna) => base.pessoasEm(coluna.setorId, faixa.nivel).length > 0),
      );

    return { ...base, faixas: faixasFiltradas };
  }, [setores.data, cargos.data, membros.data, vinculos.data, souDono, meuCargo, meuVinculo]);

  // A grade lê `setores`/`membros`/`vinculos`/`cargos` — achado da revisão:
  // sem este guarda, a grade renderizava incondicionalmente e, com as quatro
  // queries ainda vazias (carregando OU falhando), a matriz saía "vazia mas
  // desenhada": a coluna "Sem setor" aparecia com "0 pessoas", uma afirmação
  // de que a empresa não tem ninguém. Mesmo princípio de `PessoasPage.tsx`
  // ("SÓ afirma a contagem quando ela é dado de verdade — nem em erro, nem em
  // carregamento").
  const carregando =
    espacoId === null || setores.isLoading || membros.isLoading || vinculos.isLoading || cargos.isLoading;
  const erro = setores.error ?? membros.error ?? vinculos.error ?? cargos.error;

  return { matriz, carregando, erro };
}
