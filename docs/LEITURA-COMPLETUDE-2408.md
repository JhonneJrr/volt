# Leitura de completude — Volt Empresa vs. Volt Pessoal (24/08)

**Motivo deste documento.** Em 24/08, depois de ver as 9 abas funcionando, o dono
recolocou o objetivo: o Volt Empresa não é para uma demo pontual de 25/08 — é
para ser um app **completo**, no mesmo nível de maturidade do Volt Pessoal, em
funcionalidade, design, usabilidade e UX/UI. Isto substitui o enquadramento de
demo que guiava as decisões até aqui (ver `docs/arquivo/ROTEIRO-DEMO-2508.md`,
arquivado nesta data com nota explicando por quê).

**Como foi feito.** Três auditorias independentes e paralelas, cada uma lendo o
código de verdade (nunca supondo), cruzando com `docs/MAPA-DE-PROCESSOS.md` e o
`docs/ROADMAP-EMPRESA.md`:

1. Redundância estrutural entre as 9 abas.
2. Paridade funcional com o Volt Pessoal (controle de mês, filtros, Ajustes).
3. Qualidade de design/UX/UI, aba por aba.

Este documento consolida as três num plano único. **Nenhuma mudança de código
foi feita ainda** — é leitura, para o dono decidir prioridade.

---

## O achado mais grave: o app é inescapável pela interface

`AppShellEmpresa` não tem cabeçalho, menu de usuário nem botão "Sair" — é só a
navegação lateral (9 itens) mais `<Outlet/>`. `useSair` só é referenciado na
guarda de rota (`ProtectedRoute.tsx`), nunca num botão. **Quem loga pela porta
de empresa não tem como sair pela UI.** O Pessoal tem isto resolvido via
`AjustesPage` → `SessaoCard`. Isto sozinho já desqualifica o app de "completo"
e deveria ser o primeiro conserto, independente de qualquer outra decisão deste
documento.

---

## 1. Redundância estrutural — abas que são a mesma coisa

**"A pagar", "A receber" e "Conferência" são o mesmo componente três vezes.**
`TitulosPage` é literalmente `export function TitulosPage({ tipo })`, montado
duas vezes no router com `tipo="saida"` e `tipo="entrada"`. `Conferência` é a
mesma lista sem o filtro de `tipo` (a união das outras duas) mais um botão de
baixa. As três são 3 vistas de 1 tabela com 1 filtro-base.

O mapa de processos trata `12.1` (a receber), `12.3` (a pagar) e `12.4`
(conciliação) como microprocessos distintos — mas **distinção de processo não
exige distinção de rota**. A própria `HierarquiaPage` já prova isso no código:
resolve 3 processos (`14.2`, `3.1`, `14.6`) numa rota só, com sub-abas internas
(`BarraDeAbas`: Pessoas | Cargos | Setores).

**Recomendação:** fundir as três numa aba **"Pendências"** (ou "Contas"), com
sub-abas Pagar | Receber | Conferir, no mesmo padrão que a Hierarquia já usa.
Reduz 3 itens de navegação para 1 sem apagar a distinção do mapa — ela vira
sub-aba, não desaparece.

**O que NÃO fundir, e por quê:**
- **DRE e Orçamento** — decisão do dono já tomada em 23/08 (reverteu o Ruling
  12 que as juntaria); ambas têm lógica própria densa. Manter separadas.
- **Consultor** — 275 linhas, chat persistido, memórias, export; não é
  wrapper fino. Virar dock flutuante perderia espaço de tela numa conversa
  longa. Manter aba própria.
- **Hierarquia** — é o modelo a copiar, não a mudar.

**O que falta, e não é redundância — é ausência:**
- **Carteira/Contas.** Hoje o espaço de empresa tem uma única conta fixa
  ("Caixa"); não existe tela para cadastrar mais contas bancárias. Uma empresa
  real quase sempre tem mais de uma conta.
- **Análises.** Foi tirada do escopo em 23/08 porque não havia dado para
  mostrar (Dívida 19, antes do checkbox de pendente existir). Essa razão não
  existe mais — a Etapa 0 já provou que o espaço tem dado real. Vale
  reavaliar reintroduzir.

---

## 2. Qualidade de design/UX/UI

**Achados de casca, afetando as 9 abas juntas:**

- **Sem `ThemeToggle`.** Quem entra pela porta de empresa fica preso ao tema
  do sistema, sem controle — o Pessoal tem o toggle em dois lugares.
- **Sem bottom nav mobile.** Abaixo de 1024px a navegação lateral vira uma
  faixa horizontal rolável — funciona, mas é visivelmente mais cru que a
  bottom nav "glass" fixa do Pessoal.
- **Sem `<Mare/>`**, a camada de animação ambiente que o Pessoal usa como
  assinatura visual.
- **Zero warnings de lint no código de empresa** — os 36 warnings do projeto
  são todos do lado Pessoal/compartilhado. O código novo está limpo nisso.

**Por aba:**

| Aba | Nota | Razão |
|---|---|---|
| Painel | No nível do Pessoal | `GlassCard` + `StatTile` (que já traz animação própria), loading/erro por cartão |
| Lançamentos | Quase no nível do Pessoal | Reaproveita `ListaGastos` (ícone, cor, agrupamento por dia) |
| A pagar / A receber / Conferência | Cru | Usa `ListaDeLancamentos` — **sem** ícone de categoria, **sem** cor, **sem** `+`/`−`, **sem** agrupar por dia. A mesma transação parece "pior" dependendo de qual das três telas a mostra |
| DRE | Cuidado | 5 `GlassCard`, loading/erro tratado linha a linha |
| Orçamento | Cru na tela-mãe | A lógica pesada mora em `OrcadoXRealizado` (boa); a página em si delega tudo, sem `GlassCard` próprio |
| Hierarquia | A mais rica | 508 linhas, 3 sub-abas, recorte por permissão bem implementado — mas a Dívida 16 (polimento pedido pelo dono) segue aberta |
| Consultor | Correto | Casca corrigida (achado antigo do ledger sobre herdar CSS do Pessoal foi mesmo consertado — confirmado no código atual) |

---

## 3. Paridade funcional com o Pessoal

### Controle de mês/período — a queixa central do dono

`periodoDoMesCorrente()` é hard-coded em `new Date()`, sem parâmetro de mês.
As 4 telas presas nele (Painel, DRE, Lançamentos, Orçamento) não têm como
mostrar mês passado.

**O Pessoal já resolveu isso, duas vezes, de formas ligeiramente diferentes:**
- `CarteiraPage`/`GastosPage` têm um `BotaoMes` com cursor de mês
  (anterior/próximo) — **duplicado entre as duas telas**, candidato a virar
  componente compartilhado nesta mesma limpeza.
- `AnalisesPage` tem um seletor de janela (3/6/12 meses).

**A boa notícia:** é problema de UI, não de dado. `useTransacoes` já aceita
`dataInicio`/`dataFim` arbitrários — é assim que o mês corrente já funciona
hoje. `OrcadoXRealizado` já recebe `mesReferencia` solto. **O hook e a
agregação já suportam qualquer mês.** Falta só extrair o `BotaoMes` existente
e plugar nas 4 telas de empresa.

### Outras lacunas medidas

- **Sem gráfico de tendência histórica** em nenhuma tela de empresa — toda
  tela é fotografia de 1 mês; o Pessoal tem visão de 6/12 meses.
- **"A pagar"/"A receber" são só leitura** — sem `acao` de Conferir/editar
  (diferente de Conferência, que já tem). Precisa ir a outra aba para agir.
- **Bug real de ordenação:** `TitulosPage` promete "das mais próximas de
  vencer" mas a query ordena do mais distante para o mais próximo — o oposto
  do texto da tela.
- **Sem painel de Ajustes da empresa.** Hoje a gestão de membros mora na
  Ajustes do app Pessoal (Dívida 15, já registrada). Faltam também: Sair
  (achado crítico acima), 2FA, dados cadastrais da empresa (razão social,
  CNPJ, endereço), moeda, exportação de dados, LGPD — nada disso existe em
  lugar nenhum, nem escondido.
- **Sem filtro por setor/centro de custo na UI** de Lançamentos — o hook já
  filtra por `setorId`, falta o controle visual.
- **Ausências que são gap dos DOIS apps, não só do Empresa** (então não são
  prioridade de paridade, são débito de produto mais amplo): busca por texto,
  exportação CSV/PDF de dados financeiros, anexo/comprovante em lançamento,
  recorrência de lançamento, paginação de lista.

---

## Lista consolidada, priorizada (menor esforço → maior impacto primeiro)

**Críticos de usabilidade — baixo esforço, alto impacto:**

1. **Botão "Sair" no `AppShellEmpresa`** — hoje o app é inescapável pela UI.
2. **Corrigir a ordenação de "A pagar"/"A receber"** para bater com o texto da
   tela — 1 linha.
3. **`ThemeToggle` na casca de empresa** — componente já existe, falta plugar.
4. **Colorir/assinar valores em `ListaDeLancamentos`** (`+`/`−`,
   `text-positive`/`text-negative`) — mesma transação não deveria ler
   diferente conforme a aba.
5. **Ícone/cor de categoria e agrupamento por dia em `ListaDeLancamentos`** —
   reaproveitar o padrão que `ListaGastos` já tem pronto.
6. **`acao` (Conferir/editar) em `TitulosPage`** — reaproveitar o que
   `ConferenciaPage` já tem.

**Paridade estrutural — esforço médio:**

7. **Extrair `BotaoMes`/cursor de `CarteiraPage`/`GastosPage` num componente
   compartilhado** (eliminando a duplicação entre elas de quebra) e plugar em
   Painel, DRE, Lançamentos e Orçamento.
8. **Fundir "A pagar" / "A receber" / "Conferência"** numa aba com sub-abas,
   padrão Hierarquia.
9. **Filtro por setor/centro de custo na UI de Lançamentos.**
10. **Painel de Ajustes da empresa** (Sair, 2FA, dados cadastrais) — fecha a
    Dívida 15 de uma vez.
11. **Gráfico de tendência histórica no Painel/Análises de empresa** —
    componente de gráfico já existe, é composição nova.
12. **Reavaliar reintroduzir "Análises"** agora que há dado real.
13. **Fechar a Dívida 16** (polimento de usabilidade/design da Hierarquia) —
    já é pauta pendente do dono.
14. **Carteira/Contas** — permitir mais de uma conta bancária por empresa.

**Esforço maior, ou débito dos dois apps (não é regressão do Empresa):**

15. Bottom nav mobile no padrão glass do Pessoal.
16. Moeda / exportação de dados / LGPD no painel de Ajustes.
17. Paginação de listas de transações.
18. Busca por texto nas listas.
19. Anexo/comprovante em lançamento (upload + storage).
20. Recorrência de lançamento (motor de agendamento) — o item mais caro da
    lista.

---

## O que NÃO mudar

- **DRE separada de Orçamento** — decisão do dono, já revertida uma vez
  (Ruling 12), não reabrir sem novo pedido dele.
- **Consultor como aba própria**, não dock — conteúdo denso demais para
  flutuante.
- **Hierarquia como está estruturalmente** (sub-abas) — é o modelo a copiar
  para a fusão do item 8, não algo a refazer.
