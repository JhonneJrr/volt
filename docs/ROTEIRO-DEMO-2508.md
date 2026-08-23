# Roteiro da demonstração — 25/08/2026

> **Escrito por mim (Task 12, batelada de 23/08), sozinho, sob o protocolo
> "o mesmo de sempre" (ausência combinada).** Não é uma decisão do dono — é a
> proposta para ele revisar antes do dia 25. Pontos que precisam da palavra
> dele estão marcados com **⚠️ REVISAR**.
>
> **Para quem é esta demo:** um cliente que quer **revender** o Volt Empresa.
> Ele forneceu o mapa de processos (`docs/MAPA-DE-PROCESSOS.md`) que governa
> o vocabulário do produto — ele reconhece a numeração dos microprocessos, e
> isso é uma vantagem a usar, não um detalhe técnico a esconder.

---

## 0. Antes de o cliente entrar na sala — preparar os dados

**Medido em 23/08: o espaço de empresa (`padaria do jhonne`) tinha 0
transações.** As 33 do banco vivem todas no espaço `Pessoal`; o gatilho de
setor não mexe em espaço pessoal, então nada migra sozinho. **Sem este passo,
toda aba nova do roteiro abaixo renderiza vazia.**

### Passo a passo

1. Entre como admin em `volt-empresa.vercel.app` → aba **Lançamentos**.
2. Clique **"Novo lançamento"** e cadastre pelo menos estes (ajuste
   valores/categorias ao que já existir no espaço; o que importa é ter
   **mais de um mês** e **mais de uma categoria**, porque DRE e Análises
   agrupam por categoria e a série de meses precisa de pelo menos 2 pontos
   para os indicadores de variação (`vs. mês anterior`) aparecerem em vez de
   `—`):

   | Descrição | Valor | Categoria (o que existir de despesa) | Data |
   |---|---|---|---|
   | Aluguel do espaço | R$ 3.200,00 | Ocupação/estrutura | mês passado |
   | Fornecedor — insumos | R$ 1.850,00 | Operacional | mês passado |
   | Marketing digital | R$ 600,00 | Marketing | este mês |
   | Combustível da frota | R$ 340,00 | Operacional | este mês |
   | Material de escritório | R$ 95,00 | Administrativo | este mês |

3. Confirme que cada um aparece em **Painel** (saldo do mês) e em **DRE**
   (apuração por categoria) antes de seguir. Se algum não aparecer, o
   problema está aqui — não durante a demo.

### ⚠️ Uma TERCEIRA coisa medida, além das duas que o brief já cobrava

Ao escrever este roteiro, medi o caminho de criação de transação
(`useGastosData.ts:126`, usado por Lançamentos, e `CompartilharPage.tsx:178`,
o compartilhamento de boleto) — **os dois gravam `efetivada: true` sempre,
sem exceção.** Não existe HOJE nenhum caminho de UI que crie uma transação
`efetivada: false` (pendente).

**Consequência: "A pagar", "A receber" e a lista de pendências da
"Conferência" ficarão VAZIAS mesmo depois do Passo 2 acima** — não é falta de
dado, é que a Etapa 0 não consegue alimentar essas três telas. Isto é
diferente da lacuna já registrada de "A receber" (que também não tem
produtor, mas por um motivo estrutural — `tipo: 'entrada'` — jamais
alcançável mesmo que `efetivada` fosse editável). Aqui o motivo é outro:
o CAMPO `efetivada` em si nunca é gravado como `false` por nenhuma tela.

Isto **não estava nas duas coisas que o brief me deu para encarar** — é
achado meu, desta sessão. Não decidi nada sobre ele; só o registro aqui e no
`docs/ROADMAP-EMPRESA.md` (PARTE 6) para a D13. Para o roteiro, a
consequência prática é: **Passo 4 abaixo trata as três telas como "não
demonstrar ao vivo com dado real"**, na mesma família da "A receber".

---

## 1. A abertura — três frases, ditas nesta ordem

Não é sobre a tela ainda. É sobre o que o mapa já mostrou:

> *"O mapa que vocês nos passaram tem 17 setores. Hoje o Volt cobre 4 deles
> de verdade: o 12 — Financeiro — inteiro; o 2 — Controladoria — em boa
> parte; o 1 — Direção e estratégia — parcialmente; e o 14 — Pessoas — no
> cadastro e cargo. Comercial, Vendas, Contratos, Operações, Suporte,
> Renovação e CS, e o Fiscal ainda não têm nada aqui — não é uma lacuna que
> escondemos, é o recorte de produto que fizemos até agora, e a prioridade
> do que vem depois é conversa de vocês, não nossa."*

Isto é literalmente o texto do próprio mapa (seção final de
`docs/MAPA-DE-PROCESSOS.md`): dizer primeiro é mais forte do que deixar o
cliente descobrir sozinho, no meio do clique, que o setor 4 não existe.

---

## 2. O tour, aba por aba

Ordem pensada para abrir com o que funciona de verdade e deixar o buraco
conhecido ("A receber") por último, com contexto — não escondido, mas também
não no meio da sequência mais forte.

| Aba | Microprocessos (mapa) | O que mostrar | O que NÃO prometer |
|---|---|---|---|
| **Painel** | `12.5` fluxo de caixa | Saldo do mês com os lançamentos da Etapa 0 | `2.5` forecast — não existe. O Painel resume o passado, não projeta. |
| **Lançamentos** | `13.1` lançamentos contábeis | Criar um lançamento ao vivo (ex.: mais uma despesa) | É só SAÍDA. Não diga "lance uma receita aqui" — não existe esse botão. |
| **DRE** | `2.3` DRE gerencial · `2.6` orçado × realizado | Apuração por categoria E o bloco orçado × realizado (que mora aqui, não em Análises — decisão registrada, ver nota abaixo) | `13.4` balancete/balanço — não existe. |
| **Conferência** | `12.4` conciliação bancária | Se houver algo pendente de outra fonte, marcar "Conferir" ao vivo. **Senão, pule** — ver Etapa 0 | É baixa MANUAL, sem importar extrato. Não chame de "conciliação automática". |
| **Hierarquia** | `3.1` matriz de alçadas · `14.2` cadastro e cargo · `14.6` desligar/religar | **O centro da demo — ver seção 3.** | `3.5` controle de acessos é parcial: não há log de quem acessou o quê. |
| **Análises** | `2.4` rentabilidade por contrato (proxy) | Gráficos por categoria, se a Etapa 0 tiver 2+ meses. **⚠️ REVISAR** — ver nota abaixo | Não existe "contrato" como registro no produto — não chame o gráfico de "rentabilidade por contrato" na frente do cliente. |
| **Consultor** | `1.5` análise de resultado mensal · `2.5` forecast | O estado "Em construção" — mostre 5 segundos, diga que é roadmap declarado (ver Etapa 4) | Não abra como se fosse funcionar. |
| **A pagar / A receber** | `12.1`–`12.3`, `12.6`, `10.4` | — | **Não demonstrar com dado ao vivo.** Ver Etapa 4. |

**Nota sobre o `2.6` (orçado × realizado):** o mapa de processos coloca esse
microprocesso em "Análises". Na madrugada de 22/08, o comparativo foi
implementado dentro da **DRE** em vez disso — decisão registrada como dívida
de posicionamento para a vistoria D13 (`docs/ROADMAP-EMPRESA.md`), não
revertida aqui. Se o cliente perguntar "onde está o orçado × realizado que o
mapa pede em Análises", a resposta honesta é: "está na DRE — foi uma escolha
de organização de tela, ainda em aberto se muda."

**⚠️ REVISAR — Análises pode não estar alcançável na demo:** essa tela não
tem aba própria no Volt Empresa. É a MESMA `/analises` do app pessoal, vista
depois de trocar o espaço ativo pela `EspacosCard` (Ajustes) — o que só
funciona se a conta que fizer a demo **também** tiver espaço pessoal, e
exige navegar para fora da porta de empresa. **Confirme isso antes do dia
25** com a conta real que vai ser usada; se não der, tire este item do tour
e não prometa. Análises não é a saída principal do mapa aqui de qualquer
forma (o `2.6` real já foi mostrado na DRE).

---

## 3. O centro da demo: o ciclo do critério de sucesso

Isto é o que prova, ao vivo, que o recorte por setor funciona — e é a coisa
mais forte para quem quer **revender** o produto: cada cliente final da
revenda vai ter gente que só deve ver o próprio setor.

**Preparo mental:** quem lança pelo admin (você, na Etapa 0) fica sem setor —
o gatilho do banco (`preencher_setor_da_transacao`, migration 0031) só herda
setor de quem tem um. Por isso, quando a pessoa nova entrar com escopo
"setor", os lançamentos da Etapa 0 **já nascem invisíveis para ela**, mesmo
sem nenhuma mágica ao vivo — é o próprio RLS (`0032:286-293`) fazendo o
trabalho.

### Passo a passo

1. **Aba Hierarquia → Setores → "Novo setor".** Preencha "Nome do setor" com
   algo que o cliente reconheça (ex.: "Comercial") e salve.
   *(O espaço já tem um setor "carros" de um teste anterior — pode ignorar,
   ele não atrapalha.)*

2. **Aba Cargos → "Novo cargo".** Nome: "Vendedor" (ou o que fizer sentido
   para o cliente). Em **"O que ela vê"**, marque **"Vê só os lançamentos do
   setor dela"** — é o texto exato que aparece na tela. Marque as permissões
   mínimas que fizerem sentido para a demo (ex.: só "Lançar despesa e
   receita"). Salve.

3. **Aba Pessoas → "Criar conta de funcionário".** Preencha nome, e-mail
   (qualquer formato válido — este fluxo não envia e-mail nenhum, a senha
   aparece na tela) e CPF (`111.444.777-35` é o CPF de teste que o próprio
   projeto já usa nos specs — não é de pessoa real). Escolha o setor e o
   cargo criados acima. Crie a conta e **copie a senha provisória exibida na
   tela** — ela só aparece uma vez.

4. **Abra uma janela anônima** (ou outro navegador) e faça login em
   `volt-empresa.vercel.app` com o e-mail e a senha da pessoa nova.

5. **Mostre lado a lado:** na sua janela (admin), a aba Lançamentos tem os 5
   itens da Etapa 0. Na janela da pessoa nova, a MESMA aba está vazia — os
   lançamentos do admin não aparecem, porque nasceram sem setor e ela só
   enxerga o setor dela.

6. **A frase para dizer:** *"O que vocês acabaram de ver não é uma tela que
   escondemos manualmente — é o banco de dados recusando a leitura para
   quem não tem permissão. Isto é a matriz de alçadas de vocês, o processo
   3.1 do próprio mapa, rodando de verdade nos dados, não só desenhada na
   tela."*

### Depois da demo — limpeza

A conta criada no Passo 3 é **real, em produção**. Depois da demo, volte à
aba Pessoas como admin e clique **"Desligar"** na linha dela — não é
reversível apagar, mas desligar tira o acesso sem perder o histórico.

---

## 4. "A pagar" e "A receber" — como não tropeçar nelas

Nenhuma das duas tem produtor hoje (ver Etapa 0). Duas formas de lidar,
**⚠️ REVISAR com o dono qual escolher antes do dia 25**:

- **Opção A — tirar do tour.** Não clique nelas. Se o cliente perguntar
  (ele viu as abas na navegação lateral), responda: *"Essas duas ainda
  dependem de um fluxo de faturamento e cobrança que está no roadmap — hoje
  elas mostram só o que está pendente de pagamento ou recebimento, e ainda
  não temos como popular isso ao vivo para vocês."*
- **Opção B — mostrar o estado vazio como roadmap declarado.** Clique em "A
  pagar", mostre a tela vazia, e diga a mesma frase acima antes que o
  silêncio da tela vazia fale por você.

Em nenhuma das duas diga "vamos lançar uma conta a pagar" — não existe esse
botão, e prometer isso ao vivo é o erro que este roteiro existe para evitar.

---

## 5. Checklist final antes de entrar na sala

- [ ] Etapa 0 feita: pelo menos 5 lançamentos, em 2+ meses, 2+ categorias.
- [ ] Confirmado que Painel e DRE mostram os lançamentos.
- [ ] **⚠️ REVISAR:** decidida a Opção A ou B da seção 4 para A pagar/A receber.
- [ ] **⚠️ REVISAR:** confirmado se Análises é alcançável com a conta da demo.
- [ ] Uma janela anônima pronta para o Passo 4 da seção 3.
- [ ] Depois da demo: desligar a conta de teste criada no Passo 3.
