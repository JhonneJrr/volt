import type { UUID } from './common';
import type { TipoConta } from './conta';
// `StatusContrato` vem de `lib/contratos.ts` pelo mesmo motivo de
// `types/database.ts:50`: o modulo nao importa nada e espelha o enum
// `status_contrato` do banco, valor a valor.
import type { StatusContrato } from '../lib/contratos';

/**
 * A conta como um SELETOR precisa dela, e nada mais (D6 da spec de 22/09).
 *
 * SEM saldo, sem limite, sem ciclo de cartao: quem lanca, fatura ou registra
 * pedido precisa APONTAR a conta, nao conhecer o caixa da empresa. As colunas
 * aqui sao exatamente as da view `public.contas_para_escolha` (0071 BLOCO C).
 *
 * `tipo` entra porque o seletor distingue banco de cartao; `arquivada` porque
 * conta arquivada nao deve ser oferecida.
 */
export interface ContaParaEscolha {
  id: UUID;
  espaco_id: UUID;
  nome: string;
  tipo: TipoConta;
  arquivada: boolean;
}

/**
 * O cliente como um SELETOR precisa dele.
 *
 * SEM o DOCUMENTO: o CPF/CNPJ nao mora em `clientes` -- ele vive na tabela
 * irma `cliente_documentos` (0055), lida so por escopo `tudo`, porque RLS e por
 * LINHA e nao por coluna. Acrescentar o numero aqui reabriria a divida 78.
 *
 * `tem_documento` E OUTRA COISA, e ela ENTRA: e a marca de COMPLETUDE, coluna
 * real de `public.clientes` (0055:738) mantida pelo gatilho
 * `trg_cliente_documento_marca` e nao escrivel pelo app. Medido em 22/09:
 * `FaturamentoPage.tsx:546` e `FichaDoContrato.tsx:197` a leem da carteira e a
 * passam a `QuadroDeTributos` como `clienteTemDocumento`, que e o que produz o
 * aviso "Cliente sem documento" (`QuadroDeTributos.tsx:305`). Sem ela na view, as
 * duas telas trocadas perderiam esse aviso em silencio.
 */
export interface ClienteParaEscolha {
  id: UUID;
  espaco_id: UUID;
  nome: string;
  tem_documento: boolean;
}

/**
 * O contrato como a LISTA DE PEDIDOS precisa dele (Task 11b, 23/09).
 *
 * POR QUE ELE EXISTE. Ate a 0071, a lista de pedidos trazia o contrato por
 * EMBED (`contrato:contratos(id, numero, status)`), e embed e leitura SEPARADA
 * sob a RLS de quem chama: com `contratos_select` atras de `ver_contratos`, o
 * vendedor (que tem `ver_vendas`) receberia lista vazia e a tela ofereceria
 * "Gerar contrato" num pedido que JA tem contrato. A RPC recusa a duplicata --
 * quem mentia era a tela.
 *
 * `pedido_id` E A CHAVE: e por ela que a lista resolve o contrato de cada linha.
 * Nula no contrato AVULSO (caminho B da 0057), que e estado legitimo.
 *
 * SEM `valor_periodo`, `titulo` nem `objeto`: a divida 157 -- o funcionario de
 * escopo `setor` que via todo contrato da empresa COM VALORES -- foi fechada
 * pela 0071 e nao reabre por uma lista de escolha.
 *
 * AS TRES ULTIMAS NASCERAM NA ONDA DE CONSERTO (24/09), e nenhuma e valor nem
 * texto de negocio -- as tres sao CHAVE. `DialogoAbrirChamado` lia a TABELA
 * `contratos` para achar o contrato em vigor do cliente: sem `ver_contratos` a
 * lista vinha vazia, o `<select>` so oferecia "Sem contrato (tempo e material)"
 * e a hora saia faturada por `valor_hora_avulsa` em vez de consumir o pacote --
 * dado errado, efeito em dinheiro, nenhum sinal na tela. `cliente_id` e o
 * filtro, `setor_id` e a fila que o chamado herda e `politica_sla_id` e de onde
 * saem os dois prazos.
 */
export interface ContratoParaEscolha {
  id: UUID;
  espaco_id: UUID;
  pedido_id: UUID | null;
  /** Nulo em rascunho -- carimbado na aprovacao (0057:110-116). */
  numero: number | null;
  status: StatusContrato;
  cliente_id: UUID;
  /** Nulo no contrato sem setor (0057:129). */
  setor_id: UUID | null;
  /** Nulo no contrato sem politica propria -- ai vale a padrao do espaco. */
  politica_sla_id: UUID | null;
}
