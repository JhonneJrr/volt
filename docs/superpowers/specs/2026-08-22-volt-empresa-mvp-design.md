# Volt Empresa — MVP demonstrável de 25/08

> **Spec de produto e escopo.** Governa o que entra no MVP apresentável, por
> quê, e em que ordem. O plano de implementação sai deste documento via
> `superpowers:writing-plans`.
>
> A trilha técnica de hierarquia continua governada por
> `docs/ROADMAP-EMPRESA.md` — este spec não o substitui, o consome.

**Data:** 2026-08-22 · **Meta:** 25/08/2026 · **Branch:** `worktree-empresa-2a`

---

## 1. Objetivo

Levar o Volt Empresa a um estado em que o dono **demonstre ao vivo** que o
produto pode ser usado por uma empresa real — com hierarquia funcionando,
lançamentos reais e as vistas financeiras alimentadas por dado de verdade.

## 2. Para quem, e por que isso muda o desenho

A apresentação é para um **cliente que pretende revender o produto a outras
empresas** e alugá-lo para a própria. Quem conduz a demonstração é o dono, no
teclado dele.

Duas consequências que definem o escopo inteiro:

1. **O comprador avalia cobertura de processo, não telas.** Ele forneceu um mapa
   de microprocessos (Torres Consultoria — 17 setores, ~110 microprocessos,
   numerados `setor.microprocesso` como "chave de rastreabilidade entre
   processo, requisito, módulo do ERP e caso de teste"). O produto precisa
   **falar essa língua**: cada entrega aqui declara o microprocesso que cobre.
2. **Multi-empresa com isolamento real é o argumento de venda.** Quem revende
   para várias empresas precisa que a empresa A jamais alcance o dado da B, e
   que dentro de uma empresa o analista não veja o que é do diretor. Isso é
   precisamente a hierarquia que está em construção — ela não é acessório do
   MVP, é o núcleo da proposta.

**Critério de sucesso:** o dono percorre, sem tocar em nada quebrado, o ciclo
`criar setor → criar cargo com escopo → cadastrar pessoa nesse cargo → entrar
como ela → constatar que o lançamento do dono sumiu da tela dela`. Esse "sumiu"
é a prova visual de permissão que significa algo.

## 3. Estado medido em 2026-08-22

Medido, não presumido. Remedir no momento de agir (regra 1.7 do ROADMAP).

### 3.1 Produção

| | |
|---|---|
| Suíte `unit` no worktree | **482 passed · 6 failed** (9,5 min; `migration-0032.spec.ts` come 5,8) |
| As 6 falhas | `criar-funcionario.spec.ts` — assinatura velha contra a `autorizacao.ts` nova do WIP `24e8b43` |
| `criar-funcionario` publicada | **v1, 2026-08-20 14:24** — anterior ao commit da Task 5 (`9b4f05e`, 21/08) |
| Corpo da função no ar | `cargo_id`, `setor_id`, `gerir_pessoas`, `permissoes` → **0 ocorrências** (controle: `espaco_membros` 8, `senha_provisoria` 4 — o bundle é legível) |
| Token de Management API | **restaurado em 22/08** — deploy de Edge Function destravado |

**O Crítico de escalada de privilégio NÃO está em produção.** A função no ar não
conhece `cargo_id`; não há caminho para não-dono outorgar cargo. O buraco existe
apenas no repositório.

**Há um bug silencioso vivo:** o frontend da Task 5 está publicado e envia
`setor_id`/`cargo_id`; a função de 20/08 os descarta sem erro. Cadastro com cargo
e setor grava a pessoa **sem** cargo e **sem** setor, exibindo sucesso. Sem
`gerir_pessoas` lá, só o dono cadastra — gerente com o verbo leva 403.

### 3.2 O app de empresa

`AppShellEmpresa.tsx:33-40` declara sete abas. `router.tsx:288-294` mostra o que
elas renderizam hoje:

| Aba | Hoje |
|---|---|
| Painel · A pagar · A receber · Conciliação · DRE · Consultor | `<div>Painel</div>` e equivalentes — uma palavra em texto puro |
| Hierarquia | `<PessoasPage />` — a única com conteúdo |

## 4. A descoberta que torna o escopo viável

As quatro abas financeiras **não são quatro produtos**. São quatro projeções da
tabela `transacoes`, que já tem as colunas necessárias (`0003_tables.sql:67-82`
mais `setor_id` da 0031):

| Vista | Consulta | Migration |
|---|---|---|
| A pagar | `tipo='saida' AND efetivada=false`, por `data` | nenhuma |
| A receber | `tipo='entrada' AND efetivada=false` | nenhuma |
| DRE | agrega `valor` por `categoria_id` e `tipo` no período | nenhuma |
| Painel | os mesmos agregados, resumidos | nenhuma |

Todas herdam de graça o RLS e o recorte por setor que a hierarquia constrói — o
recorte **desce do banco**, não é recodificado por vista.

A exceção é **Conciliação**: conciliação bancária real pressupõe extrato
importado (OFX/Open Finance) e é projeto próprio. Entra como tela de
**Conferência** — lista o pendente e permite marcar como conferido, virando
`efetivada`.

**Requisito de construção:** as cinco vistas são **uma** lista parametrizada e
**uma** tabela agregada, não cinco páginas copiadas. Duplicação verbatim de
bloco de lógica é defeito de revisão neste projeto.

## 5. Reaproveitamento das telas do app pessoal

Decidido com o dono em 22/08: as quatro entram, escaladas para nível
empresarial.

| Tela | Vira | Microprocesso | Custo real |
|---|---|---|---|
| `GastosPage` | Lançamentos da empresa | base de tudo | baixo — `useGastosData` consome `lib/hooks`, que resolvem espaço por `useEspacoAtivo()`; já é agnóstica ao tipo de espaço |
| Orçamentos | Orçamento por centro de custo | **2.1** · **2.6** | **alto** — `orcamentos` (`0003_tables.sql:91-98`) não tem `setor_id`; exige migration **e policy de escopo** |
| `MetasPage` | Metas e budget da empresa/setor | **1.2** | **alto** — `metas` (`:106-115`) não tem `setor_id` nem responsável; mesma exigência |
| Análises | Resultado mensal recortado por setor | **1.5** | baixo — gráficos existentes sobre dado já recortado |

⚠️ **Escalar Orçamentos e Metas não é trabalho de UI.** É RLS disfarçado de tela:
se a meta do setor Comercial ficar legível para o analista do Financeiro, o
recorte demonstrado na Hierarquia é desmentido na aba ao lado. Estas duas
mantêm revisão em Opus.

## 6. Escopo — as dez entregas

Ordem de execução; cada uma destrava a seguinte. Estimativas calibradas nas
Tasks 1, 2 e 3 deste mesmo plano (33 min · 1h55 · 5h18 medidos por timestamp de
brief e report).

| # | Entrega | Microprocesso | Central | Revisão |
|---|---|---|---|---|
| 1 | **Onda 4+5** — guarda de outorga, 8 itens do `task-45-fix-brief.md` | — | 3h15 | **Opus** |
| 2 | **Deploy da `criar-funcionario`** + validação pela Management API | — | 0h20 | — |
| 3 | **Task 7** — aba Hierarquia (`task-7-brief.md`, 8 seções) | 3.1 · 3.5 · 14.2 | 3h45 | Sonnet |
| 4 | **Task 6** — trocar cargo · migration **0035** | 14.2 | 1h30 | Sonnet |
| 5 | **Task 8** — desligar e religar membro · migration **0036** | 14.6 | 1h30 | Sonnet |
| 6 | **Lançamentos** no espaço de empresa | base | 1h15 | leve |
| 7 | **As cinco vistas**, em batelada | 12.5 · 12.3 · 12.1 · 12.4 · 2.3 | 3h00 | leve |
| 8 | **Orçamento por centro + Metas** — migrations **0037** e **0038**, com policies | 2.1 · 2.6 · 1.2 | 4h00 | **Opus** |
| 9 | **Análises por setor + polimento + estados vazios + roteiro de demo** | 1.5 | 2h00 | — |
| 10 | **Portão completo + revisão ampla da branch** | — | 1h45 | mais capaz |

**Total central: 22h20** (faixa 17h15 – 27h30). Em 3 dias equivale a ~7h30/dia
de disponibilidade do dono para responder implementador e aprovar.

**"Revisão leve"** significa: revisor em Sonnet, escopo limitado ao diff da
entrega, sem exigência de prova por mutação — cabível porque estas entregas não
introduzem regra de autorização nova, apenas consomem o recorte que o banco já
aplica. **Não** significa dispensar a revisão de tarefa: ela continua obrigatória
e com os dois vereditos (conformidade e qualidade), como manda o SDD.

A migration **0034** (backfill de `transacoes.setor_id`, com gatilho) permanece
como ratificada em 22/08, e é exceção à regra 5.2 — vai **antes** do frontend.

## 7. Fora de escopo

Declarado para não virar expectativa silenciosa:

- **Conciliação bancária real** (OFX / Open Finance) — vira Conferência manual.
- **Faturamento, Fiscal/NFS-e, Contabilidade, CRM, Vendas, Contratos, Compras,
  RH completo** — grupos B, C e D do mapa. São ~110 microprocessos; este MVP
  toca ~12. Isso é roadmap declarado, não lacuna escondida: numa demonstração, o
  que queima é fingir cobertura, não apontar onde se está.
- **Plano de contas contábil** — a DRE do MVP agrega por `categoria_id`.
- **Diretor de vários setores** — dívida 12 do ROADMAP, adiada pelo dono com
  razão de negócio registrada.

## 8. Decisões registradas

1. **Corte de revisão por risco, não por igual.** Revisão sai do que é visual e
   agregação; permanece onde toca permissão, RLS ou dado de produção. Razão
   medida: três dos quatro críticos de 20/08 passaram com a suíte **verde** —
   quem os pegou foi revisor. A T9b foi publicada sem revisão ampla e tinha 1
   Crítico e 11 Importantes já no ar.
2. **O tempo sai da suíte, não da revisão.** Durante o loop, `unit` roda
   filtrada; a suíte inteira só no portão. Entregas 7 e 9 vão em batelada.
3. **Deploy da Edge Function é passo explícito** (entrega 2), logo após a onda
   4+5 passar no portão. Sem ele a Hierarquia não grava cargo nem setor, e a
   demonstração exibiria pessoa sem cargo.
4. **`frontend-design` vai escrita no brief**, não confiada ao hook. O
   `gate-frontend-design.sh` tem matcher só `Write` e é cego para UI nova em
   arquivo existente — que é o caso da `PessoasPage` na Task 7 e de todo o
   polimento da entrega 9. Dívida 7 do ROADMAP, confirmada em 22/08.

## 9. Riscos

| Risco | Efeito | Mitigação |
|---|---|---|
| **Entrega 8 (RLS)** estourar o prazo | é a família da Task 3, que levou 5h18 com 4 fix rounds | é a primeira candidata a corte parcial (manter Orçamento, adiar Metas) |
| Volume: 22h20 em 3 dias | atraso em cascata | ordem de corte da seção 10 |
| Segredos expostos no transcrito de 22/08 | GitHub PAT (escopo `models:read`) e senha do Postgres entraram no contexto da sessão | **Risco aceito pelo dono em 22/08.** Verificado: fora do histórico do Git, sem upload de sessão, sem destino público — só o transcrito local e a API. Rotação fica disponível, não bloqueia |
| Suíte `visual` sob carga | falha por timing, não por defeito | re-rodar com `--workers=1` antes de reportar |

## 10. Ordem de corte, se o relógio apertar

Recupera ~5h sem tocar no que vende:

1. Entrega 5 — desligar/religar membro (1h30). Narrável na demonstração.
2. Entrega 4 — trocar cargo (1h30). Idem.
3. Análises por setor, parte da entrega 9 (~1h).
4. Metas empresariais, parte da entrega 8 (~2h) — mantendo Orçamento por centro,
   que é o que fala com controladoria.

**Nunca cortadas:** 1, 3, 6, 7 e 10. A guarda porque publica código de
autorização; a Hierarquia porque é o produto; Lançamentos porque sem ela as
vistas ficam vazias; as vistas porque são o corpo do app; o portão porque é o
que separa demonstração de acidente.

## 11. Critérios de aceitação

1. O ciclo da seção 2 percorrido de ponta a ponta em ambiente publicado, sem
   erro visível.
2. `criar-funcionario` publicada em versão que reconhece `cargo_id`, `setor_id` e
   `gerir_pessoas`, confirmada pela Management API.
3. Portão completo verde: `lint` · `build` · `unit` · `visual-empresa` · `visual`.
4. Nenhuma das sete abas exibindo `<div>` de uma palavra — as não construídas
   ostentam estado desenhado que nomeia o que virá.
5. Cada entrega concluída referenciando o microprocesso que cobre, para o dono
   poder apontá-los no mapa durante a apresentação.
