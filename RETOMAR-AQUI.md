# RETOMAR AQUI

**Campanha de reestruturação de UI/UX do Volt Empresa.** Três fases publicadas —
a última em 29/08, com o redesign completo da Hierarquia.

📍 **`docs/ROADMAP-EMPRESA.md` é a fonte da verdade.** Este arquivo é ponteiro.

---

## O que está em produção

| | |
|---|---|
| **Plano A1** · fundação + grade | `origin/master`, 27 commits |
| **Fase de contraste AA** · 3 tokens, 10 telas | `origin/master` |
| **Plano A2** · os três painéis | `origin/master`, 11 commits |
| **A3a + REDESIGN da Hierarquia** | `origin/master`, **`b283f67..fe17105`, 33 commits (29/08)** |
| **Migrations `0048` e `0049`** | aplicadas e **provadas por comportamento** |

A Hierarquia hoje é a tela redesenhada: grade e lista contra o canvas aprovado,
criar cargo em **uma etapa**, o cartão de Categorias, altura fixa com rolagem por
região, e as abas antigas **fora da tela**.

⚠️ **Merge e push estão autorizados de forma permanente** pelo dono (28/08). A
disciplina que fica: publicar só **fase fechada e medida**, com a suíte rodada
**projeto por projeto**.

---

## ⏭️ O que espera decisão do dono — leia isto primeiro

**1. A migration do cargo Admin está ESCRITA, TESTADA e NÃO APLICADA.**
Commits `e5b5318`, `44d9556`, `eae1e10`. Ensaio a seco numerado e rollback
prontos; aplicar leva ~5 min.

⚠️ **Ele autorizou aplicar durante a ausência dele, e eu não apliquei.** A
autorização foi dada sobre *"criar um cargo e vincular o dono"*; um `/conselho`
mostrou que a coisa mexe numa invariante que **três migrations em produção**
assumem, e que um comentário da `0041` **contradiz o próprio código**. Julguei que
a autorização **perdeu o objeto** e devolvi a decisão a ele. Está no ledger com o
custo dos dois lados.

**2. O bug da `0041` virou dívida por decisão dele (29/08):** depois da 0050, o
dono fica **preso ao próprio cargo** (renomear funciona, trocar não).

---

## Onde a campanha está

```
CAMPANHA (4 telas)
├── Fase A · Hierarquia
│   ├── A1 · fundação + grade         ✅ publicado
│   ├── A2 · os três painéis          ✅ publicado
│   ├── A3a + REDESIGN                ✅ publicado 29/08
│   └── A3b · arrastar (dnd-kit)      ⏳ fase própria
├── Fase B · DRE                      ⏳ spec pronto, plano não escrito
└── Fase C · Análises + Painel        ⏳ spec pronto, plano não escrito
```

⚠️ **Nas três que faltam, o DESENHO VEM ANTES DO CÓDIGO.** Ordem explícita do
dono em 29/08, depois de o redesign custar retrabalho: usar a `/design` para
gerar o canvas, e só então implementar contra ele.

---

## ⭐ As duas lições que esta fase comprou caro

### 1. O portão enxuto não enxerga o que ninguém nomeia

O portão por tarefa rodava só os specs dos arquivos tocados. **Três levas de
teste órfão** apareceram depois do corte das abas — 9, 9 e 10 —, cada uma achada
só ao rodar **mais** que a anterior. Nenhuma seria pega pelo portão enxuto,
porque moravam em arquivos que ninguém tocou. **Não foi descuido de
implementador: foi o desenho do portão.**

### 2. Cinco verdes falsos, e nenhuma contagem de "N passed" os denunciaria

- **`.some()` sobre storage vazio é sempre `false`** — o teste de *"a senha
  provisória não vaza"* **nunca poderia falhar**
- dois de categorias passavam com `toHaveCount(0)` contra tela que **não
  renderizava nada** — um era o espelho da RLS
- o de CPF casava só o `<label>`, porque a mensagem de DV não repete "CPF"
- **`test.use({ reducedMotion })` não existe como opção de topo** no Playwright
  1.61.1 — aceita e **ignorada em silêncio**

**Todo `expect` negativo precisa de âncora positiva na mesma prova.**

---

## Como trabalhar

Entrar por **`superpowers:subagent-driven-development`**, usando os templates dela
verbatim. As regras de higiene estão na **PARTE 1** e **PARTE 5** do
`docs/ROADMAP-EMPRESA.md`.

### ⚠️ O canvas de design é git-ignored e só existe nesta máquina

`scratchpad/design-hierarquia/*.dc.html` e
`.superpowers/brainstorm/87005-1787842641/content/matriz-v2.html`.
**Todo brief que desenha UI carrega o caminho do mockup** — e carrega no **arquivo
do brief**, não no despacho: o `task-brief` extrai só a seção da tarefa.

### Armadilhas de harness que custaram caro

1. **Subagente que espera notificação de teste em background trava para sempre.**
2. **`npm test | tail` sai com código 0 mesmo com teste vermelho.**
3. **Rodar os três projetos juntos dá falso positivo** por contenção.
4. **Nunca dois implementadores no mesmo arquivo** — já varreu trabalho aqui.
5. **A guarda `sem-convite.spec.ts` proíbe a palavra "convite" em `src/`** — pegou
   **dois** agentes numa noite. E o tripwire novo do `reducedMotion` pega o outro.

### Dívidas abertas

Lista completa na PARTE 3 do `ROADMAP-EMPRESA.md`. As que mais mordem: o **código
das abas dormente** (vivo por `localStorage`, com **três contratos de criação de
cargo** convivendo), o **deep link `?aba=setores` inerte**, a **Lista no celular**
adiada duas vezes, e o **flake do `contraste-tokens`** — que agora tem **pista**:
a assinatura sugere o amostrador lendo a **superfície** em vez do glifo.
