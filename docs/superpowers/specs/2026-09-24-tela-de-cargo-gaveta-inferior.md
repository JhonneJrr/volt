# Tela de permissões do cargo — redesenho (ABERTA, sem uma linha de código ainda)

> ⏭️ **SUPERADO como fonte de decisão em 24/09 (tarde):** as três perguntas da
> §5 foram respondidas e o desenho foi aprovado em
> `2026-09-24-tela-de-cargo-folha-design.md`. Este arquivo segue valendo pelo
> que MEDIU (§2) e pela pesquisa (§3); o que ele diz sobre "aberto" e sobre a
> rodada extra do Gemini (§6.1) não vale mais.

**Aberta em 24/09/2026**, logo depois de a fase Hierarquia fechar, ser aplicada
em produção e ser publicada (`origin/master` em `dc5e4f0`).

**O gatilho, palavra do dono:** *"o front ficou horrivel, vamos usar o gemini
para melhorar esse front de marcar as cosias do cargo"*.

> Este documento é o estado da campanha para retomar em sessão nova. Ele não é
> spec aprovada: é o que foi **medido**, o que o dono **decidiu** e o que ainda
> está **aberto**. Nada foi implementado.

---

## 1. O que o dono decidiu, na ordem em que decidiu

1. **Pesquisar referências de mercado** antes de propor, focadas em *fluxo
   rápido*, e ver exemplos. — *"busca templates, focado em fluxo rapido e me
   mostra exemplos"*
2. **Duas propostas**, cada uma refinada em várias passadas. — *"duas, refinadas
   em varias passadas"*
3. **Escolheu a proposta B.** — *"gostei da proposta B, ficou muito mais
   legivel"*
4. **Trazer o resumo executivo da proposta A para a B.** A A trata isso como um
   bloco com peso ("Resumo executivo do cargo, em linguagem operacional"); a B
   tem só uma linha curta. O bloco da A vence.
5. 🔴 **A gaveta muda de lado e de tamanho.** Palavra dele: *"aumentar a largura
   da gaveta para ficar melhor seria interessante não acha? mas em vez de abrir
   pela direita, abre por baixo, com uma animação fluida de subida"*.
   Ou seja: **folha inferior (bottom sheet) subindo, mais larga**, no lugar da
   gaveta lateral de 384px.

**O que NÃO foi decidido e é a primeira pergunta da sessão nova:** ver §5.

---

## 2. O que foi MEDIDO no código (24/09, worktree `hierarquia`, HEAD `dc5e4f0`)

| Fato | Onde |
|---|---|
| O editor de cargo **não abre página nova**. Abre dentro de uma gaveta. | `HierarquiaPage.tsx:576` monta `PainelHierarquia`; `:293-295` define a seleção |
| A gaveta é `fixed` à direita, **`max-w-sm` (~384px)**, por cima da grade, com véu, foco preso, `Esc` fecha e o foco volta a quem abriu | `PainelHierarquia.tsx:158,173,178,181` |
| 🔴 **A mesma gaveta serve TRÊS conteúdos**: setor, cargo e pessoa | `PainelDeSetor.tsx`, `PainelDeCargo.tsx`, `PainelDePessoa.tsx`, todos acionados por `selecao.tipo` |
| A gaveta lateral foi escolhida **de propósito**, copiando `DrawerDetalhes.tsx`, que já está em produção em Lançamentos | docblock de `PainelHierarquia.tsx:11-33` |
| `DrawerDetalhes` tem a **mesma forma** (`fixed inset-0 flex justify-end`, `max-w-sm`) e é usado por 5 arquivos, inclusive a nav e o AppShell | `DrawerDetalhes.tsx:129,145` |
| O conteúdo do editor é compartilhado por **dois** chamadores | `EditorDeCargo.tsx` e `DialogoCriarCargo.tsx`, os dois consomem `CamposDeCargo.tsx` |
| Existe ainda um **segundo caminho**, lado a lado, na visão de lista | `HierarquiaPage.tsx:868,898-902` (`flex-col lg:flex-row`, editor num `GlassCard` `flex-1`) |

**A consequência que o dono ainda não pesou:** trocar a gaveta lateral por folha
inferior em `PainelHierarquia` muda **os três painéis** (setor, cargo, pessoa),
não só o do cargo. E deixa o app com **dois padrões** de gaveta, porque
Lançamentos continua com `DrawerDetalhes` abrindo pela direita.

---

## 3. A pesquisa de mercado (feita, com fonte)

Relatório completo: `docs/superpowers/mockups/2026-09-24-tela-de-cargo/referencias-pesquisa.md`.
Cada afirmação lá carrega a URL.

Os padrões que valeram:

- **Perfis nativos editáveis** — Conta Azul (6 perfis por função de negócio,
  destraváveis antes de salvar), Bling (perfil pré-limita os módulos).
- **Papel-base + só somar** — GitHub, papéis customizados de organização.
- **Duplicar/copiar papel** — "Copy Role" do Power Platform, "Duplicate" da Adobe.
- **Marcar tudo com terceiro estado (parcial)** no cabeçalho — diretriz do
  Nielsen Norman Group para caixa pai/filho.
- **Revelar a ação só depois do "Ver"** — Vercel.
- **Resumo em linguagem de gente junto do controle** — é o único padrão que
  ataca direto "não quero reler a grade".
- **Anti-referência:** Stripe, 6 papéis fixos sem ajuste nenhum.

🔴 **Achado que fechou uma porta:** **controle de três estados (nenhum / ver /
ver e agir) não existe em produto real nenhum** que a pesquisa tenha alcançado.
Figma usa seletor de duas posições; GitHub e AWS usam caixa somável. Nenhuma das
duas propostas usou três estados, e a sessão nova não deve reabrir isso sem
evidência nova.

---

## 4. Os mockups (prontos, em `docs/superpowers/mockups/2026-09-24-tela-de-cargo/`)

| Arquivo | O que é |
|---|---|
| `proposta-B-aprovada.html` | 🟢 **A que o dono aprovou.** Primeira passada do ciclo. É esta que manda. |
| `proposta-B-refinada.html` | A mesma depois de mais duas passadas. Medida como estruturalmente idêntica (mesmos 35 rótulos, mesmos ícones, mesma moldura de 390px); ~5 KB de acabamento. O dono **não** escolheu entre as duas. |
| `proposta-A-cargo-pronto.html` | A proposta descartada — **menos o resumo executivo dela, que o dono mandou trazer** (§1.4). |
| `abrir.html` | Abre as três lado a lado. Servir a pasta por HTTP (`python -m http.server`); o Chrome com a extensão do MCP **não** abre `file://`. |
| `brief-A.md`, `brief-B.md` | Os briefings entregues ao Gemini, com a matéria-prima já destilada: os 12 módulos com rótulos reais, as regras de coerência, os dois avisos, a paleta. **Reaproveitar, não reescrever.** |

**Como foram feitos:** `~/.claude/scripts/agy-ciclo-refinamento.ps1`, skill
`impeccable`, piso de 900s. A proposta A levou 4 passadas/1068s; a B levou
3 passadas/1053s. Assento 1 (Windows). Cota antes de começar: assento 1 com 93%
da semana livre, assento 2 com **5%** — o assento 2 está praticamente esgotado.

⚠️ **O formato do arquivo de cota é `conta|semana restante|5h restante`.** Foi
lido ao contrário uma vez nesta campanha, e quase mandou os dois ciclos para o
assento errado.

---

## 5. O que está ABERTO — a primeira pergunta da sessão nova

**Pergunta 1 (bloqueia o desenho):** a folha inferior substitui a gaveta lateral
**só no cargo**, ou nos **três painéis** (setor, cargo, pessoa)? E o
`DrawerDetalhes` de Lançamentos acompanha, ou o app passa a ter dois padrões
de propósito?

**Pergunta 2:** entre `proposta-B-aprovada.html` e `proposta-B-refinada.html`,
qual fica? (O dono pediu para olhar as duas e não respondeu.)

**Pergunta 3:** com a folha inferior, quanta altura ela ocupa? Meia tela com
arrasto para tela cheia, ou altura fixa?

---

## 6. O caminho depois das respostas

1. **Mais uma rodada do Gemini na largura certa.** O mockup da B foi desenhado
   em **1120px**, e a gaveta de hoje tem **384px** — por isso a versão de 390px
   que ele desenhou é, na prática, a que vale. Com a folha inferior a largura
   deixa de ser o aperto e a **altura** passa a ser. O briefing tem de dizer a
   medida real, não "desktop".
2. **Traduzir para os nossos tokens**, nunca copiar o CSS do Gemini. A paleta
   está no §7 dos dois briefings.
3. `prefers-reduced-motion` **falta nos dois mockups** e é obrigatório aqui: a
   revelação das ações anima, e agora a folha inteira sobe. Quem desligou
   animação no sistema tem de ver a folha aparecer sem movimento.

**Arquivos que a mudança toca:** `CamposDeCargo.tsx` (a tela em si),
`EditorDeCargo.tsx`, `PainelDeCargo.tsx`, `PainelHierarquia.tsx` (a gaveta),
`HierarquiaPage.tsx`, `DialogoCriarCargo.tsx`.

**Testes que vão precisar de ajuste:** `visual/hierarquia.spec.ts`,
`visual-empresa/criar-cargo-uma-etapa.spec.ts`,
`visual-empresa/painel-cargo.spec.ts`, `visual-empresa/contraste-tokens.spec.ts`.

---

## 7. As regras do produto que a tela NÃO pode quebrar

Estão por extenso nos dois briefings (§4 e §5 de cada um), com os rótulos
exatos. Em resumo:

- **Coerência em cascata:** marcar uma ação acende o "Ver" do módulo; desligar o
  "Ver" apaga as ações. Exceção única: "Criar e apagar categorias do setor".
- **Módulo só de leitura é estado válido.**
- **Lançamentos é o chão:** não tem "Ver", tem o **escopo** (toda a empresa /
  só o setor dela / só o que ela mesma fez).
- **Dois avisos ficam onde a pessoa marca**, não num rodapé: "Anexar nota
  fiscal" não bloqueia ninguém hoje; "Emitir faturas" exige também "Ver
  contratos" para cobranças de contrato.
- **Acessibilidade é piso:** rótulo real em todo controle, foco visível,
  contraste AA, operável só com Tab e Espaço.
