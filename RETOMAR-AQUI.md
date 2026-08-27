# RETOMAR AQUI

**Campanha de reestruturação de UI/UX do Volt Empresa — em andamento, pausada
em 27/08 a pedido do dono.** O plano A1 (o primeiro de cinco) está implementado
e falta fechá-lo com duas etapas de revisão. Nada foi mergeado nem pushado:
**18 commits não enviados** no branch `worktree-empresa-polimento`, HEAD
`ae9e129`.

⚠️ **Uma coisa desta campanha JÁ ESTÁ EM PRODUÇÃO:** a migration `0048`
(`setores.cor` e `setores.icone`), aplicada em 27/08 com autorização explícita
do dono. Não destrutiva, os 5 setores existentes intactos com ambas as colunas
nulas. Foi a única coisa que saiu do worktree.

---

## Onde a campanha está

O spec aprovado (`docs/superpowers/specs/2026-08-27-reestruturacao-ui-ux-empresa-design.md`)
cobre **quatro telas**. Ele se desdobra assim:

```
CAMPANHA (4 telas)
├── Fase A · Hierarquia          → 3 planos
│   ├── A1 · fundação + grade    → ✅ IMPLEMENTADO (falta fechar a revisão)
│   ├── A2 · painéis + corte das abas    → plano não escrito
│   └── A3 · lista + arrastar + estados  → plano não escrito
├── Fase B · DRE                 → spec pronto, plano não escrito
└── Fase C · Análises + Painel   → spec pronto, plano não escrito
```

**Um plano de cinco.** É alicerce da primeira tela, não a primeira tela pronta.

### O que muda na tela hoje: quase nada, de propósito

Abrindo a Hierarquia, ela está **igual** — as três abas continuam lá e continuam
sendo o padrão. A grade só aparece clicando em "Grade", e **não edita nada**:
clicar em coluna, placa de cargo ou pessoa ainda não abre painel. Os painéis são
o A2.

Isso foi decisão de desenho: promover a grade antes dos painéis existirem
tiraria capacidade do produto no meio da campanha. O critério de sucesso da
última tarefa do A1 foi literalmente "toda a suíte existente passa sem um único
teste ser editado".

---

## Para retomar o A1, na ordem

O ledger completo (tarefas, rulings, achados diferidos, e os passos abaixo com
mais detalhe) está em
`.superpowers/sdd/2026-08-27-hierarquia-a1-a-grade/progress.md`.
⚠️ **`.superpowers/` é git-ignored** — esse arquivo só existe nesta máquina.

1. **Re-revisão escopada do último fix round da Tarefa 6.** Único item aberto.
   `scripts/review-package <plano> 945518f ae9e129`, despachar
   `re-review-prompt.md` com os 4 Important + 2 Minor daquela revisão como
   findings a verdictar. Sonnet basta — é diff de conserto.
2. Limpa: fechar a Tarefa 6 e marcar o A1 completo.
3. **Revisão final whole-branch**, em **Opus**, com
   `requesting-code-review/code-reviewer.md`. Apontar para as linhas
   `minor (deferred)` e `parked` do ledger para triagem.
4. Um fix wave único se houver achados, uma re-revisão escopada, adjudicar
   residuais.
5. Só então `superpowers:finishing-a-development-branch`.
   **Nada de merge/push sem palavra explícita do dono** — a rodada de polimento
   visual teve autorização própria e esta NÃO a herda.

---

## O que o A1 entregou

| | |
|---|---|
| Migration `0048` | `setores.cor`/`icone` — **aplicada em produção** |
| Camada `lib` | Setor ganhou `atualizarSetor` e `apagarSetor`, que não existiam |
| `montarMatriz` | Função pura, 13 testes — a estrutura da grade |
| `corDoSetor` | Função pura, 6 testes — uma cor por setor no app inteiro |
| `CriacaoInline` | Extraído do arquivo de rota para componente próprio |
| `recortePorQuemOlha` | Os predicados de recorte, antes duplicados nas 3 abas |
| A grade | `GradeHierarquia` + `CartaoDePessoa`, atrás do alternador |

Números na última medição isolada: `visual-empresa` 207/207, `visual` 47/47 no
recorte de hierarquia, lint e build limpos, zero teste pré-existente editado.

---

## Três coisas que precisam viajar para o A2

1. **A guarda de servidor de `apagarSetor` é PRÉ-REQUISITO de qualquer botão de
   apagar setor.** Todo FK de `setor_id` é `on delete set null` — apagar um setor
   em uso apagaria o centro de custo de todo lançamento histórico dele, mudando
   a DRE de meses fechados. A guarda hoje é só do cliente. Sem risco vivo agora
   (a função não tem chamador), mas o A2 é quem cria o botão.
2. **A pergunta do recorte na grade.** Hoje ela mostra o mesmo que as abas
   mostram — conservador, para não expor mais do que a tela já expunha. Quando a
   grade ganhar edição, decidir **com o dono** se um gerente delegado deve ver a
   estrutura inteira ou só o próprio setor.
3. **`app/src/types/database.ts` entra na lista de arquivos** de qualquer tarefa
   que mexa em coluna. O A1 esqueceu e custou um concern.

---

## Um padrão que apareceu e vale carregar

**Quatro das seis tarefas tiveram achado de teste fraco** — testes que pareciam
bons e passariam contra código quebrado (um tripwire que checava ordem de duas
strings, um `?? 0` que anulava a asserção, uma comparação em mesmo tick que não
distingue aleatório-memoizado, um "empilham" que não checava a célula).

A implementação saiu correta quase sempre; o que falhava era a rede. O que
fechou foi passar a exigir **prova de mutação** nos fix rounds: quebrar o código
de propósito, mostrar o teste falhando, desfazer, reportar a saída. Vale manter
essa exigência nos planos seguintes.

---

## Como trabalhar

Entrar por **`superpowers:subagent-driven-development`** e usar os templates dela
verbatim. As regras de higiene do harness estão na PARTE 1 e PARTE 5 do
`docs/ROADMAP-EMPRESA.md` — não duplicadas aqui.

Este arquivo é ponteiro. Não duplique conteúdo nele.
