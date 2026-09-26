/**
 * Os verbos de permissão de um cargo — fonte ÚNICA do texto que o admin lê.
 *
 * A ordem desta lista é a MESMA do enum `public.permissao_cargo` (migration
 * 0030) e `app/tests/permissoes.spec.ts` cobra isso: se alguém acrescentar um
 * valor no banco e esquecer daqui (ou o contrário), o teste fica vermelho.
 *
 * O mesmo spec cobra algo mais duro que a ordem: **todo verbo precisa de ponto
 * de aplicação**. Verbo que não é consultado em `supabase/migrations/`,
 * `supabase/functions/` ou `app/src/lib/` só passa se estiver DECLARADO lá,
 * com o motivo escrito. Hoje há uma exceção permanente (`anexar_nota`, abaixo).
 * `usar_consultor` já saiu da lista temporária: desde a Task 4 da Fase C a
 * Edge Function `consultor-ia` consulta `espacos_onde_posso('usar_consultor')`
 * e aceita dono OU o verbo, antes de qualquer chamada ao modelo (ver
 * `supabase/functions/consultor-ia/permissao.ts`). O
 * `gerir_pessoas` já saiu da lista: desde a Task 5 a Edge Function
 * `criar-funcionario` consulta `espacos_onde_posso('gerir_pessoas')` e aceita
 * dono OU o verbo. O `gerir_categorias` também já saiu: a 0043 (Tarefa 2 da
 * Fase Empresa 6) o consome nas três policies de escrita de `categorias`. O
 * `gerir_cargos` também já saiu: a 0045 (Tarefa 4 da Fase Empresa 6) o
 * consome nas três policies de escrita de `cargos`. O `aprovar_desconto`
 * ainda está PENDENTE: a T1 da fase Vendas só acrescenta o valor ao enum
 * (0053) e a este arquivo; o ponto de aplicação (`aprovar_pedido()`) nasce
 * na T2, migration 0054. Até lá o verbo fica em `MOTOR_PENDENTE`
 * (`tests/permissoes.spec.ts`). `faturar` e `creditar_fatura` (fase
 * Faturamento, T2) entram pela 0059 — que é só o `alter type`, sozinho numa
 * transação própria por causa do `55P04` —; o ponto de aplicação dos dois são
 * as quatro RPCs e a auxiliar `posso_no_setor` da 0060, na T3/T4.
 * `parametrizar_fiscal` e `gerir_clientes` (fase Fiscal, T2) entram pela 0061,
 * pelo mesmo desenho e pelo mesmo motivo: ela é só os dois `alter type`,
 * sozinhos numa transação própria por causa do `55P04`. Os pontos de
 * aplicação chegam na 0062 — `parametrizar_fiscal` governa
 * `definir_parametros_fiscais`, `previa_fiscal` e a policy de leitura de
 * `parametros_fiscais`; `gerir_clientes` governa `clientes_insert` e
 * `clientes_update`, e é ele que decide quem cadastra o CPF/CNPJ do cliente,
 * o dado que determina a retenção na fonte.
 * A 0063 (fase Suporte) acrescentou `atender_chamados` e `gerir_suporte`, o
 * décimo sexto e o décimo sétimo; a concessão ao cargo nível 1 protegido é da
 * 0064.
 * A 0066 (fase Contas) acrescentou `baixar_titulo` e `conciliar_banco`, o
 * décimo oitavo e o décimo nono; a concessão ao cargo nível 1 protegido é do
 * BLOCO 9 da 0067.
 *
 * ── Por que este conjunto e não os dez do mockup ──────────────────────────────
 * "Aprovar pagamento", "Ver a DRE" e "Conciliar banco" aparecem no mockup
 * `aba-hierarquia.html` e NÃO têm mecanismo nenhum no Volt de hoje — a própria
 * spec põe DRE e contas a pagar/receber fora de escopo. Um checkbox que não
 * governa nada é promessa falsa, e num controle de acesso é a pior espécie.
 * Eles entram quando o mecanismo existir; `alter type ... add value` é barato.
 *
 * ── A inconsistência assumida: `anexar_nota` ────────────────────────────────
 * Destes, `anexar_nota` é o único que entra SEM impedir nada: a Edge Function
 * `ler-nota` é chamada por qualquer pessoa logada e nem sabe o que é espaço.
 * Cortar o verbo também não serve — o spec D6 o nomeia. Então ele fica
 * declarado: o checkbox existe, é gravado, e hoje não impede ninguém de
 * fotografar nota. Isso vai escrito na tela do editor de cargo, não só aqui.
 */
import type { PapelEspaco, UUID } from '../types';

export const PERMISSOES = [
  'lancar',
  'anexar_nota',
  'editar_proprio',
  'editar_alheio',
  'apagar_lancamento',
  'gerir_pessoas',
  'usar_consultor',
  'gerir_categorias',
  'gerir_cargos',
  'aprovar_desconto',
  'gerir_contratos',
  'faturar',
  'creditar_fatura',
  'parametrizar_fiscal',
  'gerir_clientes',
  'atender_chamados',
  'gerir_suporte',
  'baixar_titulo',
  'conciliar_banco',
  //  Fase Hierarquia (22/09) -- os OITO verbos de LEITURA POR MODULO, na ordem
  // em que a 0070 os acrescenta ao enum. Eles entram no fim porque
  // `permissoes.spec.ts:98-100` compara ordem E tamanho com a lista lida das
  // migrations, e `alter type ... add value` sempre anexa.
  //  O ponto de aplicacao dos oito e a 0071 (policies, views e RPCs) -- NAO
  // este arquivo, que `permissoes.spec.ts:145-159` retira do corpus por ser
  // DECLARACAO.
  'ver_contas',
  'ver_orcamento',
  'ver_dre_analises',
  'ver_comercial',
  'ver_vendas',
  'ver_contratos',
  'ver_faturamento',
  'ver_suporte',
] as const;

export type Permissao = (typeof PERMISSOES)[number];

/**
 * O recorte de VISIBILIDADE do cargo (enum `public.escopo_cargo`, 0030), na
 * ordem do banco. É separado dos verbos de propósito: "vê" e "pode" são coisas
 * diferentes, e o escopo vale para `transacoes` e só — ver o cabeçalho da 0032.
 */
export const ESCOPOS = ['tudo', 'setor', 'proprios'] as const;

export type Escopo = (typeof ESCOPOS)[number];

/** Cada rótulo descreve o que a pessoa PODE, não o nome técnico do verbo. */
export const ROTULO_PERMISSAO: Record<Permissao, string> = {
  lancar: 'Lançar despesa e receita',
  anexar_nota: 'Anexar nota fiscal',
  editar_proprio: 'Editar o que ela lançou',
  editar_alheio: 'Editar o lançamento dos outros',
  apagar_lancamento: 'Apagar lançamento',
  gerir_pessoas: 'Gerir pessoas e cargos',
  usar_consultor: 'Falar com o Consultor',
  gerir_categorias: 'Criar e apagar categorias do setor',
  gerir_cargos: 'Criar e apagar cargos abaixo do dela',
  aprovar_desconto: 'Aprovar pedido com desconto',
  gerir_contratos: 'Criar e aprovar contratos',
  faturar: 'Emitir faturas',
  creditar_fatura: 'Anular faturas e emitir notas de crédito',
  parametrizar_fiscal: 'Definir os parâmetros fiscais da empresa',
  gerir_clientes: 'Cadastrar e editar clientes',
  atender_chamados: 'Atender chamados de suporte',
  gerir_suporte: 'Configurar o suporte (expediente, SLA e hora avulsa)',
  baixar_titulo: 'Dar baixa em título a pagar ou a receber',
  conciliar_banco: 'Importar extrato e conciliar com o banco',
  ver_contas: 'Ver contas, saldos e títulos',
  ver_orcamento: 'Ver orçamento',
  ver_dre_analises: 'Ver DRE e análises',
  ver_comercial: 'Ver clientes e oportunidades',
  ver_vendas: 'Ver pedidos',
  ver_contratos: 'Ver contratos',
  ver_faturamento: 'Ver faturas',
  ver_suporte: 'Ver chamados',
};

/** "Vê" e "pode" são coisas separadas — o mockup insiste nisso, e a tela também. */
export const ROTULO_ESCOPO: Record<Escopo, string> = {
  tudo: 'Vê os lançamentos de toda a empresa',
  setor: 'Vê só os lançamentos do setor dela',
  proprios: 'Vê só os lançamentos que ela mesma fez',
};

const ORDEM_ESCOPO: Record<Escopo, number> = { proprios: 0, setor: 1, tudo: 2 };

/**
 * Os escopos que quem tem `meu` pode ATRIBUIR a outro cargo — tudo o que não é
 * mais largo que o dele (`proprios < setor < tudo`, a ordem de FORÇA).
 *
 * Espelho de EXIBIÇÃO da quarta perna das policies de `cargos` (migration
 * 0047): `rank_escopo(escopo) <= rank_escopo(meu_escopo_de_cargo(espaco_id))`.
 * Nunca a defesa — quem decide é o RLS. Serve para o `EditorDeCargo` não
 * OFERECER o radio "Vê os lançamentos de toda a empresa" a um gerente que só
 * vê o próprio setor: sem isso, ele marcaria, salvaria e levaria um 42501 na
 * cara (ou, antes da 0047, escalaria de verdade a visibilidade de quem ocupa
 * aquele cargo).
 *
 * `meu === null` (sem cargo) é o caso mais restritivo, igual em
 * `cargoNaoMaiorQue`: só `proprios` sobra. Esse usuário não passa na policy de
 * qualquer forma (o `nivel` dele é NULL), mas a lista nunca mente por isso.
 */
export function escoposAoAlcance(meu: Escopo | null): Escopo[] {
  const teto = ORDEM_ESCOPO[meu ?? 'proprios'];
  return ESCOPOS.filter((e) => ORDEM_ESCOPO[e] <= teto);
}

/**
 * `alvo` não é maior que `meu` em NENHUM dos dois eixos — a mesma regra de
 * outorga da Edge Function `criar-funcionario` (onda de correção das Tasks
 * 4+5, `task-45-fix-brief.md` item 1): `permissoes` do alvo ⊆ as de `meu`, e
 * `escopo` do alvo ≤ o de `meu` nesta ordem (`proprios` < `setor` < `tudo`).
 *
 * Compartilhada por DOIS consumidores (achados Importante 4 e 7 da revisão da
 * Task 7 — a duplicação foi o motivo da extração): a aba Hierarquia
 * (`HierarquiaPage.tsx`, recorte de LEITURA — quem não é dono não vê um cargo
 * maior que o dele) e `DialogoCriarFuncionario.tsx` (o seletor de outorga NÃO
 * pode oferecer o que a MESMA regra do servidor recusaria — antes só a
 * primeira aplicava o filtro, e o diálogo que de fato outorga cargo/setor
 * continuava oferecendo tudo). As duas são leitura/ergonomia, nunca a defesa
 * de verdade — quem decide continua sendo o RLS/a Edge Function.
 *
 * `meu === null` (sem cargo atribuído) é o caso mais restritivo por desenho:
 * nenhuma permissão, escopo mínimo — ninguém passa no teste contra um `null`
 * exceto um cargo igualmente vazio.
 *
 * ── RELAÇÃO COM `possoMexerEm` (I2 da revisão final da Fase Empresa 6) ──────
 * Esta função é o recorte de VER; `possoMexerEm` (`HierarquiaPage.tsx`) é o de
 * MEXER, e ele chama esta por dentro E ainda exige o verbo `gerir_cargos` e
 * `nivel` estritamente abaixo. Ou seja `possoMexerEm ⇒ cargoNaoMaiorQue`:
 * nada que o servidor deixaria editar fica escondido da lista. A recíproca é
 * falsa de propósito (ver o cargo do colega ≠ mexer no cargo do colega). Antes
 * da 0047 as duas réguas usavam eixos DIFERENTES (esta gateava por escopo, que
 * a 0045 não tinha; aquela por nível, que esta não tem) e essa implicação não
 * valia — a 0047 é o que a restaurou. Mexer numa das duas sem reler a outra
 * quebra isso em silêncio.
 */
export function cargoNaoMaiorQue(
  alvo: { escopo: Escopo; permissoes: readonly Permissao[] },
  meu: { escopo: Escopo; permissoes: readonly Permissao[] } | null,
): boolean {
  const permissoesMinhas = meu?.permissoes ?? [];
  const permissoesOk = alvo.permissoes.every((p) => permissoesMinhas.includes(p));
  const escopoOk = ORDEM_ESCOPO[alvo.escopo] <= ORDEM_ESCOPO[meu?.escopo ?? 'proprios'];
  return permissoesOk && escopoOk;
}

/**
 * O LIMITE da outorga (cargo E setor juntos), na aba Hierarquia — Task 5
 * (dívidas 14/15 do spec §4). Três expressões da MESMA regra, que têm de
 * concordar sempre — divergência entre elas é buraco de autoridade, não só
 * bug de tela:
 *
 *   1. **Este arquivo** (`podeOutorgar`, abaixo) — o espelho de EXIBIÇÃO no
 *      cliente: decide o que a `PessoasPage` OFERECE (o `<select>` de cargo,
 *      o setor implícito do gerente). Nunca a defesa de verdade.
 *   2. `public.pode_outorgar_cargo` (`supabase/migrations/0039_autoridade_de_pessoas.sql`,
 *      Bloco A) — o mesmo cálculo em plpgsql, dentro das RPCs
 *      `definir_cargo_do_membro`/`definir_ativo_do_membro`/
 *      `remover_membro_do_espaco`. Esta é a defesa: `security definer`, roda
 *      com RLS fora do caminho, e é ELA quem de fato barra ou libera.
 *   3. `podeOutorgarCargoOuSetor` (`supabase/functions/criar-funcionario/autorizacao.ts`)
 *      — a mesma regra dentro da Edge Function `criar-funcionario`
 *      (`service_role`, RLS desligada), que decide o cargo/setor que um
 *      não-dono pode outorgar ao CRIAR uma conta nova.
 *
 * As três reduzem ao mesmo par de eixos: **setor** (nulo, ou exatamente o
 * setor do próprio vínculo do chamador) e **cargo** (nulo libera; senão as
 * `permissoes` do alvo ⊆ as do chamador E o escopo do alvo não é mais forte
 * — `proprios < setor < tudo`, a ordem de FORÇA, nunca a ordem NATIVA do
 * enum `escopo_cargo`, que a 0030 declarou ao contrário). `RANK_ESCOPO`
 * abaixo é o mesmo `{ proprios: 0, setor: 1, tudo: 2 }` que `RANK_ESCOPO` da
 * Edge Function e `rank_escopo` do banco — os três NUNCA ordenam pelo índice
 * do enum TypeScript/Postgres, só por este mapa explícito.
 *
 * O eixo do CARGO reaproveita `cargoNaoMaiorQue` (acima) — a mesma função já
 * compartilhada por `HierarquiaPage` (leitura) e `DialogoCriarFuncionario`
 * (outorga na criação); esta é a TERCEIRA consumidora, agora para a troca de
 * cargo de quem já está dentro.
 */
export function podeOutorgar(
  meuCargo: { escopo: Escopo; permissoes: readonly Permissao[] } | null,
  cargoAlvo: { escopo: Escopo; permissoes: readonly Permissao[] } | null,
  meuSetor: string | null,
  setorAlvo: string | null,
  souDono: boolean,
): boolean {
  // O DONO outorga qualquer cargo/setor do espaço — sem exceção, curto-circuita.
  if (souDono) return true;

  // Eixo do SETOR: nulo, ou exatamente o setor do PRÓPRIO vínculo. Vínculo
  // com setor nulo só aceita alvo nulo.
  if (setorAlvo !== null && setorAlvo !== meuSetor) return false;

  // `cargoAlvo` nulo: só o setor estava em jogo, e ele já passou acima.
  if (cargoAlvo === null) return true;

  return cargoNaoMaiorQue(cargoAlvo, meuCargo);
}

/**
 * "Posso alterar ESTE lançamento?" — o espelho de EXIBIÇÃO da policy
 * `transacoes_update` (migration 0032): dono do espaço, OU o verbo
 * `editar_alheio`, OU autor (`criado_por = auth.uid()`) com `editar_proprio`.
 * Mesma família de `cargoNaoMaiorQue`/`podeOutorgar` acima: decide o que a
 * lista OFERECE (o botão "Conferir", as células editáveis, o clipe de anexo),
 * nunca a defesa — quem decide é o RLS.
 *
 * Nasceu nos ajustes pós-teste de 02/09: um funcionário com escopo `setor`
 * VÊ o lançamento do colega (policy de SELECT), mas o UPDATE afeta 0 linhas e
 * o `.single()` vira `PGRST116` — a tela oferecia o que o servidor recusava.
 *
 * `vinculo === null` (ainda carregando, erro, ou sem linha) é fail-closed:
 * nunca oferecer o que pode ser recusado. O dono passa por cima de tudo, com
 * ou sem cargo (0029/0032), igual em `podeOutorgar`.
 */
export function podeEditarTransacao(
  t: { criado_por: UUID | null },
  vinculo: { papel: PapelEspaco | null; permissoes: readonly Permissao[] | null } | null,
  usuarioId: UUID | null,
): boolean {
  if (vinculo === null) return false;
  if (vinculo.papel === 'dono') return true;
  const verbos = vinculo.permissoes ?? [];
  if (verbos.includes('editar_alheio')) return true;
  const souAutor = usuarioId !== null && t.criado_por === usuarioId;
  return souAutor && verbos.includes('editar_proprio');
}


/**
 * "Posso dar baixa NESTE título?" (T21 rodada 1) — o espelho de EXIBIÇÃO da
 * porta real, a RPC `baixar_titulo` (0067), que recusa com `42501` quando
 * `posso_no_setor(espaco, setor_do_titulo, 'baixar_titulo')` não é verdade.
 * Espelha `posso_no_setor` (0060:594) perna por perna:
 *
 * 1. ALÇADA: dono, OU o verbo `baixar_titulo` no cargo;
 * 2. ALCANCE: setor do título NULO passa (item sem setor não é de OUTRO
 *    setor — o nulo dispensa a prova de setor, nunca a de verbo), escopo
 *    `tudo` passa, ou — SÓ com escopo `setor` — o setor do título é o do
 *    PRÓPRIO vínculo. Escopo `proprios` só alcança título sem setor.
 *
 * 🔴 NÃO olha `criado_por`: autoria não é alçada de baixa. E NÃO é
 * `podeEditarTransacao` — aquela espelha a policy de UPDATE de `transacoes`,
 * que é OUTRA porta.
 *
 * `vinculo === null` (carregando, erro, sem linha) é fail-closed.
 */
export function podeBaixarTitulo(
  vinculo: {
    papel: PapelEspaco | null;
    permissoes: readonly Permissao[] | null;
    escopo: string | null;
    setorId: UUID | null;
  } | null,
  titulo: { setor_id: UUID | null },
): boolean {
  if (vinculo === null) return false;
  const temAlcada = vinculo.papel === 'dono' || (vinculo.permissoes ?? []).includes('baixar_titulo');
  if (!temAlcada) return false;
  //  ALCANCE, perna por perna de `posso_no_setor` (0060:594):
  //  - setor do título nulo passa;
  //  - `espacos_escopo_tudo()` (0032): dono OU cargo de escopo `tudo`;
  //  - `meus_setores()` (0032:137-151): SÓ cargo de escopo `setor`, com
  //    `setor_id` não nulo. 🔴 Escopo `proprios` NÃO entra em `meus_setores`
  //    mesmo tendo setor no vínculo — sem esta checagem ele via o "Conferir" e
  //    levava `42501` da RPC.
  if (titulo.setor_id === null) return true;
  if (vinculo.papel === 'dono' || vinculo.escopo === 'tudo') return true;
  return vinculo.escopo === 'setor' && vinculo.setorId !== null && titulo.setor_id === vinculo.setorId;
}

/** O vínculo que os espelhos de exibição da fase Contas leem (`useMeuVinculo`). */
type VinculoParaEspelho = {
  papel: PapelEspaco | null;
  permissoes: readonly Permissao[] | null;
  escopo: string | null;
} | null;

/**
 * "Posso importar extrato, abrir e fechar conciliação?" (T22) — o espelho de
 * EXIBIÇÃO das duas guardas de `abrir_conciliacao`/`fechar_conciliacao`
 * (0068, bloco 6), perna por perna:
 *
 * 1. ALÇADA: `posso_no_setor(espaco, NULL, 'conciliar_banco')` — com setor
 *    nulo ela se reduz à perna 1: dono OU o verbo `conciliar_banco`;
 * 2. ESCOPO DE EMPRESA INTEIRA: `espacos_escopo_tudo()` (0032) — dono OU cargo
 *    de escopo `tudo`. Sem ela a RPC recusa com `55000`: saldo recortado por
 *    setor assinaria uma diferença falsa.
 *
 * `vinculo === null` (carregando, erro, sem linha) é fail-closed.
 */
export function podeConciliarBanco(vinculo: VinculoParaEspelho): boolean {
  if (vinculo === null) return false;
  if (vinculo.papel === 'dono') return true;
  return (vinculo.permissoes ?? []).includes('conciliar_banco') && vinculo.escopo === 'tudo';
}

/**
 * "Posso transferir entre contas e pagar a fatura do cartão?" (T22) — o
 * espelho de EXIBIÇÃO da guarda de `transferir_entre_contas` (0068, bloco 8),
 * que `pagar_fatura_de_cartao` herda por chamá-la:
 * `posso_no_setor(espaco, NULL, 'lancar')`. Conta não tem setor, então só a
 * perna 1 conta: dono OU o verbo `lancar`. Escopo NÃO entra (a RPC não cobra).
 *
 * `vinculo === null` é fail-closed.
 */
export function podeMoverEntreContas(vinculo: VinculoParaEspelho): boolean {
  if (vinculo === null) return false;
  return vinculo.papel === 'dono' || (vinculo.permissoes ?? []).includes('lancar');
}

/**
 * O MAPA MODULO x VERBOS (spec 4.2) -- a FONTE UNICA de navegacao, rota,
 * Painel e tela de cargo.
 *
 * A regua desta fase, por extenso: sem o verbo de leitura do modulo, o cargo
 * NAO ve a aba, NAO abre a rota e NAO recebe a linha do banco. Dentro do
 * modulo, o escopo do cargo (tudo / setor / proprios) recorta as linhas pelo
 * molde de `transacoes_select` (0032:285-296). Os verbos de acao continuam
 * governando os BOTOES. O dono do espaco tem tudo, sempre
 * (`espacos_onde_posso` inclui `papel = 'dono'`, 0032:95-110).
 *
 * `ver: null` e o MODULO BASE: todo cargo o ve, porque lancar e o chao de
 * qualquer cargo deste produto (`0030:80-87` faz o cargo novo nascer com
 * `{lancar, anexar_nota, editar_proprio}` e escopo `proprios`).
 *
 * ⚠️ Esta lista e espelho de EXIBICAO. Quem barra de verdade e o RLS (as
 * policies da 0071) -- nunca este arquivo.
 */
export type ModuloId =
  | 'lancamentos'
  | 'contas'
  | 'orcamento'
  | 'dre_analises'
  | 'comercial'
  | 'vendas'
  | 'contratos'
  | 'faturamento'
  | 'suporte'
  | 'fiscal'
  | 'consultor'
  | 'equipe';

export type Modulo = {
  id: ModuloId;
  rotulo: string;
  /** `null` = modulo base, visivel para todo membro. */
  ver: Permissao | null;
  acoes: readonly Permissao[];
};

export const MODULOS: readonly Modulo[] = [
  { id: 'lancamentos', rotulo: 'Lançamentos', ver: null,
    acoes: ['lancar', 'anexar_nota', 'editar_proprio', 'editar_alheio', 'apagar_lancamento'] },
  { id: 'contas', rotulo: 'Contas', ver: 'ver_contas',
    acoes: ['baixar_titulo', 'conciliar_banco'] },
  { id: 'orcamento', rotulo: 'Orçamento', ver: 'ver_orcamento', acoes: [] },
  { id: 'dre_analises', rotulo: 'DRE e Análises', ver: 'ver_dre_analises', acoes: [] },
  { id: 'comercial', rotulo: 'Comercial', ver: 'ver_comercial', acoes: ['gerir_clientes'] },
  { id: 'vendas', rotulo: 'Vendas', ver: 'ver_vendas', acoes: ['aprovar_desconto'] },
  { id: 'contratos', rotulo: 'Contratos', ver: 'ver_contratos', acoes: ['gerir_contratos'] },
  { id: 'faturamento', rotulo: 'Faturamento', ver: 'ver_faturamento',
    acoes: ['faturar', 'creditar_fatura'] },
  { id: 'suporte', rotulo: 'Suporte', ver: 'ver_suporte',
    acoes: ['atender_chamados', 'gerir_suporte'] },
  // Fiscal nao tem verbo de leitura proprio: `parametrizar_fiscal` E o ver e o
  // agir ao mesmo tempo, e ja governa a policy de `parametros_fiscais`
  // (0062:3538-3547) desde a fase Fiscal. Um `ver_fiscal` novo seria um segundo
  // portao para a mesma porta.
  { id: 'fiscal', rotulo: 'Fiscal', ver: 'parametrizar_fiscal', acoes: [] },
  { id: 'consultor', rotulo: 'Consultor', ver: 'usar_consultor', acoes: [] },
  { id: 'equipe', rotulo: 'Equipe', ver: 'gerir_pessoas',
    acoes: ['gerir_cargos', 'gerir_categorias'] },
];

/**
 * A EXCECAO da regra de coerencia: acao que NAO implica o `ver` do modulo.
 * E UMA SO, e ela e de Equipe -- por isso o modulo `equipe` ENTRA na tabela do
 * gatilho da 0071 (BLOCO F) com uma acao so (`gerir_cargos`), e `gerir_categorias`
 * fica de fora la pelo mesmo motivo que fica de fora aqui.
 *
 *  `gerir_categorias` (spec 4.2): categorias sao BASE. Quem cria categoria do
 * setor nao precisa ver a aba Equipe.
 *
 * 🔴 `gerir_cargos` SAIU DESTA LISTA em 23/09, por decisao do dono, revertendo a
 * excecao aberta em 22/09. Ele PASSA a implicar `gerir_pessoas`. O que tornava a
 * exigencia perigosa era o cargo legado com `gerir_cargos` e sem `gerir_pessoas`,
 * que ficaria impossivel de salvar (22023) e seria "consertado" por esta funcao
 * concedendo `gerir_pessoas` sozinha -- alargamento de alcada sem decisao do
 * dono. O BLOCO E da 0071 passou a fazer esse backfill EXPLICITAMENTE, antes do
 * gatilho: a alcada alargada virou ato declarado da migration.
 */
export const ACOES_SEM_VER: readonly Permissao[] = ['gerir_categorias'];

/** O recorte do vinculo que os espelhos de modulo leem (`useMeuVinculo`). */
export type VinculoParaModulo = {
  papel: PapelEspaco | null;
  permissoes: readonly Permissao[] | null;
} | null;

/**
 * "Este vinculo tem este verbo?" -- dono passa por cima de tudo (0029/0032).
 * `vinculo === null` (carregando, erro, sem linha) e fail-closed: nunca
 * oferecer o que pode ser recusado.
 */
export function temVerbo(vinculo: VinculoParaModulo, verbo: Permissao): boolean {
  if (vinculo === null) return false;
  if (vinculo.papel === 'dono') return true;
  return (vinculo.permissoes ?? []).includes(verbo);
}

/**
 * "Este vinculo ve este modulo?" -- o espelho de EXIBICAO da perna
 * `espaco_id in (select espacos_onde_posso('<ver>'))` que a 0071 acrescenta a
 * cada policy de SELECT.
 *
 * Modulo sem `ver` e visivel para qualquer um, INCLUSIVE com `vinculo === null`:
 * Lancamentos e o chao do produto, e esconde-lo enquanto o vinculo carrega
 * faria a barra piscar em toda navegacao.
 */
export function podeVerModulo(vinculo: VinculoParaModulo, moduloId: ModuloId): boolean {
  const modulo = MODULOS.find((m) => m.id === moduloId);
  if (modulo === undefined) return false;
  if (modulo.ver === null) return true;
  return temVerbo(vinculo, modulo.ver);
}

/**
 * A REGRA DE COERENCIA (Vhsys), no cliente: acao marcada implica o `ver` do
 * modulo dela. Devolve um conjunto NOVO -- nunca muta a entrada.
 *
 * O banco cobra a mesma regra por gatilho (`22023`, 0071 BLOCO F). Esta funcao
 * existe para a tela marcar o `ver` sozinha, em vez de deixar o usuario levar um
 * erro do servidor na cara ao salvar.
 */
export function fecharCoerencia(permissoes: Iterable<Permissao>): Set<Permissao> {
  const saida = new Set(permissoes);
  for (const modulo of MODULOS) {
    if (modulo.ver === null) continue;
    const temAcaoMarcada = modulo.acoes.some(
      (a) => saida.has(a) && !ACOES_SEM_VER.includes(a),
    );
    if (temAcaoMarcada) saida.add(modulo.ver);
  }
  return saida;
}

/**
 * O caminho de volta: desmarcar o `ver` de um modulo tira as ACOES dele junto
 * -- senao o conjunto sairia incoerente e o gatilho recusaria o salvamento.
 * As acoes de `ACOES_SEM_VER` NAO saem: elas nunca dependeram do `ver`.
 */
export function desmarcarModulo(
  permissoes: Iterable<Permissao>,
  moduloId: ModuloId,
): Set<Permissao> {
  const saida = new Set(permissoes);
  const modulo = MODULOS.find((m) => m.id === moduloId);
  if (modulo === undefined) return saida;
  if (modulo.ver !== null) saida.delete(modulo.ver);
  for (const acao of modulo.acoes) {
    if (!ACOES_SEM_VER.includes(acao)) saida.delete(acao);
  }
  return saida;
}

/**
 * Os três verbos do default da 0030 (`{lancar,anexar_nota,editar_proprio}`),
 * que continuam sendo a marcação de partida de um cargo novo — um cargo que
 * nasce mudo obrigaria todo mundo a marcar três caixas antes de qualquer
 * coisa útil. `DialogoCriarCargo` os manda EXPLÍCITOS no insert em vez de
 * deixar o default do banco valer, e por isso passam pelo mesmo filtro de
 * outorga de qualquer outro verbo: um delegado que não tenha `anexar_nota`
 * abre o diálogo sem ele marcado, senão a contenção `permissoes <@` da 0045
 * recusaria a criação inteira.
 *
 * Mora aqui (não em `DialogoCriarCargo.tsx`) porque uma `export const` num
 * arquivo de componente React aciona o aviso `react(only-export-components)`
 * do oxlint — achado da revisão da Task 12, fase Hierarquia (22/09).
 */
export const VERBOS_DE_PARTIDA: readonly Permissao[] = ['lancar', 'anexar_nota', 'editar_proprio'];

/**
 * O verbo de entrada de um modulo e LEITURA PURA? So os `ver_*` (a 0070).
 * Os outros tres verbos de entrada -- `parametrizar_fiscal`, `usar_consultor`,
 * `gerir_pessoas` -- ja sao ACAO: ligar o modulo e ganhar um poder, nao so
 * olhar. O resumo do cargo ("ve" x "pode") e a caixa-mae da tela de cargo
 * leem esta funcao, nunca uma lista escrita a mao (spec
 * 2026-09-24-tela-de-cargo-folha, §5.2 e §5.3).
 */
export function ehVerboDeLeitura(verbo: Permissao): boolean {
  return verbo.startsWith('ver_');
}

/** Um modulo que TEM verbo de entrada -- todos menos Lancamentos. */
export type ModuloComVer = Modulo & { ver: Permissao };

/**
 * Os modulos que a CAIXA-MAE "Ver todos os modulos" alcanca (spec
 * 2026-09-24-tela-de-cargo-folha §5.3 e §6.2; divergencia D-P2 do plano):
 * so os de LEITURA PURA (`ehVerboDeLeitura`) e, para um delegado, so os que
 * estao ao alcance dele (`alcance` = os verbos do cargo dele; `null` = dono).
 *
 * Fiscal, Consultor e Equipe ficam de fora de proposito: neles o verbo de
 * entrada JA e acao. "Ver todos os modulos" que concedesse gerir pessoas seria
 * o contrario do menor privilegio que a caixa promete.
 */
export function modulosDaCaixaMae(alcance: readonly Permissao[] | null): ModuloComVer[] {
  return MODULOS.filter(
    (m): m is ModuloComVer =>
      m.ver !== null && ehVerboDeLeitura(m.ver) && (alcance === null || alcance.includes(m.ver)),
  );
}

export type EstadoDaCaixaMae = {
  estado: 'nenhum' | 'parcial' | 'todos';
  ligados: number;
  total: number;
};

/** "Todos" e RELATIVO AO ALCANCE: sem isso, um delegado sem `ver_fiscal` nunca
 *  tiraria a caixa de "parcial". */
export function estadoDaCaixaMae(
  permissoes: ReadonlySet<Permissao>,
  alcance: readonly Permissao[] | null,
): EstadoDaCaixaMae {
  const modulos = modulosDaCaixaMae(alcance);
  const ligados = modulos.filter((m) => permissoes.has(m.ver)).length;
  const total = modulos.length;
  const estado = ligados === 0 ? 'nenhum' : ligados === total ? 'todos' : 'parcial';
  return { estado, ligados, total };
}

/** Liga SO o "Ver" dos modulos da caixa-mae -- nunca uma acao. */
export function ligarTodosOsVer(
  permissoes: Iterable<Permissao>,
  alcance: readonly Permissao[] | null,
): Set<Permissao> {
  const saida = new Set(permissoes);
  for (const modulo of modulosDaCaixaMae(alcance)) saida.add(modulo.ver);
  return saida;
}

/** Desliga o "Ver" dos modulos da caixa-mae, e as acoes caem pela cascata de
 *  `desmarcarModulo`. Modulo fora do alcance nao e tocado. */
export function desligarTodosOsVer(
  permissoes: Iterable<Permissao>,
  alcance: readonly Permissao[] | null,
): Set<Permissao> {
  let saida = new Set(permissoes);
  for (const modulo of modulosDaCaixaMae(alcance)) saida = desmarcarModulo(saida, modulo.id);
  return saida;
}

export type ResultadoDaCopia = {
  escopo: Escopo;
  permissoes: Set<Permissao>;
  /** Verbos da origem que ficaram de fora por estarem fora do alcance, na ordem de `PERMISSOES`. */
  deFora: Permissao[];
  /** `true` quando o escopo da origem estava fora do alcance e o atual foi mantido. */
  escopoMantido: boolean;
};

/**
 * "Copiar permissoes de outro cargo" (spec folha §5.3 e §6.2): permissoes da
 * origem INTERSECTADAS com o alcance de quem edita; escopo da origem so se
 * couber. Nome e grau nao viajam -- nao estao na entrada.
 *
 * 🔴 NAO chama `fecharCoerencia` depois. A interseção de dois conjuntos
 * coerentes ja e coerente; "fechar" aqui so poderia ACENDER um "Ver" fora do
 * alcance, que a 0045 recusaria no Salvar.
 *
 * Divergencia D-P3 do plano: a lista de origem da tela e `cargosVisiveis`, que
 * para um delegado ja e ⊆ alcance (`cargoNaoMaiorQue`, a mesma regua). Esta
 * interseção e defesa em profundidade para o dia em que esse recorte mudar.
 */
export function copiarPermissoesDe(
  origem: { escopo: Escopo; permissoes: readonly Permissao[] },
  alcance: { permissoes: readonly Permissao[] | null; escopos: readonly Escopo[] | null },
  escopoAtual: Escopo,
): ResultadoDaCopia {
  const daOrigem = new Set(origem.permissoes);
  const permissoes = new Set<Permissao>();
  const deFora: Permissao[] = [];
  for (const p of PERMISSOES) {
    if (!daOrigem.has(p)) continue;
    if (alcance.permissoes === null || alcance.permissoes.includes(p)) permissoes.add(p);
    else deFora.push(p);
  }
  const escopoCabe = alcance.escopos === null || alcance.escopos.includes(origem.escopo);
  return { escopo: escopoCabe ? origem.escopo : escopoAtual, permissoes, deFora, escopoMantido: !escopoCabe };
}
