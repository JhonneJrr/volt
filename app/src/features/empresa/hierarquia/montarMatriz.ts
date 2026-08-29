/**
 * A estrutura da grade da Hierarquia, calculada fora do React.
 *
 * A tela se chama Hierarquia e nunca desenhava uma. Os dados têm exatamente
 * dois eixos — **setor** (que parte da empresa) e **grau** (`cargos.nivel`,
 * menor = mais forte) — e a matriz é o desenho honesto disso. Nada aqui
 * inventa relação de chefia: ela não existe no banco, e desenhá-la seria
 * inventar dado.
 *
 * Função pura de propósito: é o que permite testar as regras difíceis (empate
 * de grau, pessoa sem setor, pessoa sem cargo, cargo apagado, desligado que
 * permanece) em Node, sem navegador.
 */
import type { Cargo, Setor } from '../../../lib/services/hierarquia';
import type { UUID } from '../../../types';
import type { PapelEspaco } from '../../../types/espaco';

export interface PessoaNaMatriz {
  usuarioId: UUID;
  nome: string;
  avatarUrl: string | null;
  cargoId: UUID | null;
  /** Resolvido a partir de `cargoId`; `null` sem cargo ou se o cargo sumiu. */
  cargoNome: string | null;
  setorId: UUID | null;
  ativo: boolean;
  /**
   * O papel no espaço, carregado até aqui SÓ para o arrasto (A3b): a pessoa
   * dona não muda de cargo por esta tela, e sem o papel na matriz cada visão
   * calcularia isso por conta própria — a divergência que
   * `autoridadeDeCriacao.ts` existe para impedir.
   */
  papel: PapelEspaco;
}

export interface ColunaDeSetor {
  /** `null` é a coluna "Sem setor" — `espaco_membros.setor_id` é nullable. */
  setorId: UUID | null;
  nome: string;
  cor: string | null;
  icone: string | null;
  quantidade: number;
}

export interface FaixaDeGrau {
  /** `null` é a faixa "Sem cargo definido" — `cargo_id` é nullable. */
  nivel: number | null;
  /**
   * Rank DENSO entre os graus usados, 1-based. Graus não têm teto e podem ter
   * buracos (1, 4, 50): a escala visual usa a posição, não o número cru, e por
   * isso fica sempre bem distribuída.
   */
  posicao: number;
  /** Quantos graus numerados existem — o denominador da escala. */
  totalDeFaixas: number;
  /** Vários cargos podem dividir o mesmo grau (empates permitidos, 0044). */
  cargos: Cargo[];
  quantidadePorCargo: Map<UUID, number>;
}

export interface EntradaDaMatriz {
  setores: readonly Setor[];
  cargos: readonly Cargo[];
  pessoas: readonly Omit<PessoaNaMatriz, 'cargoNome'>[];
}

export interface MatrizDaHierarquia {
  colunas: ColunaDeSetor[];
  faixas: FaixaDeGrau[];
  pessoasEm: (setorId: UUID | null, nivel: number | null) => PessoaNaMatriz[];
}

/** Chave de célula. `null` vira string própria — `undefined` colidiria com id. */
function chave(setorId: UUID | null, nivel: number | null): string {
  return `${setorId ?? '@sem-setor'}::${nivel ?? '@sem-cargo'}`;
}

export function montarMatriz({ setores, cargos, pessoas }: EntradaDaMatriz): MatrizDaHierarquia {
  const cargoPorId = new Map(cargos.map((c) => [c.id, c]));

  const resolvidas: PessoaNaMatriz[] = [];
  const celulas = new Map<string, PessoaNaMatriz[]>();
  const porSetor = new Map<string, number>();
  const porCargo = new Map<UUID, number>();

  // Resolve o cargo de cada pessoa UMA vez e já distribui pelas células no
  // mesmo passo. Cargo apagado (FK `set null`) ou fora da lista visível cai
  // como "sem cargo" — a pessoa nunca desaparece.
  //
  // O nível sai do MESMO `cargo` resolvido aqui em cima, não de um segundo
  // `cargoPorId.get(pessoa.cargoId)`: aquele segundo get nunca podia errar
  // (o `cargoId` já tinha sido zerado logo acima quando o cargo não existe), e
  // o `?? null` pendurado nele sugeria um caso de borda inexistente. O único
  // `?? null` que resta é real — a pessoa pode não ter cargo nenhum.
  for (const p of pessoas) {
    const cargo = p.cargoId !== null ? cargoPorId.get(p.cargoId) : undefined;
    const pessoa: PessoaNaMatriz = {
      ...p,
      cargoNome: cargo?.nome ?? null,
      cargoId: cargo ? p.cargoId : null,
    };
    resolvidas.push(pessoa);

    const nivel = cargo?.nivel ?? null;
    const k = chave(pessoa.setorId, nivel);
    const lista = celulas.get(k);
    if (lista) lista.push(pessoa);
    else celulas.set(k, [pessoa]);

    const ks = pessoa.setorId ?? '@sem-setor';
    porSetor.set(ks, (porSetor.get(ks) ?? 0) + 1);
    if (pessoa.cargoId !== null) {
      porCargo.set(pessoa.cargoId, (porCargo.get(pessoa.cargoId) ?? 0) + 1);
    }
  }

  const colunas: ColunaDeSetor[] = setores.map((s) => ({
    setorId: s.id,
    nome: s.nome,
    cor: s.cor,
    icone: s.icone,
    quantidade: porSetor.get(s.id) ?? 0,
  }));
  colunas.push({
    setorId: null,
    nome: 'Sem setor',
    cor: null,
    icone: null,
    quantidade: porSetor.get('@sem-setor') ?? 0,
  });

  // Um grau vira faixa se ALGUM cargo o usa — inclusive cargo sem ninguém, que
  // precisa aparecer para ser editado e para receber gente.
  const niveisUsados = [...new Set(cargos.map((c) => c.nivel))].sort((a, b) => a - b);
  const totalDeFaixas = niveisUsados.length;

  const faixas: FaixaDeGrau[] = niveisUsados.map((nivel, i) => {
    const doNivel = cargos.filter((c) => c.nivel === nivel);
    return {
      nivel,
      posicao: i + 1,
      totalDeFaixas,
      cargos: doNivel,
      quantidadePorCargo: new Map(doNivel.map((c) => [c.id, porCargo.get(c.id) ?? 0])),
    };
  });

  // A faixa "sem cargo" só existe quando alguém está nela — é o canto dos não
  // posicionados, não uma linha permanente vazia.
  if (resolvidas.some((p) => p.cargoId === null)) {
    faixas.push({
      nivel: null,
      posicao: totalDeFaixas + 1,
      totalDeFaixas,
      cargos: [],
      quantidadePorCargo: new Map(),
    });
  }

  return {
    colunas,
    faixas,
    pessoasEm: (setorId, nivel) => celulas.get(chave(setorId, nivel)) ?? [],
  };
}
