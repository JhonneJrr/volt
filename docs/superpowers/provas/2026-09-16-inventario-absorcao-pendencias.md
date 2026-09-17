# Inventário da absorção Pendências → Contas (levantado em 16/09, HEAD `35bbef4`)

Insumo para a spec da fase Contas (setor 12). **Retrato do que existe**, não
desenho do que vai existir. Decisão do dono em 16/09: *"Contas absorve
Pendências"* — uma tela única de Financeiro.

## 1. O diagnóstico corrigido: por que a aba Contas parece morta

🔴 **O selo "em desenvolvimento" da aba Contas NÃO é sobre a aba Contas.** O
motivo está escrito em `app/src/features/empresa/itensDeNavegacao.ts:41-47`:

> *"a tela existe, tem CRUD, mas `LinhaRapidaLancamento` sempre grava o
> lançamento na PRIMEIRA conta da lista, sem seletor — empresas com mais de uma
> conta veem as outras paradas no saldo inicial"*

Todo lançamento rápido cai na primeira conta. As outras ficam congeladas no
`saldo_inicial` para sempre. **Consertar isso (seletor de conta na linha rápida)
é condição para apagar o LED** — e é o que responde à queixa do dono de que a
aba "não tem funcionalidades úteis".

⚠️ **Dois fatos que eu afirmei errado antes e que ficam corrigidos aqui:**
- `ContasPage.tsx` tem **254** linhas, não 269.
- `ContasPage.tsx` **não tem total geral nenhum** (zero ocorrências de "total"
  no arquivo). O briefing do bake-off dizia que tinha, somando as contas com
  `incluir_no_saldo_geral`. **Não existe.** Cada `CartaoConta` mostra só o
  próprio saldo. O total geral é coisa a CONSTRUIR, não a preservar.

## 2. O que Pendências faz hoje (453 linhas) e não pode se perder

`app/src/features/empresa/pages/PendenciasPage.tsx`, rótulo `12.1`–`12.4`.

- **Três sub-abas** Pagar | Receber | Conferir (`:85-95`), estado na **URL**
  via `?aba=` (`:103-116`) — não `useState`, de propósito, para sobreviver a
  reload. Só a sub-aba ativa monta (`:224-227`).
- **Pagar** = `useTransacoes({tipo:'saida', efetivada:false, ordem:'asc'})`
  (`:159`); **Receber** = o mesmo com `'entrada'` (`:160`); **Conferir** mescla
  as duas no cliente (`:178-181`), sem terceira consulta.
- **Totalizadores do cabeçalho** (`:210-219`, `:398-422`): a pagar, a receber e
  **líquido**, em centavos inteiros (`somarCentavos`, `:97-100`). Independem da
  sub-aba aberta. `data-testid`: `pendencias-total-a-pagar`,
  `pendencias-total-a-receber`, `pendencias-total-liquido`.
- **Faixas de aging** por sub-aba (`agruparPorFaixa`, `lib/aging.ts:60`),
  renderizadas por `PainelPorFaixas` (`:326-393`); faixa vazia é omitida; cada
  sub-aba tem "Total geral" com `data-testid` `total-a-pagar` /
  `total-a-receber` / `total-a-conferir`.
- **Ação "Conferir"** (`:132-135`): `useAtualizarTransacao` com
  `{efetivada:true}`, disparável de **qualquer** sub-aba.
- **Edição inline** (dívida 24, `:137-153`): traduz `pendente` → `efetivada`
  invertida, só campos tocados.
- **Gate de permissão** (`:122-127`): `podeEditarTransacao`
  (`lib/permissoes.ts:248`) + `useMeuVinculo`, **fail-closed** enquanto o
  vínculo não resolve.
- **Pendência é atemporal:** não consome `useMesAtivo`; trocar o mês na topbar
  **não** esvazia a lista (provado em `aging-pendencias.spec.ts:256-269`).

## 3. Os cinco pontos onde a absorção quebra primeiro

Ordenados por quão silenciosamente falham.

1. 🔴 **`app/tests/cabecalhos-empresa.spec.ts:35-51`** lê os arquivos por nome
   **cravado** (`PendenciasPage.tsx`, `ContasPage.tsx`) numa lista
   `SUBTITULOS_REMOVIDOS`. Se a absorção apagar ou renomear `PendenciasPage.tsx`,
   o teste morre em `readFileSync` (arquivo não encontrado) — falha por sumiço,
   não por regressão. **É o primeiro a cair e o que menos explica o porquê.**
2. 🔴 **`app/tests/visual-empresa/contraste-tokens.spec.ts:425-480`**: Pendências
   é a **única** tela que mede o contraste AA do token `--alerta` na
   `FaixaDeAging`. Se a faixa sair de lá, o token perde a única cobertura nesse
   contexto.
3. 🔴 **Os três redirects antigos** (`empresaPagar`, `empresaReceber`,
   `empresaConciliacao` → `empresaPendencias?aba=…`, `router.tsx:682-690`) são
   de uma absorção ANTERIOR (commit `f0bfbec`, que apagou `ConferenciaPage.tsx`
   e `TitulosPage.tsx`). Estão protegidos por teste dedicado em
   `app/tests/visual/empresa-vistas.spec.ts:174-197`. **Não podem quebrar de
   novo** — e agora somam um quarto destino a redirecionar.
4. **A contagem de itens da nav está cravada em teste:**
   `app/tests/visual/empresa-shell.spec.ts:46-47,147` fixa 14 itens, com
   comentário citando as absorções anteriores. Fundir duas abas muda o número.
   Também âncoram o rótulo "Pendências": `nav-retratil.spec.ts:46-127,264`
   (inclusive **ordem de foco por Tab**: "3º item de `itensParaNav`") e
   `nav-gaveta.spec.ts:198-200`.
5. **`AgendaVencimentos.tsx:54`** — cada linha da agenda no Painel é um link
   para `empresaPendencias?aba=receber|pagar`, e
   `eixo-saida-entrada.spec.ts:287` prova esse destino.
   `empresa-shell-item-ativo.spec.ts:18-51` prova que o deep link antigo marca
   `aria-current` só na aba certa.

## 4. Componentes compartilhados e os opt-in que separam os dois mundos

| Componente | Quem usa | Opt-in que importa |
|---|---|---|
| `ListaDeLancamentos` (`:289-582`) | só Pendências e Lançamentos | `itensPreCarregados` (`:48`) **só Pendências**; `anexos` (`:86`) **só Lançamentos**; `destacarId` (`:119`) **só Lançamentos** (via `?item=` da FitaCaixa); `edicaoInline`, `setores`, `podeEditar` nas duas |
| `FaixaDeAging` | **só** Pendências (`:12`) | nenhum |
| `CartaoConta` (de `features/carteira`) | só Contas, no Empresa | nenhum; já trata cartão de crédito internamente |
| `AddContaDialog` | Contas (Empresa) **e** AjustesPage (Pessoal) | `onExcluir?` só quando `contaEmEdicao && souDono` (`ContasPage:220`) |
| `ExcluirDialog` | Contas e Ajustes | `onArquivar`/`jaArquivada`; Contas sempre passa `onArquivar` (`:246-249`) |
| `RotuloDeMicroprocesso` | 20+ telas | Pendências diz `12.1–12.4` (`:198`), Contas diz `12.4–12.5` (`:143`) |

⚠️ `AddContaDialog` e `ExcluirDialog` são **compartilhados com o app Pessoal**
(`AjustesPage`) — `ContaInput` foi movido para `types/conta.ts:33-41`
exatamente por isso. Mexer neles toca as duas metades do produto.

## 5. O que Contas faz hoje (254 linhas) e que continua valendo

- **CRUD completo**: criar (`:96-118`), editar por cartão (`:174-188`, aberto a
  qualquer pessoa da empresa), remover **só dono** (`souDono`, `:72`) com
  `ExcluirDialog` avisando do **cascade** (transações somem junto — medido em
  `migration-0040.spec.ts:344-369`) e oferecendo **arquivar** como saída.
- **Saldo derivado** (`:82-90`): `saldo_inicial + Σ entradas − Σ saídas`, em
  centavos inteiros, sobre **todas** as transações do espaço, sem recorte de
  período (`useTransacoes()` sem filtro, `:70`).
- **Leitura sem recorte de permissão**: toda pessoa da empresa vê todas as
  contas (docblock `:63-64`).
- **Vazio honesto** (`:156-162`): lista vazia é tratada como falha de rede,
  nunca "empresa sem conta", porque toda empresa nasce com "Caixa" no seed.

Testes de Contas: `contas-empresa.spec.ts` (6 casos, inclui o gate do dono) e
`avisos-gravacao.spec.ts:19-74` (toast de sucesso e rollback otimista no 403).
