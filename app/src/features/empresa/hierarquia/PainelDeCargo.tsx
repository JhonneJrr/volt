/**
 * O painel de Cargo (Tarefa 4 do plano "Hierarquia A2: painéis e abas somem",
 * spec B4) — o conteúdo REAL que `HierarquiaPage.tsx` põe dentro de
 * `PainelHierarquia` (Tarefa 2) quando `selecao.tipo === 'cargo'`. Molde
 * literal de `PainelDeSetor.tsx` (Tarefa 3): mesma forma (carregar pelo id,
 * `key={cargo.id}` para o estado de edição não sobreviver a uma troca de
 * cargo por baixo, ConfirmDialog para apagar), mas o conteúdo em si é a
 * CASCA em volta de `EditorDeCargo` (`components/EditorDeCargo.tsx:190`, 351
 * linhas) — nome, grau, escopo de visibilidade e a matriz de permissões
 * inteira já vivem lá. Esta tarefa não reescreve nada disso: monta o editor,
 * mais duplicar e apagar (que não existiam nele).
 *
 * ── Quem pode editar/apagar/duplicar — o mesmo espelho de `AbaCargos` ──────
 * Ao contrário de `setores_update`/`_delete` (dono-só, sem exceção),
 * `cargos_update`/`_delete`/`_insert` (0045+0047) abrem para um GERENTE
 * DELEGADO com `gerir_cargos` e nível estritamente acima do alvo. Este
 * painel não recalcula esse espelho — recebe pronto de `HierarquiaPage`
 * (`possoMexerEm`, `nivelMinimo`, `permissoesPermitidas`, `escoposPermitidos`),
 * a MESMA função/os MESMOS valores que `AbaCargos` já usa. Duas
 * implementações da mesma regra de autoridade em dois arquivos é como uma
 * delas apodrece sem a outra saber — por isso nenhuma conta aqui, só uso.
 *
 * Quem não tem `possoMexerEm(cargo)` vê uma versão só-leitura (mesmo padrão
 * de `DetalheCargoSomenteLeitura`, em `HierarquiaPage.tsx`) — sem Salvar,
 * Duplicar ou Apagar. Isso é o Critical da Fase 6 Task 7 (a UI nunca oferece
 * o que o servidor vai negar) aplicado aqui de novo: "ver o cargo do colega"
 * e "mexer nele" são autoridades diferentes.
 *
 * ── As duas guardas que `EditorDeCargo` NÃO faz por conta própria ──────────
 * 1. Nome vazio: `EditorDeCargo.salvar()` (`components/EditorDeCargo.tsx:230-239`)
 *    chama `aoSalvar` sem checar `nome.trim()` — o gate mora aqui, em
 *    `salvar()` abaixo, ANTES de `atualizarCargo.mutateAsync` (mesmo
 *    raciocínio de `PainelDeSetor.tsx:144-147`).
 * 2. Campo que não mudou: NÃO SE APLICA aqui do jeito que se aplicou ao
 *    ícone do setor. O docblock de `EditorDeCargo` (`:181-188`) documenta
 *    que ele manda `nome`/`escopo`/`nivel`/`permissoes` SEMPRE preenchidos
 *    de propósito — e os três últimos nascem do PRÓPRIO `cargo` (nunca de um
 *    default substituto, ao contrário do `iconeInicial` de
 *    `PainelDeSetor`), então reenviá-los sem tocar não corrompe nada: o
 *    valor que volta é o mesmo que já estava salvo. `painel-cargo.spec.ts`
 *    prova isso por mutação (ver o teste "editar só o nome preserva
 *    escopo/nível/permissões").
 *
 * ── A dívida do `ConfirmDialog` confinado (Tarefa 3) ────────────────────────
 * O mesmo `ConfirmDialog` de apagar herda o confinamento do backdrop à
 * coluna do painel (`backdrop-filter` cria bloco contentor, `Dialog.tsx` não
 * usa portal) — dívida registrada, não desta tarefa, não consertada aqui.
 */
import { useState } from 'react';
import { Check, Trash2 } from 'lucide-react';
import { Button } from '../../../components/ui';
import { mensagemDoBanco } from '../../../lib/onboarding';
import { PERMISSOES, ROTULO_ESCOPO, ROTULO_PERMISSAO } from '../../../lib/permissoes';
import type { Escopo, Permissao } from '../../../lib/permissoes';
import { useAtualizarCargo, useApagarCargo, useCargos, useCriarCargo } from '../../../lib/hooks';
import type { Cargo, EntradaDeCargo } from '../../../lib/services/hierarquia';
import type { VinculoDoMembro } from '../../../lib/services/espacos';
import type { UUID } from '../../../types';
import { EditorDeCargo } from '../components/EditorDeCargo';
import { FaixaDeResumo } from '../components/FaixaDeResumo';
import { EstadoCarregando, EstadoErro } from '../components/EstadosDaTela';
import { ConfirmDialog } from '../../gastos/components/ConfirmDialog';

export interface PainelDeCargoProps {
  espacoId: UUID;
  cargoId: UUID;
  aoFechar: () => void;
  souDono: boolean;
  /** Espelho de EXIBIÇÃO das policies `cargos_update`/`_delete` (0045+0047) —
   *  calculado UMA VEZ em `HierarquiaPage` e compartilhado com `AbaCargos`,
   *  nunca recalculado aqui (ver o docblock do arquivo). */
  possoMexerEm: (cargo: Cargo) => boolean;
  /** Menor nível que QUEM OLHA pode atribuir — repassado direto para
   *  `EditorDeCargo`. */
  nivelMinimo: number;
  /** Verbos ao alcance de quem olha (`null` = dono, sem restrição) — 0045. */
  permissoesPermitidas: Permissao[] | null;
  /** Escopos ao alcance de quem olha (`null` = dono, sem restrição) — 0047. */
  escoposPermitidos: Escopo[] | null;
  /** Vínculos do espaço, já carregados pela página-mãe — usado só para contar
   *  quantas pessoas ficariam sem cargo ao apagar o selecionado (mesmo texto
   *  de `AbaCargos.apagar`). */
  vinculos: VinculoDoMembro[];
  /** Os nomes de quem ATIVAMENTE ocupa este cargo, para o subtítulo do painel
   *  ("2 pessoas usam este cargo — Carla e Gabriela", canvas
   *  `PainelCargo.dc.html:29`). Vem pronto de `HierarquiaPage`, lido da MESMA
   *  `matriz` que a grade e a lista desenham — nunca de uma consulta nova, que
   *  poderia mostrar aqui gente que o recorte por quem olha esconde lá. */
  nomesQueUsam?: string[];
  /** Chamado com o id do cargo recém-criado depois de "Duplicar" ter sucesso
   *  — permite ao chamador trocar a seleção do painel para o cargo novo
   *  (mesmo UX de `AbaCargos.duplicar`, que seleciona o cargo criado na
   *  lista). Opcional: sem ele, o painel continua mostrando o cargo
   *  ORIGINAL depois de duplicar. */
  aoCargoDuplicado?: (novoCargoId: UUID) => void;
  /** Os cargos que quem olha enxerga (`cargosVisiveis`), para "Copiar
   *  permissões de outro cargo". O próprio cargo sai aqui. */
  cargosParaCopiar?: readonly Cargo[];
}

/**
 * Carrega o cargo pelo id e delega o corpo de verdade para
 * `ConteudoDoPainelDeCargo`, com `key={cargo.id}` — mesmo padrão de
 * `PainelDeSetor`/`AbaCargos`: o estado de edição (nome/grau/permissões em
 * digitação, dentro de `EditorDeCargo`) não pode sobreviver a uma troca de
 * cargo por baixo dele.
 */
export function PainelDeCargo(props: PainelDeCargoProps) {
  const cargosQuery = useCargos(props.espacoId);

  if (cargosQuery.isLoading) return <EstadoCarregando texto="Carregando cargo…" />;
  if (cargosQuery.error) return <EstadoErro erro={cargosQuery.error} />;

  const cargo = cargosQuery.data?.find((c) => c.id === props.cargoId) ?? null;
  if (!cargo) {
    return <p className="text-sm text-text-secondary">Cargo não encontrado.</p>;
  }

  return <ConteudoDoPainelDeCargo key={cargo.id} cargo={cargo} {...props} />;
}

function ConteudoDoPainelDeCargo({
  espacoId,
  aoFechar,
  possoMexerEm,
  nivelMinimo,
  permissoesPermitidas,
  escoposPermitidos,
  vinculos,
  nomesQueUsam = [],
  aoCargoDuplicado,
  cargosParaCopiar,
  cargo,
}: PainelDeCargoProps & { cargo: Cargo }) {
  const atualizarCargoMutation = useAtualizarCargo(espacoId);
  const criarCargoMutation = useCriarCargo(espacoId);
  const apagarCargoMutation = useApagarCargo(espacoId);

  const [paraApagar, setParaApagar] = useState(false);
  const [erroApagar, setErroApagar] = useState<string | null>(null);

  const editavel = possoMexerEm(cargo);

  async function salvar(entrada: EntradaDeCargo) {
    // ── O GATE COM A REDE FICA AQUI ────────────────────────────────────────
    // `EditorDeCargo.salvar()` (`components/EditorDeCargo.tsx:230-239`) chama
    // `aoSalvar` direto, sem checar `nome.trim()` -- ele confia em quem
    // implementa `aoSalvar` para essa parte (ver o docblock do arquivo,
    // item 1). Sem este gate, "Salvar" com o nome apagado (ou só espaços)
    // gravava uma coluna vazia -- mesmo defeito que o Achado M2 da Tarefa 3
    // consertou para setor.
    const nomeTrim = entrada.nome.trim();
    if (nomeTrim === '') {
      throw new Error('Informe o nome do cargo.');
    }
    await atualizarCargoMutation.mutateAsync({ cargoId: cargo.id, entrada: { ...entrada, nome: nomeTrim } });
  }

  async function duplicar() {
    // Mesmo corpo de `AbaCargos.duplicar` (`HierarquiaPage.tsx:484-493`):
    // mesmo escopo/permissões/nível do cargo de origem, para o admin ajustar
    // a partir dali em vez de montar a matriz do zero. Como `duplicar` só
    // fica disponível quando `editavel` é verdadeiro (`possoMexerEm(cargo)`),
    // e `possoMexerEm` já exige `cargoNaoMaiorQue(cargo, meuCargo)`, copiar
    // os TRÊS campos do cargo de origem nunca pede mais do que quem duplica
    // já podia atribuir -- não há eixo novo para checar aqui.
    const criado = await criarCargoMutation.mutateAsync({
      nome: `${cargo.nome} (cópia)`,
      escopo: cargo.escopo,
      permissoes: cargo.permissoes,
      nivel: cargo.nivel,
    });
    aoCargoDuplicado?.(criado.id);
  }

  async function confirmarApagar() {
    // Mesmo raciocínio de `PainelDeSetor.confirmarApagar`/`AbaCargos.apagar`:
    // fecha o `ConfirmDialog` ANTES de saber o resultado, para o
    // `role="alert"` de erro não ficar escondido atrás dele.
    setParaApagar(false);
    setErroApagar(null);
    try {
      await apagarCargoMutation.mutateAsync(cargo.id);
      aoFechar();
    } catch (e) {
      setErroApagar(mensagemDoBanco(e));
    }
  }

  // Quantas pessoas ficariam sem cargo ao apagar -- mesmo cálculo de
  // `AbaCargos` (`HierarquiaPage.tsx:517-519`): `v.ativo` filtra quem já foi
  // desligado (a 0036 preserva `cargo_id` de quem saiu, então sem o filtro o
  // número contaria gente que já não usa cargo nenhum há tempo).
  const afetados = vinculos.filter((v) => v.cargo_id === cargo.id && v.ativo).length;

  /**
   * "Apagar cargo", pequeno, com a consequência ESCRITA AO LADO (canvas
   * `PainelCargo.dc.html:139-145`) — não mais um bloco solto embaixo do
   * editor. Vai para dentro do rodapé fixo do `EditorDeCargo` via
   * `rodapeExtra`: o canvas desenha UM rodapé com as três ações, e a
   * autoridade de apagar continua morando aqui (`possoMexerEm`, calculado
   * uma vez em `HierarquiaPage`), nunca no editor.
   */
  const rodapeDeApagar = (
    <>
      {erroApagar && (
        <p role="alert" className="text-sm text-negative">
          {erroApagar}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Button
          type="button"
          variant="ghost"
          onClick={() => setParaApagar(true)}
          className="px-2 text-[12.5px] font-semibold text-negative hover:text-negative"
        >
          <Trash2 size={13} aria-hidden />
          Apagar cargo
        </Button>
        <span className="text-[10.5px] text-text-muted">
          as pessoas ficam sem cargo; ninguém sai da empresa
        </span>
      </div>
    </>
  );

  return (
    <div className="flex flex-col gap-4">
      {/* O cabeçalho do canvas (`:28-29`): o nome do cargo grande, e embaixo
          quem o ocupa. O cabeçalho de `PainelHierarquia` só mostra o rótulo
          genérico "Cargo" (spec A4: conteúdo é desta Tarefa, não da moldura),
          então é aqui que se identifica QUAL cargo está aberto — e o campo
          "Nome do cargo" do editor é editável, não um rótulo fixo. */}
      <div className="flex flex-col gap-0.5">
        <h3 className="font-display text-[21px] leading-[1.15] font-bold tracking-[-0.018em] text-text-primary">
          {cargo.nome}
        </h3>
        <p className="text-[12px] text-text-secondary">{textoDeQuemUsa(afetados, nomesQueUsam)}</p>
      </div>

      {editavel ? (
        <EditorDeCargo
          key={cargo.id}
          cargo={cargo}
          aoSalvar={salvar}
          salvando={atualizarCargoMutation.isPending}
          aoDuplicar={duplicar}
          duplicando={criarCargoMutation.isPending}
          nivelMinimo={nivelMinimo}
          permissoesPermitidas={permissoesPermitidas}
          escoposPermitidos={escoposPermitidos}
          rodapeExtra={rodapeDeApagar}
          cargosParaCopiar={cargosParaCopiar}
        />
      ) : (
        <DetalheCargoSomenteLeitura cargo={cargo} />
      )}

      <ConfirmDialog
        open={paraApagar}
        onClose={() => setParaApagar(false)}
        onConfirm={() => void confirmarApagar()}
        titulo={`Apagar "${cargo.nome}"?`}
        descricao={
          afetados > 0
            ? `${afetados} ${afetados === 1 ? 'pessoa ficará' : 'pessoas ficarão'} sem cargo nenhum e ` +
              'perderão todas as permissões até você dar outro cargo a elas. Ninguém é removido da empresa.'
            : 'As pessoas que têm este cargo ficarão sem cargo nenhum e perderão todas as permissões até ' +
              'você dar outro a elas. Ninguém é removido da empresa.'
        }
        confirmLabel="Apagar cargo"
      />
    </div>
  );
}

/**
 * "2 pessoas usam este cargo — Carla Mendes e Gabriela Lima" (canvas `:29`).
 *
 * A CONTAGEM vem de `vinculos` (a mesma que o diálogo de apagar usa, filtrada
 * por `ativo`), não de `nomes.length`: os nomes chegam da `matriz`, que é
 * RECORTADA por quem olha (`recortePorQuemOlha.ts`) — um gerente de setor vê
 * dois dos cinco ocupantes, e dizer "2 pessoas" a ele seria mentir sobre a
 * empresa. Com menos nomes que gente, a frase corta com "e mais N", nunca
 * inventa.
 */
function textoDeQuemUsa(afetados: number, nomes: string[]): string {
  if (afetados === 0) return 'Ninguém usa este cargo ainda.';
  const cabecalho = afetados === 1 ? '1 pessoa usa este cargo' : `${afetados} pessoas usam este cargo`;
  if (nomes.length === 0) return `${cabecalho}.`;
  const listados = nomes.slice(0, 3);
  const restantes = afetados - listados.length;
  const juntos =
    listados.length === 1
      ? listados[0]
      : `${listados.slice(0, -1).join(', ')} e ${listados[listados.length - 1]}`;
  return restantes > 0 ? `${cabecalho} — ${juntos} e mais ${restantes}.` : `${cabecalho} — ${juntos}.`;
}

/** O que alguém sem autoridade sobre ESTE cargo vê ao abri-lo -- mesma
 *  informação do editor, sem os controles. Cópia pequena e deliberada de
 *  `DetalheCargoSomenteLeitura` (`HierarquiaPage.tsx:709-733`), não um
 *  import dela: importar DE `HierarquiaPage.tsx` criaria um ciclo (ela já
 *  importa `PainelDeCargo` para montar a região única). Acrescenta o grau
 *  (ausente na versão da aba), sem mudar a régua de autoridade -- isso
 *  continua vindo pronto de `possoMexerEm`, nunca recalculado aqui. O nome
 *  já apareceu uma vez acima (`ConteudoDoPainelDeCargo`), então esta versão
 *  não o repete. */
function DetalheCargoSomenteLeitura({ cargo }: { cargo: Cargo }) {
  return (
    <div className="flex flex-col gap-4">
      <FaixaDeResumo escopo={cargo.escopo} permissoes={cargo.permissoes} />

      <div>
        <p className="mb-1 text-xs font-semibold tracking-wide text-text-muted uppercase">Grau</p>
        <p className="text-sm text-text-secondary">{cargo.nivel}</p>
      </div>

      <div>
        <p className="mb-1 text-xs font-semibold tracking-wide text-text-muted uppercase">O que ela vê</p>
        <p className="text-sm text-text-secondary">{ROTULO_ESCOPO[cargo.escopo]}</p>
      </div>

      <div>
        <p className="mb-1 text-xs font-semibold tracking-wide text-text-muted uppercase">O que ela pode fazer</p>
        <ul className="flex flex-col gap-1">
          {PERMISSOES.filter((p) => cargo.permissoes.includes(p)).map((p) => (
            <li key={p} className="flex items-center gap-2 text-sm text-text-secondary">
              <Check size={14} className="shrink-0 text-accent-strong" aria-hidden />
              {ROTULO_PERMISSAO[p]}
            </li>
          ))}
          {cargo.permissoes.length === 0 && <li className="text-sm text-text-muted">Nenhuma permissão.</li>}
        </ul>
      </div>
    </div>
  );
}
