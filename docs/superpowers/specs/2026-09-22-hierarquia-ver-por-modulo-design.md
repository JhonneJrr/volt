# Hierarquia — verbos `ver_<módulo>`: aba, rota e linha do banco obedecem à mesma régua

**Data:** 22/09/2026 · **Base:** `origin/master` em `e954eb3` (worktree `hierarquia`,
branch `worktree-hierarquia`, HEAD `bbc1025` só com docs) · **Status:** spec aprovada
em conversa, seção a seção, pelo dono.

Microprocessos atendidos (`docs/MAPA-DE-PROCESSOS.md`): **3.1** matriz de alçadas,
**3.5** controle de acessos, **14.2** cadastro e cargo.

## 1. O problema, medido

O dono criou um cargo com escopo "ver lançamentos que ela mesma fez" e os verbos
`lancar`, `anexar_nota` e `usar_consultor`. Esperava que a conta visse só Lançamentos e
Consultor. Ela viu doze abas e, dentro delas, **todas** as contas bancárias e saldos,
fornecedores, clientes, oportunidades, pedidos e contratos com valores da empresa.

Três causas, todas medidas em 22/09 (relatório de agente de leitura sobre `e954eb3`):

1. **A barra lateral tem um único portão de verbo no app inteiro.** Só Hierarquia é
   condicionada, por `gerir_pessoas` (`app/src/features/empresa/itensDeNavegacao.ts:99-117`).
   Os outros doze itens aparecem para qualquer membro.
2. **O roteador só protege essa mesma rota** (`RotaHierarquia`,
   `app/src/routes/router.tsx:137-147`). As outras quinze rotas de `/empresa/*` abrem por
   URL. O comentário em `router.tsx:90-91` admite: "quem barra de verdade é o RLS".
3. **O RLS de leitura de metade das famílias é "qualquer membro do espaço"**, sem escopo
   nem verbo: `contas` (`0024_rechave_espacos.sql:267-268`), `fornecedores`
   (`0068_contas_fase2.sql:1176-1178`), `clientes` (`0052_comercial.sql:218-221`),
   `oportunidades` (`0052:242-245`), `pedidos` (`0054_vendas.sql:906-908`), `contratos`
   (`0057_contratos.sql:1184-1190`, dívida 157 escrita no próprio SQL). Faturas, chamados,
   orçamentos, metas e parâmetros fiscais **já** recortam por escopo; DRE, Análises e
   Painel calculam sobre os lançamentos que a pessoa vê, mostrando número distorcido em
   vez de esconder.

Todo verbo de fase (`faturar`, `gerir_contratos`, `atender_chamados`, `baixar_titulo`…)
controla **botões dentro da aba**, nunca a aba. O escopo do cargo "vale para transações,
e só" (`0030_setores_e_cargos.sql:98-99`). Foi o padrão repetido em oito fases.

## 2. Decisões do dono (22/09) — fechadas, não reabrir

| # | Decisão | Resposta |
|---|---|---|
| D1 | Como um cargo ganha uma aba | **Verbo `ver` por módulo.** Sem o verbo: sem aba, sem rota, sem linha no banco |
| D2 | Painel | **Visível a todos, bloco a bloco pelo verbo.** É a porta de entrada |
| D3 | Granularidade | **Um verbo por aba** (oito), não agrupado por área |
| D4 | Escopo do cargo | **Recorta linhas em todo módulo operacional**, não só em lançamentos |
| D5 | Cargos existentes no deploy | **Ninguém perde acesso**: recebem todos os `ver`; o dono aperta depois. Cargo novo nasce só com Lançamentos |
| D6 | Cadastros (contas, clientes, fornecedores) | **Opção B do conselho**: cadastro atrás do verbo do módulo dono; outros módulos leem view restrita (id + nome) liberada pelo verbo de quem consome |
| D7 | Consultor | Passa a exigir `usar_consultor` na barra e na rota (hoje aparece para todos). **(23/09, dono de volta:** `usar_consultor` entra na concessão em massa da 0071 — nenhum cargo existente perde a aba no deploy; cargo novo continua nascendo sem ele.**)** |
| D9 | Coerência da Equipe (23/09, dono de volta) | **`gerir_cargos ⇒ gerir_pessoas` VALE** no gatilho e na tela; a 0071 concede `gerir_pessoas` a todo cargo que tenha `gerir_cargos` (antes do gatilho). Só `gerir_categorias` fica isenta. Reverte a isenção que o orquestrador tinha assumido na ausência. |
| D8 | Registro | Rodar `/sessao` ao fim do brainstorm com o raciocínio do conselho |

Prova de aceitação do dono, literal: *"se eu botar só consultor, eu veria apenas o
consultor e os lançamentos?"* → **Painel (esvaziado), Lançamentos e Consultor**, e zero
linhas de qualquer outra família pela API.

### 2.1 O conselho (22/09) sobre D6

Crítico Metodológico validou as citações e apontou que nenhuma fonte de mercado mostra o
comportamento da lista de escolha cruzada (foi inferido). Advogado do Diabo mediu que na
opção A (cadastro visível a todo membro) a policy continuaria aberta e só a tela
esconderia — contra a doutrina do repo "quem barra é o RLS" — e que isso repetiria a
dívida 157 em mais três tabelas. Sintetizador recomendou B. **Invalidaria B:** medir num
concorrente que a lista cruzada mostra o cadastro completo sem o verbo do módulo dono.

## 3. Fontes de mercado (pesquisa de 22/09, páginas oficiais)

| Produto | O que sustenta aqui | Fonte |
|---|---|---|
| Vhsys | Módulos com Adicionar/Alterar/Excluir/Visualizar; "será necessário que o usuário possa Visualizar o módulo" para as outras ações; "Somente deste usuário" para Clientes/Orçamentos/Pedidos | https://ajuda.vhsys.com.br/kb/article/310444/usuarios |
| Omie | Vendedor vê só Pedidos/Remessas/Devoluções/OS próprios; visualizar e editar separados para Contas/Contatos/Oportunidades | https://ajuda.omie.com.br/pt-BR/articles/3583365-definindo-permissoes-e-restricoes-aos-vendedores · https://ajuda.omie.com.br/pt-BR/articles/499057-alterando-as-permissoes-de-visualizacao-e-edicao-das-contas-contatos-e-oportunidades |
| Conta Azul | Módulos Vendas/Cadastros/Compras/Financeiro/Relatórios com visualizar/criar/editar/excluir; **Cadastros é módulo próprio**; blocos da Visão geral somem sem o módulo | https://ajuda.contaazul.com/hc/pt-br/articles/44647905070093 · https://ajuda.contaazul.com/hc/pt-br/articles/115007759147-Visao-geral |
| Bling / Tiny | Incluir/editar/excluir por módulo; nada marcado = só visualiza; Admin único que não edita as próprias permissões (Bling) | https://ajuda.bling.com.br/hc/pt-br/articles/360035558634 · https://ajuda.olist.com/gerenciamento-da-conta/usuarios-uso-e-configuracoes |

Consenso: permissão modular com ver/incluir/editar/excluir e Administrador com acesso
total. Divergência: "só os próprios registros" existe em Omie e Vhsys, parcial na Conta
Azul, não documentado em Bling/Tiny. Este desenho segue Vhsys/Omie (escopo em todo
módulo, D4) e Conta Azul (Cadastros como módulo, D6; Painel bloco a bloco, D2).

## 4. A régua

> **Sem o verbo de leitura do módulo, o cargo não vê a aba, não abre a rota e não recebe a
> linha do banco. Dentro do módulo, o escopo (tudo / setor / próprios) recorta as linhas
> pelo molde de `transacoes_select`. Os verbos de ação existentes seguem controlando os
> botões. O dono do espaço tem tudo, sempre.**

### 4.1 Verbos novos (enum `permissao_cargo`, na ordem em que entram)

| Verbo | Rótulo na tela | Módulo (aba) |
|---|---|---|
| `ver_contas` | Ver contas, saldos e títulos | Contas |
| `ver_orcamento` | Ver orçamento | Orçamento |
| `ver_dre_analises` | Ver DRE e análises | DRE, Análises |
| `ver_comercial` | Ver clientes e oportunidades | Comercial |
| `ver_vendas` | Ver pedidos | Vendas |
| `ver_contratos` | Ver contratos | Contratos |
| `ver_faturamento` | Ver faturas | Faturamento |
| `ver_suporte` | Ver chamados | Suporte |

Não mudam: Lançamentos (base de todo cargo: escopo + `lancar`, `anexar_nota`,
`editar_proprio`, `editar_alheio`, `apagar_lancamento`); Consultor (`usar_consultor`);
Fiscal (`parametrizar_fiscal`); Hierarquia (`gerir_pessoas`); Perfil (todos).

### 4.2 Mapa módulo × verbos (fonte única, `app/src/lib/permissoes.ts`)

| Módulo | Ver | Ações |
|---|---|---|
| Lançamentos | — (base) | `lancar`, `anexar_nota`, `editar_proprio`, `editar_alheio`, `apagar_lancamento` + escopo |
| Contas | `ver_contas` | `baixar_titulo`, `conciliar_banco` |
| Orçamento | `ver_orcamento` | — |
| DRE e Análises | `ver_dre_analises` | — |
| Comercial | `ver_comercial` | `gerir_clientes` |
| Vendas | `ver_vendas` | `aprovar_desconto` |
| Contratos | `ver_contratos` | `gerir_contratos` |
| Faturamento | `ver_faturamento` | `faturar`, `creditar_fatura` |
| Suporte | `ver_suporte` | `atender_chamados`, `gerir_suporte` |
| Fiscal | `parametrizar_fiscal` (é ver e agir) | — |
| Consultor | `usar_consultor` | — |
| Equipe | `gerir_pessoas` | `gerir_cargos`, `gerir_categorias` |

**Regra de coerência (Vhsys):** ação sem o `ver` do módulo é inválida. A tela marca o
`ver` ao marcar a ação; o banco recusa por gatilho (`22023`) um cargo que tenha ação sem
o `ver` correspondente. `gerir_categorias` não exige `ver` (categorias são base).

## 5. O banco

### 5.1 Migration 0070 — só o enum

Oito `alter type public.permissao_cargo add value if not exists '<verbo>'`, sozinhos na
migration: valor novo de enum não pode ser usado na mesma transação em que nasce
(`55P04`, molde da `0066_verbos_financeiros.sql:13-15`). Rollback `0070_down.sql`
documenta que valor de enum não se remove (mesmo limite da 0066).

### 5.2 Migration 0071 — policies, views, RPCs, gatilho, concessão

**Função auxiliar:** `espacos_onde_vejo(p_modulo text)` não é necessária — reusa-se
`espacos_onde_posso('<verbo>')` (dono incluso, `0032_motor_de_permissao.sql:95-110`).

**Predicado de escopo** (copiado do canônico `transacoes_select`,
`0032_motor_de_permissao.sql:285-296`):

```
espaco_id in (select espacos_meus())
and espaco_id in (select espacos_onde_posso('<ver_modulo>'))
and (   espaco_id in (select espacos_escopo_tudo())
     or setor_id in (select meus_setores())
     or (setor_id is null and espaco_id in (select espacos_sem_setor()))
     or criado_por = auth.uid() )
```

**Policies de SELECT reescritas** (uma por tabela; filhas delegam ao pai por `exists`,
como já fazem):

| Tabela | Verbo | Pernas de escopo | Observação |
|---|---|---|---|
| `pedidos` (+ `pedido_itens`, `pedido_parcelas` por delegação) | `ver_vendas` | `setor_id`, `criado_por` (existem: `0054:119-131,160`) | fecha o "sem recorte no SELECT" da 0054 |
| `contratos` (+ `contrato_aditivos`, `contrato_cobrancas`, `contrato_assinaturas`) | `ver_contratos` | `setor_id`, `criado_por` (existem: `0057:126-129,216`) | **fecha a dívida 157** |
| `oportunidades` | `ver_comercial` | `criado_por` (coluna nova, `default auth.uid()`, backfill = `responsavel_id`) ou `responsavel_id = auth.uid()` | sem setor (transversal) |
| `clientes` | `ver_comercial` | sem escopo (cadastro) | D6 |
| `faturas`, `fatura_itens` (+ `fatura_creditos`) | `ver_faturamento` | já recortam (`0060:2018-2064`); só ganha a perna do verbo | |
| `chamados` (+ `chamado_interacoes`) | `ver_suporte` | já recorta (`0064:4808-4816`); só ganha a perna do verbo | tabela selada, escrita só por RPC |
| `orcamentos`, `metas` (+ `aportes`) | `ver_orcamento` | já recortam (`0037:207-216`, `0038:150-159`) | **assumido, revisar no plano:** metas de receita da Empresa vivem na aba Orçamento; se viverem noutra aba, o verbo é o daquela aba |
| `contas` | `ver_contas` | sem escopo (conta não tem setor) | D6 |
| `conciliacoes` | `ver_contas` | delega a `contas` (`0068:138-145`) | |
| `fornecedores` | `ver_contas` | sem escopo | nenhuma tela de outro módulo o consome hoje (grep 22/09) |
| `titulo_baixas` | — | delega a `transacoes` (`0067:103-110`) | inalterada |
| `transacoes`, `categorias`, `projetos` | — | inalteradas | projetos é transversal por decisão de 03/09 |

Policies de escrita **não mudam** nesta fase: continuam exigindo os verbos de ação já
existentes. (Uma escrita sem leitura é impossível na prática porque o gatilho de
coerência exige o `ver` junto da ação.)

**Views restritas para listas de escolha** (plain view, dona `postgres`, com `where`
próprio; **não** `security_invoker`, porque o objetivo é justamente não herdar a policy
completa da tabela):

| View | Colunas | Quem lê |
|---|---|---|
| `contas_para_escolha` | só identificação: `id, espaco_id, nome, tipo, arquivada` (medido: `contas` tem as duas últimas, `0003_tables.sql:30-43`) | membro do espaço com **qualquer** um de: `lancar`, `baixar_titulo`, `conciliar_banco`, **`ver_contas`**, `ver_vendas`, `ver_contratos`, `ver_faturamento`, `faturar` |
| `clientes_para_escolha` | identificação **+ `tem_documento`**: `id, espaco_id, nome, tem_documento` | membro com qualquer um de: **`ver_comercial`**, `ver_vendas`, `ver_contratos`, `ver_faturamento`, `ver_suporte`, `atender_chamados`, `gerir_clientes` |
| `contratos_para_escolha` | só identificação e vínculo: `id, espaco_id, pedido_id, numero, status` (**nenhum** `valor_periodo`, `titulo`, `objeto` ou `cliente_id`) | membro com qualquer um de: `ver_vendas`, **`ver_contratos`** |

`grant select` só para `authenticated`; nenhuma coluna de valor, saldo, limite ou contato.

(alterado em 23/09 após a T11: embed de contrato em pedidos. O `COLUNAS` de
`services/pedidos.ts` trazia `contrato:contratos(id, numero, status)`; com
`contratos_select` atrás de `ver_contratos`, um cargo de Vendas sem aquele verbo
receberia o embed vazio e a lista perderia o vínculo — a tela podia oferecer
"Gerar contrato" num pedido que já tem contrato. Terceira view, mesmo molde das
duas de cima; a tela resolve por um mapa `pedido_id -> contrato vivo`.)

(alterado em 22/09 após auditoria: `tem_documento` entra em `clientes_para_escolha` —
medido que ela é **coluna real** de `public.clientes`, mantida pelo gatilho
`trg_cliente_documento_marca` da `0055_vendas_fase2.sql:738-762`, e que
`FaturamentoPage.tsx:546` e `FichaDoContrato.tsx:197` a leem da carteira para
alimentar `QuadroDeTributos`. É **completude**, não o documento: o CPF/CNPJ
continua só em `cliente_documentos`, e a dívida 78 não reabre. E o verbo do
**módulo dono** entra na união de cada view — quem tem `ver_contas`/`ver_comercial`
lê a própria lista reduzida sem depender de um verbo consumidor de terceiros.)

**RPCs `security definer` de leitura ganham checagem do verbo** no corpo, com a doutrina
do nulo (`if not coalesce(p_espaco in (select espacos_onde_posso('<verbo>')), false) then
raise ... using errcode = '42501'`):

| RPC | Verbo | Onde vive hoje |
|---|---|---|
| `posicao_de_caixa`, `titulos_por_faixa`, `projecao_de_caixa`, `saldo_efetivado_da_conta` | `ver_contas` | `0068_contas_fase2.sql:179,1338,1426,1584` |
| `previa_de_vencimentos`, `consumo_de_horas` | `ver_suporte` | `0064_suporte.sql:1759,2214` |
| `horas_a_faturar` | `ver_faturamento` | `0064_suporte.sql:2637` |

As RPCs de escrita já exigem os verbos de ação; não mudam. A view `titulos_em_aberto`
continua `security_invoker` sobre `transacoes` (inalterada).

**Gatilho de coerência em `cargos`** (`before insert or update of permissoes`): para cada
módulo do mapa, se `permissoes` contém uma ação do módulo e não contém o `ver`, levanta
`22023` com mensagem nomeando o módulo. Roda **depois** da concessão em massa abaixo, na
mesma migration, para não recusar cargos legados durante o backfill.

**Concessão:**

```sql
-- Admin protegido e TODO cargo existente (D5), idempotente por verbo:
update public.cargos
   set permissoes = permissoes || array['<verbo>']::public.permissao_cargo[]
 where not (permissoes @> array['<verbo>']::public.permissao_cargo[]);
```

Cargo Admin de espaços futuros já recebe `enum_range(null::permissao_cargo)` em
`criar_espaco_empresa` (desde a 0054). Cargo novo criado na tela continua nascendo com
`{lancar, anexar_nota, editar_proprio}` e escopo `proprios` (`0030:80-87`).

**Rollback `0071_down.sql`:** restaura as policies anteriores (texto literal das versões
vivas), derruba views, gatilho e coluna, remove os oito verbos dos arrays de `cargos`.
Provado no PGlite (sobe 0071, desce, sobe de novo).

**Aplicação em produção:** instrução por instrução pelo pooler, ensaio a seco listando as
instruções contra o arquivo, `lock_timeout`, foto do banco antes e depois (contagem de
cargos por verbo, policies por tabela, funções com o marcador `0071`). É decisão do dono
quando aplicar; a fase fecha localmente com o PGlite verde.

## 6. A interface

### 6.1 `app/src/lib/permissoes.ts`

- `PERMISSOES` recebe os oito **no fim e na ordem da 0070** (o teste
  `app/tests/permissoes.spec.ts:98-100` exige igualdade de ordem e tamanho com o enum).
- `ROTULO_PERMISSAO` ganha os oito rótulos da §4.1.
- Novo `MODULOS: readonly { id, rotulo, ver: Permissao | null, acoes: Permissao[] }[]`
  com a tabela da §4.2. É a **única** fonte para navegação, rotas, Painel e tela de cargo.
- `podeVerModulo(vinculo, moduloId)`: dono → `true`; senão `vinculo.permissoes` contém o
  `ver` do módulo (ou `true` se o módulo não tem `ver`). Vive em `lib/` para contar como
  ponto de aplicação real no `permissoes.spec.ts:249-260`.
- `fecharCoerencia(permissoes)`: devolve o conjunto com os `ver` implicados pelas ações
  marcadas (usada pela tela ao marcar).

(alterado em 22/09 após auditoria: **`lib/permissoes.ts` NÃO conta como ponto de
aplicação** — ele está em `DECLARACOES` (`app/tests/permissoes.spec.ts:145-158`) e é
retirado do corpus antes da varredura. O ponto de aplicação dos oito é a `0071`. E
**`ver_dre_analises` NÃO vai para `INERTE_POR_DECISAO` nem para `MOTOR_PENDENTE`**: a
`0071` o nomeia em código executável — na concessão em massa do BLOCO E e na asserção
G2 do BLOCO G —, então o varredor o encontra e a declaração de exceção seria falsa. O
motor **de navegação** dele é a rota e os blocos do Painel, no cliente; `transacoes`
segue recortada só por escopo, e isso é a dívida 269, não uma exceção declarada.)

### 6.2 Navegação (`itensDeNavegacao.ts`, `NavEmpresa.tsx`, `AppShellEmpresa.tsx`)

- `ItemDeNavegacao` ganha `modulo?: ModuloId`. `itensParaNav(vinculo)` filtra por
  `podeVerModulo`. Painel e Lançamentos não têm `modulo` (sempre visíveis). Consultor
  recebe módulo `consultor` (D7). Hierarquia mantém `podeGerirPessoas` vindo da RPC, como
  hoje.
- O vínculo vem de `useMeuVinculo()` (`app/src/lib/hooks/useMeuVinculo.ts:61-92`), que já
  entrega `papel, escopo, permissoes`. É espelho de exibição, como o docblock dele manda;
  a autoridade é o RLS.
- O comentário desatualizado "a contagem é 9" em `NavEmpresa.tsx:33-38` é corrigido. Os
  testes já derivam a contagem de `itensParaNav` em runtime (`nav-por-permissao.spec.ts:31-32`).

### 6.3 Rotas (`router.tsx`)

- `RotaPorModulo modulo=...` genérico, no molde de `RotaHierarquia` (`router.tsx:137-147`):
  enquanto o vínculo carrega, mostra o esqueleto; sem o verbo, `Navigate` para o Painel.
  Embrulha: Contas, Orçamento, DRE, Análises, Comercial, Vendas, Contratos, Faturamento,
  Suporte, Consultor, Fiscal (`parametrizar_fiscal`) e Suporte-config (`gerir_suporte`).
- Continua sendo navegação, não segurança (comentário de `router.tsx:90-91` permanece).

### 6.4 Painel (`PainelPage.tsx`) — bloco a bloco

| Bloco | Fonte hoje | Exige |
|---|---|---|
| Hero: saldo do mês | `useTransacoes` (já recortado por escopo) | — (sempre) |
| Hero: títulos a pagar/receber, `AgendaVencimentos` | `titulos_em_aberto` | `ver_contas` |
| Acumulado no ano, `RioFluxo`, `FitaCaixa`, `GastoPorSetor`, `MiniDre` | `useTransacoes` | `ver_dre_analises` |
| `OrcadoCompacto` | orçamentos | `ver_orcamento` |
| Insight do Consultor | `useInsightProativo` | `usar_consultor` |

Sem nenhum `ver`: hero com o saldo dos próprios lançamentos e um atalho "Lançar". Os
blocos escondidos **não** montam (não disparam a consulta), para não gerar 0 linhas e
gráfico vazio.

### 6.5 Tela de cargo (`CamposDeCargo.tsx`)

- Substitui os dois fieldsets ("Lançamentos" e "Gestão e equipe", `:56-67`) pela
  **matriz**: uma linha por módulo do `MODULOS`, coluna "Ver" (checkbox, desabilitada e
  marcada quando o módulo não tem `ver`) e as ações ao lado. Lançamentos mantém o
  fieldset de escopo ("O que ela vê": tudo / setor / próprios) acima da linha.
- Marcar ação marca o `ver` (via `fecharCoerencia`); desmarcar o `ver` desmarca as ações
  do módulo, com aviso inline.
- Rótulos: os da §4.1 e os já existentes. Nenhum texto de esforço ou de sistema.
- Direção visual: `impeccable` (única skill de UI), na gramática já usada pela tela
  Hierarquia; sem redesenho do resto da página.

### 6.6 Listas de escolha

- Hooks novos em `app/src/lib/hooks/`: `useContasParaEscolha(espacoId)` e
  `useClientesParaEscolha(espacoId)`, lendo as views. Serviços correspondentes em
  `app/src/lib/services/`.
- **A régua de quem troca (alterado em 22/09 após auditoria):** *a tela **dona** do
  cadastro fica na tabela; o **consumidor cruzado** vai à view.* Tela dona é a que já
  está atrás do verbo do módulo dono pela rota e pela policy, e que precisa do cadastro
  inteiro para editar. Consumidor cruzado é a tela de outro módulo que só precisa
  **apontar** o registro.
- Trocam para a view: `DialogoDeBaixa`, `PedidosDoEspaco`, `FichaDoContrato`,
  `FaturamentoPage` (contas); `PedidosDoEspaco`, `ContratosPage`, `FaturamentoPage`,
  `DialogoAbrirChamado` (clientes). Continuam na tabela completa: `ContasPage`,
  `ExtratoDaConta`, `PainelDeConciliacao`, `CartaoDeCredito`,
  **`DialogoDeTransferencia`**, **`DialogoDePagamentoDeFatura`**,
  `ClientesDoEspaco`, `OportunidadesDoEspaco`.
- O lançamento (Lançamentos, base) escolhe conta pela view; quem tem `lancar` a lê.

(alterado em 22/09 após auditoria: `DialogoDeTransferencia` estava nas duas listas.
Medido — ele é aberto de **um** lugar só, `ContasPage.tsx:387`, que é a tela dona e já
está atrás de `ver_contas`. Pela régua acima ele **fica em `useContas`**. Em troca, a
`LinhaRapidaLancamento` de `LancamentosPage` entra na lista da view, pela frase abaixo.)

(alterado em 22/09, 2ª onda de auditoria: a mesma régua vale para
`DialogoDePagamentoDeFatura`, que é diálogo do módulo Contas. Medido — importado em
`ContasPage.tsx:32` e renderizado em `:405`, e em lugar nenhum mais; o botão "Pagar
fatura" do `CartaoDeCredito`, que também é tela dona, só dispara o `aoPagar` que a
`ContasPage` liga. Ele **fica em `useContas`**, e a lista da view passa a ter **sete**
arquivos distintos.)

(alterado em 23/09 após a T11: embed de contrato em pedidos. Hook novo
`useContratosParaEscolha(espacoId)` mais `useContratosPorPedido(espacoId)`, que
devolve `Map<pedido_id, ContratoParaEscolha>` já resolvido para o contrato
**vivo** — `uq_contrato_por_pedido_vivo` é índice parcial, então um pedido pode
ter um cancelado e um vivo, e é `contratoVivoDoPedido` quem escolhe. Em
`PedidosDoEspaco` o botão "Gerar contrato" passa a aparecer **só quando o mapa
não tem o pedido**.)

**Nota de domínio (23/09):** quem **FATURA precisa de `ver_contratos`** — as
cobranças faturáveis de `10.2` delegam a `contratos` (`contrato:contratos(...)`
em `services/faturamento.ts`), e sem o verbo a lista de emissão volta vazia.
`ver_faturamento` sozinho vê só as faturas **já emitidas**. Vai para o texto de
ajuda da matriz de cargo (T12) e para `PENDENTE-DO-DONO` (T13).

**Nota de domínio do SUPORTE (24/09, onda de conserto) — e ela CORRIGE o que a
versão anterior deste parágrafo dizia.** O que os três revisores de branch
mediram foi isto: `DialogoAbrirChamado` lia a **tabela** `contratos`, então um
atendente sem `ver_contratos` recebia lista vazia, o `<select>` de "Contrato em
vigor" só oferecia "Sem contrato (tempo e material)" e **todo chamado nascia
avulso — a hora faturada por `valor_hora_avulsa` em vez de consumir o pacote do
contrato.** Dado errado, efeito em dinheiro, nenhum sinal na tela.

O conserto **não** foi pedir `ver_contratos` a quem atende: foi ampliar a view
`contratos_para_escolha` (mais `cliente_id`, `setor_id` e `politica_sla_id`, e a
união ganhou `ver_suporte` / `atender_chamados` com as quatro pernas canônicas
sobre as colunas do contrato) e apontar o diálogo para ela. **`ver_suporte` ou
`atender_chamados` bastam para o chamado nascer amarrado ao contrato** —
`abrir_chamado` é `security definer` e valida o contrato com a RLS fora do
caminho, então nada mais é necessário ali.

O que CONTINUA exigindo `ver_contratos` de quem atende é a **leitura do
fechamento de horas** (`7.4`/`7.5`): `contrato_fechamentos_horas`,
`contrato_saldo_consumos` e `contrato_fechamento_eventos` passaram a **delegar a
`contratos`** nesta onda (eram planas, e `valor_hora_excedente` /
`valor_excedente` são dinheiro por contrato). A barra de consumo da ficha do
chamado não depende disso — ela vem da RPC `consumo_de_horas`, que é `security
definer` e está atrás de `ver_suporte`. **Quem fecha período precisa de
`ver_contratos` e também de `ver_suporte`; quem só atende, não.** A guarda de
coerência liga `gerir_contratos ⇒ ver_contratos`, nunca `⇒ ver_suporte` — um
cargo com `gerir_contratos` e sem `ver_suporte` é legal, e as duas seções da
ficha (`SecaoFechamentosDeHoras`, `SecaoPacoteDeHoras`) precisam tratar o
`42501` como erro, nunca como "nada pendente"/"sem pacote".

## 7. Casos de aceitação

1. **Cargo só com Consultor** (escopo próprios; `lancar`, `anexar_nota`, `editar_proprio`,
   `usar_consultor`): barra = Painel, Lançamentos, Consultor. `/empresa/contratos` por URL
   → Painel. `select * from contas/clientes/pedidos/contratos/faturas/chamados` → 0 linhas.
   Painel só com hero de saldo próprio e atalho. Lançar funciona (view de contas responde).
2. **Cargo com `ver_vendas` + escopo próprios:** vê Vendas; lista só os pedidos que criou
   (ou do setor, se escopo setor); escolhe cliente pela view; `select * from clientes` → 0.
3. **Cargo com `faturar` marcado sem `ver_faturamento`:** a tela marca o `ver` sozinha; um
   `update cargos` direto sem o `ver` → `22023`.
4. **Dono:** vê tudo, sem nenhum verbo marcado (`espacos_onde_posso` inclui dono).
5. **Admin protegido e cargos existentes** após a 0071: têm os oito `ver`; nenhuma aba
   sumiu para ninguém no deploy (D5).
6. **Cargo novo** criado na tela depois da fase: nasce com Lançamentos e nada mais.
7. **Contratos, dívida 157:** cargo de escopo setor vê só contratos do seu setor ou que criou.

## 8. Testes

- **PGlite (unit):** uma spec por família reescrita, três atores (dono; cargo com o `ver`;
  cargo sem), mais escopo próprios/setor/tudo em `pedidos`, `contratos`, `oportunidades`;
  as duas views (quem tem verbo consumidor lê id+nome, quem não tem lê 0, ninguém lê
  saldo); as sete RPCs recusam `42501` sem o verbo; gatilho de coerência; rollback
  sobe-desce-sobe. Todo `expect` negativo com âncora positiva no mesmo teste (regra do
  repo: verde falso).
- **`permissoes.spec.ts`** existente: prende ordem/tamanho do enum, rótulos e pontos de
  aplicação — passa sem alteração de regra, só com os oito verbos na lista.
- **Unit puro:** `itensParaNav` com vínculos variados; `podeVerModulo`; `fecharCoerencia`.
- **Browser de fumaça (um, rede mockada, `visual-empresa`):** vínculo mockado só com
  Consultor → três itens na barra, `/empresa/contratos` redireciona ao Painel e o seletor
  de conta da linha rápida de Lançamentos tem opções (a prova real do caminho da view);
  vínculo com todos os `ver` → **doze itens** (Hierarquia depende da RPC `gerir_pessoas`,
  que o cenário não concede), e as doze rotas de módulo abrem. O fino (matriz de cargo,
  Painel bloco a bloco) o dono valida à mão, como combinado desde 02/09.

(alterado em 22/09 após auditoria: era "treze itens". O cenário do teste monta um cargo
sem `gerir_pessoas` e mocka `espacos_onde_posso` devolvendo `[]`, então `itensParaNav`
entrega **doze** — a barra inteira menos Hierarquia. O teste sempre derivou a contagem;
a frase é que estava errada.)
- **Portão de fecho:** `lint`, `build`, `unit`, `visual-empresa`, `visual --workers=1`,
  em série.

## 9. Fora desta fase (dívidas a registrar no fecho)

- Escopo em `clientes`/`contas`/`fornecedores` (cadastros não têm setor nem autor; Vhsys
  tem "Somente deste usuário" para Clientes — candidato futuro).
- `projetos` continua transversal (decisão de 03/09).
- Apertar os verbos dos cargos das empresas já existentes: operação do dono na tela
  Hierarquia, depois do deploy (vai para `docs/PENDENTE-DO-DONO.md`).
- Policies de **escrita** não ganham perna de `ver` (coberto pelo gatilho de coerência).
- Campanha do Consultor (dívidas 262-265) segue pausada; a fase 3 dela depende desta.

## 10. Tamanho, honestamente

Duas migrations (uma delas a maior desde Contas: ~12 policies, 2 views, 7 RPCs
republicadas, 1 coluna com backfill, 1 gatilho, concessão em massa, 2 rollbacks), um
arquivo de fonte única no `lib/`, navegação, guarda de rota, Painel bloco a bloco, tela
de cargo em matriz, dois hooks e cerca de dez telas trocando de hook, e a bateria de
PGlite. Estimativa: **doze tarefas** no plano, com revisão entre elas. É o caminho de
mercado; o tamanho é dito, não cortado.
