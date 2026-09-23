import type { UUID } from './common';
import type { TipoConta } from './conta';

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
