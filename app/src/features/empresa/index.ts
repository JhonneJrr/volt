export { AppShellEmpresa } from './AppShellEmpresa';
// `PessoasPage` NÃO é reexportada aqui de propósito (achado da revisão da T7,
// Importante 3): este barril é estático, e reexportar traria o chunk inteiro
// junto de quem só quer `AppShellEmpresa` — mataria o code-splitting que
// `./lazy` existe para dar. Importe `PessoasPage` de `features/empresa/lazy`.
