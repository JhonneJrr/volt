import type { ResumoDeBloco } from '../../../../components/ui/recolhivelEstado';
import { formatBRL } from '../../../../lib/format';

/**
 * As sete linhas de resumo dos blocos de Contas (spec 2026-09-21 §7 e §8).
 * Funções PURAS, sem React e sem `lib/hooks`: o resumo é a única regra nova com
 * aritmética, e por isso se prova em Node, sem browser.
 *
 * 🔴 A regra dura: o resumo sai dos MESMOS dados que o bloco já tem em mãos.
 * Nunca uma consulta nova, nunca uma soma nova sobre linhas cruas.
 *
 * A ordem das guardas é a mesma em TODAS:
 *   1. erro        → `{ estado: 'erro' }`        (o erro vence o carregando)
 *   2. carregando  → `{ estado: 'carregando' }`
 *   3. um valor que só existe DEPOIS da consulta ainda é `null`
 *                  → `{ estado: 'carregando' }`  (nunca vira zero)
 *   4. pronto      → `{ estado: 'pronto', texto }`
 * Enquanto a consulta corre, `efetivadoCent` vale 0 e `totalAPagar` vale null:
 * concatenar diria "R$ 0,00" para uma empresa com dinheiro em caixa, com o
 * bloco recolhido e a pessoa sem como conferir. O tipo é uma união exatamente
 * para que, em `carregando` e `erro`, NÃO exista campo `texto` para preencher.
 *
 * Vazio é um caso PRONTO — vazio é informação —, e nunca inventa cifra.
 *
 * 🔴 A quantidade de títulos sai de `faixa.quantidade`, apurada pelo BANCO em
 * `titulos_por_faixa`, e NUNCA de `titulosAPagar.data.length`: a view
 * `titulos_em_aberto` passa pelo PostgREST com `max_rows: 1000`, e
 * `.limit(N)` não vence o `db-max-rows` — o servidor aplica o menor dos dois.
 * Uma empresa com 1.200 títulos veria "1.000 títulos" no resumo, calada. É a
 * mesma armadilha do `data-faixa-parcial`.
 *
 * ⚠️ O cartão não leva dinheiro: `CartaoDeCredito` não tem total consolidado de
 * faturas, e somá-las no navegador seria a soma nova que o desenho proíbe (e
 * cairia no mesmo teto de 1.000 linhas). Um total real pede agregação no
 * banco — dívida 259.
 */

const SEPARADOR = ' · ';

/** O sinal de menos tipográfico, U+2212. Por código de caractere, e não literal: no
 *  fonte ele seria idêntico a um hífen. */
const MENOS = String.fromCharCode(0x2212);

/**
 * Dinheiro para uma frase corrida. O `formatBRL` traz espaço inseparável entre
 * "R$" e o número (bom: o valor não quebra ao meio) e hífen no negativo — e o
 * hífen ACEITA quebra de linha logo depois dele, deixando "-" numa linha e
 * "R$ 900,00" na outra em 360px. O sinal de menos tipográfico (U+2212) não.
 */
function reais(valor: number): string {
  return formatBRL(valor).replace('-', MENOS);
}

/** Inteiro com o separador de milhar do pt-BR: `12.000`, nunca `12000`. */
const INTEIRO = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

/** `1 conta` / `2 contas` / `12.000 títulos`. */
function contagem(n: number, singular: string, plural: string): string {
  return `${INTEIRO.format(n)} ${n === 1 ? singular : plural}`;
}

/** O teto de linhas que o PostgREST devolve por consulta (`max_rows`). É o
 *  mesmo número do aviso "parou no limite" que o extrato desenha aberto. */
const TETO_DE_LINHAS = 1000;

/**
 * `2026-09-15` → `15/09`, por fatiamento do TEXTO. Nunca `new Date(...)`:
 * `new Date('2026-09-15')` é meia-noite UTC e volta um dia em São Paulo.
 * Aceita também um timestamp ISO (só o prefixo `AAAA-MM-DD` conta); qualquer
 * outra forma volta como veio, em vez de virar uma data errada.
 */
function dataCurta(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}` : iso;
}

interface Sinalizadores {
  erro: boolean;
  carregando: boolean;
}

/** As guardas 1 e 2, iguais em todas. `null` quando a função pode seguir. */
function guardas({ erro, carregando }: Sinalizadores): ResumoDeBloco | null {
  if (erro) return { estado: 'erro' };
  if (carregando) return { estado: 'carregando' };
  return null;
}

function pronto(texto: string): ResumoDeBloco {
  return { estado: 'pronto', texto };
}

/** Bloco 1 — `Consolidado R$ X · a realizar R$ Y`, do que `PosicaoDeCaixa` já calcula e mostra. */
export function resumoDaPosicao(e: {
  erro: boolean;
  carregando: boolean;
  contas: number;
  efetivadoCent: number;
  aRealizarCent: number;
}): ResumoDeBloco {
  const g = guardas(e);
  if (g) return g;
  if (e.contas === 0) return pronto('nenhuma conta na apuração');
  return pronto(`Consolidado ${reais(e.efetivadoCent / 100)}${SEPARADOR}a realizar ${reais(e.aRealizarCent / 100)}`);
}

/** A MESMA frase do corpo aberto de `CadastroDeContas` para a lista vazia SEM
 *  erro real (`CadastroDeContas.tsx`) -- uma constante e não dois literais, para
 *  o resumo recolhido e o corpo aberto nunca divergirem em texto. */
export const TEXTO_CADASTRO_VAZIO = 'Não consegui carregar suas contas agora. Recarregue a página.';

/**
 * Bloco 2 — contagem, sem dinheiro: o saldo mora no bloco 1 (ruling R1 da fase Contas).
 *
 * 🔴 `vazio` é DISTINTO de `erro`. Lista vazia sem falha de rede é um estado
 * NEUTRO — mesma frase e mesmo tom do corpo aberto, resumo `pronto` (sem
 * `role="alert"`). Erro de rede de verdade continua pela guarda `erro`, que
 * `LinhaDeResumo` (`Recolhivel.tsx`) desenha com `role="alert"`. Antes desta
 * correção, `CadastroDeContas` mandava `erro: true` para os dois casos: o
 * resumo recolhido escalava a severidade além do que o corpo aberto comunicava
 * (achado de revisão).
 */
export function resumoDoCadastro(e: {
  erro: boolean;
  carregando: boolean;
  vazio: boolean;
  ativas: number;
  arquivadas: number;
}): ResumoDeBloco {
  const g = guardas(e);
  if (g) return g;
  if (e.vazio) return pronto(TEXTO_CADASTRO_VAZIO);
  return pronto(
    `${contagem(e.ativas, 'conta ativa', 'contas ativas')}${SEPARADOR}${contagem(e.arquivadas, 'arquivada', 'arquivadas')}`,
  );
}

/** Bloco 3 — contagem, sem total consolidado: ele não existe no banco (dívida 259). */
export function resumoDoCartao(e: {
  erro: boolean;
  carregando: boolean;
  cartoes: number;
  faturasEmAberto: number;
}): ResumoDeBloco {
  const g = guardas(e);
  if (g) return g;
  if (e.cartoes === 0) return pronto('nenhum cartão cadastrado');
  return pronto(
    `${contagem(e.cartoes, 'cartão', 'cartões')}${SEPARADOR}${INTEIRO.format(e.faturasEmAberto)} com fatura em aberto`,
  );
}

/**
 * Bloco 4 — `N títulos · a pagar R$ X · a receber R$ Y`. `quantidade` é a do
 * BANCO (soma de `faixa.quantidade`); um total `null` é "ainda não chegou",
 * nunca zero.
 *
 * 🔴 Conserto pós-revisão do achado 2: `erro`/`carregando` (guardas 1-2) seguem
 * a ABA ATIVA (`estadoDaAba`, em `TitulosPorFaixa.tsx`) — de propósito, para o
 * resumo não escalar a severidade quando só a faixa da aba INATIVA falha. Mas
 * cada TOTAL vem da RPC da faixa dele mesmo, ativa ou inativa: se só a
 * inativa falhar, ela resolve (sem aparecer em `erro`/`carregando`, que são da
 * outra aba) e o total fica `null` para sempre. O guard antigo tratava
 * `totalAPagar/totalAReceber === null` como "ainda carregando" sem olhar SE
 * a consulta daquele lado ainda está em voo — e prendia o resumo em
 * "apurando…" eternamente. `carregandoAPagar`/`carregandoAReceber` são o
 * MESMO sinal que `Totalizador` usa para decidir, por lado, entre "apurando…"
 * e "indisponível" (`TitulosPorFaixa.tsx`) — aqui a regra é a mesma, palavra
 * por palavra.
 *
 * Sem os dois totais, a CONTAGEM (soma das duas faixas, apurada pelo banco)
 * não existe: o resumo não a inventa, nem soma só o lado que chegou como se
 * fosse o todo — ela some do texto.
 */
export function resumoDosTitulos(e: {
  erro: boolean;
  carregando: boolean;
  quantidade: number | null;
  totalAPagar: number | null;
  /** A RPC de "a pagar" ainda não resolveu (sem erro) — `null` aqui pode virar número. */
  carregandoAPagar: boolean;
  totalAReceber: number | null;
  /** A mesma ideia, para "a receber". */
  carregandoAReceber: boolean;
}): ResumoDeBloco {
  const g = guardas(e);
  if (g) return g;
  //  Um total nulo cuja consulta AINDA está em voo mantém o resumo esperando
  //  — só isso continua sendo "apurando…". Um total nulo cuja consulta já
  //  resolveu (sem número) não tem mais nada para esperar.
  if ((e.totalAPagar === null && e.carregandoAPagar) || (e.totalAReceber === null && e.carregandoAReceber)) {
    return { estado: 'carregando' };
  }
  const aPagar = e.totalAPagar !== null ? reais(e.totalAPagar) : 'indisponível';
  const aReceber = e.totalAReceber !== null ? reais(e.totalAReceber) : 'indisponível';
  if (e.quantidade !== null) {
    if (e.quantidade === 0) return pronto('nenhum título em aberto');
    return pronto(`${contagem(e.quantidade, 'título', 'títulos')}${SEPARADOR}a pagar ${aPagar}${SEPARADOR}a receber ${aReceber}`);
  }
  return pronto(`a pagar ${aPagar}${SEPARADOR}a receber ${aReceber}`);
}

/**
 * Bloco 5 — a conta e a data da conciliação aberta.
 * `nomeDaConta === null` com a consulta já resolvida quer dizer que NÃO HÁ conta
 * para conciliar (o bloco mostra a frase dele); quem ainda está resolvendo as
 * contas passa `carregando: true`.
 */
export function resumoDaConciliacao(e: {
  erro: boolean;
  carregando: boolean;
  nomeDaConta: string | null;
  abertaEm: string | null;
}): ResumoDeBloco {
  const g = guardas(e);
  if (g) return g;
  if (e.nomeDaConta === null) return pronto('nenhuma conta ativa para conciliar');
  if (e.abertaEm === null) return pronto(`${e.nomeDaConta}${SEPARADOR}nenhuma conciliação aberta`);
  return pronto(`${e.nomeDaConta}${SEPARADOR}conciliação aberta em ${dataCurta(e.abertaEm)}`);
}

/**
 * Bloco 6 — `Conta X · N movimentos · saldo final R$ Y`. Saldo final `null` é
 * "ainda não chegou" — nunca vira zero. Mesma leitura de `nomeDaConta === null`
 * que a conciliação.
 *
 * 🔴 `parouNoLimite`: alguma das duas fontes do extrato (as baixas e os
 * lançamentos diretos) devolveu o teto de 1.000 linhas do PostgREST. Aí
 * `movimentos` é uma AMOSTRA, e o resumo NÃO afirma número nenhum: o corpo
 * aberto avisa "parou no limite" pela mesma condição, e o resumo diz a mesma
 * coisa em vez de "1000 movimentos" calado. O saldo final segue sendo o do
 * banco, que não depende do teto.
 */
export function resumoDoExtrato(e: {
  erro: boolean;
  carregando: boolean;
  nomeDaConta: string | null;
  movimentos: number;
  saldoFinal: number | null;
  parouNoLimite: boolean;
}): ResumoDeBloco {
  const g = guardas(e);
  if (g) return g;
  if (e.nomeDaConta === null) return pronto('nenhuma conta ativa para mostrar o extrato');
  if (e.saldoFinal === null) return { estado: 'carregando' };
  if (e.parouNoLimite) {
    return pronto(
      `${e.nomeDaConta}${SEPARADOR}movimentos incompletos (parou no limite de ${INTEIRO.format(TETO_DE_LINHAS)} linhas)${SEPARADOR}saldo final ${reais(e.saldoFinal)}`,
    );
  }
  if (e.movimentos === 0) return pronto(`${e.nomeDaConta}${SEPARADOR}nenhum movimento no período`);
  return pronto(
    `${e.nomeDaConta}${SEPARADOR}${contagem(e.movimentos, 'movimento', 'movimentos')}${SEPARADOR}saldo final ${reais(e.saldoFinal)}`,
  );
}

/**
 * Bloco 7 — a semana da virada, ou que não há virada. Zero semanas é o estado
 * VAZIO do bloco, cuja frase diz que isso NÃO é "caixa zerado": o resumo não
 * inventa cifra nem sugere que o caixa está bem.
 *
 * 🔴 Achado 3 (revisão externa): `primeiraNegativa === null` NÃO é o mesmo que
 * "positivo" — uma semana pode ter `saldoAcumulado === 0`, que não é negativa
 * mas também não é positiva. Dizer "positivo nas 13 semanas" ali seria mentira
 * de domínio (zero não sobra dinheiro nenhum). `primeiraZerada` distingue esse
 * terceiro caso; `FluxoDeCaixa.tsx` (`ler()`) só a apura quando NÃO há semana
 * negativa (a negativa já conta a história sozinha).
 */
export function resumoDoFluxo(e: {
  erro: boolean;
  carregando: boolean;
  semanas: number;
  primeiraNegativa: string | null;
  primeiraZerada: string | null;
}): ResumoDeBloco {
  const g = guardas(e);
  if (g) return g;
  if (e.semanas === 0) return pronto('projeção sem nenhuma semana');
  const semanas = contagem(e.semanas, 'semana', 'semanas');
  if (e.primeiraNegativa !== null) return pronto(`${semanas}${SEPARADOR}negativo a partir de ${dataCurta(e.primeiraNegativa)}`);
  //  Nenhuma semana negativa, mas uma exatamente zerada: nem "positivo", nem
  //  "negativo" -- diz o que aconteceu, sem inventar sobra.
  if (e.primeiraZerada !== null) return pronto(`${semanas}${SEPARADOR}zerado em ${dataCurta(e.primeiraZerada)}, sem semana negativa`);
  //  "positivo em 1 semana" / "positivo nas 13 semanas".
  return pronto(e.semanas === 1 ? `positivo em ${semanas}` : `positivo nas ${semanas}`);
}
