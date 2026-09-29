/**
 * `datasDoChat.ts` — hora ao lado da bolha e rótulo do divisor de dia do
 * Consultor (modelo WhatsApp/iMessage/Slack). Datas são construídas com
 * `new Date(ano, mes, dia, h, m)` (LOCAL) e convertidas para ISO só na
 * fronteira da chamada — assim o teste fica independente do fuso da máquina
 * que o roda, mas ainda exercita a mesma conversão ISO→local que a UI faz.
 */
import { expect, test } from 'playwright/test';
import { chaveDoDia, horaDaMensagem, rotuloDoDia } from '../src/features/consultor/datasDoChat';

test('horaDaMensagem formata HH:mm pt-BR', () => {
  const iso = new Date(2026, 8, 28, 14, 5).toISOString();
  expect(horaDaMensagem(iso)).toBe('14:05');
  // Negativa: não é formato de 12h nem inclui segundos.
  expect(horaDaMensagem(iso)).not.toContain('PM');
  expect(horaDaMensagem(iso)).not.toContain(':00:');
});

test('chaveDoDia usa o CALENDÁRIO LOCAL, não toISOString().slice(...)', () => {
  const iso = new Date(2026, 8, 28, 23, 30).toISOString();
  expect(chaveDoDia(iso)).toBe('2026-09-28');
  expect(chaveDoDia(iso)).not.toBe('2026-09-27');
});

test('rotuloDoDia: mesmo dia local -- "Hoje"', () => {
  const agora = new Date(2026, 8, 28, 20, 0);
  const mensagem = new Date(2026, 8, 28, 8, 30);
  expect(rotuloDoDia(mensagem.toISOString(), agora)).toBe('Hoje');
  // Negativa: um dia antes não é "Hoje".
  const ontem = new Date(2026, 8, 27, 20, 0);
  expect(rotuloDoDia(ontem.toISOString(), agora)).not.toBe('Hoje');
});

test('rotuloDoDia: um dia local antes -- "Ontem"', () => {
  const agora = new Date(2026, 8, 28, 9, 0);
  const mensagem = new Date(2026, 8, 27, 9, 0);
  expect(rotuloDoDia(mensagem.toISOString(), agora)).toBe('Ontem');
  expect(rotuloDoDia(mensagem.toISOString(), agora)).not.toBe('Hoje');
});

test('rotuloDoDia: virada de dia por CALENDÁRIO, não por 24h corridas -- ontem 23:59 vs hoje 00:01', () => {
  // Só 2 minutos de diferença real, mas dias de calendário diferentes: a
  // comparação tem de ser por meia-noite local, não por `Date.now() diff`.
  const agora = new Date(2026, 8, 28, 0, 1);
  const mensagem = new Date(2026, 8, 27, 23, 59);
  expect(rotuloDoDia(mensagem.toISOString(), agora)).toBe('Ontem');
  // Negativa: se fosse por 24h corridas, cairia em "Hoje" (menos de 24h de intervalo).
  expect(rotuloDoDia(mensagem.toISOString(), agora)).not.toBe('Hoje');
});

test('rotuloDoDia: dentro dos últimos 6 dias -- nome do dia da semana, com inicial maiúscula', () => {
  const agora = new Date(2026, 8, 28, 9, 0);
  const mensagem = new Date(2026, 8, 25, 9, 0); // 3 dias atrás
  const nomeCru = mensagem.toLocaleDateString('pt-BR', { weekday: 'long' });
  const esperado = `${nomeCru.charAt(0).toUpperCase()}${nomeCru.slice(1)}`;

  const rotulo = rotuloDoDia(mensagem.toISOString(), agora);
  expect(rotulo).toBe(esperado);
  // Negativas: nem "Hoje"/"Ontem", nem a versão toda minúscula.
  expect(rotulo).not.toBe('Hoje');
  expect(rotulo).not.toBe('Ontem');
  expect(rotulo).not.toBe(nomeCru);
});

test('rotuloDoDia: 7+ dias atrás, mesmo ano -- "12 de setembro"', () => {
  const agora = new Date(2026, 8, 20, 9, 0); // 20 de setembro de 2026
  const mensagem = new Date(2026, 8, 12, 9, 0); // 12 de setembro de 2026 -- 8 dias atrás
  expect(rotuloDoDia(mensagem.toISOString(), agora)).toBe('12 de setembro');
  // Negativa: não leva ano, porque é o mesmo ano de `agora`.
  expect(rotuloDoDia(mensagem.toISOString(), agora)).not.toContain('2026');
});

test('rotuloDoDia: ano diferente de `agora` -- entra o ano', () => {
  const agora = new Date(2026, 8, 20, 9, 0);
  const mensagem = new Date(2025, 8, 12, 9, 0); // 12 de setembro de 2025
  expect(rotuloDoDia(mensagem.toISOString(), agora)).toBe('12 de setembro de 2025');
});

test('rotuloDoDia: virada de ano -- 31/12 visto em 01/01 é "Ontem"', () => {
  const agora = new Date(2026, 0, 1, 8, 0); // 1º de janeiro de 2026
  const mensagem = new Date(2025, 11, 31, 22, 0); // 31 de dezembro de 2025
  expect(rotuloDoDia(mensagem.toISOString(), agora)).toBe('Ontem');
  // Negativa: não vira "12 dias" nem data cheia -- é exatamente 1 dia de calendário.
  expect(rotuloDoDia(mensagem.toISOString(), agora)).not.toContain('dezembro');
});
