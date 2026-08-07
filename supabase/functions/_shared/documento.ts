/**
 * Validação de CPF e CNPJ **no servidor** — módulo PURO.
 *
 * Por que existe uma segunda cópia. O app já tem `app/src/lib/documento.ts` com
 * exatamente estas regras, e ele é a fonte da UX (máscara, erro na hora). Mas as
 * Edge Functions rodam em Deno, fora do bundle do app, e **não podem importar
 * de `app/src`**: o deploy manda só a pasta da function. Mais importante: o
 * cliente é território do usuário. Se a validação só existisse lá, bastaria um
 * `curl` para fazer a function gastar cinco chamadas de API pública com lixo.
 * O DV é o portão barato — ele roda ANTES de qualquer rede.
 *
 * Nenhum import (nem de Deno, nem relativo): o arquivo é lido pelo runtime das
 * Edge Functions **e** pelo runner de testes em Node puro
 * (`app/tests/documento-servidor.spec.ts`), que é onde a paridade com a cópia do
 * app fica provada — os mesmos casos rodam contra os dois módulos.
 *
 * CNPJ segue a IN RFB 2.229/2024 (alfanumérico, vigente desde 31/07/2026),
 * retrocompatível com o numérico legado: um cálculo só valida os dois formatos.
 */

const PESOS_CPF_DV1 = [10, 9, 8, 7, 6, 5, 4, 3, 2];
const PESOS_CPF_DV2 = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2];
const PESOS_CNPJ_DV1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const PESOS_CNPJ_DV2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

/** Remove tudo que não for `[0-9A-Za-z]` e maiuscula. Aceita entrada mascarada. */
export function normalizarDocumento(entrada: string): string {
  return entrada.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
}

/** Dígito verificador pela soma ponderada módulo 11 (regra comum a CPF e CNPJ). */
function digitoVerificador(valores: number[], pesos: number[]): number {
  const soma = valores.reduce((acc, valor, i) => acc + valor * pesos[i], 0);
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

/**
 * Valida um CPF. Rejeita tamanho errado, caractere não numérico, os 10
 * repetidos (`00000000000`…`99999999999`) e DV que não confere.
 */
export function validarCPF(cpf: string): boolean {
  const doc = normalizarDocumento(cpf);
  if (doc.length !== 11 || !/^[0-9]{11}$/.test(doc)) return false;
  if (/^(\d)\1{10}$/.test(doc)) return false;

  const digitos = doc.split('').map(Number);
  if (digitoVerificador(digitos.slice(0, 9), PESOS_CPF_DV1) !== digitos[9]) return false;
  return digitoVerificador(digitos.slice(0, 10), PESOS_CPF_DV2) === digitos[10];
}

/**
 * Valida um CNPJ numérico legado OU alfanumérico (letras só nas 12 primeiras
 * posições; os dois DVs continuam numéricos).
 */
export function validarCNPJ(cnpj: string): boolean {
  const doc = normalizarDocumento(cnpj);
  if (doc.length !== 14) return false;
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(doc)) return false;
  if (/^(.)\1{13}$/.test(doc)) return false;

  // Valor de cada caractere = charCodeAt - 48: '0'..'9' → 0..9, 'A'..'Z' → 17..42.
  // Para dígito puro o resultado é o próprio dígito, então o MESMO cálculo
  // cobre legado e alfanumérico — sem branch, sem duas tabelas para divergir.
  const valores = doc.split('').map((c) => c.charCodeAt(0) - 48);

  if (digitoVerificador(valores.slice(0, 12), PESOS_CNPJ_DV1) !== valores[12]) return false;
  return digitoVerificador(valores.slice(0, 13), PESOS_CNPJ_DV2) === valores[13];
}
