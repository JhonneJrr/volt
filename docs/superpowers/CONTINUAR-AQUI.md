---
tipo: handoff
data: 2026-07-31
projeto: meus-gastos
tags: [meus-gastos, handoff]
---

# Continuar aqui — estado em 2026-07-31

> Handoff de sessão. Leia junto com o `ROADMAP.md` (fonte da verdade do progresso).
> **Apagar este arquivo quando a MARÉ estiver publicada e verificada no celular.**

## Onde estamos

**A fase MARÉ está implementada, revisada e aprovada — e NÃO publicada.**

- **23 commits locais**, `master` à frente de `origin/master`. Árvore limpa.
- Suíte **61 → 83 testes**, todos verdes. Lint no baseline (34 avisos, zero `jsx-a11y`).
- A revisão final do ramo inteiro deu **"Sim, pode ser publicado"**.
- **Nada foi empurrado de propósito:** os dois `git push` que o plano mandava fazer na
  Tarefa 13 foram bloqueados. Todo push publica (auto-deploy da Vercel).

Plano executado: [[2026-07-31-mare-implementacao]] · spec: [[2026-07-31-mare-identidade]]

## O que mudou DEPOIS da revisão final (2026-07-31, tarde)

O dono testou no celular e pediu duas coisas. Ambas commitadas, portões verdes.

1. **`5da14bc` — botão de sair da conta.** Não existia saída no app: `useSair` estava em
   `lib/hooks` e era consumido **só** pela tela de desafio 2FA. Quem entrasse pelo fluxo
   normal só saía apagando os dados do site — num aparelho compartilhado ou perdido, os
   dados financeiros ficavam acessíveis. Card `SessaoCard` novo na aba **Segurança** de
   Ajustes, usando o hook que já existia.
   ⚠️ **Não passou pelo ciclo de revisão** (portões sim, segundo par de olhos não), e
   **não tem teste** — `/ajustes` continua sem rota de preview.
2. **`7e5491f` — a água de FUNDO foi desligada.** O dono gostou da água **de dentro do
   cartão** (o Reservatório, fase FLUXO) e não da do fundo. As duas são componentes
   separados e sem acoplamento: `OndasAgua.tsx` (cartão) vs. `Mar.tsx` (fundo).
   As 3 páginas pararam de chamar `useMar` → **app inteiro em calmaria**.
   **Nada foi apagado nem comentado.** O mecanismo segue compilado e tipado; 2 testes
   viraram `test.skip` com o motivo escrito, e 2 trechos saíram do teste de movimento
   reduzido (superfície e bolhas, que não existem mais no DOM).
   **Para religar:** `useMar(nivelAgua)` nas 3 páginas + trocar `test.skip` por `test`.
   Suíte: **81 passando, 2 skipped**.
   **Ainda em aberto:** o céu em gradiente e o escurecer ao rolar **continuam**. O dono
   ia avaliar se incomodam. Se sim, o próximo passo é desmontar o `<Mar>` do `AppShell` e
   devolver o `body` a `--bg-canvas` — mais invasivo, e **muda as medições de contraste**,
   que hoje amostram o fundo composto.

## ⛔ PRÓXIMA AÇÃO: O DONO PRECISA TESTAR NO CELULAR

É o passo que a suíte não substitui — foi assim que os 2 bugs do FLUXO apareceram.
**Não publique antes disso.**

Como testar sem publicar: subir o dev server exposto na rede local
(`npm run dev -- --host` de dentro de `app/`) e abrir pelo IP da máquina, no mesmo Wi-Fi.

**A ordem que a revisão final recomendou:**

1. **Arrastar do FAB com o leque aberto.** Candidato nº 1 a engasgo: o véu (`z-40`,
   `backdrop-blur-[3px]`, viewport inteira) agora fica sobre um fundo **animado** —
   combinação que nenhuma tarefa isolada criou. A mira acompanha o dedo sem atraso? O
   letreiro renomeia sem soluço?
2. **Toque seco no FAB** — abre só o gasto, **sem** o calendário do campo de data abrir
   sozinho (o bug do clique fantasma).
3. **Mês com orçamento quase estourado** (`fracao ≈ 1`) — é o único estado em que as duas
   ondas animadas ficam sob o `backdrop-blur` de 20px do Reservatório.
4. **Rolar devagar entrando pela metade do curso** — o tremor do Reservatório (ciclo-limite
   histórico). Os testes cobrem o mecanismo; só o aparelho cobre a sensação.
5. **Tema escuro** — o letreiro do Leme e os tooltips. Só um ponto de amostra foi medido.
6. **`/ajustes` nos dois temas** — **ninguém nunca viu essa tela** (rota protegida, sem
   preview). Contraste das duas boias novas, respiro do `p-5`.
7. **Arrasto curto (3–4 mm)** — agora **cancela**, avisando "Solte para cancelar" no
   letreiro. Confirmar que o polegar médio não cai ali por acidente ao mirar a 1ª fatia.

Depois: `git push` (publica), e só então marcar a fase como entregue no `ROADMAP.md`.

## Decisões do dono nesta fase (não re-litigar)

- Fatias do Leme **não são clicáveis** — seleção só por gesto.
- Placa `rgb(23 26 45 / 0.55)` atrás do rótulo do nível (corrigiu **2,4:1 → 7,21:1**, um
  defeito que **já estava em produção**).
- Testes da Tarefa 1 ganharam 2 asserções extras (invariante da mira + convenção do setor).
- `<main>` sem `z-index` (o `z-10` do plano enterrava diálogos sob a bottom nav).
- `useMar` depende dos **campos**, não da identidade do objeto (fecha laço de re-render).
- Letreiro diz a verdade nos 3 estados, incluindo "Solte para cancelar".
- **`--text-muted` do tema escuro clareado** `#7d84a3` → `#8a91b0`, porque medimos
  **4,03:1 — reprovava AA**. A proibição "nunca clarear o token" do plano foi escrita para
  o tema **claro**, onde clarear reduz o contraste; no escuro a direção é oposta.

## Higiene recomendada DEPOIS do push (nenhuma bloqueia)

Em ordem de retorno por linha escrita:

1. **Tripwire de "nível é dado ou não existe"** — teste `unit` (Node puro, sem browser,
   sem sessão) que faz `readFileSync` em `AjustesPage`/`AnalisesPage`/`ConsultorPage` e
   afirma que nenhum casa `/\buseMar\b|\bReservatorio\b|nivelDe/`. Hoje isso é só um grep
   de relatório: **se alguém puser `useMar` em Ajustes amanhã, nada fica vermelho.**
   ~15 linhas. Ressalva: é tripwire de texto — `import { useMar as useNivel }` passaria.
2. **Fio da Carteira sem cobertura** — o pedaço com valor real é asserir a **ausência** de
   `[data-pilula-dia]` e o `backgroundColor` do nó de entrada igual ao `--positive`
   computado. O resto duplicaria Gastos.
3. **Flake possível** em `leque-toque.spec.ts`: a asserção do letreiro inicial vive dentro
   da janela de 350ms do anel secundário. Falha de forma **ruidosa** (nunca falso verde).
   Conserto determinista: `AjustesPage` monta o leque **sem** `acoesSecundarias` — sem
   timer nenhum —, então a asserção cabe lá; ou `page.clock` para congelar os 350ms.
4. **Limpeza de nomes/comentários** desatualizados e o token órfão `--bg-canvas`
   (armadilha de nome: a utilitária `bg-canvas` aponta para `--bg-base`, não para ele).

## Pendências que a fase deixa abertas de propósito

Registradas no `ROADMAP.md`. Em aberto para decisão do dono, sem urgência:

- **Carteira: o mar fica igual a 30% e a 100%.** `nivelDeProporcao` satura em 1 e nunca
  devolve alerta/excedido — quem gastou tudo vê a mesma água de quem gastou um terço. A
  distinção existe só no rótulo escrito. Se for corrigir, o lugar é `lib/fluxo.ts`.
- **Valência invertida entre abas:** em Metas subir é bom, em Gastos é consumo. A regra
  "cor nunca é o único portador" **não cobre** este caso — aqui o portador é a **forma**.
- **Margem AA de 0,28** no pior par do escuro, com `text-muted` em 80 usos: qualquer
  escurecimento futuro de fundo re-quebra, e o teste guarda só 2 pontos de amostra.
- **Convenções não impostas por tipo:** teto de 3 balanços por tela, "Análises não passa
  `balanco`", "tela com número-síntese deve chamar `useMar`". Tudo em disciplina, não em CI.
- **`/ajustes` sem rota de preview** continua sendo o buraco estrutural de QA visual.

## A lição desta fase (o dono corrigiu a anterior, e tinha razão)

A memória antiga dizia "modelo **barato** transcreve o defeito do plano junto". Aqui o
dono mandou usar **só Opus e Fable** — e os defeitos do plano foram transcritos com a
**mesma fidelidade**: 1 crítico, 4 importantes e ~20 menores, **todos do plano**, nenhum
dos implementadores. Modelo forte executa *melhor*, inclusive o que está errado.

**A variável que salva não é a capacidade de quem coda — é existir um segundo par de olhos
com mandato de discordar.** Ver [[auditar-plano-antes-de-transcrever]].

Corolário caro, 4 ocorrências nesta fase: o defeito mais comum de plano é **teste que
passaria com o app quebrado** — asserção por prefixo, seletor com combinador descendente,
regex idêntico entre dois estados, e medição feita no estado que **favorece** o resultado.
Exija RED provado por mutação, não por raciocínio.

## Ferramenta nova no harness

MCP do Chrome (`hangwin/mcp-chrome`) instalado e conectado, apontando para o **Edge**
(não há Chrome nesta máquina). Extensão em `~/.claude/tools/mcp-chrome/extension`.
**A regra de uso está nas regras duras de segurança do `CLAUDE.md`** — leitura e
screenshot liberados; clicar, preencher e injetar script **proibidos** sem pedido
explícito, porque ele se conecta ao navegador **logado em produção**.
