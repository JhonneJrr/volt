/**
 * Normalização das respostas das APIs públicas de CNPJ — módulo PURO.
 *
 * Mora fora do `index.ts` porque o handler é `Deno.serve` + rede (não testável
 * em Node), e ISTO é testável: o formato de cada fonte e a heurística de nome.
 * Mesma separação de `consultor-ia/espaco.ts` e de `app/src/lib/saude.ts`.
 * Nenhum import — o arquivo é lido pelo runtime das Edge Functions e pelo
 * runner de testes (`app/tests/cnpj-normalizar.spec.ts`).
 *
 * ── O ACHADO QUE MOTIVA ESTE ARQUIVO ──────────────────────────────────────
 * `nome_fantasia` da Receita **não serve como nome de exibição**. Medido em
 * 01/08/2026 contra as APIs reais (nota `06-cliente-e-fornecedor` do vault):
 *   · Carrefour  (45.543.915/0001-81) → `nome_fantasia` VAZIO
 *   · Banco do Brasil (00.000.000/0001-91) → "DIRECAO GERAL"
 *   · Petrobras (33.000.167/0001-01) → "PETROBRAS - EDISE" (o prédio da sede)
 * Quem joga o campo cru na tela produz um cadastro que o usuário não reconhece.
 * Daí `nomeSugerido()` abaixo — e daí ele ser SUGESTÃO: a tela deixa editar.
 *
 * ── AS CINCO FONTES ───────────────────────────────────────────────────────
 * Cada uma tem um formato diferente para os mesmos cinco campos. As formas
 * abaixo são as OBSERVADAS nos testes ao vivo, não as documentadas — e cada
 * leitor devolve `null` quando não acha a razão social, porque uma fonte que
 * mudou de formato tem que cair para a próxima da cascata, não virar um
 * cadastro com o nome em branco.
 */

/** Situação cadastral canônica. `desconhecida` = a fonte respondeu algo fora da lista. */
export type SituacaoCnpj = 'ativa' | 'baixada' | 'inapta' | 'suspensa' | 'nula' | 'desconhecida';

/** O que uma fonte entrega depois de normalizada (sem o carimbo de origem). */
export type DadosCnpj = {
  razao_social: string;
  nome_sugerido: string;
  situacao: SituacaoCnpj;
  uf: string | null;
  municipio: string | null;
};

// ── Texto ───────────────────────────────────────────────────────────────────

/**
 * Tira acento, maiuscula e colapsa espaço. Só para COMPARAR, **nunca para
 * exibir**: o nome sugerido preserva os acentos da razão social, senão o
 * usuário receberia "Alimentacao" na tela.
 */
function chave(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Lê uma string não vazia de um caminho de objeto desconhecido. */
function texto(valor: unknown): string | null {
  if (typeof valor !== 'string') return null;
  const limpo = valor.replace(/\s+/g, ' ').trim();
  return limpo.length > 0 ? limpo : null;
}

/** Desce um caminho (`['company','name']`) num JSON desconhecido sem estourar. */
function em(bruto: unknown, caminho: string[]): unknown {
  let atual: unknown = bruto;
  for (const passo of caminho) {
    if (typeof atual !== 'object' || atual === null) return undefined;
    atual = (atual as Record<string, unknown>)[passo];
  }
  return atual;
}

// ── Situação cadastral ──────────────────────────────────────────────────────

/**
 * Converte o que cada fonte chama de situação para a lista canônica.
 * Aceita o texto ("ATIVA", "Ativa", "Baixada") e o CÓDIGO da Receita
 * (1 NULA · 2 ATIVA · 3 SUSPENSA · 4 INAPTA · 8 BAIXADA), porque a CNPJá
 * devolve `status.id` numérico e a BrasilAPI devolve os dois.
 */
export function normalizarSituacao(valor: unknown): SituacaoCnpj {
  if (typeof valor === 'number') {
    const porCodigo: Record<number, SituacaoCnpj> = {
      1: 'nula',
      2: 'ativa',
      3: 'suspensa',
      4: 'inapta',
      8: 'baixada',
    };
    return porCodigo[valor] ?? 'desconhecida';
  }
  const t = texto(valor);
  if (t === null) return 'desconhecida';
  const k = chave(t);
  if (k.startsWith('ATIV')) return 'ativa';
  if (k.startsWith('BAIXAD')) return 'baixada';
  if (k.startsWith('INAPT')) return 'inapta';
  if (k.startsWith('SUSPENS')) return 'suspensa';
  if (k.startsWith('NULA')) return 'nula';
  return 'desconhecida';
}

// ── Heurística do nome de exibição ──────────────────────────────────────────

/**
 * Nome fantasia que NÃO é nome: o que a Receita guarda ali quando o
 * estabelecimento é um endereço administrativo, não uma marca. Lista curta e
 * conservadora de propósito — na dúvida o fantasia passa, porque o usuário
 * edita. O caso âncora é o "DIRECAO GERAL" do Banco do Brasil.
 */
const FANTASIA_LIXO = new Set([
  'DIRECAO GERAL',
  'DIRECAO REGIONAL',
  'MATRIZ',
  'FILIAL',
  'SEDE',
  'SEDE ADMINISTRATIVA',
  'ADMINISTRACAO',
  'ADMINISTRACAO CENTRAL',
  'ESCRITORIO',
  'ESCRITORIO CENTRAL',
  'ESCRITORIO ADMINISTRATIVO',
  'DEPOSITO',
  'DEPOSITO FECHADO',
  'CENTRO DE DISTRIBUICAO',
  'AGENCIA',
  'UNIDADE',
  'LOJA',
  'NAO INFORMADO',
  'SEM NOME FANTASIA',
]);

/** Sufixos societários que somem em QUALQUER posição: nunca fazem parte da marca. */
const SOCIETARIO_SEMPRE = new Set(['LTDA', 'LTD', 'EIRELI', 'EPP', 'MEI', 'SA']);

/** Sufixos que só somem no FIM (`ME` no meio pode ser sílaba de nome de gente). */
const SOCIETARIO_NO_FIM = new Set(['ME', 'CIA', 'SS', 'SC']);

/**
 * Palavras genéricas de atividade. Tudo delas para a frente é descrição do
 * ramo, não nome: "CARREFOUR COMERCIO E INDUSTRIA" → "CARREFOUR". Só cortam
 * quando há palavra significativa ANTES — senão "COMERCIAL ZAFFARI" viraria
 * string vazia.
 */
const RAMO = new Set([
  'COMERCIO',
  'COMERCIAL',
  'INDUSTRIA',
  'INDUSTRIAL',
  'SERVICO',
  'SERVICOS',
  'DISTRIBUIDORA',
  'DISTRIBUICAO',
  'IMPORTACAO',
  'EXPORTACAO',
  'PARTICIPACOES',
  'EMPREENDIMENTOS',
  'REPRESENTACOES',
]);

/** Conectivos que ficam minúsculos no title case ("Banco do Brasil"). */
const CONECTIVOS = new Set(['DE', 'DA', 'DO', 'DAS', 'DOS', 'E', 'EM', 'NO', 'NA']);

/**
 * Title case brasileiro: palavra longa vira Capitalizada, conectivo vira
 * minúsculo, sigla curta continua MAIÚSCULA ("JBS", "CVC", "BRF" não viram
 * "Jbs"). A primeira palavra nunca vira conectivo minúsculo. Os acentos da
 * palavra original atravessam intactos — comparar é que usa `chave()`.
 */
function titulo(nome: string): string {
  const palavras = nome.split(' ').filter((p) => p.length > 0);
  return palavras
    .map((p, i) => {
      const k = chave(p);
      if (i > 0 && CONECTIVOS.has(k)) return p.toLowerCase();
      // Sigla = palavra curta SEM VOGAL (JBS, CVC, BRF, MRV, 3M). "PÃO", "BAR"
      // e "SOL" também têm 3 letras e NÃO são sigla — daí o teste ser a vogal,
      // não só o tamanho.
      if (k.length <= 3 && !/[AEIOU]/.test(k)) return p.toUpperCase();
      return p[0].toUpperCase() + p.slice(1).toLowerCase();
    })
    .join(' ');
}

/**
 * Encurta a razão social: remove sufixo societário e corta a cauda de ramo.
 * "CARREFOUR COMERCIO E INDUSTRIA LTDA" → "CARREFOUR".
 * "BANCO DO BRASIL SA"                  → "BANCO DO BRASIL".
 * "COMERCIAL ZAFFARI LTDA"              → "COMERCIAL ZAFFARI" (não corta no 0).
 *
 * As palavras devolvidas são as ORIGINAIS (com acento); a classificação é que
 * roda sobre `chave(palavra)`.
 */
function encurtarRazao(razao: string): string {
  // "S/A", "S.A.", "S A" viram um token SA antes de qualquer coisa.
  const preparada = razao.replace(/\bS[./\s]?\s?A\b/gi, ' SA ').replace(/\s+/g, ' ').trim();
  let palavras = preparada
    .split(' ')
    // pontuação de borda some do que vai para a tela ("COMERCIO," → "COMERCIO")
    .map((p) => p.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter((p) => chave(p).length > 0);

  palavras = palavras.filter((p) => !SOCIETARIO_SEMPRE.has(chave(p)));
  while (palavras.length > 1 && SOCIETARIO_NO_FIM.has(chave(palavras[palavras.length - 1]))) {
    palavras.pop();
  }

  const corte = palavras.findIndex((p) => RAMO.has(chave(p)));
  if (corte > 0) palavras = palavras.slice(0, corte);

  return palavras.join(' ');
}

/**
 * O nome que a tela sugere. **Nunca é o `nome_fantasia` cru.**
 *
 * 1. Fantasia, se existir, tiver 2+ caracteres, não estiver na lista de lixo e
 *    não for a própria razão social repetida.
 * 2. Senão, a razão social sem sufixo societário e sem a cauda de ramo.
 * 3. Senão (razão vazia — não deveria acontecer, o leitor devolve `null` antes),
 *    string vazia: quem chama trata.
 *
 * Sempre em title case, porque a Receita guarda tudo em caixa alta e
 * "CARREFOUR COMERCIO E INDUSTRIA LTDA" na tela grita com o usuário.
 */
export function nomeSugerido(razaoSocial: string, nomeFantasia: string | null): string {
  const fantasia = nomeFantasia === null ? null : texto(nomeFantasia);
  if (fantasia !== null) {
    const k = chave(fantasia);
    const util =
      k.length >= 2 && !FANTASIA_LIXO.has(k) && k !== chave(razaoSocial) && /[A-Z]/.test(k);
    if (util) return titulo(fantasia);
  }
  return titulo(encurtarRazao(razaoSocial));
}

/** Monta o registro final a partir dos cinco campos já extraídos de uma fonte. */
function montar(
  razaoBruta: unknown,
  fantasiaBruta: unknown,
  situacaoBruta: unknown,
  ufBruta: unknown,
  municipioBruto: unknown,
): DadosCnpj | null {
  const razao_social = texto(razaoBruta);
  if (razao_social === null) return null; // sem razão social a fonte não serve
  const uf = texto(ufBruta);
  return {
    razao_social,
    nome_sugerido: nomeSugerido(razao_social, texto(fantasiaBruta)),
    situacao: normalizarSituacao(
      typeof situacaoBruta === 'number' ? situacaoBruta : texto(situacaoBruta),
    ),
    uf: uf === null ? null : uf.toUpperCase().slice(0, 2),
    municipio: texto(municipioBruto),
  };
}

// ── Um leitor por fonte ─────────────────────────────────────────────────────

/** BrasilAPI — `GET brasilapi.com.br/api/cnpj/v1/{cnpj}` (dados abertos da RFB). */
export function lerBrasilApi(bruto: unknown): DadosCnpj | null {
  return montar(
    em(bruto, ['razao_social']),
    em(bruto, ['nome_fantasia']),
    em(bruto, ['descricao_situacao_cadastral']) ?? em(bruto, ['situacao_cadastral']),
    em(bruto, ['uf']),
    em(bruto, ['municipio']),
  );
}

/** OpenCNPJ — `GET api.opencnpj.org/{cnpj}` (50 req/s, CDN Cloudflare). */
export function lerOpenCnpj(bruto: unknown): DadosCnpj | null {
  return montar(
    em(bruto, ['razao_social']),
    em(bruto, ['nome_fantasia']),
    em(bruto, ['situacao_cadastral']),
    em(bruto, ['uf']),
    em(bruto, ['municipio']),
  );
}

/** CNPJá Open — `GET open.cnpja.com/office/{cnpj}` (base própria, formato próprio). */
export function lerCnpja(bruto: unknown): DadosCnpj | null {
  return montar(
    em(bruto, ['company', 'name']),
    em(bruto, ['alias']),
    em(bruto, ['status', 'text']) ?? em(bruto, ['status', 'id']),
    em(bruto, ['address', 'state']),
    em(bruto, ['address', 'city']),
  );
}

/** CNPJ.ws pública — `GET publica.cnpj.ws/cnpj/{cnpj}` (3/min por IP). */
export function lerCnpjWs(bruto: unknown): DadosCnpj | null {
  return montar(
    em(bruto, ['razao_social']),
    em(bruto, ['estabelecimento', 'nome_fantasia']),
    em(bruto, ['estabelecimento', 'situacao_cadastral']),
    em(bruto, ['estabelecimento', 'estado', 'sigla']),
    em(bruto, ['estabelecimento', 'cidade', 'nome']),
  );
}

/**
 * ReceitaWS — `GET receitaws.com.br/v1/cnpj/{cnpj}` (3/min, último recurso).
 * Ela responde **HTTP 200 com `status: "ERROR"`** quando o CNPJ não existe ou
 * o limite estourou; sem este `if`, o erro viraria um cadastro vazio.
 */
export function lerReceitaWs(bruto: unknown): DadosCnpj | null {
  if (typeof em(bruto, ['status']) === 'string' && em(bruto, ['status']) !== 'OK') return null;
  return montar(
    em(bruto, ['nome']),
    em(bruto, ['fantasia']),
    em(bruto, ['situacao']),
    em(bruto, ['uf']),
    em(bruto, ['municipio']),
  );
}
