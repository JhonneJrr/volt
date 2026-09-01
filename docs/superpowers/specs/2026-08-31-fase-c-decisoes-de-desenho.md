# Fase C — decisões de desenho (31/08/2026)

Complemento do spec `2026-08-27-reestruturacao-ui-ux-empresa-design.md`, Partes D
e E. O spec continua valendo; este arquivo registra o que foi **decidido pelo
dono nesta sessão**, o que o **levantamento do código contradisse**, e a
**linguagem visual** aprovada.

## Canvas aprovado

https://claude.ai/code/artifact/aa114c2e-2a8f-414f-9ff2-8d9bb4470120

Três quadros: Análises (protótipo clicável dos quatro estados), DRE (seletor
3/6/12 funcionando), Painel (o app de hoje, polido). O canvas é a referência
visual da fase — implementar contra ele, não contra a descrição em prosa.

---

## 1. Decisões do dono

| # | Decisão | Consequência |
|---|---|---|
| D-1 | **A Fase C leva o seletor 3/6/12 para a DRE.** | Sem isso, tirar a janela da Análises apaga 3 e 12 meses do produto inteiro. Ver achado A-1. |
| D-2 | **O encadeamento "as regras acham, a IA explica" (spec D6) sai desta fase.** | A IA narra sozinha as 6 fontes que já existem. O detector de insights para o lado empresa vira dívida nova. Ver achado A-2. |
| D-3 | **A leitura da IA fica como coluna lateral**, não faixa no topo. | Sustenta o "auditável em paralelo" do spec D3: a afirmação fica ao lado do número que a gerou. |
| D-4 | **Entra o orçado × realizado por centro no painel de fatos.** | Usa `agregarOrcadoPorCentro()` — a conta do Orçamento, não a conta errada que a Análises faz hoje (spec D1.3). Sem ele, os "108%" que a leitura cita não estariam visíveis, furando a regra dura do spec D5. |
| D-5 | **A linguagem visual da referência entra no tema claro, com o roxo do Volt.** | Ver seção 3. |

## 2. O que o levantamento do código contradisse

**A-1. A dependência declarada da Fase C está furada.** O spec F1 afirma que a
Fase C pode tirar a Tendência da Análises porque a Fase B já a levou ao DRE.
Medido: `DrePage.tsx:173-194` tem série de resultado de **6 meses fixos**,
calculada por 5 chamadas de `periodoAnterior`. **Não há seletor 3/6/12 em
nenhum arquivo de `app/src/features/empresa/dre/`.** A migração prometida pelo
spec D8 aconteceu pela metade.

**A-2. `useInsightProativo` não roda no lado empresa.** Ele compõe
`useAnalisesData()` de `features/analises` (Pessoal: poupança, patrimônio,
metas, aportes). Nenhum arquivo em `features/empresa/` importa
`useInsightProativo` nem `detectarInsights`. Encadear com a IA exigiria
construir um detector de empresa — trabalho de lógica pura que não cabia nesta
fase (D-2).

**A-3. Os três blocos-resumo do Painel JÁ são cartões-link.** `MiniDre`,
`OrcadoCompacto` e `GastoPorSetor` já são `<Link>` inteiros, com hover
(`-translate-y-0.5`, `shadow-glass-lg`) e foco visível. A afordância que a
Parte E do spec pedia **já existe**. O que resta é menor:

1. `GastoPorSetor` aponta para `paths.empresaLancamentos`; a tela dona daquela
   pergunta é a **matriz da DRE**.
2. O `Eyebrow` dele declara `1.2`, que no `MAPA-DE-PROCESSOS.md` é "metas e
   budget" — exatamente o defeito que o spec D1.4 previu. Deve ser `2.4`.
3. Os três não dizem **para onde** levam. Ganham rótulo de destino.
4. O segundo link do bloco do Consultor passa a levar à leitura da Análises.

**A-4. `OrcadoCompacto` declara `2.6`, mas o mapa nomeia `2.1` como "orçamento
por centro".** `2.6` é "análise orçado × realizado". Decidir qual vale antes de
mexer — o canvas usa `2.1` na Análises e manteve `2.6` no Painel de propósito,
para o dono julgar.

**A-5. Nenhum dos blocos do Painel muda de forma.** O rio é área dupla
espelhada com Bézier (viewBox 760×230, BASE 128); a fita é fita de caixa com
marquee e borda tracejada; os vencimentos são timeline de fio com nós vazados;
`GastoPorSetor` é Recharts. O canvas os reproduz — o polimento é de moldura
(rótulos, grade, eixo, legenda), não de gráfico.

## 3. A linguagem visual

Referência dada pelo dono: dashboard de terminal financeiro (fundo escuro,
cards com marcadores de canto, mono maiúsculo, alta densidade).

**Aprovado:** a estrutura e a densidade da referência, **no tema claro**, com o
**roxo `#5b4fe8`** do Volt como acento — não o verde-limão da referência, que
competiria com o `#0c7447` de "entrou dinheiro".

Vocabulário a aplicar nas três telas:

- **Marcadores `+` nos cantos** dos cartões (`::before`/`::after`, superior e
  inferior direito, `rgb(20 18 31 / 0.22)`, 11px mono).
- **Rótulo mono maiúsculo** com `letter-spacing: 0.16em`, 9.5px, `#605d71`,
  **indexado pelo microprocesso** — `(2.4) RESULTADO POR SETOR`, `(a) RECEITA`.
- **Título de bloco** em Inter 700, 13px, maiúsculas, `letter-spacing: 0.08em`,
  com **subtítulo** de 11px em `#605d71` embaixo.
- **Faixa de acento de 3px** na lateral dos medidores (já existe na DRE).
- **Grade horizontal visível** nos gráficos, com eixo em mono 9–9.5px.
- **Selos retangulares** (`border-radius: 3px`, borda 1px, mono 9.5px bold
  maiúsculo) no lugar das pílulas.
- **Barra de status técnica** no topo de cada tela, entre bordas de 1px.
- **Cantos internos quase retos** — 2px em barras e selos, 6–8px em botões — e
  cartão externo em 20px. Botões em mono maiúsculo, sem formato de pílula.

O que **não** muda: fundo `#f1eefb`, as fontes (Inter / Sora / JetBrains Mono),
e a semântica de cor de dinheiro (`#0c7447` entra, `#c22a45` sai).

## 4. Dívidas que a fase toca

- **44** — sem controle de quota de IA. A geração sob demanda contorna na
  Análises; o chat do Consultor continua exposto. Não resolve nesta fase.
- **45** — `supabase/functions/consultor-ia/README.md` descreve GitHub Models;
  a função usa Gemini `gemini-3.5-flash-lite`. Correção de uma linha, agendada
  para esta fase pelo próprio ROADMAP.
- **PARTE 5.1 do ROADMAP** — a entrada de `usar_consultor` em `MOTOR_PENDENTE`
  nomeia uma "Task 6" que não corresponde a nada. A Fase C é quem traz o motor
  do verbo. A entrada precisa apontar para a task certa desta fase, ou sair da
  lista quando o motor chegar — lembrando que a asserção é **invertida**: o
  teste fica VERMELHO até a entrada ser removida, e isso é o mecanismo
  funcionando.

## 5. Dívida nova aberta por esta fase

- **Detector de insights determinístico para o lado empresa.** O spec D6 pede o
  encadeamento "as regras acham, a IA explica"; `detectarInsights` só conhece
  dados do Pessoal. Adiado por decisão do dono (D-2).
