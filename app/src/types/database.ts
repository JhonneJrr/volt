import type { AtualizarAporte, Aporte, NovoAporte } from './aporte';
import type { AtualizarAtivo, Ativo, NovoAtivo } from './ativo';
import type { AtualizarCategoria, Categoria, NovaCategoria } from './categoria';
import type { AtualizarConta, Conta, NovaConta } from './conta';
import type { AtualizarConversa, Conversa, NovaConversa } from './conversa';
import type {
  AtualizarEspaco,
  Espaco,
  EspacoMembro,
  MembroDoEspaco,
  PapelEspaco,
} from './espaco';
import type { AtualizarFato, Fato, NovoFato } from './fato';
import type {
  AtualizarInsightProativo,
  InsightProativoRow,
  NovoInsightProativo,
} from './insightProativo';
import type { AtualizarMensagem, Mensagem, NovaMensagem } from './mensagem';
import type { AtualizarMeta, Meta, NovaMeta } from './meta';
import type { AtualizarOrcamento, NovoOrcamento, Orcamento } from './orcamento';
import type { AtualizarPerfil, Perfil } from './perfil';
import type { AtualizarTransacao, NovaTransacao, Transacao } from './transacao';

/**
 * Descrição do schema `public` do Supabase, escrita à mão como fundação para
 * `createClient<Database>(...)`.
 *
 * Este arquivo é a fonte da verdade do lado do app; o agent `backend` deve manter
 * as tabelas/colunas do Postgres alinhadas com estes nomes e tipos. Assim que o schema
 * estiver criado no Supabase, o ideal é substituir este arquivo pela versão gerada via
 * `supabase gen types typescript --project-id <id> > src/types/database.ts` — a forma
 * das entidades em `types/*.ts` deve permanecer compatível.
 */
export interface Database {
  public: {
    Tables: {
      perfis: {
        Row: Perfil;
        Insert: Partial<Perfil> & Pick<Perfil, 'id'>;
        Update: AtualizarPerfil;
        Relationships: [];
      };
      // ── As SEIS re-chaveadas pela migration 0024 ──────────────────────────
      // `Row` tem `espaco_id` (não mais `usuario_id`) e o `Insert` aceita
      // `espaco_id` OPCIONAL: entre a 0024 e a 0025 a coluna ainda tem
      // `default auth.uid()`, e é isso que mantém o bundle antigo funcionando
      // durante o deploy. Quem envia o espaço são os services de `lib/`.
      contas: {
        Row: Conta;
        Insert: NovaConta;
        Update: AtualizarConta;
        Relationships: [];
      };
      categorias: {
        Row: Categoria;
        Insert: NovaCategoria;
        Update: AtualizarCategoria;
        Relationships: [];
      };
      transacoes: {
        Row: Transacao;
        Insert: NovaTransacao;
        Update: AtualizarTransacao;
        Relationships: [];
      };
      orcamentos: {
        Row: Orcamento;
        Insert: NovoOrcamento;
        Update: AtualizarOrcamento;
        Relationships: [];
      };
      metas: {
        Row: Meta;
        Insert: NovaMeta;
        Update: AtualizarMeta;
        Relationships: [];
      };
      aportes: {
        Row: Aporte;
        Insert: NovoAporte;
        Update: AtualizarAporte;
        Relationships: [];
      };
      // ── Tenancy (0022) ────────────────────────────────────────────────────
      // Sem INSERT nem DELETE por desenho: espaço nasce pela RPC
      // `criar_espaco_empresa` e não se apaga nesta fase (grants da 0022).
      espacos: {
        Row: Espaco;
        Insert: never;
        Update: AtualizarEspaco;
        Relationships: [];
      };
      // A ÚNICA escrita que o app faz aqui é DELETE (o dono removendo alguém) —
      // e mesmo ela passa pela policy `espaco_membros_delete`, que recusa o
      // dono. INSERT é privilégio de `aceitar_convite`; UPDATE (trocar o papel
      // de alguém) não existe nesta fase, porque papel ainda não muda
      // comportamento. Por isso os dois são `never`: escrever daqui não
      // compila.
      espaco_membros: {
        Row: EspacoMembro;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      conversas: {
        Row: Conversa;
        // Inserção usa só defaults do banco (id/usuario_id/flags) — tudo opcional.
        Insert: Partial<NovaConversa>;
        Update: AtualizarConversa;
        Relationships: [];
      };
      mensagens: {
        Row: Mensagem;
        Insert: NovaMensagem;
        Update: AtualizarMensagem;
        Relationships: [];
      };
      fatos_usuario: {
        Row: Fato;
        Insert: NovoFato;
        Update: AtualizarFato;
        Relationships: [];
      };
      consultor_insights: {
        Row: InsightProativoRow;
        Insert: NovoInsightProativo;
        Update: AtualizarInsightProativo;
        Relationships: [];
      };
      ativos: {
        Row: Ativo;
        Insert: NovoAtivo;
        Update: AtualizarAtivo;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    // As RPCs `security definer` que a UI chama. Só entram aqui as que o
    // cliente EXECUTA — as funções de policy (`espacos_meus()` etc.) não têm
    // grant para `authenticated` chamar por PostgREST e não pertencem a esta
    // lista. Datas viajam como string ISO (`YYYY-MM-DD`), uuid como string.
    Functions: {
      /** 0021 — único caminho de escrita de `perfis.cpf`. Devolve o CPF normalizado. */
      definir_cpf: {
        Args: { p_cpf: string; p_data_nascimento?: string | null };
        Returns: string;
      };
      /** 0022 + v2 na 0024 (com seed de categorias PJ). Devolve o id do espaço criado. */
      criar_espaco_empresa: {
        Args: { p_nome: string; p_cnpj?: string | null };
        Returns: string;
      };
      /** 0022 — consome o convite de uso único. Devolve o id do espaço. */
      aceitar_convite: {
        Args: { p_token: string };
        Returns: string;
      };
      /**
       * 0022 — gera o convite de uso único (32 hex, 7 dias). Só o dono chama;
       * `p_papel = 'dono'` é recusado pelo banco e o espaço PESSOAL nunca
       * aceita convite. Devolve o token.
       */
      criar_convite: {
        Args: { p_espaco: string; p_papel?: PapelEspaco };
        Returns: string;
      };
      /**
       * 0022 — lista de membros com EXATAMENTE quatro colunas. É a razão de
       * não existir policy de leitura cruzada em `perfis`; ver `MembroDoEspaco`.
       */
      membros_do_espaco: {
        Args: { p_espaco: string };
        Returns: MembroDoEspaco[];
      };
    };
    Enums: {
      tipo_conta: Conta['tipo'];
      tipo_categoria: Categoria['tipo'];
      tipo_transacao: Transacao['tipo'];
      origem_transacao: Transacao['origem'];
      status_meta: Meta['status'];
      papel_mensagem: Mensagem['papel'];
      classe_ativo: Ativo['classe'];
      papel_espaco: PapelEspaco;
    };
    CompositeTypes: Record<string, never>;
  };
}
