# RETOMAR AQUI

**Campanha de reestruturação de UI/UX do Volt Empresa — o plano A1 FECHOU e foi
PUBLICADO em 28/08.** Passou pelo portão completo: 6 tarefas revisadas, revisão
final whole-branch em Opus, onda única de conserto, re-revisão escopada limpa e
o conserto de a11y do cabeçalho de faixa.

✅ **Em `origin/master`:** `ad0e949..912425d`, 27 commits, fast-forward puro.
Deploy automático pela Vercel. Autorizado explicitamente pelo dono.

⚠️ **O `master` local do checkout principal ficou para trás** — a publicação foi
`git push origin HEAD:master` porque a sessão estava presa ao worktree. Rode
`git pull` no checkout principal.

⚠️ **A autorização de merge/push foi DESTE trabalho.** Não vale para as fases
seguintes: merge e push seguem exigindo palavra explícita do dono, uma por vez —
o protocolo de ausência dele não cobre ação irreversível ou voltada para fora.

A migration `0048` (`setores.cor`/`icone`) está em produção desde 27/08, com
autorização própria.

---

## Onde a campanha está

```
CAMPANHA (4 telas)
├── Fase A · Hierarquia          → 3 planos
│   ├── A1 · fundação + grade    → ✅ FECHADO, aguardando decisão de merge
│   ├── A2 · painéis + corte das abas    → plano não escrito
│   └── A3 · lista + arrastar + estados  → plano não escrito
├── Fase B · DRE                 → spec pronto, plano não escrito
└── Fase C · Análises + Painel   → spec pronto, plano não escrito
```

**Um plano de cinco.** É alicerce da primeira tela, não a primeira tela pronta.

Abrindo a Hierarquia ela está **igual** — as três abas continuam sendo o padrão.
A grade só aparece clicando em "Grade" e **não edita nada**; os painéis são o A2.
Foi decisão de desenho: promover a grade antes dos painéis existirem tiraria
capacidade do produto no meio da campanha.

---

## O detalhe todo mora no roadmap

📍 **`docs/ROADMAP-EMPRESA.md` é a fonte da verdade desta trilha.** Este arquivo é
ponteiro; não duplique conteúdo nele.

| O que você procura | Onde |
|---|---|
| O que o A1 entregou, os números do fecho, os 3 Important da revisão final | PARTE 2, seção da campanha |
| **A ordem que o dono deixou** ao se ausentar em 28/08 | PARTE 3, item 0 |
| Os 3 pré-requisitos que o A2 herda e as 2 perguntas abertas | PARTE 3, item 0 |
| As dívidas novas, incluindo a grande | PARTE 6, "Da campanha de UI/UX" |
| Regras de higiene do harness | PARTE 1 e PARTE 5 |

**A ordem, em uma linha:** primeiro consertar o `--text-muted` do tema Empresa,
depois o **A2 · painéis + corte das abas**.

O ledger com as 10 rulings e o histórico tarefa a tarefa está em
`.superpowers/sdd/2026-08-27-hierarquia-a1-a-grade/progress.md`.
⚠️ **`.superpowers/` é git-ignored** — esse arquivo só existe nesta máquina.

---

## A coisa mais importante que esta rodada descobriu

**O token `--text-muted` do `.tema-empresa` reprova AA: 3,18:1 no claro e 4,03:1
no escuro**, contra 4,5:1 exigidos. Ele pinta texto secundário no Volt Empresa
inteiro — Painel, DRE, Pendências, Lançamentos, Recepção.

Não é regressão da campanha: é dívida que já existia e que acabou de ser **medida
pela primeira vez**. Os números anteriores estavam certos para o tema Pessoal e
ninguém tinha medido o `.tema-empresa`.

A grade saiu da linha de fogo; o resto do Empresa não. Detalhe e encaminhamento na
PARTE 6 do roadmap.

---

## Dois padrões que valem carregar para o A2

1. **Prova de mutação nos achados de teste fraco.** Quatro das seis tarefas
   tiveram teste que passaria contra código quebrado (um tripwire que checava
   ordem de strings, um `?? 0` que anulava a asserção, uma comparação em mesmo
   tick que não distingue aleatório-memoizado, um "empilham" que não checava a
   célula). A implementação saía correta quase sempre; o que falhava era a rede.
   O que fechou foi exigir: quebrar o código de propósito, mostrar o teste
   falhando, desfazer, reportar a saída.
2. **A medição de contraste precisa do mesmo tratamento.** Ela NÃO virou hábito,
   e por isso o achado de AA atravessou seis revisões. O piso de 44px já é
   teste-âncora em `hierarquia.spec.ts`; a razão de contraste merece um irmão,
   usando o `corDoTextoPintadoDe` que agora existe. Protege as três telas
   seguintes da campanha, não só esta.

---

## Como trabalhar

Entrar por **`superpowers:subagent-driven-development`** e usar os templates dela
verbatim. As regras de higiene do harness estão na PARTE 1 e PARTE 5 do
`docs/ROADMAP-EMPRESA.md` — não duplicadas aqui.
