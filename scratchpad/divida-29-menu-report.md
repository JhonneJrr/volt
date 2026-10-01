# Dívida 29 — teste do botão Menu morto durante `aindaResolvendoNav`

## Status: DONE

## Commit
`de54649` — "test(empresa): prova que o botao Menu da Topbar funciona durante
aindaResolvendoNav (divida 29)"

Arquivos:
- `app/tests/visual-empresa/topbar-durante-resolucao-nav.spec.ts` (novo)
- `docs/ROADMAP-EMPRESA.md` (dívida 29 atualizada)

Nenhum código de produto foi tocado.

## O que o teste faz

Segura a RPC `espacos_onde_posso` num portão (mesmo padrão de
`cadastro-pendente.spec.ts`) enquanto `espacos`/`perfis` resolvem normal com
uma empresa não-pessoal já na lista — isso isola `aindaResolvendoNav = true`
sem prender mais nada.

Prova as duas pontas do fix (`AppShellEmpresa.tsx:596`,
`aoAbrirNavegacao={semNavegacao ? undefined : () => setGavetaAberta(true)}`):

1. Durante a janela: `[data-nav-empresa]` ausente (âncora positiva: "Painel"
   visível na Topbar, confirmando que o ramo "app funcionando" está montado —
   não outro ramo sem topbar) e **nenhum** botão "Abrir navegação" no DOM
   (nem na Topbar, nem no fallback da casca).
2. Depois de liberar o portão: a nav nasce com 9 itens e o botão "Abrir
   navegação" reaparece e abre a Gaveta de verdade (mesma asserção
   `toBeInViewport()` que `nav-gaveta.spec.ts` usa).

Verifiquei que o teste pega a regressão de verdade: revertei manualmente a
guarda para `aoAbrirNavegacao={() => setGavetaAberta(true)}` (sem
`semNavegacao ? undefined :`), rodei o teste sozinho e ele foi para vermelho
(`Expected: 0, Received: 1`); restaurei a linha original e reconferi que
`git diff` no arquivo de produto ficou vazio antes de seguir.

## Nota sobre a redação do brief

O brief original assumia que, durante `aindaResolvendoNav`, o botão "Menu"
continuava renderizado e precisava "responder" ao clique. Lendo o código e o
commit `ac71729` que introduziu o fix, a correção real é a OPOSTA: antes do
fix o botão renderizava e o clique era morto (não abria nada, porque
`<NavEmpresa>`/véu já estavam suprimidos por `semNavegacao`); o fix faz o
botão **não renderizar** nessa janela (`aoAbrirNavegacao` vira `undefined`),
em vez de existir e não fazer nada. Escrevi o teste para a versão real do
comportamento (ausência do botão, não um clique respondido) e documentei o
raciocínio no cabeçalho do spec — a intenção da dívida (provar que o Important
4 está coberto) é a mesma, só a forma da prova mudou para bater com o código.

## Testes rodados

- `npx playwright test --project=visual-empresa topbar-durante-resolucao-nav.spec.ts`
  — 1 passed (rodado sozinho, e de novo depois de restaurar o fix).
- Reversão manual da guarda (`AppShellEmpresa.tsx:596`) + mesmo teste sozinho
  — 1 failed, confirmando que o teste detecta a regressão; guarda restaurada
  em seguida (`git diff` limpo).
- `npx playwright test --project=visual-empresa` (suíte inteira) — 472 passed,
  1 failed (`arrastar-hierarquia.spec.ts:603`, teste de drag-and-drop por
  teclado, não relacionado). Essa rodada coincidiu com uma segunda instância
  duplicada do mesmo comando rodando em paralelo (erro meu de operação, não
  do ambiente) — exatamente a contenção que o `CLAUDE.md` já documenta como
  falso positivo. Re-rodei **só** esse arquivo isolado
  (`npx playwright test --project=visual-empresa arrastar-hierarquia`) e os
  20 testes passaram, confirmando que a falha foi ambiental, não regressão da
  minha mudança.
- `npm run lint` — exit 0, 0 avisos `jsx-a11y`, nada do arquivo novo na saída
  (só os avisos pré-existentes de outras partes do app).
- `npm run build` (via pre-commit hook) — passou.

## Resumo de uma linha

Teste novo isolado passou (2x, incluindo prova de detecção de regressão),
suíte completa 472/473 com a 1 falha confirmada como flake ambiental
(re-rodada isolada 20/20 verde), lint e build verdes; commit `de54649`.
