/**
 * Helpers de formatação — moeda BRL e datas pt-BR.
 *
 * Fonte única de verdade para exibir números/datas na UI. Gráficos, KPIs e
 * listas devem consumir estas funções para manter consistência (R$ 1.842,30,
 * "10 de jul.", percentuais, etc.).
 */

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const brlNoCentsFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const brlCompactFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  notation: 'compact',
  maximumFractionDigits: 1,
});

/**
 * Formata um valor numérico como moeda brasileira: `formatBRL(1842.3)` →
 * "R$ 1.842,30". Aceita `null`/`undefined` retornando "R$ 0,00".
 */
export function formatBRL(valor: number | null | undefined): string {
  return brlFormatter.format(Number.isFinite(valor) ? (valor as number) : 0);
}

/** Como {@link formatBRL}, mas sem centavos: `formatBRLSemCentavos(1842)` → "R$ 1.842". */
export function formatBRLSemCentavos(valor: number | null | undefined): string {
  return brlNoCentsFormatter.format(Number.isFinite(valor) ? (valor as number) : 0);
}

/**
 * Versão compacta para eixos e valores grandes: `formatBRLCompacto(1842300)` →
 * "R$ 1,8 mi". Útil em ticks de gráfico onde espaço é escasso.
 */
export function formatBRLCompacto(valor: number | null | undefined): string {
  return brlCompactFormatter.format(Number.isFinite(valor) ? (valor as number) : 0);
}

/**
 * Formata uma fração (0–1) ou um percentual já em base 100 como texto pt-BR.
 * `formatPercent(0.1234)` → "12,3%". Passe `{ base100: true }` quando o valor
 * já estiver na escala 0–100.
 */
export function formatPercent(
  valor: number,
  options: { casas?: number; base100?: boolean; sinal?: boolean } = {},
): string {
  const { casas = 1, base100 = false, sinal = false } = options;
  const fracao = base100 ? valor / 100 : valor;
  const texto = new Intl.NumberFormat('pt-BR', {
    style: 'percent',
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
    signDisplay: sinal ? 'exceptZero' : 'auto',
  }).format(Number.isFinite(fracao) ? fracao : 0);
  return texto;
}

/**
 * Converte um valor digitado em pt-BR para número, tratando milhar/decimal de
 * forma robusta e arredondando a 2 casas (centavos). Fonte única — antes cada
 * modal tinha sua cópia frágil que quebrava com ponto de milhar.
 *
 * Regras:
 * - Remove "R$" e espaços.
 * - Com vírgula: a vírgula é o decimal; os pontos são milhar. "1.234,56" → 1234.56
 * - Sem vírgula e com vários pontos: todos são milhar. "1.234.567" → 1234567
 * - Sem vírgula e um único ponto: é milhar SÓ se separar exatamente 3 dígitos no
 *   fim ("1.500" → 1500, "12.000" → 12000); senão é decimal ("1.5" → 1.5, "15.90" → 15.9).
 * Retorna `NaN` para entrada inválida/vazia.
 */
export function parseValorBRL(texto: string): number {
  const t = texto.replace(/r\$|\s/gi, '').trim();
  if (!t) return Number.NaN;

  let normalizado: string;
  if (t.includes(',')) {
    normalizado = t.replace(/\./g, '').replace(',', '.');
  } else if ((t.match(/\./g) ?? []).length > 1) {
    normalizado = t.replace(/\./g, '');
  } else {
    normalizado = /^-?\d+\.\d{3}$/.test(t) ? t.replace('.', '') : t;
  }

  const n = Number(normalizado);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : Number.NaN;
}

/**
 * Converte QUANTIDADE de ativo digitada em pt-BR para número — **sem
 * arredondar**. Existe separada de {@link parseValorBRL} porque aquela fecha em
 * centavos (`Math.round(n * 100) / 100`), o que transformaria 0,00123456 BTC em
 * 0 em silêncio. Só DINHEIRO é inteiro em centavos; quantidade é fracionária
 * (numeric(18,8) na tabela `ativos`).
 *
 * Separador decimal: a vírgula (pt-BR) **ou** um ponto único ("0.5" é meio
 * bitcoin, não cinco décimos de milhar). Vários pontos são sempre milhar
 * ("1.234.567" → 1234567). Retorna `NaN` para entrada inválida/vazia.
 */
export function parseQuantidade(texto: string): number {
  const t = texto.replace(/\s/g, '').trim();
  if (!t) return Number.NaN;

  let normalizado: string;
  if (t.includes(',')) normalizado = t.replace(/\./g, '').replace(',', '.');
  else if ((t.match(/\./g) ?? []).length > 1) normalizado = t.replace(/\./g, '');
  else normalizado = t;

  const n = Number(normalizado);
  return Number.isFinite(n) ? n : Number.NaN;
}

/**
 * Quantidade de ativo para exibição: até 8 casas decimais, sem zeros à direita
 * ("10", "0,00123456"). Nunca arredonda para inteiro — ver {@link parseQuantidade}.
 */
export function formatQuantidade(valor: number): string {
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 8 }).format(
    Number.isFinite(valor) ? valor : 0,
  );
}

/** Número → string editável em pt-BR: `valorParaInput(1234.5)` → "1234,5". */
export function valorParaInput(valor: number): string {
  return String(valor).replace('.', ',');
}

/**
 * Máscara de centavos: recebe qualquer texto digitado, considera SÓ os dígitos
 * como centavos inteiros e devolve a string formatada em pt-BR — a vírgula e os
 * pontos de milhar crescem da direita conforme se digita, como nos apps de banco.
 * `mascaraCentavos("1050")` → "10,50"; `mascaraCentavos("123456")` → "1.234,56".
 * Sem dígito → "" (o placeholder "0,00" assume). O resultado é sempre parseável
 * de volta por `parseValorBRL` (vírgula decimal + ponto de milhar).
 */
export function mascaraCentavos(texto: string): string {
  // O sinal sobrevive à máscara: `contas.saldo_inicial` é numeric SEM restrição
  // de sinal (cartão/cheque especial nascem negativos). Descartar o "-" faria a
  // edição de uma conta negativa salvar zero em silêncio.
  const negativo = texto.trimStart().startsWith('-');
  const digitos = texto.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  if (!digitos) return negativo ? '-' : '';
  const centavos = digitos.padStart(3, '0');
  const reais = centavos.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negativo ? '-' : ''}${reais},${centavos.slice(-2)}`;
}

/** Número → máscara de centavos, para semear edição/pré-preenchimento. */
export function numeroParaMascara(valor: number): string {
  if (!Number.isFinite(valor) || valor === 0) return '';
  const sinal = valor < 0 ? '-' : '';
  return `${sinal}${mascaraCentavos(String(Math.round(Math.abs(valor) * 100)))}`;
}

/**
 * Data de HOJE em `YYYY-MM-DD` no fuso LOCAL. Use no lugar de
 * `new Date().toISOString().slice(0,10)`, que devolve UTC e, à noite no Brasil,
 * "adianta" a data para amanhã.
 */
export function hojeLocalISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Data de HOJE em `YYYY-MM-DD` no fuso do BRASIL (America/Sao_Paulo),
 * independentemente do fuso do dispositivo. Use quando o "dia" precisa casar com
 * um valor calculado no servidor em horário de Brasília (ex.: cadência do insight
 * proativo, cujo default de coluna é `America/Sao_Paulo`). `en-CA` formata AAAA-MM-DD.
 */
export function hojeBrasilISO(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

/** O formato que `periodoDoMes`/`periodoDoMesCorrente` devolvem -- nomeado (Task 10, fase Hierarquia) para os blocos do Painel que o recebem como prop (`components/painel/`). */
export type PeriodoDoMes = { dataInicio: string; dataFim: string; rotulo: string };

/**
 * Primeiro e último dia de UM mês (`mes` 1-12), em `YYYY-MM-DD` local (nunca
 * UTC — a mesma armadilha que `hojeLocalISO`, acima, existe para evitar),
 * mais o rótulo pt-BR do mês ("Agosto de 2026"). Extraído de `periodoDoMesCorrente`
 * na Task 2 (`MesAtivoEmpresa.tsx` precisa navegar para meses que não são
 * "hoje" — anterior/próximo).
 */
export function periodoDoMes(ano: number, mes: number): PeriodoDoMes {
  const pad = (n: number) => String(n).padStart(2, '0');
  const ultimoDia = new Date(ano, mes, 0).getDate();
  const nomeMes = new Date(ano, mes - 1, 1).toLocaleDateString('pt-BR', { month: 'long' });
  return {
    dataInicio: `${ano}-${pad(mes)}-01`,
    dataFim: `${ano}-${pad(mes)}-${pad(ultimoDia)}`,
    rotulo: `${nomeMes.charAt(0).toUpperCase()}${nomeMes.slice(1)} de ${ano}`,
  };
}

/**
 * O mês anterior a `ano`/`mes` (1-12), virando o ano corretamente em janeiro.
 * A DRE usa para montar a segunda consulta, a do período de comparação.
 * Conta em meses absolutos pelo mesmo motivo de `derivarValorMesAtivo`: evita
 * todo o acidente de borda de uma subtração ingênua de ano.
 */
export function periodoAnterior(ano: number, mes: number): { ano: number; mes: number } {
  const absoluto = ano * 12 + (mes - 1) - 1;
  return { ano: Math.floor(absoluto / 12), mes: (absoluto % 12) + 1 };
}

/**
 * Primeiro dia do mês que ABRE uma janela de `meses` terminando em
 * `ano`/`mes` (inclusive). `inicioDaJanela(2026, 8, 6)` é `'2026-03-01'` —
 * março a agosto são seis meses.
 *
 * Existe para casar a CONSULTA com a AGREGAÇÃO: `serieMensal(itens, {ano,
 * mes}, meses)` monta exatamente as mesmas chaves, então quem busca por este
 * `dataInicio` traz nem uma linha a mais nem uma a menos do que o gráfico usa.
 *
 * ⚠️ Anda mês a mês por `periodoAnterior`, NUNCA `mes - (meses - 1)`:
 * subtrair direto devolve mês 0, −1, −2… e `periodoDoMes` produz uma data
 * inválida sem reclamar.
 */
export function inicioDaJanela(ano: number, mes: number, meses: number): string {
  let cursor = { ano, mes };
  for (let i = 0; i < meses - 1; i += 1) cursor = periodoAnterior(cursor.ano, cursor.mes);
  return periodoDoMes(cursor.ano, cursor.mes).dataInicio;
}

/**
 * Primeiro e último dia do mês corrente, mais o rótulo pt-BR do mês
 * ("Agosto de 2026"). Extraído de `DrePage.tsx` e `PainelPage.tsx` (Volt
 * Empresa): as duas telas calculavam o mesmo período ("o mês que a empresa
 * está vendo") com o corpo idêntico — duplicação que a revisão da Task 6
 * apontou como risco real: um conserto futuro de borda de data (fuso, virada
 * de mês) teria de ser aplicado nos dois lugares, com risco de divergir em
 * silêncio. Delega para `periodoDoMes` desde a Task 2 (Onda A), que também
 * serve `MesAtivoEmpresa.tsx` para navegar entre meses.
 */
export function periodoDoMesCorrente(): { dataInicio: string; dataFim: string; rotulo: string } {
  const hoje = new Date();
  return periodoDoMes(hoje.getFullYear(), hoje.getMonth() + 1);
}

/** Aceita `Date`, timestamp (número) ou string ISO e devolve um `Date` válido.
 *
 * Strings só-data (`YYYY-MM-DD` das transações ou `YYYY-MM` dos rótulos de mês)
 * são interpretadas no fuso LOCAL, não em UTC. Sem isto, `new Date("2026-07-10")`
 * vira meia-noite UTC e, no fuso do Brasil (UTC-3), a exibição "volta" um dia
 * (mostra 09/07); `new Date("2026-07")` volta para o mês anterior ("jun.").
 *
 * EXPORTADA (I6 da revisão final do branch, Fase Empresa 5): até então só
 * este arquivo a via -- `lib/aging.ts`, `lib/analisesEmpresa.ts` e
 * `AgendaVencimentos.tsx` mantinham cada um a PRÓPRIA cópia (`dataLocal`,
 * corpo idêntico: `iso.split('-').map(Number)` + `new Date(ano, mes-1,
 * dia)`), todas se referindo a esta função no comentário sem importar dela.
 * Comportamento IDÊNTICO para os dois formatos que os três chamadores usam
 * (`YYYY-MM-DD` e `YYYY-MM`) -- verificado antes de unificar: `paraData`
 * também aceita `Date`/timestamp, que nenhum dos três precisava, mas isso não
 * muda o resultado para quem só passa string de data. */
export function paraData(valor: Date | string | number): Date {
  if (typeof valor === 'string') {
    const soData = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(valor);
    if (soData) {
      return new Date(
        Number(soData[1]),
        Number(soData[2]) - 1,
        soData[3] ? Number(soData[3]) : 1,
      );
    }
  }
  return valor instanceof Date ? valor : new Date(valor);
}

/** Data curta pt-BR: `formatData("2026-07-10")` → "10/07/2026". */
export function formatData(valor: Date | string | number): string {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' }).format(paraData(valor));
}

/** Dia + mês abreviado: `formatDiaMes("2026-07-10")` → "10 de jul.". */
export function formatDiaMes(valor: Date | string | number): string {
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' }).format(
    paraData(valor),
  );
}

/** Mês + ano: `formatMesAno("2026-07-10")` → "jul. de 2026". */
export function formatMesAno(valor: Date | string | number): string {
  return new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric' }).format(
    paraData(valor),
  );
}

/** Mês abreviado, ideal para eixos: `formatMesCurto("2026-07-10")` → "jul.". */
export function formatMesCurto(valor: Date | string | number): string {
  return new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(paraData(valor));
}
