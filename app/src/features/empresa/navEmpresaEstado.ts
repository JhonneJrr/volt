/**
 * O estado da navegação retrátil do Volt Empresa — sem React, sem DOM além do
 * `localStorage`, para ser provável em Node puro.
 *
 * ── Por que try/catch em TUDO ───────────────────────────────────────────────
 * Em Safari com navegação privada o próprio ACESSOR `localStorage` lança
 * (`SecurityError`), antes mesmo de chamar `getItem`. Um throw aqui subiria
 * durante o render de `AppShellEmpresa` e derrubaria a casca inteira — a
 * pessoa perderia o app por causa de uma preferência cosmética. Falhar em
 * silêncio para "Aberta" é a degradação certa (spec §4.6).
 *
 * ── Por que a chave é `volt.nav.empresa.recolhida` ──────────────────────────
 * É o padrão da casa: `volt.espacoAtivo`, `volt.onboarding`,
 * `volt.primeira-pessoa`. NÃO é o cookie de 7 dias do shadcn — só o contrato
 * de interação foi emprestado de lá, nunca o mecanismo.
 */

export const CHAVE_NAV_RECOLHIDA = 'volt.nav.empresa.recolhida';

/**
 * A tecla do atalho de recolher, nomeada ao lado do `Ctrl+K` da paleta para
 * que quem vier depois ache os dois juntos (spec §4.4). `b` não conflita com
 * `k`; a checagem é `toLowerCase()`, então `Shift` não atrapalha.
 */
export const ATALHO_RECOLHER = 'b';

function armazenamento(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Sem valor guardado — ou com valor ilegível — a barra nasce **Aberta**. */
export function lerNavRecolhida(): boolean {
  try {
    return armazenamento()?.getItem(CHAVE_NAV_RECOLHIDA) === '1';
  } catch {
    return false;
  }
}

export function gravarNavRecolhida(recolhida: boolean): void {
  try {
    armazenamento()?.setItem(CHAVE_NAV_RECOLHIDA, recolhida ? '1' : '0');
  } catch {
    // Preferência cosmética não vale uma exceção que sobe até o render.
  }
}

/**
 * ── O Painel nasce recolhido (decisão do dono, 29/09) ───────────────────────
 * Só na rota `/empresa` a barra abre em Trilha (só ícones): o Painel B2 foi
 * desenhado para ~1232 px de grade e, com a barra aberta, sobram 977 px em
 * 1280 (oráculo, `medidas.json`). As demais telas seguem Abertas.
 *
 * A escolha manual do Painel é uma chave PRÓPRIA (mesmo mecanismo, escopo de
 * rota): não some quando a pessoa recolhe/expande em outra tela, e nem o "0"
 * que uma outra tela gravou vira "escolha do Painel". Sem valor = `null` = vale
 * o padrão recolhido.
 */
export const CHAVE_NAV_RECOLHIDA_PAINEL = 'volt.nav.empresa.painel.recolhida';

export function lerNavRecolhidaDoPainel(): boolean | null {
  try {
    const guardado = armazenamento()?.getItem(CHAVE_NAV_RECOLHIDA_PAINEL);
    if (guardado === '1') return true;
    if (guardado === '0') return false;
    return null;
  } catch {
    return null;
  }
}

export function gravarNavRecolhidaDoPainel(recolhida: boolean): void {
  try {
    armazenamento()?.setItem(CHAVE_NAV_RECOLHIDA_PAINEL, recolhida ? '1' : '0');
  } catch {
    // Preferência cosmética não vale uma exceção que sobe até o render.
  }
}

/**
 * A Trilha vale só a partir de `lg:` (abaixo é a Gaveta, comportamento
 * inalterado): por isso o padrão do Painel só se aplica ali.
 */
export function navRecolhidaEfetiva(entrada: {
  noPainelDesktop: boolean;
  geral: boolean;
  doPainel: boolean | null;
}): boolean {
  if (!entrada.noPainelDesktop) return entrada.geral;
  return entrada.doPainel ?? true;
}

interface AlvoDeEvento {
  tagName?: string;
  isContentEditable?: boolean;
  getAttribute?: (nome: string) => string | null;
}

/**
 * O atalho NÃO dispara dentro de um campo de texto nem de um
 * `contenteditable`. Esta guarda precisa existir aqui: o listener do `Ctrl+K`
 * em `AppShellEmpresa` tem uma parecida, mas ela cobre só o atalho `/` — o
 * `Ctrl+K` dele dispara mesmo dentro de input, e presumir que a guarda "já
 * existe" era exatamente o erro que o spec §4.4 antecipou.
 */
export function ehCampoDeTexto(alvo: EventTarget | null): boolean {
  if (alvo === null) return false;
  const elemento = alvo as AlvoDeEvento;
  const tag = elemento.tagName ?? '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (elemento.isContentEditable === true) return true;
  return elemento.getAttribute?.('contenteditable') === 'true';
}

export function ehAtalhoDeRecolher(
  evento: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'key' | 'target'>,
): boolean {
  if (!(evento.ctrlKey || evento.metaKey)) return false;
  if (evento.key.toLowerCase() !== ATALHO_RECOLHER) return false;
  return !ehCampoDeTexto(evento.target);
}
