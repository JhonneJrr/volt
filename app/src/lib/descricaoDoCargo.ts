import { PERMISSOES, ROTULO_ESCOPO, ROTULO_PERMISSAO } from './permissoes';
import type { MeuVinculo } from './hooks/useMeuVinculo';

export interface DescricaoDoCargo {
  /** "Comercial", "Dona da empresa" (papel `dono`), ou "—". */
  setor: string;
  /** Nome do cargo ou "—" (dono não tem cargo — 0029/0032). */
  cargo: string;
  /** `ROTULO_ESCOPO` do escopo; dono vê tudo; sem cargo, "—". */
  visibilidade: string;
  /** Rótulos dos verbos que a pessoa TEM, na ordem de `PERMISSOES`. Vazio para dono e para cargo sem verbo. */
  verbos: string[];
  /** Frase no lugar da lista: dono ("pode tudo") ou cargo sem verbo. `null` quando há lista. */
  resumo: string | null;
}

export const RESUMO_DONO = 'Pode tudo — é a dona da empresa';
export const RESUMO_SEM_VERBO = 'Este cargo ainda não tem permissões. Fale com quem gere pessoas.';

/**
 * O bloco "Onde você está" da página de Perfil, em texto pronto (fase Perfil,
 * 02/09/2026). Pura: a página só renderiza o que sai daqui. Verbo ausente
 * NÃO aparece — é a lista do que a pessoa pode, não um formulário. A ordem é
 * a de `PERMISSOES` (a mesma do enum do banco), nunca a ordem do array do
 * cargo. Os textos vêm de `ROTULO_PERMISSAO`/`ROTULO_ESCOPO` — a MESMA fonte
 * que o editor de cargo usa, para o funcionário ler no perfil exatamente o
 * que o admin marcou.
 */
export function descreverCargo(v: MeuVinculo): DescricaoDoCargo {
  if (v.papel === 'dono') {
    return {
      setor: 'Dona da empresa',
      cargo: '—',
      visibilidade: ROTULO_ESCOPO.tudo,
      verbos: [],
      resumo: RESUMO_DONO,
    };
  }
  const tem = new Set(v.permissoes ?? []);
  const verbos = PERMISSOES.filter((p) => tem.has(p)).map((p) => ROTULO_PERMISSAO[p]);
  return {
    setor: v.setorNome ?? '—',
    cargo: v.cargoNome ?? '—',
    visibilidade: v.escopo ? ROTULO_ESCOPO[v.escopo] : '—',
    verbos,
    resumo: verbos.length === 0 ? RESUMO_SEM_VERBO : null,
  };
}
