import type { Modo } from '../lib/modo';

/** Fonte única das rotas do app. Use estas constantes em `<Link>`/`navigate`. */
export const paths = {
  login: '/login',
  /**
   * Cadastro público da empresa (Recepção, T9b) — irmã de `/login`, fora do
   * namespace protegido `/empresa/*`. Evita `/empresa/cadastro`: aquele
   * prefixo é o namespace PROTEGIDO (`empresaPainel`…`empresaPessoas`, atrás
   * de `ProtectedRoute` + `RequerModoEmpresa`), e misturar rota pública com
   * protegida no mesmo prefixo é o mesmo erro que a guarda de modo existe
   * para evitar do outro lado.
   */
  cadastroEmpresa: '/cadastro-empresa',
  gastos: '/gastos',
  carteira: '/carteira',
  metas: '/metas',
  /** Carteira de investimentos (Fase 7b): posições, cotação e resultado. */
  investir: '/investir',
  analises: '/analises',
  consultor: '/consultor',
  /** Ajustes: gerenciar contas e categorias. Rota protegida, fora da bottom nav. */
  ajustes: '/ajustes',
  /** Aterrissagem do Web Share Target (boleto compartilhado). Protegida, sem nav. */
  compartilhar: '/compartilhar',
  /**
   * Onboarding pós-cadastro (nome, CPF, empresa). Protegida — atrás
   * do gate de MFA — e fora da casca de navegação. Só aparece para quem acabou
   * de criar conta; ver o gate em `lib/onboarding.ts`.
   */
  onboarding: '/onboarding',
  /**
   * Gate da troca obrigatória de senha (Task 8). Só é alcançada pelo redirect
   * do `ProtectedRoute` quando `perfis.senha_provisoria` é verdadeiro — DEPOIS
   * do gate de sessão, MFA e porta (ver o cabeçalho de `ProtectedRoute.tsx`).
   * `DialogoCriarFuncionario.tsx` promete essa troca ao admin; o tripwire em
   * `tests/promessa-troca-senha.spec.ts` amarra a promessa a esta chave.
   */
  trocarSenha: '/trocar-senha',
  /** Rota temporária: showcase do design-system (removível na integração final). */
  showcase: '/__showcase',
  /** Rota temporária de DEV: preview da aba Gastos com dados mock, sem auth/realtime. */
  previewGastos: '/__preview/gastos',
  /** Rota temporária de DEV: preview da aba Carteira com dados mock, sem auth/realtime. */
  previewCarteira: '/__preview/carteira',
  /** Rota temporária de DEV: preview da aba Metas com dados mock, sem auth/realtime. */
  previewMetas: '/__preview/metas',
  /**
   * Rota temporária de DEV: `MetasPage`, mesmo componente de `previewMetas`,
   * mas com `ehPessoal: false` — como um membro de empresa vê a tela depois
   * de trocar o espaço ativo (Task 11, migration 0038, microprocesso 1.2).
   * Sem sessão/realtime, igual às outras `__preview`.
   */
  previewMetasEmpresa: '/__preview/metas-empresa',
  /** Rota temporária de DEV: preview da aba Investir com dados mock, sem auth/realtime. */
  previewInvestir: '/__preview/investir',
  /** Rota temporária de DEV: preview da aba Análises com dados mock, sem auth/realtime. */
  previewAnalises: '/__preview/analises',
  /**
   * Rota temporária de DEV: a MESMA `AnalisesPage`, mas com `ehPessoal: false`
   * — como um membro de empresa vê a tela depois de trocar o espaço ativo
   * (Task 12, microprocesso `2.4`). Mesmo padrão de `previewMetasEmpresa`
   * (Task 11): a tela não tem aba própria no Volt Empresa, é `/analises` do
   * app pessoal vista com outro espaço ativo.
   */
  previewAnalisesEmpresa: '/__preview/analises-empresa',
  /** Rota temporária de DEV: preview da aba Consultor, sem auth/realtime. Existe
   *  para o teste do ditado por voz alcançar o Composer sem sessão. */
  previewConsultor: '/__preview/consultor',
  /** Volt Empresa (spec 2026-08-15). Só alcançáveis pela porta de empresa. */
  empresaPainel: '/empresa',
  /**
   * Lançamentos (Task 7) — a máquina que alimenta A pagar, A receber,
   * Conferência, DRE e Painel: cria e edita as transações da empresa via os
   * MESMOS componentes do app pessoal (`ListaGastos`, `AddGastoDialog`,
   * `FiltrosGastos`, `useGastosData`), não a `GastosPage` inteira (aquela é
   * acoplada ao conceito FLUXO). Entre `empresaPainel` e `empresaPagar` na
   * navegação — ver `AppShellEmpresa.tsx`.
   */
  empresaLancamentos: '/empresa/lancamentos',
  empresaPagar: '/empresa/pagar',
  empresaReceber: '/empresa/receber',
  empresaConciliacao: '/empresa/conciliacao',
  /**
   * Pendências (Task 3) — funde A pagar/A receber/Conferência num item só,
   * com sub-abas (`?aba=pagar|receber|conferir`). As três rotas ANTIGAS
   * acima viraram redirects pra cá na Task 4, que também apagou
   * `TitulosPage.tsx`/`ConferenciaPage.tsx`.
   */
  empresaPendencias: '/empresa/pendencias',
  /**
   * Contas (Task 8, microprocessos `12.4`–`12.5` — ver
   * `docs/MAPA-DE-PROCESSOS.md`) — a lista de contas bancárias/caixa da
   * empresa, reusando `CartaoConta` (`features/carteira/components`) e os
   * hooks `useContas`/`useTransacoes` já existentes. Sem recorte por
   * permissão: toda pessoa da empresa vê onde o dinheiro está. Só a LISTA
   * nesta task — criar/editar/apagar conta é a Task 9.
   */
  empresaContas: '/empresa/contas',
  /**
   * Comercial (fase 1 de Comercial, 03/09/2026) — a 10ª aba. Carteira de
   * clientes (`4.1`) e funil de oportunidades (`4.2`/`4.7`), o setor 4 do
   * `docs/MAPA-DE-PROCESSOS.md`, que não tinha cobertura nenhuma. Duas
   * sub-abas em `?aba=`, default `oportunidades`.
   */
  empresaComercial: '/empresa/comercial',
  /**
   * Vendas (fase 1 de Vendas, 04/09/2026) — a 11ª aba. Pedido que nasce de uma
   * oportunidade `ganho`, com itens, desconto sob alçada e, ao ser aprovado,
   * uma conta a receber por parcela em `transacoes` — o setor 5 do
   * `docs/MAPA-DE-PROCESSOS.md`. Uma sub-aba em `?aba=`, default `pedidos`.
   */
  empresaVendas: '/empresa/vendas',
  /**
   * Contratos (fase 1 de Contratos, setor 6 do `docs/MAPA-DE-PROCESSOS.md`) —
   * a 12ª aba. Aba própria, não sub-aba de Vendas: o contrato nasce sem
   * pedido em metade dos casos, sobrevive à venda por anos e é lido por
   * Faturamento (spec §9.1). A MESMA aba serve a fase 2 (que só acrescenta
   * seção à ficha e selo à lista).
   */
  empresaContratos: '/empresa/contratos',
  /**
   * Faturamento (fase Faturamento, setor 10 do `docs/MAPA-DE-PROCESSOS.md`) —
   * a 13ª aba. Apuração do período por vencimento (`10.2`), agrupada por
   * CLIENTE (N5), com o diálogo de emissão que traz a prévia (total, pro
   * rata, títulos que vão nascer e as parcelas do pedido que a D3 vai
   * apagar) antes de confirmar. Nasce funcional — sem `emDesenvolvimento`.
   */
  empresaFaturamento: '/empresa/faturamento',
  empresaDre: '/empresa/dre',
  /**
   * Análises (Task 16, microprocessos `2.4`–`2.6`) — a ÚNICA tela do Volt
   * Empresa que não é fotografia do mês ativo: mostra uma janela (3/6/12
   * meses) de tendência. Entre DRE e Orçamento na navegação (apurar →
   * analisar → planejar).
   */
  empresaAnalises: '/empresa/analises',
  /**
   * Orçamento por centro de custo (microprocesso `2.6`, ver
   * `docs/MAPA-DE-PROCESSOS.md`) — aba própria desde a Task 14. Reverte o
   * Ruling 12 (o controlador havia posto o comparativo dentro de
   * `empresaDre`); o dono escolheu a aba em 23/08, e o mapa dá razão a ele:
   * `2.6` não pertence a `2.3` (DRE gerencial).
   */
  empresaOrcamento: '/empresa/orcamento',
  empresaConsultor: '/empresa/consultor',
  empresaPessoas: '/empresa/pessoas',
  /**
   * Perfil da própria pessoa (fase Perfil, 02/09/2026, microprocesso `14.2`)
   * — aberto pelo item "Perfil" do menu do avatar, FORA de
   * `itensDeNavegacao.ts`: não é aba, é a pessoa olhando para si.
   */
  empresaPerfil: '/empresa/perfil',
  /**
   * Parâmetros fiscais da empresa (fase Fiscal, microprocesso `11.1`, T10) —
   * sub-rota de `empresaPerfil`, alcançada por um CARTÃO em `/empresa/perfil`
   * ("Fiscal da empresa"), NÃO por `itensDeNavegacao.ts`: parametrização
   * fiscal é ato do contador, não rotina diária — não tem lista, não tem
   * filtro por período, ninguém a abre duas vezes por mês (spec §8.1). A
   * vigência em vigor, o histórico (append-only) e o bloco "Simular"
   * (`previa_fiscal`) antes de gravar.
   */
  empresaPerfilFiscal: '/empresa/perfil/fiscal',
  /**
   * Configuração do suporte (fase Suporte, microprocesso `8.2`, T9) —
   * sub-rota de `empresaPerfil`, alcançada por um CARTÃO em `/empresa/perfil`
   * ("Suporte da empresa"), NÃO por `itensDeNavegacao.ts`: configurar
   * calendário, feriados, política de SLA e hora avulsa é ato raro, molde de
   * `empresaPerfilFiscal`.
   */
  empresaPerfilSuporte: '/empresa/perfil/suporte',
  /**
   * Suporte (fase Suporte, setor 8 do `docs/MAPA-DE-PROCESSOS.md`, T10) — a
   * 14ª aba. A fila de chamados (`8.3`) com filtro por status efetivo,
   * prioridade, responsável e estado de SLA, ordenada por "vence primeiro";
   * a ficha do chamado abre na MESMA página por `?chamado=<id>` (T11). Ao
   * FIM do grupo `operacao`, logo depois de "Faturamento", pelo mesmo
   * motivo das abas anteriores: nenhum item existente muda de posição.
   */
  empresaSuporte: '/empresa/suporte',
  /** Preview de DEV da aba Suporte (fase Suporte), sem sessão. Igual às outras `__preview`. */
  previewEmpresaSuporte: '/__preview/empresa-suporte',
  /** Preview de DEV da página de Perfil (Volt Empresa), sem sessão. Igual às outras `__preview`. */
  previewEmpresaPerfil: '/__preview/empresa-perfil',
  /** Preview de DEV da casca de empresa, sem sessão. Igual às outras `__preview`. */
  previewEmpresa: '/__preview/empresa',
  /** Preview de DEV da tela de Pessoas (Volt Empresa), sem sessão. Igual às outras `__preview`. */
  previewEmpresaPessoas: '/__preview/empresa-pessoas',
  /** Preview de DEV da aba A pagar (Volt Empresa, Task 3), sem sessão. Igual às outras `__preview`. */
  previewEmpresaPagar: '/__preview/empresa-pagar',
  /** Preview de DEV da aba A receber (Volt Empresa, Task 3), sem sessão. Igual às outras `__preview`. */
  previewEmpresaReceber: '/__preview/empresa-receber',
  /** Preview de DEV da aba Conferência (Volt Empresa, Task 4), sem sessão. Igual às outras `__preview`. */
  previewEmpresaConferencia: '/__preview/empresa-conferencia',
  /** Preview de DEV da aba Pendências (Volt Empresa, Task 3), sem sessão. Igual às outras `__preview`. */
  previewEmpresaPendencias: '/__preview/empresa-pendencias',
  /** Preview de DEV da aba Contas (Volt Empresa, Task 8), sem sessão. Igual às outras `__preview`. */
  previewEmpresaContas: '/__preview/empresa-contas',
  /** Preview de DEV da aba Comercial (fase 1 de Comercial), sem sessão. Igual às outras `__preview`. */
  previewEmpresaComercial: '/__preview/empresa-comercial',
  /** Preview de DEV da aba Vendas (fase 1 de Vendas), sem sessão. Igual às outras `__preview`. */
  previewEmpresaVendas: '/__preview/empresa-vendas',
  /** Preview de DEV da aba Contratos (fase 1 de Contratos), sem sessão. Igual às outras `__preview`. */
  previewEmpresaContratos: '/__preview/empresa-contratos',
  /** Preview de DEV da aba Faturamento (fase Faturamento), sem sessão. Igual às outras `__preview`. */
  previewEmpresaFaturamento: '/__preview/empresa-faturamento',
  /** Preview de DEV da aba DRE (Volt Empresa, Task 5), sem sessão. Igual às outras `__preview`. */
  previewEmpresaDre: '/__preview/empresa-dre',
  /** Preview de DEV da aba Orçamento (Volt Empresa, Task 14), sem sessão. Igual às outras `__preview`. */
  previewEmpresaOrcamento: '/__preview/empresa-orcamento',
  /** Preview de DEV da aba Análises (Volt Empresa, Task 16), sem sessão. Igual às outras `__preview`. */
  previewEmpresaAnalises: '/__preview/empresa-analises',
  /** Preview de DEV da aba Lançamentos (Volt Empresa, Task 7), sem sessão. Igual às outras `__preview`. */
  previewEmpresaLancamentos: '/__preview/empresa-lancamentos',
  /**
   * Preview de DEV da aba Hierarquia (Volt Empresa, Task 7) — as três abas
   * (Pessoas | Cargos | Setores), sem sessão. Igual às outras `__preview`.
   * Mesma casca que `previewEmpresaPessoas` renderiza desde a Task 7 (as duas
   * apontam para `HierarquiaPage`) — mantida separada porque os testes que já
   * existiam antes desta task (`criar-funcionario*.spec.ts`) navegam para
   * `previewEmpresaPessoas` por nome, e não deveriam precisar mudar por causa
   * de uma reforma que não muda o comportamento deles.
   */
  previewEmpresaHierarquia: '/__preview/empresa-hierarquia',
  /** Preview de DEV do login da empresa (Recepção, T9b), sem sessão. Igual às outras `__preview`. */
  previewEmpresaLogin: '/__preview/empresa-login',
  /** Preview de DEV do cadastro da empresa (Recepção, T9b), sem sessão. */
  previewEmpresaCadastro: '/__preview/empresa-cadastro',
  /**
   * Preview de DEV da camada de primeiro acesso ("A primeira pessoa"), sem
   * sessão. Igual às outras `__preview`. No app de verdade essa camada aparece
   * UMA vez na vida da conta, em cima da casca — sem esta rota, a única forma de
   * a suíte olhar para ela seria recriar uma empresa a cada teste.
   */
  previewEmpresaPrimeiraPessoa: '/__preview/empresa-primeira-pessoa',
} as const;

export type Path = (typeof paths)[keyof typeof paths];

/**
 * Raiz de cada porta (Task 9a) — para onde a pessoa vai depois de entrar (login,
 * rota-índice `/`, catch-all) e para onde `TrocarSenhaPage` devolve quem já não
 * precisa mais trocar a senha.
 *
 * Existia UMA cópia inline em `TrocarSenhaPage.tsx:67` e nenhuma nas outras três
 * telas — resultado: login e rota-índice mandavam toda conta para `/gastos`
 * fixo, e uma conta de trabalho (sem espaço pessoal, 0026) nunca voltava ao
 * painel dela. Extraído para cá — a raiz de cada porta é sobre ROTA, não sobre
 * a regra de negócio do modo (`lib/modo.ts`) — para os quatro lugares
 * consumirem a MESMA função em vez de arriscar uma quarta cópia divergente
 * (ver a dívida já registrada na T8: "a regra 'não confirmei' está DUPLICADA").
 */
export function raizDoModo(modo: Modo): Path {
  return modo === 'empresa' ? paths.empresaPainel : paths.gastos;
}
