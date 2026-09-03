import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import { Button, Input } from '../../../components/ui';
import { Dialog } from '../../gastos/components/Dialog';
import { BotaoDestrutivo } from '../../gastos/components/ConfirmDialog';
import type { Cliente, EntradaDeCliente } from '../../../lib/services/clientes';

/**
 * Cadastro e edicao de um cliente (fase 1 de Comercial, `4.1`).
 *
 * ── O AVISO DE COLISAO, que e o elemento memoravel desta fase ───────────────
 * Nome de cliente NAO e unico (decisao do conselho, 03/09): duas "Padaria
 * Central" reais coexistem, e um `unique` transformaria um fato do mundo em
 * erro sem conserto pelo produto. Entao, ao digitar um nome que ja existe, o
 * formulario mostra um AVISO abaixo do campo -- em tom de aviso, nunca de erro
 * -- e O BOTAO DE SALVAR CONTINUA HABILITADO. E a diferenca entre um sistema
 * que ajuda e um que manda: quem sabe qual e qual e quem esta digitando.
 *
 * A comparacao e LOCAL, sobre a lista ja carregada -- nenhuma consulta nova,
 * nenhuma corrida com o servidor. Ela ignora caixa e espacos nas pontas, que e
 * exatamente o que o indice `idx_clientes_nome_por_espaco` (sobre
 * `lower(nome)`) serve do lado do banco.
 *
 * Em EDICAO, o proprio registro nao conta como colisao (senao todo salvar
 * viria com o aviso ligado).
 *
 * SEM campo de documento (CPF/CNPJ) de proposito -- ver o cabecalho da 0052.
 */

type Erros = { nome?: string };

/** Normaliza como o indice do banco compara: sem caixa, sem espacos nas pontas. */
function chaveDeNome(nome: string): string {
  return nome.trim().toLocaleLowerCase('pt-BR');
}

export function AddClienteDialog({
  open,
  onClose,
  onSalvar,
  onExcluir,
  registroEmEdicao = null,
  clientes,
  erro = null,
}: {
  open: boolean;
  onClose: () => void;
  onSalvar: (entrada: EntradaDeCliente) => void;
  onExcluir?: () => void;
  registroEmEdicao?: Cliente | null;
  clientes: readonly Cliente[];
  erro?: string | null;
}) {
  const formId = useId();
  const editando = registroEmEdicao !== null;

  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [telefone, setTelefone] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [erros, setErros] = useState<Erros>({});

  // Sincroniza os campos ao abrir: pre-preenche em edicao, limpa em criacao.
  // Mesma forma de `AddProjetoDialog.tsx:60-77`.
  useEffect(() => {
    if (!open) return;
    if (registroEmEdicao) {
      setNome(registroEmEdicao.nome);
      setEmail(registroEmEdicao.email ?? '');
      setTelefone(registroEmEdicao.telefone ?? '');
      setObservacoes(registroEmEdicao.observacoes ?? '');
    } else {
      setNome('');
      setEmail('');
      setTelefone('');
      setObservacoes('');
    }
    setErros({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, registroEmEdicao?.id]);

  const chave = chaveDeNome(nome);
  const colisao =
    chave === ''
      ? null
      : (clientes.find((c) => c.id !== registroEmEdicao?.id && chaveDeNome(c.nome) === chave) ?? null);

  function handleSubmit(evento: FormEvent) {
    evento.preventDefault();
    if (nome.trim() === '') {
      setErros({ nome: 'Dê um nome ao cliente.' });
      return;
    }
    // A colisao NAO barra o envio -- de proposito. Ver o docblock.
    onSalvar({
      nome: nome.trim(),
      email: email.trim() === '' ? null : email.trim(),
      telefone: telefone.trim() === '' ? null : telefone.trim(),
      observacoes: observacoes.trim() === '' ? null : observacoes.trim(),
    });
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo={editando ? 'Editar cliente' : 'Novo cliente'}
      descricao={
        editando
          ? 'Ajuste os dados de contato deste cliente.'
          : 'Quem a empresa atende. É o cliente que amarra as oportunidades do funil.'
      }
      footer={
        <div className="flex flex-col gap-3">
          <div className="flex gap-3">
            <Button variant="secondary" fullWidth onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" form={formId} fullWidth>
              {editando ? 'Salvar alterações' : 'Salvar cliente'}
            </Button>
          </div>
          {editando && onExcluir ? (
            <BotaoDestrutivo onClick={onExcluir}>Excluir cliente</BotaoDestrutivo>
          ) : null}
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <div className="flex flex-col gap-1.5">
          <Input
            label="Nome"
            value={nome}
            autoComplete="off"
            placeholder="Padaria Central"
            onChange={(e) => {
              setNome(e.target.value);
              if (erros.nome) setErros({});
            }}
            error={erros.nome}
          />
          {/* O AVISO -- abaixo do campo, em tom de aviso, e o salvar segue
              habilitado. `aria-live="polite"` porque ele aparece enquanto a
              pessoa digita; `role="status"`, NUNCA `role="alert"`: isto nao e
              erro, e informacao. */}
          {colisao ? (
            <p
              data-testid="cliente-colisao"
              role="status"
              aria-live="polite"
              className="rounded-control border border-border-glass bg-surface px-3 py-2 text-sm text-text-secondary"
            >
              já existe um cliente com esse nome — confira se não é o mesmo{' '}
              <strong className="text-text-primary">({colisao.nome})</strong>
            </p>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="E-mail"
            type="email"
            value={email}
            autoComplete="off"
            placeholder="contato@empresa.com.br"
            onChange={(e) => setEmail(e.target.value)}
          />
          <Input
            label="Telefone"
            value={telefone}
            autoComplete="off"
            placeholder="(11) 90000-0000"
            onChange={(e) => setTelefone(e.target.value)}
          />
        </div>

        <Input
          label="Observações"
          value={observacoes}
          autoComplete="off"
          placeholder="O que ficou combinado, o que o cliente precisa"
          onChange={(e) => setObservacoes(e.target.value)}
        />

        {erro ? (
          <p
            role="alert"
            className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative"
          >
            {erro}
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}
