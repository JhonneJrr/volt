/**
 * Tipos primitivos compartilhados por todo o modelo de dados.
 * Mantidos em snake_case para bater 1:1 com as colunas do Postgres/Supabase.
 */

/** UUID (chave primária/estrangeira). */
export type UUID = string;

/** Data no formato `YYYY-MM-DD` (coluna `date` no Postgres). */
export type DataISO = string;

/** Timestamp completo no formato ISO 8601 (coluna `timestamptz`). */
export type DataHoraISO = string;

/** Mês de referência no formato `YYYY-MM`, usado em orçamentos. */
export type MesReferencia = string;

/**
 * Campos presentes em toda linha "de usuário" do banco.
 * `usuario_id` é preenchido pelo Supabase via `auth.uid()` (RLS),
 * por isso os tipos de criação (`Novo*`) o omitem.
 */
export type RegistroBase = {
  id: UUID;
  usuario_id: UUID;
  criado_em: DataHoraISO;
  atualizado_em: DataHoraISO;
};

/**
 * Campos que o banco preenche sozinho e que nunca vêm do cliente na criação.
 * `criado_por` (só em `transacoes`, migration 0023) segue o mesmo caminho de
 * `usuario_id`: default `auth.uid()` no banco, nunca enviado pelo cliente —
 * por isso entra nesta lista em vez de só documentado por convenção (como
 * `metas.status`, que o gatilho sobrescreve mas o tipo não protege).
 */
export type CamposGerados = 'id' | 'usuario_id' | 'criado_em' | 'atualizado_em' | 'criado_por';

/** Deriva o formato de "payload de criação" a partir de uma entidade completa. */
export type Criacao<T extends RegistroBase> = Omit<T, CamposGerados>;

/** Deriva o formato de "payload de atualização" (parcial) a partir de uma entidade. */
export type Atualizacao<T extends RegistroBase> = Partial<Criacao<T>>;

/**
 * Campos presentes em toda linha de uma tabela RE-CHAVEADA POR ESPAÇO
 * (migration 0024): `contas`, `categorias`, `transacoes`, `orcamentos`, `metas`
 * e `aportes`. A coluna `usuario_id` dessas seis virou `espaco_id`.
 *
 * `RegistroBase` continua existindo e continua correto para as SETE tabelas que
 * seguem pessoais (`perfis`, `conversas`, `mensagens`, `fatos_usuario`,
 * `consultor_insights`, `ativos` e `metas_reabertas_0017`) — trocá-las para
 * espaço é bug, não zelo ("Fatos verificados" do plano da fase Empresa 1).
 *
 * O espaço PESSOAL reusa o uuid do usuário (`espacos.id = auth.users.id`), então
 * para quem nunca criou empresa `espaco_id` tem exatamente o valor que
 * `usuario_id` tinha antes — nenhuma linha se moveu.
 */
export type RegistroEspaco = {
  id: UUID;
  espaco_id: UUID;
  criado_em: DataHoraISO;
  atualizado_em: DataHoraISO;
};

/**
 * Campos que o banco preenche sozinho nas seis tabelas por espaço.
 *
 * `espaco_id` está aqui — e o `Criacao` das seis o devolve como OPCIONAL logo
 * abaixo. Os dois fatos convivem de propósito: entre a migration 0024 e a 0025 a
 * coluna ainda tem `default auth.uid()`, então omiti-la continua funcionando
 * (é o que mantém o bundle antigo no ar durante o deploy); depois da 0025 o
 * default some e quem não mandar o espaço é RECUSADO pelo RLS. O app manda
 * sempre — omitir é o caminho legado, não o caminho normal.
 *
 * `criado_por` (só em `transacoes`, 0023) nunca vem do cliente: o default
 * `auth.uid()` é o que satisfaz o `with check` da policy de INSERT da 0024
 * (`criado_por = auth.uid()`), que existe para impedir lançador-fantasma.
 *
 * `setor_id` (`transacoes`, 0031) segue o MESMO caminho: o gatilho
 * `preencher_setor_da_transacao` (0031:124-143) grava o setor do AUTOR quando
 * o cliente não manda um valor — listado aqui em vez de deixar `NovaTransacao`
 * (via `CriacaoEspaco`) exigir a coluna em toda escrita.
 *
 * `transferencia_id` (`transacoes`, coluna da 0067 bloco 0) entra aqui pelo
 * MESMO motivo, e ele é mais forte ainda: quem escreve a coluna é a RPC
 * `transferir_entre_contas` (`security definer`, 0068 bloco 8), e o cliente não
 * tem porta para escrevê-la — as duas pernas de uma transferência nascem e
 * morrem juntas dentro da função, nunca por `insert` avulso. MEDIDO com `tsc`:
 * sem esta linha o campo cai em `NovaTransacao` e quebra os QUATRO chamadores
 * de criação — `useCarteiraData`, `useGastosData`, `useConsultor` e
 * `CompartilharPage` —, pedindo um valor que nenhum deles tem o direito de
 * mandar. (Os dois `mock.ts` também acusam, mas por outro motivo: eles montam a
 * linha INTEIRA, então recebem `transferencia_id: null` explícito.)
 *
 * ⚠️ `orcamentos` (0037) e `metas` (0038) TAMBÉM têm `setor_id` — mas em
 * nenhuma das duas a coluna é gerada por gatilho: quem cria o orçamento ou a
 * meta escolhe o centro de custo diretamente, não há autor/gatilho para
 * herdar de quem. Por isso `NovoOrcamento`/`AtualizarOrcamento`
 * (`orcamento.ts`) e `NovaMeta`/`AtualizarMeta` (`meta.ts`) reintroduzem
 * `setor_id` por cima de `CriacaoEspaco`/`AtualizacaoEspaco` em vez de
 * herdar a omissão daqui — a mesma armadilha registrada no item 5 da onda
 * 4+5 para `transacoes.setor_id`. As outras três entidades por espaço
 * (`contas`, `categorias`, `aportes`) continuam sem esta coluna, então
 * listá-la aqui não as afeta (`Omit` de uma chave ausente é inofensivo).
 */
export type CamposGeradosEspaco =
  | 'id'
  | 'espaco_id'
  | 'criado_em'
  | 'atualizado_em'
  | 'criado_por'
  | 'setor_id'
  | 'transferencia_id';

/**
 * "Payload de criação" das seis entidades por espaço: tudo o que o banco NÃO
 * preenche, mais `espaco_id` opcional.
 *
 * Por que opcional e não obrigatório: o tipo descreve o que o PostgREST aceita,
 * e o banco aceita as duas formas na janela 0024→0025. Tornar obrigatório aqui
 * quebraria a compilação de qualquer chamador que ainda não conhece espaço
 * (inclusive os mocks das telas de preview) sem ganhar segurança nenhuma — a
 * garantia de que o espaço certo é enviado está no SERVICE, que recebe
 * `espacoId` por parâmetro e o injeta em todo insert.
 */
export type CriacaoEspaco<T extends RegistroEspaco> = Omit<T, CamposGeradosEspaco> & {
  espaco_id?: UUID;
};

/**
 * "Payload de atualização" das seis. `espaco_id` fica DE FORA: mover uma linha
 * de espaço não existe nesta fase — e a FK composta da 0016 (agora
 * `(espaco_id, conta_id) → contas(espaco_id, id)`) impediria mover uma linha
 * avulsa de qualquer jeito.
 */
export type AtualizacaoEspaco<T extends RegistroEspaco> = Partial<Omit<T, CamposGeradosEspaco>>;
