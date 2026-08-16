/**
 * Senha provisória para entrega FORA DA BANDA (WhatsApp, papel, pessoalmente).
 *
 * Duas exigências que brigam entre si: precisa passar na política do servidor
 * (12+ caracteres, com minúscula, maiúscula e dígito) e precisa ser ditável por
 * telefone sem erro. Daí o alfabeto sem `0/O/1/l/I` e os grupos separados por
 * hífen. Um caractere de cada classe é semeado antes do embaralhamento, para a
 * política ser satisfeita por construção e não por sorte.
 */
const MINUSCULAS = 'abcdefghijkmnopqrstuvwxyz'; // sem l
const MAIUSCULAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';  // sem I, O
const DIGITOS = '23456789';                      // sem 0, 1
const ALFABETO = MINUSCULAS + MAIUSCULAS + DIGITOS;

function sorteia(fonte: string): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return fonte[buf[0] % fonte.length]!;
}

export function gerarSenhaProvisoria(): string {
  const chars = [sorteia(MINUSCULAS), sorteia(MAIUSCULAS), sorteia(DIGITOS)];
  while (chars.length < 12) chars.push(sorteia(ALFABETO));

  for (let i = chars.length - 1; i > 0; i -= 1) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const j = buf[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }

  const s = chars.join('');
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}
