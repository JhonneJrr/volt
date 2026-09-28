/**
 * Lógica pura de hora/dia do chat do Consultor (modelo WhatsApp/iMessage/Slack):
 * a hora ao lado de cada bolha e o rótulo do divisor que separa os dias.
 *
 * Sem nenhum import de `lib/` — só `Date` nativo — para ser testável em Node
 * puro (`tests/datas-do-chat.spec.ts`). Comparações de dia são por CALENDÁRIO
 * LOCAL (meia-noite a meia-noite do fuso do dispositivo), nunca por diferença
 * de 24h corridas nem por `toISOString()` (que desloca para UTC e erra o dia
 * perto da virada — a mesma armadilha que `hojeLocalISO`, em `lib/format.ts`,
 * existe para evitar).
 */

const horaFormatter = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** `HH:mm` pt-BR de um timestamp ISO: `horaDaMensagem('2026-09-28T14:05:00Z')` → algo como "11:05" (depende do fuso). */
export function horaDaMensagem(iso: string): string {
  return horaFormatter.format(new Date(iso));
}

/** Chave do dia LOCAL (`AAAA-MM-DD`) de um timestamp ISO — usa os getters locais, nunca `toISOString()`. */
export function chaveDoDia(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Meia-noite local do dia de `d`, como timestamp — base para contar dias de calendário (não horas corridas). */
function meiaNoiteLocal(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

const UM_DIA_MS = 24 * 60 * 60 * 1000;

/**
 * Rótulo do divisor de dia para o timestamp `iso`, relativo a `agora`
 * (default: momento real — injetável nos testes).
 *
 * "Hoje" / "Ontem" / nome do dia da semana com inicial maiúscula (até 6 dias
 * atrás) / "12 de setembro" (mais antigo, mesmo ano) / "12 de setembro de
 * 2025" (ano diferente do de `agora`).
 */
export function rotuloDoDia(iso: string, agora: Date = new Date()): string {
  const mensagem = new Date(iso);
  const diffDias = Math.round((meiaNoiteLocal(agora) - meiaNoiteLocal(mensagem)) / UM_DIA_MS);

  if (diffDias === 0) return 'Hoje';
  if (diffDias === 1) return 'Ontem';

  if (diffDias >= 2 && diffDias <= 6) {
    const diaDaSemana = mensagem.toLocaleDateString('pt-BR', { weekday: 'long' });
    return `${diaDaSemana.charAt(0).toUpperCase()}${diaDaSemana.slice(1)}`;
  }

  const mesmoAno = mensagem.getFullYear() === agora.getFullYear();
  return mensagem.toLocaleDateString(
    'pt-BR',
    mesmoAno
      ? { day: 'numeric', month: 'long' }
      : { day: 'numeric', month: 'long', year: 'numeric' },
  );
}
