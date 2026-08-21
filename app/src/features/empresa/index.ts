export { AppShellEmpresa } from './AppShellEmpresa';
// `PessoasPage` NÃO é reexportada aqui de propósito (achado da revisão da T7,
// Importante 3): este barril é estático, e reexportar traria o chunk inteiro
// junto de quem só quer `AppShellEmpresa` — mataria o code-splitting que
// `./lazy` existe para dar. Importe `PessoasPage` de `features/empresa/lazy`.

// `LoginEmpresaPage`/`CadastroEmpresaPage` (T9b) SÃO reexportadas aqui, ao
// contrário de `PessoasPage`: são a primeira tela que quem visita
// `volt-empresa.vercel.app` vê (ou a segunda, a um clique), mesmo padrão de
// `LoginPage`/`OnboardingPage` no barril de `features/auth` — ambas eager,
// nunca `lazy()`, porque adiar o carregamento da PRÓPRIA porta de entrada só
// atrasa o primeiro parceiro que a visita, sem ninguém se beneficiar.
export { LoginEmpresaPage } from './pages/LoginEmpresaPage';
export { CadastroEmpresaPage } from './pages/CadastroEmpresaPage';
