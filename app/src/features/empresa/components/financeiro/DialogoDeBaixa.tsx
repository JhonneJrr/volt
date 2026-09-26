import { useId, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Button, CLASSE_SELECT_VIDRO, Input, InputMoeda } from '../../../../components/ui';
import { Dialog } from '../../../gastos/components/Dialog';
import { formatBRL, numeroParaMascara, parseValorBRL } from '../../../../lib/format';
import { motivoDeTituloDeCartao } from '../../../../lib/regrasDeTitulo';
import { useContasParaEscolha, useHojeDoEspaco } from '../../../../lib/hooks';
import { useEspacoAtivo } from '../../../../lib/espacoAtivoContexto';
import type { BaixaInput, TituloEmAberto } from '../../../../types';

/**
 * O diálogo COMPLETO de baixa (`12.1`/`12.3`, spec §6.3): quem quer juros,
 * multa, desconto, outra conta ou outra data sai do "Conferir" de um clique e
 * vem para cá. Estado na URL (`?baixa=<id>`), montado pela `ContasPage`.
 *
 * 🔴 RECEBE `TituloEmAberto` (ruling R2), a linha da VIEW, que traz `saldo` e
 * `conta_id` prontos do banco. O valor sugerido é o SALDO — nunca o face:
 * num título com baixa parcial, o face estoura a perna 4 do gatilho da 0067
 * (`22023`) e, pior, sugere pagar de novo o que já foi pago.
 *
 * 🔴 COMPRA DE CARTÃO NÃO ABRE AQUI (C2 da revisão final): ela não se paga
 * sozinha, se paga pela FATURA. O diálogo mostra a frase de domínio e o botão
 * fica desabilitado — antes ele oferecia escolher o Banco como destino, e o
 * dinheiro saía duas vezes (aqui e no pagamento da fatura, que transfere o
 * total dela).
 *
 * O MODELO (`saldo_do_titulo`, 0067): principal e DESCONTO abatem o saldo;
 * JUROS e MULTA não — são receita/despesa acessória e só mudam o que anda na
 * conta. A tela diz isso numa linha e mostra o saldo que sobra.
 *
 * 🔴 DATA DE NEGÓCIO (ruling R3): o padrão é o HOJE DO ESPAÇO
 * (`useHojeDoEspaco`), e o TETO também — baixa é dinheiro que JÁ andou. O
 * banco ainda não recusa data futura (decisão pendente do dono), então a tela
 * protege: `max` no campo E a checagem no envio (o `max` sozinho não segura
 * quem digita). Nunca `new Date()`.
 *
 * Foco preso, Esc e `aria-modal` são do `Dialog` do app.
 */

const CLASSE_ROTULO = 'font-dado text-[10px] font-medium tracking-[0.16em] text-text-secondary uppercase';

function diaMes(iso: string): string {
  const [, mes, dia] = iso.split('-');
  return `${dia}/${mes}`;
}

/** Campo de dinheiro vazio vale zero; texto inválido vale `NaN` (e o envio recusa). */
function centavosDe(mascara: string): number {
  if (mascara.trim() === '') return 0;
  const n = parseValorBRL(mascara);
  return Number.isFinite(n) ? Math.round(n * 100) : Number.NaN;
}

export function DialogoDeBaixa({
  aberto,
  titulo,
  enviando = false,
  onFechar,
  onConfirmar,
}: {
  aberto: boolean;
  titulo: TituloEmAberto | null;
  enviando?: boolean;
  onFechar: () => void;
  /** Devolve o motivo em texto de domínio quando a guarda recusa; `null` quando não há o que mostrar. */
  onConfirmar: (input: BaixaInput) => Promise<string | null>;
}) {
  const formId = useId();
  const idValor = useId();
  const idData = useId();
  const idConta = useId();
  const idJuros = useId();
  const idMulta = useId();
  const idDesconto = useId();

  //  Fase Hierarquia (22/09): a lista de escolha vem da VIEW
  //  `contas_para_escolha`, nao da tabela. Este dialogo so APONTA a conta --
  //  quem tem `baixar_titulo` e nao tem `ver_contas` precisa dele funcionando.
  const { espacoId } = useEspacoAtivo();
  const contas = useContasParaEscolha(espacoId);
  const { hoje, isError: hojeFalhou } = useHojeDoEspaco();
  //  I3 (rodada 1): CARTÃO NÃO É DESTINO de baixa. Cartão é passivo: o
  //  dinheiro que paga ou recebe um título anda numa conta de caixa. A fatura
  //  do cartão se paga pelo bloco 6.
  const contasAtivas = useMemo(
    () => (contas.data ?? []).filter((c) => !c.arquivada && c.tipo !== 'cartao'),
    [contas.data],
  );
  //  🔴 C2 da revisão final: e CARTÃO TAMBÉM NÃO É ORIGEM. Compra no cartão não
  //  se paga sozinha — ela entra na fatura, e a fatura soma as compras do ciclo.
  //  Baixar a compra contra o Banco (o caminho que este diálogo oferecia)
  //  tirava o dinheiro DUAS vezes: aqui e no pagamento da fatura. O diálogo
  //  recusa o título inteiro, não só o destino.
  const contaDoTitulo = (contas.data ?? []).find((c) => c.id === titulo?.conta_id);
  const ehCompraDeCartao = titulo !== null && contaDoTitulo?.tipo === 'cartao';

  //  O pai monta este componente com `key` = id do título: o estado nasce do
  //  título certo, sem efeito de sincronização.
  const [valor, setValor] = useState(() => (titulo ? numeroParaMascara(titulo.saldo) : ''));
  const [dataDigitada, setDataDigitada] = useState<string | null>(null);
  const [contaEscolhida, setContaId] = useState<string | null>(null);
  //  A conta do título é o padrão SÓ quando ela é destino válido (não cartão);
  //  título de cartão começa com o destino vazio, e a pessoa escolhe.
  const contaDoTituloServe = titulo !== null && contasAtivas.some((c) => c.id === titulo.conta_id);
  const contaId = contaEscolhida ?? (contaDoTituloServe && titulo ? titulo.conta_id : '');
  const [juros, setJuros] = useState('');
  const [multa, setMulta] = useState('');
  const [desconto, setDesconto] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  const data = dataDigitada ?? hoje ?? '';
  const saldoCent = titulo ? Math.round(titulo.saldo * 100) : 0;
  const valorCent = centavosDe(valor);
  const jurosCent = centavosDe(juros);
  const multaCent = centavosDe(multa);
  const descontoCent = centavosDe(desconto);
  const numerosValidos = [valorCent, jurosCent, multaCent, descontoCent].every(Number.isFinite);
  const sobraCent = saldoCent - valorCent - descontoCent;
  const andaCent = valorCent + jurosCent + multaCent;
  const entrada = titulo?.tipo === 'entrada';

  //  Rodada 3: a checagem de período conciliado mora num ponto só — a porta
  //  de escrita (`useEscritaGuardada`, chamada por quem abriu o diálogo). O
  //  `onConfirmar` devolve o MOTIVO quando a guarda recusa, e o diálogo o
  //  mostra aqui. O botão fica desabilitado do PRIMEIRO clique até a resposta.
  const [emEnvio, setEmEnvio] = useState(false);
  async function confirmar(dados: Parameters<typeof onConfirmar>[0]) {
    setErro(null);
    setEmEnvio(true);
    try {
      const motivo = await onConfirmar(dados);
      if (motivo) setErro(motivo);
    } finally {
      setEmEnvio(false);
    }
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!titulo) return;
    if (hoje === null) {
      setErro('Não consegui saber o dia de hoje desta empresa. Recarregue a página antes de registrar a baixa.');
      return;
    }
    if (!numerosValidos) {
      setErro('Algum valor não é um número. Confira os campos em reais.');
      return;
    }
    if (valorCent <= 0) {
      setErro('Informe quanto foi pago: o valor da baixa precisa ser maior que zero.');
      return;
    }
    if (valorCent + descontoCent > saldoCent) {
      setErro(`A baixa mais o desconto passa do saldo do título (${formatBRL(saldoCent / 100)}).`);
      return;
    }
    if (data === '') {
      setErro('Informe a data em que o dinheiro andou.');
      return;
    }
    if (data > hoje) {
      setErro(`Baixa é dinheiro que já andou: a data não pode ser depois de hoje (${diaMes(hoje)}).`);
      return;
    }
    if (contaId === '') {
      setErro('Escolha a conta onde o dinheiro andou.');
      return;
    }
    await confirmar({
      transacaoId: titulo.id,
      valor: valorCent / 100,
      data,
      contaId,
      juros: jurosCent / 100,
      multa: multaCent / 100,
      desconto: descontoCent / 100,
      origem: 'manual',
      fitid: null,
    });
  }

  return (
    <Dialog
      open={aberto}
      onClose={onFechar}
      titulo="Dar baixa"
      descricao={titulo ? `${titulo.descricao || 'Título sem descrição'} · vence ${diaMes(titulo.data)}` : undefined}
      footer={
        <div className="flex gap-3">
          <Button variant="secondary" fullWidth onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            type="submit"
            form={formId}
            fullWidth
            disabled={enviando || emEnvio || !titulo || ehCompraDeCartao || hoje === null}
          >
            Registrar baixa
          </Button>
        </div>
      }
    >
      {ehCompraDeCartao ? (
        <p role="alert" data-baixa-de-cartao className="text-sm text-text-secondary">
          {motivoDeTituloDeCartao(contaDoTitulo?.nome ?? '')}
        </p>
      ) : titulo ? (
        <form id={formId} onSubmit={(e) => void enviar(e)} noValidate className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 rounded-glass-sm bg-surface-sunken p-3">
            <div>
              <p className={CLASSE_ROTULO}>Saldo do título</p>
              <p data-saldo-do-titulo className="num font-dado text-lg font-bold text-text-primary">
                {formatBRL(titulo.saldo)}
              </p>
            </div>
            <div aria-live="polite">
              <p className={CLASSE_ROTULO}>Depois desta baixa</p>
              <p data-saldo-depois className="num font-dado text-lg font-bold text-text-primary">
                {numerosValidos ? formatBRL(sobraCent / 100) : '—'}
              </p>
            </div>
          </div>
          <p className="text-xs text-text-secondary">
            Juros e multa não abatem o saldo, só mudam o que anda na conta; o desconto abate.
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Campo id={idValor} rotulo="Valor (R$)">
              <InputMoeda id={idValor} value={valor} onChange={setValor} data-foco-inicial />
            </Campo>
            <Campo id={idData} rotulo="Data da baixa">
              <Input
                id={idData}
                type="date"
                value={data}
                max={hoje ?? undefined}
                onChange={(e) => setDataDigitada(e.target.value)}
              />
            </Campo>
            <Campo id={idConta} rotulo="Conta">
              <select
                id={idConta}
                value={contaId}
                onChange={(e) => setContaId(e.target.value)}
                className={CLASSE_SELECT_VIDRO}
              >
                <option value="">Escolha a conta</option>
                {contasAtivas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo id={idDesconto} rotulo="Desconto (R$)">
              <InputMoeda id={idDesconto} value={desconto} onChange={setDesconto} />
            </Campo>
            <Campo id={idJuros} rotulo="Juros (R$)">
              <InputMoeda id={idJuros} value={juros} onChange={setJuros} />
            </Campo>
            <Campo id={idMulta} rotulo="Multa (R$)">
              <InputMoeda id={idMulta} value={multa} onChange={setMulta} />
            </Campo>
          </div>

          <p aria-live="polite" data-anda-na-conta className="text-sm text-text-secondary">
            {numerosValidos
              ? `${entrada ? 'Entra na' : 'Sai da'} conta: ${formatBRL(andaCent / 100)} (valor + juros + multa).`
              : 'Confira os valores em reais.'}
          </p>

          {hojeFalhou ? (
            <p role="alert" className="text-sm text-negative">
              Não consegui saber o dia de hoje desta empresa. Recarregue a página antes de registrar a baixa.
            </p>
          ) : null}
          {erro ? (
            <p role="alert" className="text-sm text-negative">
              {erro}
            </p>
          ) : null}
        </form>
      ) : (
        <p role="alert" className="text-sm text-text-secondary">
          Este título não está em aberto: ou já foi liquidado, ou foi apagado, ou o endereço aponta para um título
          que não existe. Feche e confira a lista de títulos.
        </p>
      )}
    </Dialog>
  );
}

function Campo({ id, rotulo, children }: { id: string; rotulo: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={CLASSE_ROTULO}>
        {rotulo}
      </label>
      {children}
    </div>
  );
}
