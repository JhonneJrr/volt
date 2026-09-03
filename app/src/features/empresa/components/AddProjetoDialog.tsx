import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import { Button, Input, InputMoeda } from '../../../components/ui';
import { Dialog } from '../../gastos/components/Dialog';
import { BotaoDestrutivo } from '../../gastos/components/ConfirmDialog';
import { formatBRL, formatPercent, numeroParaMascara, parseValorBRL } from '../../../lib/format';
import { resultadoDoProjeto } from '../../../lib/projetos';
import type { EntradaDeProjeto, Projeto } from '../../../lib/services/projetos';

/**
 * Cadastro e edicao de um projeto (fase 1 de Projetos, `1.6` / `7.7`).
 *
 * ARQUIVO NOVO, e nao reuso de `AddOrcamentoDialog` (spec §5.3): aquele e
 * COMPARTILHADO com o app pessoal e tem a forma "categoria + mes + um valor".
 * Projeto nao tem nenhum dos tres e tem duas datas. As PECAS sao reusadas; o
 * molde inteiro, nao.
 *
 * A LINHA VIVA (`data-testid="projeto-linha-viva"`) e o elemento memoravel
 * desta fase: ela recalcula saldo e margem a cada tecla, porque
 * `resultadoDoProjeto` e pura e sincrona. E literalmente o pedido do cliente
 * ("queria colocar o valor investido e ver quanto da pra lucrar") acontecendo
 * enquanto ele digita. Sem receita prevista ela diz "sem receita prevista --
 * margem indefinida", nunca "0%": margem zero e margem indefinida sao fatos
 * diferentes.
 *
 * A validacao de "fim >= inicio" acontece AQUI, antes da rede. O banco tambem
 * barra (`projetos_periodo_coerente`, 0051), mas erro de formulario nao deve
 * chegar ao usuario como um 23514.
 */

type Erros = { nome?: string; investido?: string; previsto?: string; periodo?: string };

export function AddProjetoDialog({
  open,
  onClose,
  onSalvar,
  onExcluir,
  registroEmEdicao = null,
  erro = null,
}: {
  open: boolean;
  onClose: () => void;
  onSalvar: (entrada: EntradaDeProjeto) => void;
  onExcluir?: () => void;
  registroEmEdicao?: Projeto | null;
  erro?: string | null;
}) {
  const formId = useId();
  const editando = registroEmEdicao !== null;

  const [nome, setNome] = useState('');
  const [investido, setInvestido] = useState('');
  const [previsto, setPrevisto] = useState('');
  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');
  const [erros, setErros] = useState<Erros>({});

  // Sincroniza os campos ao abrir: pre-preenche em edicao, limpa em criacao.
  // Mesma forma de `AddOrcamentoDialog.tsx:106-119`.
  useEffect(() => {
    if (!open) return;
    if (registroEmEdicao) {
      setNome(registroEmEdicao.nome);
      setInvestido(numeroParaMascara(registroEmEdicao.valor_investido));
      setPrevisto(numeroParaMascara(registroEmEdicao.receita_prevista));
      setInicio(registroEmEdicao.data_inicio ?? '');
      setFim(registroEmEdicao.data_fim ?? '');
    } else {
      setNome('');
      setInvestido('');
      setPrevisto('');
      setInicio('');
      setFim('');
    }
    setErros({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, registroEmEdicao?.id]);

  // Campo vazio conta como 0 -- a ficha mostra "R$ 0,00" honestamente, e o
  // `default 0` da 0051 existe justamente para isso.
  const investidoNum = investido.trim() === '' ? 0 : parseValorBRL(investido);
  const previstoNum = previsto.trim() === '' ? 0 : parseValorBRL(previsto);
  const previa = resultadoDoProjeto(
    Number.isFinite(investidoNum) ? investidoNum : 0,
    Number.isFinite(previstoNum) ? previstoNum : 0,
  );

  function handleSubmit(evento: FormEvent) {
    evento.preventDefault();
    const novos: Erros = {};
    if (nome.trim() === '') novos.nome = 'Dê um nome ao projeto.';
    if (!Number.isFinite(investidoNum) || investidoNum < 0)
      novos.investido = 'Valor inválido — use um número maior ou igual a zero.';
    if (!Number.isFinite(previstoNum) || previstoNum < 0)
      novos.previsto = 'Valor inválido — use um número maior ou igual a zero.';
    if (inicio !== '' && fim !== '' && fim < inicio)
      novos.periodo = 'A data de fim não pode ser antes do início.';

    if (Object.keys(novos).length > 0) {
      setErros(novos);
      return;
    }

    onSalvar({
      nome: nome.trim(),
      valor_investido: investidoNum,
      receita_prevista: previstoNum,
      data_inicio: inicio === '' ? null : inicio,
      data_fim: fim === '' ? null : fim,
    });
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo={editando ? 'Editar projeto' : 'Novo projeto'}
      descricao={
        editando
          ? 'Ajuste os números da simulação deste projeto.'
          : 'Quanto você investiu e quanto espera receber. A ficha calcula o resto.'
      }
      footer={
        <div className="flex flex-col gap-3">
          <div className="flex gap-3">
            <Button variant="secondary" fullWidth onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" form={formId} fullWidth>
              {editando ? 'Salvar alterações' : 'Salvar projeto'}
            </Button>
          </div>
          {editando && onExcluir ? (
            <BotaoDestrutivo onClick={onExcluir}>Excluir projeto</BotaoDestrutivo>
          ) : null}
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <Input
          label="Nome"
          value={nome}
          autoComplete="off"
          placeholder="Obra Cliente X"
          onChange={(e) => {
            setNome(e.target.value);
            if (erros.nome) setErros((p) => ({ ...p, nome: undefined }));
          }}
          error={erros.nome}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <InputMoeda
            label="Valor investido"
            value={investido}
            onChange={setInvestido}
            error={erros.investido}
          />
          <InputMoeda
            label="Receita prevista"
            value={previsto}
            onChange={setPrevisto}
            error={erros.previsto}
          />
        </div>

        {/* A LINHA VIVA -- o elemento memoravel da fase. `aria-live="polite"`
            para que quem usa leitor de tela receba o resultado sem precisar
            sair do campo; `role` nenhum, porque nao e alerta nem status de
            processo -- e o proprio conteudo mudando. */}
        <p
          data-testid="projeto-linha-viva"
          aria-live="polite"
          className="num font-dado rounded-control border border-border-glass bg-surface px-3 py-2.5 text-sm text-text-secondary"
        >
          {previa.margem === null ? (
            'sem receita prevista — margem indefinida'
          ) : (
            <>
              saldo previsto{' '}
              <strong className={previa.saldoCent >= 0 ? 'text-positive' : 'text-negative'}>
                {formatBRL(previa.saldoCent / 100)}
              </strong>{' '}
              · margem{' '}
              <strong className={previa.margem >= 0 ? 'text-positive' : 'text-negative'}>
                {formatPercent(previa.margem)}
              </strong>
            </>
          )}
        </p>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Início"
            type="date"
            value={inicio}
            onChange={(e) => {
              setInicio(e.target.value);
              if (erros.periodo) setErros((p) => ({ ...p, periodo: undefined }));
            }}
          />
          <Input
            label="Fim"
            type="date"
            value={fim}
            onChange={(e) => {
              setFim(e.target.value);
              if (erros.periodo) setErros((p) => ({ ...p, periodo: undefined }));
            }}
            error={erros.periodo}
          />
        </div>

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
