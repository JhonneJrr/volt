/**
 * A LINHA D'ÁGUA — o separador da fase Empresa.
 *
 * Nasceu no onboarding (T7) e é o único enfeite que aquela tela se permitiu,
 * porque ele diz algo verdadeiro: de um lado "quem é você", do outro "de quem é
 * o dinheiro". Vive aqui, e não colada numa página, para que as telas de espaço
 * (T8) usem exatamente a MESMA marca em vez de inventarem um terceiro dialeto —
 * lá ela separa "onde você está" de "quem mais está aqui".
 *
 * A regra de uso é a da MARÉ ("nível é dado ou não existe"): ela só é desenhada
 * quando existem OS DOIS lados. Formulário de uma seção só não leva linha
 * d'água — sem denominador, o mar entra em calmaria e fica sem linha.
 *
 * Estática por decisão: nada aqui anima, em nenhum tema.
 */
export function LinhaDagua() {
  return (
    <div
      aria-hidden
      className="my-2 h-px w-full rounded-full bg-[linear-gradient(90deg,var(--accent),var(--positive))] opacity-50"
    />
  );
}
