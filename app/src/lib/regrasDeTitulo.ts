import { formatBRL } from './format';

/**
 * AS REGRAS DE DOMÍNIO DO TÍTULO que a revisão final do branch cobrou (C1 e C2)
 * e a irmã do TIPO (A3, revisão externa) — **puras**, num lugar só, para a tela
 * e a porta de escrita dizerem a MESMA frase.
 *
 * ── C1: o VALOR DE FACE de título com baixa não se corrige ──────────────────
 * 🔴 Não há rede no banco: os gatilhos da 0067 moram em `titulo_baixas`, não
 * em `transacoes`. Um UPDATE em `transacoes.valor` passa direto, e o saldo
 * (`valor − baixas`) vira o que sobrar — inclusive NEGATIVO. Um título de
 * 1.000 com baixa de 300 cujo face virasse 200 some das faixas (a RPC filtra
 * `saldo > 0`) e entra na projeção por −100.
 *
 * Por isso a regra tem DOIS degraus, e os dois moram aqui:
 * - `faceEhEditavel` — a tela só oferece a célula enquanto o título NÃO tem
 *   baixa (`saldo === valor`); com baixa ela é texto, com o motivo ao lado;
 * - `avaliarCorrecaoDeFace` — a PORTA (`useEscritaGuardada.corrigirFace`)
 *   recusa de novo, e recusa primeiro o que é invariante de dinheiro: face
 *   abaixo do que já foi baixado. Se o primeiro degrau regredir, o segundo
 *   ainda segura o saldo negativo.
 *
 * ── C2: compra de cartão não se paga sozinha ────────────────────────────────
 * 🔴 Modelo de mercado: a compra no cartão se paga PELA FATURA. A fatura
 * (`0068`, bloco do cartão) soma as compras do ciclo; se a compra também for
 * baixada contra o Banco, o dinheiro sai DUAS vezes — uma na baixa, outra no
 * pagamento da fatura, que transfere o total dela. O "Conferir" e o
 * `DialogoDeBaixa` recusam título cuja conta seja cartão, com esta frase.
 *
 * Centavos inteiros em toda conta (a regra do projeto): float diverge do
 * `numeric` exato do Postgres.
 */

export type VereditoDeDominio = { permitido: true } | { permitido: false; motivo: string };

/**
 * Quanto do título JÁ foi baixado, em centavos inteiros: `face − saldo`.
 *
 * ⚠️ `NaN` entra, `NaN` sai (medido: `Math.max(0, NaN)` é `NaN`). E `NaN` não é
 * maior, menor nem igual a nada — qualquer `if` que compare o resultado cai no
 * ramo "liberado". Por isso quem DECIDE uma escrita a partir desta conta
 * pergunta `saldoEhConhecido` ANTES (A4 da revisão externa).
 */
export function jaBaixadoDoTitulo(valorDeFace: number, saldo: number): number {
  return Math.max(0, Math.round(valorDeFace * 100) - Math.round(saldo * 100));
}

/**
 * 🔴 A4 — "não sei o saldo" é um estado, e a regra tem de tratá-lo como tal.
 * `Number.NaN` é a sentinela que a tela passa quando a view não devolveu a
 * linha; `undefined`/`Infinity` são o mesmo "não sei" por outro caminho. Sem um
 * número finito nos dois lados não existe "quanto já foi baixado", e a regra
 * FECHA — nunca abre por acidente de comparação.
 */
export function saldoEhConhecido(valorDeFace: number, saldo: number | undefined): saldo is number {
  return saldo !== undefined && Number.isFinite(valorDeFace) && Number.isFinite(saldo);
}

/** O face é editável enquanto o título não tiver baixa nenhuma (e o saldo for conhecido). */
export function faceEhEditavel(valorDeFace: number, saldo: number): boolean {
  return saldoEhConhecido(valorDeFace, saldo) && jaBaixadoDoTitulo(valorDeFace, saldo) === 0;
}

/** O motivo curto, em texto de domínio, que a linha mostra no lugar da célula. */
export const MOTIVO_FACE_COM_BAIXA = 'já tem baixa; estorne antes de corrigir o valor';

/**
 * FAIL-CLOSED (rodada 2): a tela não sabe o saldo desta linha — a view
 * `titulos_em_aberto` não devolveu a linha (parou no teto do PostgREST, a RLS
 * recortou, a consulta falhou). Sem saber quanto já foi baixado, corrigir o
 * face é apostar; a célula fica fechada e a linha diz por quê.
 */
export const MOTIVO_SEM_SALDO = 'ainda não sei quanto já foi baixado; recarregue a página';
/** O mesmo "não sei" do face, com o nome que a lista e os testes já usam. */
export const MOTIVO_FACE_SEM_SALDO = MOTIVO_SEM_SALDO;

/**
 * 🔴 A REGRA É DO DOMÍNIO, NÃO DA TELA (C da rodada 2). Devolve `null` quando a
 * célula do face pode ser editada, ou o motivo curto quando não pode — e é ela
 * que as DUAS listas do produto consultam: o bloco 2 de Contas (`modoTitulo`) e
 * Lançamentos. A rodada 1 fechou só a primeira, e o mesmo furo continuou aberto
 * na segunda: um título COM baixa aparece em Lançamentos (é `transacoes` com
 * `efetivada = false`) e o face dele se corrigia sem regra nenhuma.
 *
 * `saldo` `undefined` = não sei (fail-closed, ver `MOTIVO_FACE_SEM_SALDO`).
 */
export function motivoDoFaceTravado(valorDeFace: number, saldo: number | undefined): string | null {
  if (!saldoEhConhecido(valorDeFace, saldo)) return MOTIVO_SEM_SALDO;
  return faceEhEditavel(valorDeFace, saldo) ? null : MOTIVO_FACE_COM_BAIXA;
}

/**
 * A porta: pode gravar `transacoes.valor = novoValor` neste título?
 *
 * A ordem das recusas é deliberada — a invariante de DINHEIRO (nunca abaixo do
 * já baixado, que é o que produziria saldo negativo) responde antes da regra de
 * fluxo (título com baixa não se corrige), para que a frase diga o que de fato
 * está errado.
 */
export function avaliarCorrecaoDeFace(p: {
  valorAtual: number;
  saldoAtual: number;
  novoValor: number;
}): VereditoDeDominio {
  if (!Number.isFinite(p.novoValor)) {
    return { permitido: false, motivo: 'O valor de face não é um número. Confira o que foi digitado.' };
  }
  const novo = Math.round(p.novoValor * 100);
  if (novo <= 0) {
    return { permitido: false, motivo: 'O valor de face precisa ser maior que zero.' };
  }
  //  🔴 A4: sem valor e saldo FINITOS não há "já baixado" para comparar — e
  //  `novo < NaN` e `NaN > 0` são falsos os dois, o que devolvia `permitido`.
  //  A tela usa `NaN` de propósito como "não sei o saldo": aqui ele FECHA.
  if (!saldoEhConhecido(p.valorAtual, p.saldoAtual)) {
    return { permitido: false, motivo: `Não posso corrigir o valor de face: ${MOTIVO_SEM_SALDO}.` };
  }
  const jaBaixado = jaBaixadoDoTitulo(p.valorAtual, p.saldoAtual);
  if (novo < jaBaixado) {
    return {
      permitido: false,
      motivo: `Este título já teve ${formatBRL(jaBaixado / 100)} baixados: o valor de face não pode ficar abaixo disso, senão o saldo fica negativo. Estorne a baixa antes de corrigir o valor.`,
    };
  }
  if (jaBaixado > 0) {
    return { permitido: false, motivo: `Este título ${MOTIVO_FACE_COM_BAIXA}.` };
  }
  return { permitido: true };
}

/**
 * ── A3 (revisão externa): o TIPO de título com baixa não se troca ───────────
 * 🔴 O banco deriva o SINAL de todas as baixas do `tipo` ATUAL do título
 * (`0068`, `saldo_efetivado_da_conta`: `case when t.tipo = 'entrada'`). Trocar
 * entrada por saída num título com baixa de R$ 300 vira +300 em −300
 * RETROATIVAMENTE, inclusive em período conciliado fechado — uma variação de
 * R$ 600 que não passou por porta de dinheiro nenhuma. Mesma ruling do face:
 * com baixa, estorna-se antes.
 *
 * Aqui a regra é MAIS estrita que a do face: qualquer diferença entre face e
 * saldo (em centavos) trava, e não só "saldo abaixo do face" — para o sinal
 * das baixas, dado incoerente também não é hora de trocar o tipo.
 */
export const MOTIVO_TIPO_COM_BAIXA = 'já tem baixa; estorne antes de trocar entrada e saída';

/** O tipo é trocável enquanto o título não tiver baixa nenhuma (e o saldo for conhecido). */
export function tipoEhTrocavel(valorDeFace: number, saldo: number | undefined): boolean {
  return saldoEhConhecido(valorDeFace, saldo) && Math.round(valorDeFace * 100) === Math.round(saldo * 100);
}

/**
 * O veredito que as DUAS listas consultam para desenhar o botão de tipo:
 * `null` = pode trocar; senão o motivo curto. `saldo` `undefined` = não sei
 * (fail-closed, `MOTIVO_SEM_SALDO`).
 */
export function motivoDoTipoTravado(valorDeFace: number, saldo: number | undefined): string | null {
  if (!saldoEhConhecido(valorDeFace, saldo)) return MOTIVO_SEM_SALDO;
  return tipoEhTrocavel(valorDeFace, saldo) ? null : MOTIVO_TIPO_COM_BAIXA;
}

/**
 * A porta: pode gravar `transacoes.tipo` neste título? `saldoAtual` é o que a
 * porta RELEU do banco na hora de gravar, nunca o do desenho da tela.
 */
export function avaliarCorrecaoDeTipo(p: { valorAtual: number; saldoAtual: number }): VereditoDeDominio {
  const motivo = motivoDoTipoTravado(p.valorAtual, p.saldoAtual);
  if (motivo === null) return { permitido: true };
  return {
    permitido: false,
    motivo:
      motivo === MOTIVO_SEM_SALDO
        ? `Não posso trocar entrada e saída: ${MOTIVO_SEM_SALDO}.`
        : `Este título ${MOTIVO_TIPO_COM_BAIXA}.`,
  };
}

/** A recusa de baixar título de cartão, com o nome do cartão quando se sabe. */
export function motivoDeTituloDeCartao(nomeDoCartao: string): string {
  const cartao = nomeDoCartao.trim() === '' ? 'de crédito' : nomeDoCartao.trim();
  return `Compra no cartão ${cartao} não se paga sozinha: ela entra na fatura do cartão. Pague pela fatura, no bloco “Contas e cartão”.`;
}
