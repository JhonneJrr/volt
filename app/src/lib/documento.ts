/**
 * Validação e formatação de documentos brasileiros — CPF e CNPJ.
 *
 * Módulo PURO: sem import de rede/Supabase. CNPJ segue a IN RFB 2.229/2024
 * (alfanumérico, vigente desde 31/07/2026), retrocompatível com o CNPJ
 * numérico legado — o mesmo cálculo valida os dois formatos.
 */

const PESOS_CPF_DV1 = [10, 9, 8, 7, 6, 5, 4, 3, 2];
const PESOS_CPF_DV2 = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2];
const PESOS_CNPJ_DV1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const PESOS_CNPJ_DV2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

/**
 * Remove tudo que não for `[0-9A-Za-z]` e maiuscula o resultado. Aceita
 * entrada colada com máscara, pontos, traços, barras ou espaços.
 */
export function normalizarDocumento(entrada: string): string {
  return entrada.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
}

/** Calcula um dígito verificador pela soma ponderada módulo 11 (regra comum a CPF e CNPJ). */
function digitoVerificador(valores: number[], pesos: number[]): number {
  const soma = valores.reduce((acc, valor, i) => acc + valor * pesos[i], 0);
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

/**
 * Valida um CPF (normaliza a entrada internamente). Rejeita tamanho errado,
 * caracteres não numéricos, os 10 repetidos (`00000000000`…`99999999999`) e
 * dígitos verificadores que não conferem.
 */
export function validarCPF(cpf: string): boolean {
  const doc = normalizarDocumento(cpf);
  if (doc.length !== 11 || !/^[0-9]{11}$/.test(doc)) return false;
  if (/^(\d)\1{10}$/.test(doc)) return false;

  const digitos = doc.split('').map(Number);
  const dv1 = digitoVerificador(digitos.slice(0, 9), PESOS_CPF_DV1);
  if (dv1 !== digitos[9]) return false;
  const dv2 = digitoVerificador(digitos.slice(0, 10), PESOS_CPF_DV2);
  return dv2 === digitos[10];
}

/**
 * Valida um CNPJ (normaliza a entrada internamente). Aceita tanto o formato
 * numérico legado quanto o alfanumérico (posições 1–12 podem ser letras; os
 * dois dígitos verificadores são sempre numéricos).
 */
export function validarCNPJ(cnpj: string): boolean {
  const doc = normalizarDocumento(cnpj);
  if (doc.length !== 14) return false;
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(doc)) return false;
  if (/^(.)\1{13}$/.test(doc)) return false;

  // Valor de cada caractere = charCodeAt - 48: '0'..'9' → 0..9, 'A'..'Z' → 17..42.
  // Para dígitos puros o resultado é o próprio dígito, então o mesmo cálculo
  // valida CNPJ numérico legado e alfanumérico sem precisar de branch.
  const valores = doc.split('').map((c) => c.charCodeAt(0) - 48);

  const dv1 = digitoVerificador(valores.slice(0, 12), PESOS_CNPJ_DV1);
  if (dv1 !== valores[12]) return false;
  const dv2 = digitoVerificador(valores.slice(0, 13), PESOS_CNPJ_DV2);
  return dv2 === valores[13];
}

/** Formata `123.456.789-09`. Se o tamanho normalizado não for 11, devolve a entrada normalizada sem máscara. */
export function formatarCPF(cpf: string): string {
  const doc = normalizarDocumento(cpf);
  if (doc.length !== 11) return doc;
  return `${doc.slice(0, 3)}.${doc.slice(3, 6)}.${doc.slice(6, 9)}-${doc.slice(9, 11)}`;
}

/** Formata `12.ABC.345/01DE-35`. Se o tamanho normalizado não for 14, devolve a entrada normalizada sem máscara. */
export function formatarCNPJ(cnpj: string): string {
  const doc = normalizarDocumento(cnpj);
  if (doc.length !== 14) return doc;
  return `${doc.slice(0, 2)}.${doc.slice(2, 5)}.${doc.slice(5, 8)}/${doc.slice(8, 12)}-${doc.slice(12, 14)}`;
}

/**
 * Máscara PARCIAL de CPF, para digitação: mascara o que já foi digitado e
 * ignora o resto. `formatarCPF` só serve ao documento COMPLETO (devolve cru
 * quando o tamanho não é 11), o que faria o campo "piscar" sem pontuação até a
 * última tecla. Aqui os separadores crescem junto com o número.
 * Descarta tudo que não for dígito e corta em 11.
 */
export function formatarCPFParcial(entrada: string): string {
  const d = entrada.replace(/[^0-9]/g, '').slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

/**
 * Máscara PARCIAL de CNPJ, para digitação. Aceita LETRAS nas 12 primeiras
 * posições (IN RFB 2.229/2024, em vigor desde 31/07/2026) e só dígitos nos dois
 * verificadores — por isso o campo é `inputMode="text"`, nunca numérico.
 * Maiúscula o que entra e corta em 14.
 */
export function formatarCNPJParcial(entrada: string): string {
  const bruto = entrada.replace(/[^0-9A-Za-z]/g, '').toUpperCase().slice(0, 14);
  // Os dois DVs são sempre numéricos: uma letra digitada ali é ruído, não dado.
  const d = bruto.slice(0, 12) + bruto.slice(12).replace(/[^0-9]/g, '');
  if (d.length <= 2) return d;
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
  if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
  if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

/** Identifica o tipo pelo tamanho normalizado (11 → CPF, 14 → CNPJ). Não valida — só classifica. */
export function tipoDoDocumento(doc: string): 'cpf' | 'cnpj' | null {
  const tamanho = normalizarDocumento(doc).length;
  if (tamanho === 11) return 'cpf';
  if (tamanho === 14) return 'cnpj';
  return null;
}
