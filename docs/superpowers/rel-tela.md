---
tipo: relatorio
fase: "7b — Carteira de investimentos"
parte: "Tela /investir"
data: 2026-08-01
branch: investimentos
---

# Fase 7b — Tela `/investir`

Status: **verde, com UMA decisão do dono pendente** (a barra de navegação a 320px).
Nada aplicado em produção: sem migration, sem deploy de function, sem commit em
`master`.

## O que foi construído

| Arquivo | Papel |
|---|---|
| `app/src/features/investir/pages/InvestirPage.tsx` | Reservatório + 3 StatTiles + aviso de cotação + grade de cards + Leme + diálogos |
| `app/src/features/investir/components/CardAtivo.tsx` | A boia de um ativo: posição, preço médio, preço atual, resultado |
| `app/src/features/investir/components/AddAtivoDialog.tsx` | Criar/editar posição (ticker, nome, classe, quantidade, preço médio) |
| `app/src/features/investir/useInvestirData.ts` | Seam de dados: `useAtivos` + `useCotacoes` + mutações (só via `lib/`) |
| `app/src/features/investir/index.ts` | Porta pública da feature |
| `app/src/routes/paths.ts` | `paths.investir` + `paths.previewInvestir` |
| `app/src/routes/router.tsx` | Rota protegida `/investir` + preview `/__preview/investir` (lazy) |
| `app/src/routes/AppShell.tsx` | A 6ª aba, "Investir" (ícone `TrendingUp`) |
| `app/src/components/fluxo/acoesCriacao.tsx` | Ação `ativo` do Leme ("Novo ativo") |
| `app/src/lib/format.ts` | `parseQuantidade` + `formatQuantidade` (quantidade NÃO é dinheiro) |
| `app/tests/visual/investir.spec.ts` + `helpers/investir.ts` | 6 testes de tela, rede interceptada |
| `app/tests/quantidade-fracionaria.spec.ts` | 5 testes puros da porta de quantidade |

### As três armadilhas do contrato, e onde cada uma foi travada

1. **Centavos inteiros** — todo valor da `lib/investimentos` passa por
   `centavosParaReais` antes do `formatBRL`. Teste: os totais do mock fecham em
   `R$ 8.958,64` investido / `R$ 9.536,83` atual.
2. **`resultadoPct` é base 100** — sempre
   `formatPercent(pct, { base100: true, sinal: true })`. Teste: PETR4 mostra
   `+12,8%`; sem `base100` sairia `+1278,0%`, e a asserção é por regex exata.
3. **Cotação ausente é dita por escrito** — o card ganha "Cotação
   indisponível…", a página ganha um `role="status"` nomeando os tickers, e o
   card **não exibe percentual nenhum** (`expect(card).not.toContainText('%')`).
   Resultado zerado nunca é apresentado como empate de mercado. O preço de cada
   card sai de `precoDeCotacao` (tolera `petr4` ↔ `PETR4`); a variação do dia usa
   a mesma resolução de caixa, num helper comentado.

Cor nunca é o único portador: "Lucro"/"Prejuízo"/"No zero a zero"/"Sem cotação"
aparecem **escritos** no card, no StatTile de Resultado e no delta do Reservatório.

**Quantidade é fracionária** e tem porta própria: `parseQuantidade` não
arredonda. O teste prova por contraste que `parseValorBRL('0,00123456')` devolve
`0` — usar a porta do dinheiro aqui apagaria a posição de cripto em silêncio.

## PORTÃO: a barra com 6 abas

> **RESOLVIDO em 2026-08-01 — o plano B foi executado.** A medição abaixo
> continua valendo, e é ela que reprovou a 6ª aba. A barra voltou a ter 5 itens
> e `/investir` passou a ser alcançada por um card dentro da Carteira. Ver
> [`rel-fixwave.md`](rel-fixwave.md). Nada aqui deve ser lido como "pendente de
> decisão".

**O teste nomeado passa:**
`npx playwright test --project=visual mare.spec.ts -g "overflow"` → **1 passed**
(320, 390 e 1024, inclusive com o Leme aberto).

**Mas ele é cego para o caso, e a medição direta mostra o contrário a 320px.**
`temOverflowHorizontal` lê `document.documentElement.scrollWidth`, e a barra é
`position: fixed` — elemento fixo **não entra no overflow rolável do documento**
no Chrome. Medido item a item (`getBoundingClientRect`) com as 6 abas:

| Largura | `ul` precisa | `ul` tem | Último item ("Consultor") |
|---|---|---|---|
| **320px** | **340px** | **304px** | 288 → **348** — **28px fora da tela** |
| 360px | 344px | 344px | cabe, no limite |
| 390px | 374px | 374px | cabe com folga |

Ou seja: **de ~356px para cima as 6 abas cabem inteiras; a 320px o último rótulo
é cortado.** O documento não rola, então nenhum teste do projeto acusava isso.

**Não forcei nada.** Não apertei fonte, padding nem largura de ícone para
espremer a 6ª aba — isso é decisão de design do dono, não de quem implementa. A
aba está entregue e funcionando; a reversão para o **plano B** (investimentos
como seção dentro de Carteira) é **apagar uma linha** de `NAV_ITEMS` em
`AppShell.tsx` — a rota `/investir` e a tela inteira continuam existindo e
funcionando. O comentário acima de `NAV_ITEMS` registra a medição e esse caminho.

Opções, com o custo medido (deficit de 36px, 6px por item):
- **Plano B**: tirar a aba da barra e linkar a tela de dentro de Carteira.
- **Ajuste de barra**: deixar o rótulo encolher (`min-w-0` + `truncate`) ou
  reduzir o `px-1` dos itens — muda a navegação de TODAS as abas, precisa do olho
  do dono.
- **Aceitar**: 320px é tela de Fold fechado / SE de 1ª geração; de 356px em
  diante está tudo inteiro.

O teste `investir.spec.ts` guarda o portão: conta 6 links, mede overflow de
documento em 320/390/1024 e faz o cheque geométrico por item **de 360px para
cima**, com a medição dos 320px escrita no comentário — para ninguém achar que
foi esquecimento.

## Dois defeitos de INFRAESTRUTURA achados (e corrigidos) no caminho

1. **O servidor de dev da porta 5183 era do worktree `master`.** Um processo
   Vite de 31/07 18:44 rodando de `C:\Users\felip\Documents\app financ\app`
   estava vivo, e `reuseExistingServer` do Playwright o reaproveitava — ou seja,
   **toda a suíte visual desta branch estava medindo o código do master**. A
   primeira execução do portão de overflow (que "passou" com 6 abas) foi feita
   contra 5 abas do master: resultado inválido, refeito depois. Processo
   encerrado; o Playwright agora sobe o servidor deste worktree.
2. **Faltava `.env` neste worktree.** `.env*` é git-ignored, então o worktree
   nasceu sem ele e `lib/supabase.ts` lança na importação — o app não montava e
   **nenhum** teste visual passava aqui. Copiei `app/.env.local` do worktree
   principal (só `VITE_SUPABASE_URL` e a chave **anon**, que é pública e já vai
   no bundle). Confirmado git-ignored: `git check-ignore` → `app/.gitignore:17`.
   Nada de segredo entrou no repositório.

## Portões

| Portão | Resultado |
|---|---|
| `npm run lint` | **35 avisos**, 0 `jsx-a11y`, 0 em `features/investir` |
| `npm run build` | OK (`check:csp` + `tsc -b` strict + vite) |
| `tests/visual/investir.spec.ts` | **6 passed** |
| Suíte visual inteira (`--workers=1`) | **61 passed**, 2 skipped, 0 failed |
| Suíte unit inteira | **93 passed** |
| Portão de overflow (`mare.spec.ts -g overflow`) | passa — com a ressalva medida acima |

**Sobre os 35 avisos (baseline 34):** o aviso novo é
`react(only-export-components)` em `router.tsx`, apontando para
`const InvestirPage = lazy(...)`. É o **custo fixo de qualquer aba nova** — já
existem 6 idênticos, um por página lazy. Não silenciei com `eslint-disable` (seria
inconsistente com os 6 vizinhos) nem tornei a página não-lazy (perderia o chunk
próprio, que é o que segura o JS inicial no celular). Se o dono quiser voltar a
34: mover as 7 constantes `lazy()` para um módulo que exporte só componentes
elimina os 7 avisos de uma vez (ficaria em 28) — é um refactor de arquivo
compartilhado, então não fiz por conta própria.

## Decisões e desvios (para revisão)

- **`useMar` NÃO é chamado.** A tarefa pedia o nível "via `useMar`", mas
  `MetasPage` e `CarteiraPage` deliberadamente não publicam: o dono desligou a
  água de fundo em 2026-07-31 e ficou com a água de dentro do cartão. Publicar só
  em `/investir` faria uma aba destoar das outras cinco. O nível é calculado com
  `nivelDeProporcao(atual, investido)` e entregue ao `Reservatorio` exatamente
  como nas irmãs, com o comentário de como religar em todas de uma vez. **Se a
  intenção era mesmo religar o Mar, é uma linha — mas deve ser feito nas quatro
  telas juntas, não só aqui.**
- **Sem `mock.ts` na feature.** As fixtures da tela vivem em
  `tests/visual/helpers/investir.ts` (com a conta esperada escrita no cabeçalho),
  não num `mock.ts` dentro de `src/`: os `mock.ts` de Gastos/Carteira são
  resquícios do tempo pré-Supabase, e não faz sentido nascer um arquivo morto no
  código de produção.
- **Aviso de ticker duplicado no diálogo.** A tabela tem
  `unique (usuario_id, ticker)`; sem checagem no cliente, cadastrar repetido
  falharia no servidor e o card otimista sumiria sem explicação.
- **Leme:** a ação `ativo` foi adicionada ao mapa de `acoesCriacao`, mas só a
  aba Investir a usa localmente. Colocá-la no leque das outras abas é aditivo e
  fica para quando o dono quiser.

## Preocupações

1. **A decisão dos 320px é do dono** (seção acima). É o único item que pode
   mudar o desenho do que foi entregue.
2. **A suíte visual flaka sob carga** — e isso é anterior a esta fase: o próprio
   `playwright.config.ts` documenta "sob carga … pode flakear" e liga
   `retries: 1` no CI. Rodando `npm test` inteiro (unit com PGlite + visual
   juntos) apareceram 1–2 timeouts de `page.reload({ waitUntil: 'networkidle' })`
   em testes **diferentes a cada execução** (`fluxo-visual.spec.ts:159`,
   `nota-fiscal.spec.ts:317`); com `--workers=1` a suíte visual fecha 61/61. Meu
   arquivo novo é o 6º da pasta e aumenta a disputa: já reduzi o teste mais caro
   dele de 3 recarregamentos para 1 (as outras larguras por redimensionamento —
   os pontos de quebra são CSS). Se o CI ficar instável, o alvo é
   `fluxo-visual.spec.ts:159`, que recarrega três vezes seguidas.
3. **A tela nunca viu dado real.** Tudo foi provado com a rede interceptada; a
   migration não foi aplicada e a function não foi deployada, como mandou o
   escopo. A primeira execução contra o Supabase real ainda é um passo por fazer.
4. **`docs/superpowers/specs/2026-08-01-investimentos-design.md` segue
   não-versionado** na branch — não o incluí no meu commit por não ser meu
   arquivo, mas alguém precisa commitá-lo para ele não se perder.
