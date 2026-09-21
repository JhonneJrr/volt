/**
 * O tradutor de erro da fase Contas (`12.1`/`12.3`/`12.4`/`12.5`), em módulo
 * PRÓPRIO — SEM `import { supabase }` — de propósito: é PURO, e mora fora de
 * `services/titulos.ts` só para ficar testável no projeto `unit` (Node puro;
 * um módulo que importa `../supabase` explode no import por causa de
 * `import.meta.env`). Molde de `services/suporteErros.ts`.
 *
 * 🔴 `22023`, `55000` e `42501` saem PRONTOS **quando vêm de uma RPC** desta
 * fase (`baixar_titulo`/`estornar_baixa` da `0067`; conciliação, cartão e
 * transferência da `0068`): todo `raise exception` dessas funções é escrito
 * para humano. ⚠️ Isso NÃO vale para CRUD direto em tabela: o `42501` de um
 * `WITH CHECK` de policy é o texto cru do Postgres, em inglês ("new row
 * violates row-level security policy ..."), e o `PGRST116` é do PostgREST.
 * Por isso fornecedores (CRUD) tem tradutor próprio, `fornecedoresErros.ts`.
 *
 * Os que **não** saem prontos nem das RPCs são os do Postgres cru:
 * - `23505` — decidido pelo NOME da constraint: `uq_titulo_baixas_fitid` (0067,
 *   reimportar o mesmo extrato) e `uq_conciliacoes_aberta` (0068, segunda
 *   conciliação aberta na mesma conta, se a corrida passar da guarda da RPC)
 *   têm frases diferentes; outra unicidade cai numa frase neutra;
 * - `23001`/`23503` do `on delete restrict` — 🔴 **os dois códigos**, porque o
 *   PGlite é PG 18.3 e a produção é 17.6.
 *
 * `P0002` e `RETORNO_VAZIO` são de `lib/`, não do banco (ver `ErroDeTitulo`).
 */

/** Código de `ErroDeTitulo` quando uma RPC respondeu sucesso sem o resultado esperado. */
export const RETORNO_VAZIO = 'RETORNO_VAZIO';

/**
 * Erro de domínio levantado em `lib/` sem ir ao banco. Tem `code` como os
 * erros do supabase-js, para `traduzirErroDeTitulo` tratá-lo pelo mesmo
 * caminho. Usos: `P0002` em `estornarUltimaBaixa` (nenhuma ou mais de uma
 * baixa) e `RETORNO_VAZIO` nos mapeadores de `financeiroLinhas.ts`.
 */
export class ErroDeTitulo extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'ErroDeTitulo';
    this.code = code;
  }
}

function texto(erro: unknown, campo: string): string {
  return typeof erro === 'object' && erro !== null && campo in erro
    ? String((erro as Record<string, unknown>)[campo] ?? '')
    : '';
}

/**
 * T22 rodada 1 (M8): TODO texto que chega à tela é pt-BR COM ACENTO. As RPCs
 * da 0067/0068 levantam as mensagens em ASCII (migration é ASCII puro, regra
 * do projeto), então as conhecidas são reescritas aqui, pela mensagem EXATA.
 * Mensagem desconhecida continua saindo como veio — nunca some.
 */
const MENSAGENS_DO_BANCO: Record<string, string> = {
  'a baixa e de outro espaco que o titulo': 'A baixa é de outro espaço que o título.',
  //  A MESMA frase do banco vem de DUAS RPCs: `estornar_baixa` (0067) e, desde a
  // 0069, `baixar_titulo` -- de proposito, para as duas terem a mesma fronteira.
  // O tradutor so enxerga o texto, entao a frase em pt-BR tem de servir aos dois.
  'a conciliacao de uma das contas ja foi fechada nesta data':
    'A conciliação de uma das contas já foi fechada nesta data: não dá para lançar nada nela nesse dia.',
  'a conciliacao desta conta ja foi fechada nesta data':
    'A conciliação desta conta já foi fechada nesta data: não dá para dar baixa nem estornar baixa nela.',
  'a conta e de outro espaco que o titulo': 'A conta é de outro espaço que o título.',
  //  0069 -- `gerar_fatura_de_cartao`: o ciclo pedido ja foi pago.
  'a fatura deste ciclo ja foi paga e nao se gera de novo': 'A fatura deste ciclo já foi paga e não se gera de novo.',
  'a fatura de um cartao nao e paga com outro cartao': 'A fatura de um cartão não é paga com outro cartão.',
  //  0069 -- data futura nao e baixa nem transferencia (`hoje_no_espaco`).
  'a baixa nao pode ter data futura': 'A baixa não pode ter data futura.',
  'a transferencia nao pode ter data futura': 'A transferência não pode ter data futura.',
  'baixa exige titulo, valor e conta': 'A baixa exige título, valor e conta.',
  //  0067:186 -- o gatilho de contenção, quando um campo obrigatório chega nulo.
  'baixa com campo obrigatorio nulo: titulo, conta, valor, data ou desconto':
    'A baixa chegou sem um campo obrigatório: título, conta, valor, data ou desconto.',
  'baixa inexistente': 'Esta baixa não existe mais. Recarregue a página.',
  'cartao de espaco pessoal nao emite fatura nesta fase': 'Cartão do espaço pessoal não emite fatura nesta fase.',
  'conciliacao exige conta, data e saldo do banco': 'A conciliação exige conta, data e saldo do banco.',
  'conciliacao exige escopo de empresa inteira':
    'Conciliar exige ver a empresa inteira: com a visão de um setor, o saldo sairia recortado.',
  'conciliacao inexistente': 'Esta conciliação não existe mais. Recarregue a página.',
  'conta de espaco pessoal nao concilia nesta fase': 'Conta do espaço pessoal não concilia nesta fase.',
  'conta inexistente': 'Esta conta não existe mais. Recarregue a página.',
  'espaco pessoal nao transfere entre contas nesta fase': 'O espaço pessoal não transfere entre contas nesta fase.',
  'esta conciliacao ja foi fechada': 'Esta conciliação já foi fechada.',
  'esta conta nao e um cartao de credito': 'Esta conta não é um cartão de crédito.',
  'esta fatura ja foi paga': 'Esta fatura já foi paga.',
  //  0069 -- gatilho de `transacoes`: titulo com baixa nao troca de tipo.
  'este titulo ja tem baixa no caixa: o tipo nao muda mais. Estorne as baixas antes de inverter entrada e saida.':
    'Este título já tem baixa no caixa: o tipo não muda mais. Estorne as baixas antes de inverter entrada e saída.',
  'estorno exige a baixa': 'O estorno exige a baixa.',
  'fatura de cartao exige conta e referencia': 'A fatura do cartão exige conta e data de referência.',
  'fatura de cartao inexistente': 'Esta fatura não existe mais. Recarregue a página.',
  'fatura sem valor a pagar': 'Esta fatura não tem valor a pagar.',
  'fechamento exige a conciliacao': 'O fechamento exige a conciliação.',
  'ja existe uma conciliacao aberta para esta conta': 'Já existe uma conciliação aberta para esta conta.',
  'o cartao ainda nao tem dia de fechamento e vencimento': 'O cartão ainda não tem dia de fechamento e de vencimento.',
  'origem e destino sao a mesma conta': 'Origem e destino são a mesma conta.',
  'origem e destino sao de espacos diferentes': 'Origem e destino são de espaços diferentes.',
  'pagamento exige fatura, conta de origem e data': 'O pagamento exige fatura, conta de origem e data.',
  'sem permissao para baixar titulo': 'Você não tem permissão para dar baixa neste título.',
  'sem permissao para conciliar banco': 'Você não tem permissão para conciliar com o banco.',
  'sem permissao para estornar baixa': 'Você não tem permissão para estornar esta baixa.',
  'sem permissao para lancar neste espaco': 'Você não tem permissão para lançar nesta empresa.',
  'titulo de espaco pessoal nao recebe baixa nesta fase': 'Título do espaço pessoal não recebe baixa nesta fase.',
  'titulo inexistente': 'Este título não existe mais. Recarregue a página.',
  //  0069 -- a perna do nulo do gatilho de valor e tipo.
  'titulo sem valor ou sem tipo': 'O título precisa de valor e de tipo.',
  'transferencia exige origem, destino, valor e data': 'A transferência exige origem, destino, valor e data.',
  'transferencia exige valor positivo': 'A transferência exige valor maior que zero.',
};

/** `baixa de 400.00 excede o saldo do titulo` — número no meio. */
const EXCEDE_O_SALDO = /^baixa de (.+) excede o saldo do titulo$/;

/** 0069 -- `este titulo ja tem R$ 400.00 baixados: o valor nao pode ficar abaixo disso. ...` */
const ABAIXO_DO_BAIXADO =
  /^este titulo ja tem R\$ (.+) baixados: o valor nao pode ficar abaixo disso\. Estorne uma baixa antes de reduzir o titulo\.$/;

/** 0069 -- `ja existe fatura deste cartao fechada em 2026-09-10 cobrindo este periodo -- ...` */
const FATURA_SOBREPOSTA =
  /^ja existe fatura deste cartao fechada em (.+) cobrindo este periodo -- o dia de fechamento mudou; confira antes de gerar$/;

/** O banco manda o `numeric` cru (`400.00`); a tela mostra dinheiro em pt-BR. */
function emReais(cru: string): string {
  const n = Number(cru);
  return Number.isFinite(n)
    ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n)
    : cru;
}

/** O banco manda a data em ISO (`2026-09-10`); fora desse formato ela sai como veio. */
function emDataBr(crua: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(crua);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : crua;
}

function acentuar(bruta: string): string {
  const exata = MENSAGENS_DO_BANCO[bruta.trim()];
  if (exata) return exata;
  const excede = EXCEDE_O_SALDO.exec(bruta.trim());
  if (excede) return `A baixa de ${emReais(excede[1])} passa do saldo do título.`;
  const abaixo = ABAIXO_DO_BAIXADO.exec(bruta.trim());
  if (abaixo) {
    return `Este título já tem ${emReais(abaixo[1])} baixados: o valor não pode ficar abaixo disso. Estorne uma baixa antes de reduzir o título.`;
  }
  const sobreposta = FATURA_SOBREPOSTA.exec(bruta.trim());
  if (sobreposta) {
    return `Já existe uma fatura deste cartão fechada em ${emDataBr(sobreposta[1])} cobrindo este período: o dia de fechamento mudou. Confira antes de gerar.`;
  }
  return bruta;
}

export function traduzirErroDeTitulo(erro: unknown): string {
  const codigo = texto(erro, 'code');
  const bruta = texto(erro, 'message');

  if (codigo === '23505') {
    //  O PostgREST põe o nome da constraint na `message` (e às vezes em
    //  `details`): é ele que diz QUAL unicidade foi violada.
    const onde = `${bruta} ${texto(erro, 'details')}`;
    if (onde.includes('uq_titulo_baixas_fitid')) return 'Este lançamento do extrato já foi conciliado antes.';
    if (onde.includes('uq_conciliacoes_aberta')) return 'Já existe uma conciliação aberta para esta conta.';
    return 'Este registro já existe. Recarregue a página e confira.';
  }
  if (codigo === '23001' || codigo === '23503') {
    return 'Este título tem baixa registrada e não pode ser removido.';
  }
  if (codigo === '40001') return 'Alguém mexeu nisto agora há pouco. Tente de novo.';
  if (codigo === RETORNO_VAZIO) {
    //  NÃO é "tente de novo": a escrita pode ter acontecido (baixa, pagamento).
    return 'O servidor não devolveu o resultado esperado. Recarregue a página e confira antes de repetir.';
  }
  if (bruta.trim() !== '') return acentuar(bruta);
  return 'Não foi possível concluir agora. Tente de novo.';
}

/**
 * O erro é a VIOLAÇÃO DO FITID (`uq_titulo_baixas_fitid`, 0067)? — a linha do
 * extrato já virou baixa nesta conta (T22, ruling R4). A tela usa isto para
 * marcar a linha como "já conciliada" em vez de oferecê-la de novo; a frase
 * que a pessoa lê continua sendo a de `traduzirErroDeTitulo`.
 */
export function ehFitidJaConciliado(erro: unknown): boolean {
  if (texto(erro, 'code') !== '23505') return false;
  return `${texto(erro, 'message')} ${texto(erro, 'details')}`.includes('uq_titulo_baixas_fitid');
}
