/**
 * Divisor de dia do chat do Consultor (modelo WhatsApp/iMessage/Slack): uma
 * linha fina dos dois lados com o rótulo centralizado ("Hoje", "Ontem", dia
 * da semana ou data — ver `rotuloDoDia` em `../datasDoChat.ts`).
 */
export function DivisorDeDia({ rotulo }: { rotulo: string }) {
  return (
    <div className="flex items-center gap-3 px-2 py-1" role="separator" aria-label={rotulo}>
      <div className="h-px flex-1 bg-border-glass" aria-hidden />
      <span className="shrink-0 text-xs font-medium text-text-muted">{rotulo}</span>
      <div className="h-px flex-1 bg-border-glass" aria-hidden />
    </div>
  );
}
