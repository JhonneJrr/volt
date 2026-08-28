/**
 * O painel de Pessoa (Tarefa 5 do plano A2 "Hierarquia: painéis e abas
 * somem", spec B4) — o conteúdo REAL que `HierarquiaPage.tsx` põe dentro de
 * `PainelHierarquia` (Tarefa 2) quando `selecao.tipo === 'pessoa'`. Molde
 * literal de `PainelDeSetor.tsx`/`PainelDeCargo.tsx`: carrega pelo id, `key`
 * no conteúdo para o estado de edição não sobreviver a uma troca de pessoa
 * por baixo, `ConfirmDialog` para a ação destrutiva.
 *
 * ── Esta é a tarefa que decide se a Tarefa 6 pode acontecer ─────────────────
 * `PessoasPage` (`features/empresa/pages/PessoasPage.tsx`) não tem rota
 * própria — é só a primeira aba da Hierarquia, e a Tarefa 6 corta as abas.
 * Tudo que ela faz e que não estiver na grade ou neste painel some do
 * produto. O **INVENTÁRIO COMPLETO** dela vive no relatório desta tarefa
 * (`.superpowers/sdd/2026-08-28-hierarquia-a2-paineis/task-5-report.md`),
 * seção própria "## Inventário da PessoasPage" — não aqui, para não duplicar
 * uma lista que precisa ficar em UM lugar só.
 *
 * ── O conteúdo (B4): nome, setor, cargo, situação, desligar/religar, remover ─
 * `e-mail` está no B4 e NÃO aparece aqui — achado do inventário, não
 * esquecimento: `membros_do_espaco` (a RPC que `useMembros` chama) devolve
 * só `usuario_id`/`nome`/`avatar_url`/`papel`/`setor_nome`/`cargo_nome`/
 * `escopo`/`ativo`, DE PROPÓSITO (`types/espaco.ts:65-85` — expor e-mail de
 * um colega exigiria juntar `perfis`, o vazamento que a emenda #15 da
 * auditoria barrou, junto de CPF e data de nascimento). Não existe hoje
 * NENHUMA leitura em `lib/` que devolva o e-mail de OUTRO membro — só o do
 * usuário logado (`useAuth`/`lib/services/identidade.ts`). Mostrar um campo
 * vazio ou fabricado seria pior que omiti-lo; o gap fica registrado no
 * relatório para o dono decidir se cabe um novo caminho de leitura numa fase
 * futura.
 *
 * ── Trocar setor/cargo é conteúdo, não extra (Step 2 do brief) ─────────────
 * O Step 2 nomeia as três RPCs a reaproveitar: `definir_cargo_do_membro`
 * (troca cargo E setor, sempre os dois campos juntos — não um PATCH parcial:
 * o parâmetro que não mudou vai com o valor ATUAL, nunca omitido, mesmo
 * padrão de `LinhaDeMembro.trocar` em `PessoasPage.tsx:214-221`),
 * `definir_ativo_do_membro` (desligar/religar) e `remover_membro_do_espaco`.
 * Os dois `<select>` abaixo (Setor/Cargo) e a leitura só-texto de quem não
 * administra são a MESMA lógica de `LinhaDeMembro` — reimplementada aqui
 * (não importada de `PessoasPage.tsx`, que é uma PÁGINA prestes a encolher
 * na Tarefa 6; funções privadas de um módulo que vai sumir não são um
 * import seguro) com os mesmos nomes e o mesmo raciocínio, para o dia em que
 * a Tarefa 6 apagar `PessoasPage` não levar nenhuma regra de autoridade
 * junto sem querer.
 *
 * ── Autoridade — o mesmo espelho de `LinhaDeMembro` (Task 5 de Fase 6) ──────
 * `podeAdministrar` é `(souDono || temVerbo(meuCargo, 'gerir_pessoas')) &&
 * membro.papel !== 'dono' && membro.usuario_id !== meuUsuarioId` — cópia
 * fiel do que já vale em produção: a linha do DONO é intocável para
 * qualquer um, e ninguém administra a PRÓPRIA linha (nem o dono, nem um
 * gerente — a RPC recusa com `22023` de qualquer forma). Quem não tem
 * `podeAdministrar` vê os mesmos três blocos (setor/cargo/situação) em
 * TEXTO PLANO, sem os controles — o Critical da Fase 6 Task 7 (a UI nunca
 * oferece o que o servidor vai negar) aplicado aqui de novo.
 *
 * `cargosOutorgaveis`/`setoresOutorgaveis` seguem a MESMA filtragem de
 * `LinhaDeMembro`: para o dono, as listas cheias; para um delegado, `podeOutorgar`
 * (`lib/permissoes.ts`) — o espelho de EXIBIÇÃO, nunca a defesa (essa é
 * `pode_outorgar_cargo`, 0039).
 *
 * ── O recorte de pessoas (Step 3) — `membrosVisiveis`, igual à grade ───────
 * `useMatrizDaHierarquia` já filtra por `membrosVisiveis` antes de desenhar
 * um cartão — na prática um delegado nunca CLICA num colega fora do próprio
 * setor, porque o cartão dele nem existe na grade. Este painel aplica o
 * MESMO filtro de novo, por conta própria (não confia só em quem abriu):
 * se `usuarioId` não estiver em `membrosVisiveis(...)` para quem olha, o
 * painel mostra "Pessoa não encontrada" — nunca os dados nem os controles
 * de alguém fora do alcance de quem está vendo. `painel-pessoa.spec.ts`
 * prova isso por mutação forçando exatamente esse cenário (a pessoa muda de
 * setor DEPOIS do painel já estar aberto, e o painel deixa de administrá-la
 * assim que a leitura seguinte chega).
 *
 * ── As duas guardas do molde — por que NENHUMA se aplica aqui ──────────────
 * 1. *Gate de campo obrigatório vazio antes da rede* (`PainelDeSetor.tsx:144-147`):
 *    não existe campo de TEXTO livre aqui. Os únicos disparos de rede são
 *    dois `<select>` (sempre um valor da lista, nunca "malformado" —
 *    "Sem cargo"/"Sem setor" é `null`, uma opção válida, não um vazio a
 *    recusar) e dois botões de ação fixa (Desligar/Religar, Remover). Não há
 *    string para `trim()` nem formato para validar antes do `mutateAsync`.
 * 2. *Omitir campo que não mudou* (`PainelDeSetor.tsx:169`): a RPC
 *    `definir_cargo_do_membro` pede `cargoId` E `setorId` SEMPRE — é o
 *    contrato dela (`lib/services/espacos.ts:definirCargoDoMembro`), não um
 *    UPDATE parcial como `atualizarSetor`. Omitir o que não mudou aqui
 *    quebraria a chamada; o padrão certo (o que `trocar()` abaixo faz, IGUAL
 *    a `LinhaDeMembro.trocar`) é mandar o valor ATUAL do campo que não foi
 *    tocado — nunca um sentinela substituto, porque os dois valores (cargo e
 *    setor) vêm do PRÓPRIO `vinculo`, nunca de um default como o ícone do
 *    setor tinha.
 */
import { useState } from 'react';
import { UserMinus } from 'lucide-react';
import { Badge, Button, CLASSE_SELECT_VIDRO } from '../../../components/ui';
import { useCargos, useDefinirAtivoDoMembro, useDefinirCargoDoMembro, useMembros, useRemoverMembro, useSetores, useVinculos } from '../../../lib/hooks';
import { mensagemDoBanco } from '../../../lib/onboarding';
import { podeOutorgar, ROTULO_ESCOPO, type Permissao } from '../../../lib/permissoes';
import type { Cargo, Setor } from '../../../lib/services/hierarquia';
import type { VinculoDoMembro } from '../../../lib/services/espacos';
import type { MembroDoEspaco, UUID } from '../../../types';
import { ConfirmDialog } from '../../gastos/components/ConfirmDialog';
import { EstadoCarregando, EstadoErro } from '../components/EstadosDaTela';
import { membrosVisiveis } from './recortePorQuemOlha';

export interface PainelDePessoaProps {
  espacoId: UUID;
  usuarioId: UUID;
  aoFechar: () => void;
  souDono: boolean;
  /** Id do usuário LOGADO (quem está olhando) — nunca o mesmo campo que
   *  `usuarioId` (a pessoa que o painel mostra). Usado para "Você" no nome e
   *  para a régua "ninguém administra a própria linha" de `podeAdministrar`. */
  meuUsuarioId: UUID | null;
  /** Cargo de quem olha — mesmo valor que `HierarquiaPage` já calcula para
   *  `PainelDeCargo`, reaproveitado aqui para `temVerbo`/`podeOutorgar`. */
  meuCargo: Cargo | null;
  /** Setor de quem olha — mesmo valor que alimenta `meuSetorId` do painel de
   *  Setor. Usado no recorte (`membrosVisiveis`) e nas opções outorgáveis. */
  meuSetorId: UUID | null;
}

/** Nome nulo NÃO é caso raro — mesma nota de `PessoasPage.tsx:23-25`:
 *  informar o nome é opcional, e o perfil nasce NULL. */
const SEM_NOME = 'Sem nome ainda';

function nomeVisivel(membro: MembroDoEspaco, meuUsuarioId: UUID | null): string {
  if (membro.nome !== null && membro.nome.trim() !== '') return membro.nome;
  return membro.usuario_id === meuUsuarioId ? 'Você' : SEM_NOME;
}

/** O cargo TEM o verbo? Cópia de `PessoasPage.tsx:41-43`. */
function temVerbo(cargo: Cargo | null, verbo: Permissao): boolean {
  return cargo?.permissoes.includes(verbo) ?? false;
}

/** Cópia de `textoDaCelulaDeCargo` (`PessoasPage.tsx:72-86`) — a linha do
 *  DONO nunca tem `cargo_id` (0029/0032), então o texto vem só de `papel`. */
function textoDoCargo(membro: MembroDoEspaco, vinculo: VinculoDoMembro | undefined, cargos: Cargo[]): string {
  if (membro.papel === 'dono') return 'Dono · vê e faz tudo';
  const cargoId = vinculo?.cargo_id ?? null;
  const cargo = cargoId === null ? undefined : cargos.find((c) => c.id === cargoId);
  if (!cargo) return 'Sem cargo atribuído';
  const escopoTexto = ROTULO_ESCOPO[cargo.escopo];
  const escopoMinusculo = escopoTexto.charAt(0).toLowerCase() + escopoTexto.slice(1);
  return `${cargo.nome} · ${escopoMinusculo}`;
}

/** Cópia de `nomeDoSetor` (`PessoasPage.tsx:88-92`). */
function textoDoSetor(vinculo: VinculoDoMembro | undefined, setores: Setor[]): string {
  const setorId = vinculo?.setor_id ?? null;
  if (setorId === null) return '—';
  return setores.find((s) => s.id === setorId)?.nome ?? '—';
}

/** Cópia de `tituloDoSetor` (`PessoasPage.tsx:100-102`). */
function tituloDoSetor(vinculo: VinculoDoMembro | undefined): string | undefined {
  return (vinculo?.setor_id ?? null) === null ? 'Ninguém atribuiu esta pessoa a um setor ainda.' : undefined;
}

/** Cópia de `tituloDoCargo` (`PessoasPage.tsx:114-119`). */
function tituloDoCargo(membro: MembroDoEspaco, vinculo: VinculoDoMembro | undefined): string | undefined {
  if (membro.papel === 'dono') return undefined;
  return (vinculo?.cargo_id ?? null) === null
    ? 'Sem cargo: esta pessoa ainda não pode lançar nem editar nada. Um cargo libera o acesso.'
    : undefined;
}

function Avatar({ nome }: { nome: string }) {
  const letra = nome.trim().charAt(0).toUpperCase() || '?';
  return (
    <span
      aria-hidden
      className="flex size-11 shrink-0 items-center justify-center rounded-pill bg-accent-soft text-base font-bold text-accent-strong"
    >
      {letra}
    </span>
  );
}

/**
 * Carrega a pessoa pelo id (dentro do recorte de quem olha) e delega para
 * `ConteudoDoPainelDePessoa`, com `key={membro.usuario_id}` — mesmo padrão
 * de `PainelDeSetor`/`PainelDeCargo`: o estado de edição não sobrevive a uma
 * troca de pessoa por baixo.
 */
export function PainelDePessoa(props: PainelDePessoaProps) {
  const membrosQuery = useMembros(props.espacoId);
  const vinculosQuery = useVinculos(props.espacoId);
  const cargosQuery = useCargos(props.espacoId);
  const setoresQuery = useSetores(props.espacoId);

  const isLoading =
    membrosQuery.isLoading || vinculosQuery.isLoading || cargosQuery.isLoading || setoresQuery.isLoading;
  const erro = membrosQuery.error ?? vinculosQuery.error ?? cargosQuery.error ?? setoresQuery.error;

  if (isLoading) return <EstadoCarregando texto="Carregando pessoa…" />;
  if (erro) return <EstadoErro erro={erro} />;

  const todosMembros = membrosQuery.data ?? [];
  const vinculos = vinculosQuery.data ?? [];
  const cargos = cargosQuery.data ?? [];
  const setores = setoresQuery.data ?? [];
  const vinculoPorUsuario = new Map(vinculos.map((v) => [v.usuario_id, v]));

  // ── O RECORTE FICA AQUI (Step 3 do brief) ────────────────────────────────
  // `membrosVisiveis` é a MESMA função que `useMatrizDaHierarquia` usa para
  // decidir quais cartões a grade desenha -- ver o docblock do arquivo.
  const visiveis = membrosVisiveis(todosMembros, vinculoPorUsuario, props.souDono, props.meuSetorId);
  const membro = visiveis.find((m) => m.usuario_id === props.usuarioId) ?? null;

  if (!membro) {
    return <p className="text-sm text-text-secondary">Pessoa não encontrada.</p>;
  }

  return (
    <ConteudoDoPainelDePessoa
      key={membro.usuario_id}
      membro={membro}
      vinculo={vinculoPorUsuario.get(membro.usuario_id)}
      cargos={cargos}
      setores={setores}
      {...props}
    />
  );
}

function ConteudoDoPainelDePessoa({
  espacoId,
  aoFechar,
  souDono,
  meuUsuarioId,
  meuCargo,
  meuSetorId,
  membro,
  vinculo,
  cargos,
  setores,
}: PainelDePessoaProps & {
  membro: MembroDoEspaco;
  vinculo: VinculoDoMembro | undefined;
  cargos: Cargo[];
  setores: Setor[];
}) {
  const definirCargo = useDefinirCargoDoMembro();
  const definirAtivo = useDefinirAtivoDoMembro();
  const removerMutation = useRemoverMembro();

  const [erro, setErro] = useState<string | null>(null);
  const [confirmarRemocao, setConfirmarRemocao] = useState(false);

  const nome = nomeVisivel(membro, meuUsuarioId);
  const ativo = vinculo?.ativo ?? true;

  // ── A AUTORIDADE (Step 4 do brief) — mesmo espelho de `LinhaDeMembro` ────
  // Ver o docblock do arquivo: dono OU `gerir_pessoas`, nunca sobre o dono,
  // nunca sobre a própria linha.
  const podeAdministrar =
    (souDono || temVerbo(meuCargo, 'gerir_pessoas')) && membro.papel !== 'dono' && membro.usuario_id !== meuUsuarioId;

  const cargosOutorgaveis = souDono
    ? cargos
    : cargos.filter((c) => podeOutorgar(meuCargo, c, meuSetorId, meuSetorId, false));
  const setoresOutorgaveis = souDono ? setores : setores.filter((s) => s.id === meuSetorId);

  async function trocar(cargoId: UUID | null, setorId: UUID | null) {
    setErro(null);
    try {
      await definirCargo.mutateAsync({ espacoId, usuarioId: membro.usuario_id, cargoId, setorId });
    } catch (e) {
      setErro(mensagemDoBanco(e));
    }
  }

  async function alternarAtivo(novoAtivo: boolean) {
    setErro(null);
    try {
      await definirAtivo.mutateAsync({ espacoId, usuarioId: membro.usuario_id, ativo: novoAtivo });
    } catch (e) {
      setErro(mensagemDoBanco(e));
    }
  }

  async function confirmarRemover() {
    // Mesmo raciocínio de `PainelDeSetor.confirmarApagar`/`PainelDeCargo.confirmarApagar`:
    // fecha o `ConfirmDialog` ANTES de saber o resultado, para o
    // `role="alert"` de erro não ficar escondido atrás dele.
    setConfirmarRemocao(false);
    setErro(null);
    try {
      await removerMutation.mutateAsync({ espacoId, usuarioId: membro.usuario_id });
      // A pessoa removida deixa de existir NESTE espaço -- diferente de
      // desligar (o vínculo continua, religável), não há mais nada para o
      // painel mostrar. Mesmo padrão de `PainelDeSetor`/`PainelDeCargo`:
      // fecha sozinho depois de apagar a entidade que estava aberta.
      aoFechar();
    } catch (e) {
      setErro(mensagemDoBanco(e));
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <Avatar nome={nome} />
        <p
          className={
            nome === SEM_NOME
              ? 'min-w-0 flex-1 truncate text-base font-semibold text-text-secondary italic'
              : 'min-w-0 flex-1 truncate text-base font-semibold text-text-primary'
          }
        >
          {nome}
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <p className="text-xs font-semibold tracking-wide text-text-muted uppercase">Setor</p>
        {podeAdministrar ? (
          <select
            aria-label={`Trocar setor de ${nome}`}
            title={tituloDoSetor(vinculo)}
            className={CLASSE_SELECT_VIDRO}
            value={vinculo?.setor_id ?? ''}
            disabled={definirCargo.isPending}
            onChange={(e) =>
              void trocar(vinculo?.cargo_id ?? null, e.target.value === '' ? null : (e.target.value as UUID))
            }
          >
            <option value="">Sem setor</option>
            {setoresOutorgaveis.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome}
              </option>
            ))}
          </select>
        ) : (
          <p className="text-sm text-text-secondary" title={tituloDoSetor(vinculo)}>
            {textoDoSetor(vinculo, setores)}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <p className="text-xs font-semibold tracking-wide text-text-muted uppercase">Cargo</p>
        {podeAdministrar ? (
          <select
            aria-label={`Trocar cargo de ${nome}`}
            title={tituloDoCargo(membro, vinculo)}
            className={CLASSE_SELECT_VIDRO}
            value={vinculo?.cargo_id ?? ''}
            disabled={definirCargo.isPending}
            onChange={(e) =>
              void trocar(e.target.value === '' ? null : (e.target.value as UUID), vinculo?.setor_id ?? null)
            }
          >
            <option value="">Sem cargo</option>
            {cargosOutorgaveis.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        ) : (
          <p className="text-sm text-text-secondary" title={tituloDoCargo(membro, vinculo)}>
            {textoDoCargo(membro, vinculo, cargos)}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <p className="text-xs font-semibold tracking-wide text-text-muted uppercase">Situação</p>
        <div className="flex items-center gap-3">
          <Badge variant={ativo ? 'positive' : 'negative'}>{ativo ? 'Ativa' : 'Desligada'}</Badge>
          {podeAdministrar && (
            <button
              type="button"
              onClick={() => void alternarAtivo(!ativo)}
              disabled={definirAtivo.isPending}
              aria-label={`${ativo ? 'Desligar' : 'Religar'} ${nome}`}
              title={ativo ? 'Desligar não apaga — os lançamentos permanecem com a autoria de quem lançou.' : undefined}
              className="flex min-h-11 items-center gap-1.5 rounded-glass-sm border border-border-glass px-3 text-sm font-medium text-text-secondary transition-colors duration-[var(--duration-fast)] ease-glass hover:border-border-glass-strong hover:bg-surface-hover hover:text-text-primary focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 disabled:opacity-60"
            >
              {definirAtivo.isPending ? 'Salvando…' : ativo ? 'Desligar' : 'Religar'}
            </button>
          )}
        </div>
      </div>

      {erro && (
        <p role="alert" className="text-sm text-negative">
          {erro}
        </p>
      )}

      {podeAdministrar && (
        <div className="border-t border-border-glass pt-4">
          <Button type="button" variant="ghost" onClick={() => setConfirmarRemocao(true)}>
            <UserMinus size={14} aria-hidden />
            Remover da empresa
          </Button>
        </div>
      )}

      <ConfirmDialog
        open={confirmarRemocao}
        onClose={() => setConfirmarRemocao(false)}
        onConfirm={() => void confirmarRemover()}
        titulo={`Remover ${nome}?`}
        // Copy exata do brief (dívida 14/15, `PessoasPage.tsx:370`): diz sem
        // eufemismo o que se perde (o vínculo) e o que fica (lançamentos,
        // conta pessoal), e marca a diferença para Desligar.
        descricao={`Remover ${nome} da empresa apaga o vínculo dela — cargo e setor. Os lançamentos que ela fez continuam aqui, e a conta pessoal dela não é afetada. Diferente de Desligar, isto não tem volta.`}
        confirmLabel="Remover"
      />
    </div>
  );
}
