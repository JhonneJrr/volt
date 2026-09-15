import { lazy } from 'react';

/**
 * `HierarquiaPage` já embrulhada em `lazy()`, num arquivo que não exporta mais
 * nada — mesmo padrão de `features/investir/lazy.ts` (ver o comentário lá
 * para o motivo completo: declarar mais uma `lazy()` diretamente em
 * `router.tsx` custaria um aviso novo de `react(only-export-components)`, e
 * o barril `features/empresa/index.ts` reexporta de forma ESTÁTICA — importar
 * dele traria o chunk inteiro junto e mataria o code-splitting).
 *
 * ── Achado da revisão da T7 (Importante 3) ──────────────────────────────────
 * `PessoasPage` nasceu importada direto em `router.tsx`, fora de `lazy()` —
 * decisão explícita para não mexer no baseline de lint. Isso ignorava o custo
 * maior: o pacote PRINCIPAL passou a carregar a tela de Pessoas (e o diálogo
 * de criar funcionário) para TODO usuário do Volt pessoal, que nunca visita
 * `/empresa/*`. A Fase 22 derrubou esse pacote de 1,16 MB para ~314 kB
 * justamente com carregamento por rota — este arquivo devolveu `PessoasPage`
 * a esse regime.
 *
 * ── Task 7 (esta task) ───────────────────────────────────────────────────
 * `paths.empresaPessoas` passa a apontar para a `HierarquiaPage` (o casco de
 * três abas — Pessoas | Cargos | Setores), que renderiza `PessoasPage` como a
 * PRIMEIRA aba, importada DIRETO (não `lazy()` de novo) dentro dela: o limite
 * de code-splitting continua no mesmo lugar (a rota), só o componente que a
 * ocupa mudou. Nenhuma rota nova nasceu, nenhum item de navegação novo aqui
 * (`AppShellEmpresa.tsx` seguia com os mesmos 7 itens neste ponto — a fase
 * "vistas e centro de custo" foi quem trouxe o 8º, "Lançamentos";
 * `empresa-shell.spec.ts` crava o número vigente a cada momento).
 */
export const HierarquiaPage = lazy(() =>
  import('./pages/HierarquiaPage').then((m) => ({ default: m.HierarquiaPage })),
);

/**
 * `PendenciasPage` (Task 3) — serve `empresaPendencias`. Absorve as três
 * telas que existiam antes (`TitulosPage`, parametrizada por `tipo`, e
 * `ConferenciaPage`) num item só de sub-abas; a Task 4 apagou as duas e
 * trocou as rotas antigas por redirects pra cá. Mesmo raciocínio de
 * code-splitting de `HierarquiaPage` acima: fora do barril estático, `lazy()`
 * próprio.
 */
export const PendenciasPage = lazy(() =>
  import('./pages/PendenciasPage').then((m) => ({ default: m.PendenciasPage })),
);

/**
 * `DrePage` (Task 5) — serve `empresaDre`. Mesmo raciocínio de code-splitting
 * de `HierarquiaPage`/`TitulosPage`/`ConferenciaPage` acima: fora do barril
 * estático, `lazy()` próprio.
 */
export const DrePage = lazy(() => import('./pages/DrePage').then((m) => ({ default: m.DrePage })));

/**
 * `OrcamentoPage` (Task 14) — serve `empresaOrcamento`. Aba nova: até esta
 * task `OrcadoXRealizado` renderizava dentro de `DrePage` (Ruling 12,
 * revertido pelo dono em 23/08). Mesmo raciocínio de code-splitting das
 * páginas acima: fora do barril estático, `lazy()` próprio.
 */
export const OrcamentoPage = lazy(() =>
  import('./pages/OrcamentoPage').then((m) => ({ default: m.OrcamentoPage })),
);

/**
 * `PainelPage` (Task 6) — serve `empresaPainel`, a rota-índice do Volt
 * Empresa (a primeira tela que o cliente vê ao entrar). Mesmo raciocínio de
 * code-splitting de `HierarquiaPage`/`TitulosPage`/`ConferenciaPage`/`DrePage`
 * acima: fora do barril estático, `lazy()` próprio.
 */
export const PainelPage = lazy(() => import('./pages/PainelPage').then((m) => ({ default: m.PainelPage })));

/**
 * `LancamentosPage` (Task 7) — serve `empresaLancamentos`. Mesmo raciocínio de
 * code-splitting das páginas acima: fora do barril estático, `lazy()` próprio.
 */
export const LancamentosPage = lazy(() =>
  import('./pages/LancamentosPage').then((m) => ({ default: m.LancamentosPage })),
);

/**
 * `ContasPage` (Task 8) — serve `empresaContas`. Aba nova: lista as contas da
 * empresa (`CartaoConta`, reaproveitado de `features/carteira`) com o saldo
 * derivado das transações. Mesmo raciocínio de code-splitting das páginas
 * acima: fora do barril estático, `lazy()` próprio.
 */
export const ContasPage = lazy(() =>
  import('./pages/ContasPage').then((m) => ({ default: m.ContasPage })),
);

/**
 * `AnalisesEmpresaPage` (Task 16) — serve `empresaAnalises`. Aba nova: a
 * única tela de empresa que mostra uma JANELA (3/6/12 meses) em vez do mês
 * ativo. Mesmo raciocínio de code-splitting das páginas acima: fora do
 * barril estático, `lazy()` próprio.
 */
export const AnalisesEmpresaPage = lazy(() =>
  import('./pages/AnalisesEmpresaPage').then((m) => ({ default: m.AnalisesEmpresaPage })),
);

/**
 * `PerfilPage` (fase Perfil, 02/09/2026) — serve `empresaPerfil`. Página
 * própria que substituiu o `PerfilDialog` do menu do avatar. Mesmo regime de
 * code-splitting das páginas acima: fora do barril estático, `lazy()` próprio.
 */
export const PerfilPage = lazy(() => import('./pages/PerfilPage').then((m) => ({ default: m.PerfilPage })));

/**
 * `FiscalPage` (fase Fiscal, microprocesso `11.1`, T10) — serve
 * `empresaPerfilFiscal`, sub-rota de Perfil. Mesmo regime de code-splitting
 * das páginas acima: fora do barril estático, `lazy()` próprio.
 */
export const FiscalPage = lazy(() => import('./pages/FiscalPage').then((m) => ({ default: m.FiscalPage })));

/**
 * `SuporteConfigPage` (fase Suporte, microprocesso `8.2`, T9) — serve
 * `empresaPerfilSuporte`, sub-rota de Perfil, molde de `FiscalPage`. Mesmo
 * regime de code-splitting das páginas acima: fora do barril estático,
 * `lazy()` próprio.
 */
export const SuporteConfigPage = lazy(() =>
  import('./pages/SuporteConfigPage').then((m) => ({ default: m.SuporteConfigPage })),
);

/**
 * `ComercialPage` (fase 1 de Comercial, 03/09) — serve `empresaComercial`. Aba
 * nova: carteira de clientes + funil de oportunidades, em duas sub-abas. Mesmo
 * raciocínio de code-splitting das páginas acima: fora do barril estático
 * (`features/empresa/index.ts` reexporta de forma ESTÁTICA e traria o chunk
 * inteiro), `lazy()` próprio.
 */
export const ComercialPage = lazy(() =>
  import('./pages/ComercialPage').then((m) => ({ default: m.ComercialPage })),
);

/**
 * `VendasPage` (fase 1 de Vendas, 04/09) — serve `empresaVendas`. Aba nova:
 * pedido de venda com itens, desconto sob alçada e conta a receber por
 * parcela. Mesmo raciocínio de code-splitting das páginas acima: fora do
 * barril estático (`features/empresa/index.ts` reexporta de forma ESTÁTICA e
 * traria o chunk inteiro), `lazy()` próprio.
 */
export const VendasPage = lazy(() => import('./VendasPage').then((m) => ({ default: m.VendasPage })));

/**
 * `ContratosPage` (fase 1 de Contratos) — serve `empresaContratos`. Aba nova:
 * a lista de contratos, com o seletor de recorte (em andamento/encerrados) e
 * os selos derivados. Mesmo raciocínio de code-splitting das páginas acima:
 * fora do barril estático (`features/empresa/index.ts` reexporta de forma
 * ESTÁTICA e traria o chunk inteiro), `lazy()` próprio.
 */
export const ContratosPage = lazy(() =>
  import('./ContratosPage').then((m) => ({ default: m.ContratosPage })),
);

/**
 * `FaturamentoPage` (fase Faturamento) -- serve `empresaFaturamento`. Aba
 * nova: apuração do período por vencimento, agrupada por cliente, com o
 * diálogo de emissão que traz a prévia (total, pro rata, títulos que vão
 * nascer e as parcelas do pedido que a D3 vai substituir) antes de
 * confirmar. Mesmo raciocínio de code-splitting das páginas acima: fora do
 * barril estático (`features/empresa/index.ts` reexporta de forma ESTÁTICA
 * e traria o chunk inteiro), `lazy()` próprio.
 */
export const FaturamentoPage = lazy(() =>
  import('./FaturamentoPage').then((m) => ({ default: m.FaturamentoPage })),
);

/**
 * `SuportePage` (fase Suporte, setor 8 do mapa, T10) — serve `empresaSuporte`.
 * Aba nova: a fila de chamados (`8.3`), com os dois relógios de SLA por
 * linha, "Abrir chamado" e "Pegar o próximo". Mesmo raciocínio de
 * code-splitting das páginas acima: fora do barril estático
 * (`features/empresa/index.ts` reexporta de forma ESTÁTICA e traria o chunk
 * inteiro), `lazy()` próprio.
 */
export const SuportePage = lazy(() => import('./SuportePage').then((m) => ({ default: m.SuportePage })));
