import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  apagarCliente,
  apagarDocumento,
  atualizarCliente,
  atualizarContato,
  criarCliente,
  criarContato,
  lerDocumento,
  listarClientes,
  listarContatos,
  salvarDocumento,
  type AlteracaoDeCliente,
  type Cliente,
  type ContatoDeCliente,
  type DocumentoDeCliente,
  type EntradaDeCliente,
} from '../services/clientes';
import { traduzirErroDeSuporte } from '../services/suporte';
import { avisarErroDe, avisarSucessoDe } from './avisosDeCrud';
import {
  apagarOportunidade,
  atualizarOportunidade,
  criarOportunidade,
  listarOportunidades,
  type AlteracaoDeOportunidade,
  type EntradaDeOportunidade,
  type Oportunidade,
} from '../services/oportunidades';
import { criarHooksCrud, exigirEspaco } from './crud';
import { avisar } from '../avisos';
import type { UUID } from '../../types';

/**
 * Clientes e oportunidades por espaco (fase 1 de Comercial, 03/09/2026).
 *
 * O `espacoId` entra na chave logo depois da base (`['clientes', espacoId]`)
 * pelo mesmo motivo das seis entidades re-chaveadas na 0024: espaco e trocavel
 * em tempo de execucao e, sem o id na chave, trocar de empresa serviria o cache
 * da anterior -- carteira de outra empresa na tela, sem nenhuma requisicao de
 * rede para denunciar.
 *
 * AS CHAVES FICAM AQUI, e nao em `lib/query-keys.ts`, de proposito: aquele
 * arquivo e a fabrica das SEIS entidades financeiras re-chaveadas pela 0024
 * (ver o docblock dele), e `CHAVE_SETORES`/`CHAVE_CARGOS` ja vivem fora dele.
 *
 * ── Por que `criarHooksCrud`, e nao o molde de `useProjetos` ────────────────
 * `criarHooksCrud` (`hooks/crud.ts:97-165`) da de graca o UPDATE OTIMISTA com
 * ROLLBACK que `useProjetos` nao tem: a linha aparece na hora, SOME se a policy
 * recusar, e o toast explica por que. E o comportamento certo justamente
 * porque a escrita e so do dono -- e um membro comum que tentasse escrever
 * veria a linha desaparecer com uma frase, em vez de nada acontecer.
 *
 * ── `montarOtimista` proprio, nao `baseOtimistaEspaco` ──────────────────────
 * O helper (`crud.ts:51-59`) preenche `criado_em` E `atualizado_em`, e NENHUMA
 * das duas tabelas tem `atualizado_em` (divida 84). Sao cinco linhas por
 * entidade. O `espaco_id` vai com o valor REAL, nunca placeholder -- `crud.ts:
 * 43-46` explica: a lista otimista fica cacheada sob uma chave que carrega o
 * espaco, e um valor falso faria a linha parecer de outro espaco.
 */

/** Base da chave dos clientes de um espaco. */
export const CHAVE_CLIENTES = ['clientes'] as const;

/** Base da chave da lista de ESCOLHA de clientes (view `clientes_para_escolha`). */
export const CHAVE_CLIENTES_PARA_ESCOLHA = [...CHAVE_CLIENTES, 'para-escolha'] as const;

/** Base da chave das oportunidades de um espaco. */
export const CHAVE_OPORTUNIDADES = ['oportunidades'] as const;

export function useClientes(espacoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_CLIENTES, espacoId],
    queryFn: () => listarClientes(espacoId as UUID),
    enabled: espacoId !== null,
    // Sem `retry: false`: enquanto a 0052 nao estiver em producao o PGRST205
    // sera reentado como qualquer erro e acabara em `isError`, que e onde o
    // painel mostra a mensagem honesta. Nao vale um caso especial aqui.
  });
}

export function useOportunidades(espacoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_OPORTUNIDADES, espacoId],
    queryFn: () => listarOportunidades(espacoId as UUID),
    enabled: espacoId !== null,
  });
}

/**
 * A fabrica roda a cada render -- barato, e e o preco de o espaco ser um valor
 * de runtime em vez de constante de modulo. Mesma forma de `useContas.ts:24-37`.
 */
function crudDeClientes(espacoId: string | null) {
  return criarHooksCrud<Cliente, EntradaDeCliente, AlteracaoDeCliente>(
    {
      baseKey: [...CHAVE_CLIENTES, espacoId],
      criar: (novo) => criarCliente(exigirEspaco(espacoId) as UUID, novo),
      atualizar: (id, alteracoes) => atualizarCliente(id as UUID, alteracoes),
      remover: (id) => apagarCliente(id as UUID),
      montarOtimista: (novo) => ({
        id: crypto.randomUUID() as UUID,
        espaco_id: (espacoId ?? '') as UUID,
        nome: novo.nome.trim(),
        email: novo.email ?? null,
        telefone: novo.telefone ?? null,
        observacoes: novo.observacoes ?? null,
        logradouro: novo.logradouro ?? null,
        numero: novo.numero ?? null,
        complemento: novo.complemento ?? null,
        bairro: novo.bairro ?? null,
        municipio: novo.municipio ?? null,
        uf: novo.uf ?? null,
        cep: novo.cep ?? null,
        // O cadastro definitivo (0055) nunca envia documento na criacao do
        // cliente -- ele mora em `cliente_documentos`, tabela irma, gravado
        // so por `salvarDocumento`. A linha otimista nasce sem documento.
        tem_documento: false,
        // A politica fiscal do tomador (0062) -- mesma forma dos demais
        // campos opcionais acima.
        municipio_ibge: novo.municipio_ibge ?? null,
        retencao_federal: novo.retencao_federal ?? null,
        iss_retido: novo.iss_retido ?? null,
        criado_em: new Date().toISOString(),
      }),
    },
    // Textos declarados UMA vez (spec Avisos §3.3). `erroDeSalvarInline`:
    // erro de criar/atualizar fica so no formulario do dialogo (spec §7.4);
    // erro de apagar continua toast (nao ha dialogo aberto para mostrar).
    {
      avisos: {
        criar: 'Cliente criado',
        atualizar: 'Cliente salvo',
        remover: 'Cliente apagado',
        erroDeSalvarInline: true,
      },
    },
  );
}

function crudDeOportunidades(espacoId: string | null) {
  return criarHooksCrud<Oportunidade, EntradaDeOportunidade, AlteracaoDeOportunidade>(
    {
      baseKey: [...CHAVE_OPORTUNIDADES, espacoId],
      criar: (novo) => criarOportunidade(exigirEspaco(espacoId) as UUID, novo),
      atualizar: (id, alteracoes) => atualizarOportunidade(id as UUID, alteracoes),
      remover: (id) => apagarOportunidade(id as UUID),
      montarOtimista: (novo) => ({
        id: crypto.randomUUID() as UUID,
        espaco_id: (espacoId ?? '') as UUID,
        cliente_id: novo.cliente_id,
        titulo: novo.titulo.trim(),
        estagio: novo.estagio ?? 'lead',
        valor_estimado: novo.valor_estimado ?? 0,
        data_prevista: novo.data_prevista ?? null,
        data_fechamento: novo.data_fechamento ?? null,
        responsavel_id: novo.responsavel_id ?? null,
        observacoes: novo.observacoes ?? null,
        motivo_perda: novo.motivo_perda ?? null,
        criado_em: new Date().toISOString(),
      }),
    },
    {
      avisos: {
        criar: 'Oportunidade criada',
        atualizar: 'Oportunidade salva',
        remover: 'Oportunidade apagada',
        // Mesmo motivo de `crudDeClientes`: erro de salvar fica inline no
        // dialogo (spec §7.4); apagar continua toast.
        erroDeSalvarInline: true,
      },
    },
  );
}

export function useCriarCliente(espacoId: UUID | null) {
  return crudDeClientes(espacoId).useCriar();
}

export function useAtualizarCliente(espacoId: UUID | null) {
  return crudDeClientes(espacoId).useAtualizar();
}

/**
 * Invalida SO a chave de clientes.
 *
 * ATENCAO: Correcao consciente a um ponto da exploracao (spec §7.3), e a diferenca e
 * o `restrict`: `useApagarCargo` invalida duas chaves porque `cargos` usa
 * `on delete set null` (0031:73-79) e apagar um cargo MUDA EM SILENCIO linhas
 * de `espaco_membros`. Aqui, com `on delete restrict`, um delete que SUCEDE ja
 * prova que nao havia oportunidade referenciando o cliente -- nao ha segunda
 * lista para atualizar. (Borda conhecida: um cache local defasado pode exibir
 * por instantes uma oportunidade de um cliente que o servidor ja nao ve como
 * referenciado; corrige-se sozinho na proxima invalidacao, e nao vale um
 * wrapper.)
 */
export function useApagarCliente(espacoId: UUID | null) {
  return crudDeClientes(espacoId).useRemover();
}

/** Base da chave do documento de UM cliente -- fora de `query-keys.ts`, mesmo motivo das demais desta fase. */
export const CHAVE_DOCUMENTO_CLIENTE = ['clientes', 'documento'] as const;

/**
 * `null` legitimo (sem documento OU RLS recortou -- este hook nao distingue,
 * mesma doutrina de `services/clientes.ts`). `enabled` so com `clienteId`.
 */
export function useDocumentoDoCliente(clienteId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_DOCUMENTO_CLIENTE, clienteId],
    queryFn: () => lerDocumento(clienteId as UUID),
    enabled: clienteId !== null,
  });
}

/**
 * SEM `onMutate`: a marca `tem_documento` e do banco (gatilho
 * `cliente_documento_marca`), e uma linha otimista aqui estaria adivinhando
 * um `22023`/`23505` que so o gatilho sabe recusar. Invalida o documento
 * DESTE cliente e a LISTA de clientes (a marca mudou).
 */
export function useSalvarDocumento(espacoId: UUID | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      clienteId,
      documento,
      tipo,
    }: {
      clienteId: UUID;
      documento: string;
      tipo: DocumentoDeCliente['tipo'];
    }) => salvarDocumento(clienteId, documento, tipo),
    onSuccess: (_dados, { clienteId }) => {
      queryClient.invalidateQueries({ queryKey: [...CHAVE_DOCUMENTO_CLIENTE, clienteId] });
      queryClient.invalidateQueries({ queryKey: [...CHAVE_CLIENTES, espacoId] });
      avisarSucessoDe({ atualizar: 'Documento salvo' }, 'atualizar');
    },
    onError: (erro) => avisarErroDe({ atualizar: 'Documento salvo' }, 'atualizar', erro),
  });
}

/** Mesmas duas invalidacoes de `useSalvarDocumento`, mesmo motivo. */
export function useApagarDocumento(espacoId: UUID | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (clienteId: UUID) => apagarDocumento(clienteId),
    onSuccess: (_dados, clienteId) => {
      queryClient.invalidateQueries({ queryKey: [...CHAVE_DOCUMENTO_CLIENTE, clienteId] });
      queryClient.invalidateQueries({ queryKey: [...CHAVE_CLIENTES, espacoId] });
      avisarSucessoDe({ remover: 'Documento removido' }, 'remover');
    },
    onError: (erro) => avisarErroDe({ remover: 'Documento removido' }, 'remover', erro),
  });
}

export function useCriarOportunidade(espacoId: UUID | null) {
  return crudDeOportunidades(espacoId).useCriar();
}

export function useAtualizarOportunidade(espacoId: UUID | null) {
  return crudDeOportunidades(espacoId).useAtualizar();
}

export function useApagarOportunidade(espacoId: UUID | null) {
  return crudDeOportunidades(espacoId).useRemover();
}

/**
 * Contatos do cliente (`8.1`, T7/T8, migration 0064). Chave PRÓPRIA
 * (`['clientes', 'contatos', clienteId]`), fora de `CHAVE_CLIENTES`: a tabela
 * é `cliente_contatos`, sem `criarHooksCrud` (não há `delete` -- inativar,
 * nunca apagar). SEM `onMutate`: `atualizarContato` pode ser filtrado pelo RLS
 * (zero linhas, `services/clientes.ts:264`) e uma linha otimista mentiria
 * sobre a alçada. O erro passa por `traduzirErroDeSuporte` -- os verbos que
 * regem `cliente_contatos` (`gerir_clientes`) são os mesmos citados pelas
 * mensagens de domínio desta fase.
 */
export function useContatosDoCliente(clienteId: UUID | null) {
  return useQuery({
    queryKey: ['clientes', 'contatos', clienteId],
    queryFn: () => listarContatos(clienteId as UUID),
    enabled: clienteId !== null,
  });
}

export function useCriarContato(espacoId: UUID | null, clienteId: UUID | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (e: Omit<ContatoDeCliente, 'id' | 'cliente_id' | 'ativo'>) =>
      criarContato(espacoId as UUID, clienteId as UUID, e),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['clientes', 'contatos', clienteId] });
      avisar.sucesso('Contato salvo');
    },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function useAtualizarContato(clienteId: UUID | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { id: UUID; alteracao: Partial<Omit<ContatoDeCliente, 'id' | 'cliente_id'>> }) =>
      atualizarContato(p.id, p.alteracao),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['clientes', 'contatos', clienteId] });
      avisar.sucesso('Contato atualizado');
    },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}
