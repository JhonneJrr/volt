# Fase Empresa 4 — De demo a produto · Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Consertar o bug crítico do provisionamento de funcionário, transformar Lançamentos em planilha viva (com anexo de NF no desktop), fazer o Painel virar o hub real das abas, e dar camada visível ao motor de setor.

**Architecture:** Tudo na porta empresa (`.tema-empresa` / `features/empresa/`), exceto a Onda 0 (Edge Function) e o canal de anexo (Storage). Nenhuma migration de schema; as únicas mudanças fora do frontend são a function `criar-funcionario` (1 linha + deploy, gate do dono) e o bucket de Storage (SQL + gate do dono). O Pessoal não muda 1px.

**Tech Stack:** React 19 + TS strict, Tailwind v4 (tokens), lucide-react, Playwright (`unit`/`visual`/`visual-empresa`), Supabase (REST + Storage + 1 Edge Function).

**Spec:** `docs/superpowers/specs/2026-08-24-volt-empresa-produto-fase4-design.md` — decisões do dono de 24/08; em conflito, o spec vence.

## Global Constraints

- **Modelo: implementadores e revisores em Sonnet** (ordem do dono, 24/08); revisão final da branch no modelo mais capaz (convenção da skill). Declarar o modelo em todo despacho.
- Agentes rodam TODO comando de teste em **PRIMEIRO PLANO** (nunca `run_in_background` — já travou 3 tasks da fase 3) e commitam em etapas.
- Cores SEMPRE via tokens (`bg-surface`, `text-accent`, `--color-*`). Nenhum hex solto em componente.
- `cn()` NÃO usa tailwind-merge — classe da base vence a passada.
- Dinheiro soma em **centavos inteiros** (`Math.round(v*100)`); float só em exibição.
- `prefers-reduced-motion` respeitado em toda animação nova, com fallback estático.
- Ícones lucide-react; copy pt-BR com acentos corretos.
- `lib/` é a única porta ao backend — tela nunca importa `@supabase/supabase-js`.
- **PROIBIDO:** push/merge em master · migration de schema · tocar `supabase/migrations/` · `sed -i` em arquivo CRLF (docs se editam com python modo binário).
- **GATES DO DONO (parar e perguntar, nunca presumir):** deploy da Edge Function (Task 1, Step 5) · SQL de bucket/policies de Storage (Task 4, Step 1). Autorização genérica anterior NÃO cobre estes dois.
- Portas 5183/5184 são do Playwright — fechar dev servers antes de suíte visual; `visual` roda ISOLADA (flakies conhecidos: `mare.spec.ts:279/:305`, `nota-fiscal.spec.ts:188` — re-rodar `--workers=1` antes de reportar falha).
- Baselines de partida (24/08, HEAD `096f8ae`): `unit 582` · `visual-empresa 89` · `visual 210+2 skipped` · `lint 0 erro/37 warn` · `build` limpo. Nenhuma pode regredir; contagens novas são anotadas no relatório da task que as mudou.
- Portão por ONDA (fim de cada onda): `lint` + `build` + `unit` + `visual-empresa`; Ondas A e C acrescentam `visual` ISOLADO (arquivos compartilhados com o Pessoal na vizinhança).
- Fixtures de teste manual: conta QA dona (`volt.teste.empresa.qa@gmail.com` / `TesteEmpresa2026`) e funcionário QA (`volt.teste.func.qa@gmail.com`, senha trocada pelo dono) — espaço `2cf2bc68-eb4c-4e60-93cd-6dad889486c0`. NUNCA criar usuário novo em produção por teste automatizado.

## Estrutura de arquivos da fase

```
supabase/functions/criar-funcionario/index.ts   [M] tipo_conta no UPDATE de perfis
app/src/
  lib/agregacao.ts                              [M] projecaoFimDoMes()
  lib/services/vinculo.ts                       [C] lerMeuVinculo() + espacosOndeGerencio()
  lib/services/anexos.ts                        [C] subirNota()/removerNota() (Storage)
  lib/hooks/useMeuVinculo.ts                    [C] hook do vínculo (setor/cargo/papel)
  features/empresa/
    AppShellEmpresa.tsx                         [M] nav dinâmica (Hierarquia gated)
    components/
      MenuAvatar.tsx                            [M] contexto setor·cargo + item Perfil
      PerfilDialog.tsx                          [C] trocar nome
      TopbarEmpresa.tsx                         [—] (não muda)
      ListaDeLancamentos.tsx                    [M] chip de setor, células editáveis, clipe
      CelulaEditavel.tsx                        [C] célula inline genérica
      LinhaRapidaLancamento.tsx                 [C] linha de criação estilo planilha
      DrawerDetalhes.tsx                        [C] detalhes + anexo do lançamento
      EstadoVazioRecorte.tsx                    [C] vazio que explica o recorte
      graficos/RioFluxo.tsx                     [M] trecho futuro tracejado
      paineis/MiniDre.tsx                       [C] bloco resultado do mês
      paineis/OrcadoCompacto.tsx                [C] bloco orçado x realizado
      paineis/GastoPorSetor.tsx                 [C] bloco por setor
    pages/
      PainelPage.tsx                            [M] blocos novos do hub
      LancamentosPage.tsx                       [M] planilha viva; modal de edição sai
      PendenciasPage.tsx                        [M] chips de setor (herda da lista)
      DrePage/OrcamentoPage/…                   [M] eyebrow de papel (Task 11)
app/tests/
  criar-funcionario.spec.ts                     [M] tripwire tipo_conta
  visual-empresa/planilha-viva.spec.ts          [C]
  visual-empresa/anexo-nota.spec.ts             [C]
  visual-empresa/painel-hub.spec.ts             [C]
  visual-empresa/recorte-visivel.spec.ts        [C]
  visual-empresa/nav-por-permissao.spec.ts      [C]
```

---

# ONDA 0 — O conserto crítico

### Task 1: `criar-funcionario` grava `tipo_conta` ⚠️ gate do dono no deploy

**Files:** Modify `supabase/functions/criar-funcionario/index.ts` (:339 comentário, :368-371 UPDATE) · Modify `app/tests/criar-funcionario.spec.ts` (tripwires, seguir o padrão dos 8 existentes)

**Contexto do bug (medido em produção, 24/08):** a function grava `tipo_conta:'trabalho'` só em `app_metadata` (`:339`), canal que NINGUÉM lê — `handle_new_user()` lê `raw_user_meta_data` e aplica o default `'pessoal'`; o UPDATE de `perfis` (`:370`) não inclui `tipo_conta`. Todo funcionário provisionado nasce `'pessoal'` e a porta da empresa o expulsa ("esta conta é pessoal"). Reproduzido ao vivo com o funcionário QA.

- [ ] **Step 1 (teste primeiro):** tripwire de texto novo em `app/tests/criar-funcionario.spec.ts`, no padrão dos existentes (leem `index.ts` como string): o trecho do `.from('perfis').update({...})` contém `tipo_conta: 'trabalho'`. Rodar só este arquivo: FAIL.
- [ ] **Step 2:** em `index.ts`, incluir `tipo_conta: 'trabalho'` no objeto do UPDATE de perfis (`:370`); no comentário da `:339`, registrar que o `app_metadata` é só intenção — quem vale é a coluna (o trigger lê `raw_user_meta_data`, não `app_metadata`; este UPDATE é a correção do bug de 24/08 em que funcionário nascia 'pessoal').
- [ ] **Step 3:** `npx deno check supabase/functions/criar-funcionario/index.ts` (rede manual da dívida 13 — os 4 erros pré-existentes documentados não aumentaram); tripwire PASS; rodar o arquivo de spec inteiro.
- [ ] **Step 4: Commit** `fix(empresa): criar-funcionario grava tipo_conta no perfil — funcionário nascia 'pessoal' e era expulso da porta (achado 24/08)`
- [ ] **Step 5: ⛔ PARAR — deploy é gate do dono.** Reportar DONE com a nota "deploy pendente de autorização". O CONTROLADOR pergunta ao dono; autorizado, o deploy é `supabase functions deploy criar-funcionario` com `SUPABASE_ACCESS_TOKEN` = o ÚLTIMO `sbp_` de `credenciais-supabase.secret.txt` (`tail -1`; o primeiro está revogado). Smoke pós-deploy: chamar a function SEM `Authorization` → 401/403, nunca 200 (não rodar caso positivo contra produção — regra dura).

**PORTÃO DA ONDA 0:** `npm run lint && npm run build && npm test -- --project=unit` (a function não tem suíte visual).

---

# ONDA A — Planilha viva

### Task 2: Linha rápida de lançamento

**Files:** Create `app/src/features/empresa/components/LinhaRapidaLancamento.tsx` · Modify `app/src/features/empresa/pages/LancamentosPage.tsx` (montar a linha acima da lista; descobrir a instância de `useGastosData` com `grep -n "useGastosData" app/src/features/empresa/pages/LancamentosPage.tsx`) · Test: Create `app/tests/visual-empresa/planilha-viva.spec.ts` (padrão de mock de rede dos vizinhos — `interceptarRest`/`injetarSessaoFake`)

**Interfaces:**
- Consumes: `NovoGastoInput` (`useGastosData.ts` — `{valor, descricao, categoria_id, conta_id, data, pendente?, tipo?}`), `adicionarGasto(input)` da instância existente da página, `Categoria`/`Conta` já carregadas pela página.
- Produces:
  ```tsx
  export interface LinhaRapidaProps {
    categorias: Categoria[];
    contas: Conta[];
    aoCriar: (input: NovoGastoInput) => void;
    /** setores para o seletor; ausente/vazio esconde a coluna (funcionário não escolhe setor — o gatilho do banco carimba). */
    setores?: Array<{ id: string; nome: string }>;
  }
  export function LinhaRapidaLancamento(props: LinhaRapidaProps): JSX.Element
  ```

- [ ] **Step 1 (teste primeiro):** spec com 3 casos — (a) preencher descrição/valor/categoria e Enter dispara POST com o corpo certo (assert no corpo interceptado: `valor`, `tipo`, `efetivada`); (b) após Enter, o foco volta ao primeiro campo e a DATA é mantida (lançamento em lote); (c) toggle +/− alterna `tipo` no corpo. FAIL.
- [ ] **Step 2:** implementar a linha: grid com as mesmas colunas da lista (data · descrição · categoria · valor · tipo ±  · pendente), fundo `bg-accent-soft` e borda superior `border-accent` (a linha é visivelmente "de criação", como no mockup aprovado); Tab navega, Enter em qualquer campo grava se descrição+valor+categoria válidos (senão foca o primeiro inválido); Esc limpa. `aria-label` por campo. SEM modal, SEM navegação.
- [ ] **Step 3:** montar na `LancamentosPage` acima da lista; o botão "Novo gasto"/modal de CRIAÇÃO sai da página (a linha o substitui). O `AddGastoDialog` continua importado só se a edição ainda o usa (Task 3 remove).
- [ ] **Step 4:** spec PASS; rodar também os specs existentes de lançamentos da empresa (`grep -rln "LancamentosPage\|empresa-lancamentos" app/tests --include=*.spec.ts`) e ajustar expectativas do botão removido.
- [ ] **Step 5: Commit** `feat(empresa): linha rápida de lançamento — criar vira digitação corrida (spec §5, decisão e)`

### Task 3: Edição inline — o modal morre na porta empresa

**Files:** Create `app/src/features/empresa/components/CelulaEditavel.tsx` · Modify `app/src/features/empresa/components/ListaDeLancamentos.tsx` (prop nova opt-in) · Modify `app/src/features/empresa/pages/LancamentosPage.tsx` (liga a prop; remove o caminho de edição por modal) · Test: ampliar `planilha-viva.spec.ts`

**Interfaces:**
- Consumes: `editarGasto` de `useGastosData` (levantar assinatura exata: `grep -n "editarGasto" app/src/features/gastos/useGastosData.ts` — é o PATCH parcial da Task 10 da fase 3: só envia campo presente no input).
- Produces:
  ```tsx
  export interface CelulaEditavelProps {
    valor: string;                        // exibição atual
    formato: 'texto' | 'dinheiro' | 'data';
    aoGravar: (novo: string) => void;     // chamado só se mudou
    rotulo: string;                       // aria-label
  }
  export function CelulaEditavel(props: CelulaEditavelProps): JSX.Element
  // ListaDeLancamentos ganha:
  //   edicaoInline?: { aoEditar: (id: string, campos: Partial<NovoGastoInput>) => void }
  // Ausente (Pendências e todo consumidor atual) => lista idêntica à de hoje.
  ```

- [ ] **Step 1 (teste primeiro — disciplina de PATCH parcial, por campo):** editar SÓ o valor de uma linha gera PATCH cujo corpo contém `valor` e NÃO contém `descricao`/`tipo`/`efetivada`/`data` (assert de ausência, padrão `'campo' in corpo === false` da fase 3); editar só a descrição idem no outro sentido; Esc não dispara rede. FAIL.
- [ ] **Step 2:** `CelulaEditavel`: exibe o valor; clique (ou Enter com foco) troca para `<input>` com o valor cru; Enter grava (se mudou), Esc cancela, blur cancela (não grava — decisão conservadora, gravar é gesto explícito); `formato: 'dinheiro'` edita em reais com vírgula e converte em `Math.round(parseFloat*100)/100` para o input do hook (o hook já converte a centavos).
- [ ] **Step 3:** `ListaDeLancamentos` com `edicaoInline` presente: descrição, valor e data viram `CelulaEditavel`; categoria vira `<select>` inline no clique. Sem a prop: NENHUM hunk de render muda (provar lendo o diff).
- [ ] **Step 4:** `LancamentosPage`: passa `edicaoInline={{ aoEditar: (id, campos) => editarGasto({ id, ...campos }) }}`; remove o estado/handler que abria `AddGastoDialog` em edição; o import do dialog sai se não sobrar uso. **Releia o componente compartilhado e confirme: consumidor sem a prop nova renderiza EXATAMENTE como antes** (o Pessoal não usa `ListaDeLancamentos`, mas Pendências usa — ela fica sem edição inline nesta fase).
- [ ] **Step 5:** specs PASS; rodar `visual-empresa` inteiro. Commit `feat(empresa): edição inline na lista — o modal de edição morre na porta empresa (spec §5)`

### Task 4: Anexo de NF no desktop ⚠️ gate do dono no Storage

**Files:** Create `app/src/lib/services/anexos.ts` · Create `app/src/features/empresa/components/DrawerDetalhes.tsx` · Modify `ListaDeLancamentos.tsx` (clipe por linha, opt-in pela mesma família de prop) · Modify `LancamentosPage.tsx` · Test: Create `app/tests/visual-empresa/anexo-nota.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  // lib/services/anexos.ts — única porta ao Storage
  export async function subirNota(espacoId: UUID, transacaoId: string, arquivo: File): Promise<string> // devolve a URL gravada em boleto_url
  export async function removerNota(espacoId: UUID, transacaoId: string, url: string): Promise<void>
  // DrawerDetalhes
  export interface DrawerDetalhesProps { transacao: Transacao | null; aoFechar: () => void;
    aoAnexar: (arquivo: File) => void; aoRemoverAnexo: () => void }
  ```

- [ ] **Step 1: ⛔ GATE DO DONO — infra de Storage.** Medido em 24/08: `storage.buckets` e as policies de `storage.objects` estão **VAZIOS** em produção. Apresentar ao dono (via controlador) o SQL abaixo e SÓ aplicar (pooler, instrução por instrução, conferindo `rowCount`) com autorização explícita:
  ```sql
  insert into storage.buckets (id, name, public) values ('notas', 'notas', false);
  create policy "notas_insert" on storage.objects for insert to authenticated
    with check (bucket_id = 'notas' and (storage.foldername(name))[1] in (select public.espacos_meus()::text));
  create policy "notas_select" on storage.objects for select to authenticated
    using (bucket_id = 'notas' and (storage.foldername(name))[1] in (select public.espacos_meus()::text));
  create policy "notas_delete" on storage.objects for delete to authenticated
    using (bucket_id = 'notas' and (storage.foldername(name))[1] in (select public.espacos_meus()::text));
  ```
  Caminho do objeto: `<espaco_id>/<transacao_id>/<nome-sanitizado>` — a primeira pasta é o espaço, e é ela que a policy compara com `espacos_meus()`. Se o dono negar, a task degrada para: clipe desabilitado com tooltip "em breve" + drawer sem anexo — reportar DONE_WITH_CONCERNS.
- [ ] **Step 2 (teste primeiro):** spec com Storage MOCKADO na rede (interceptar `**/storage/v1/object/**`): clipe da linha abre file picker (input file oculto), escolher arquivo dispara upload no caminho `espacoId/transacaoId/...` e PATCH `boleto_url`; linha com `boleto_url` mostra o clipe "cheio" (`aria-label` distinto); abrir drawer mostra o anexo; remover dispara DELETE + PATCH `boleto_url: null`. FAIL.
- [ ] **Step 3:** `anexos.ts`: `supabase.storage.from('notas').upload(caminho, arquivo, { upsert: false })` + `getPublicUrl`?? NÃO — bucket privado: gravar em `boleto_url` o CAMINHO (`notas/<espaco>/<tx>/<arquivo>`) e exibir via `createSignedUrl` (60s) na hora de abrir. Sanitizar nome (`[^a-zA-Z0-9._-]` → `_`, máx 80 chars). Limite 10 MB, tipos `application/pdf`/`image/*` — recusar antes da rede com mensagem pt-BR.
- [ ] **Step 4:** clipe na linha (`Paperclip` do lucide) via prop opt-in `anexos?: {...}` no `ListaDeLancamentos` (mesmo padrão do `edicaoInline`); `DrawerDetalhes` desliza da direita (mesma disciplina de foco/Esc do `MenuAvatar`), mostra descrição/valor/categoria/setor/origem/criado_em + anexo com preview (imagem) ou link assinado (PDF); `prefers-reduced-motion`: aparece sem deslizar.
- [ ] **Step 5:** specs PASS. Commit `feat(empresa): anexo de nota fiscal no desktop — clipe na linha + drawer de detalhes (spec §5, decisão f)`

**PORTÃO DA ONDA A:** `lint` + `build` + `unit` + `visual-empresa` + **`visual` ISOLADO** (vizinhança de `useGastosData`/`AddGastoDialog`).

---

# ONDA B — Painel-hub

### Task 5: Mini-DRE e Orçado x realizado compacto

**Files:** Create `paineis/MiniDre.tsx` e `paineis/OrcadoCompacto.tsx` (em `app/src/features/empresa/components/paineis/`) · Modify `PainelPage.tsx` · Test: Create `app/tests/visual-empresa/painel-hub.spec.ts`

**Interfaces:**
- Consumes: `resultado(itens)` de `lib/agregacao.ts` (`{receita, despesa, saldo}` em reais — internamente centavos); os hooks de orçamento que `OrcamentoPage` já usa (levantar: `grep -n "useOrcamentos\|orcamento" app/src/features/empresa/pages/OrcamentoPage.tsx | head`); `useMesAtivo()`; `paths.empresaDre`, `paths.empresaOrcamento`.
- Produces:
  ```tsx
  export function MiniDre({ transacoes }: { transacoes: Transacao[] }): JSX.Element
  export function OrcadoCompacto({ /* mesmas entradas agregadas que OrcadoXRealizado — copiar o tipo exato no Step 1 */ }): JSX.Element
  ```

- [ ] **Step 1:** ler `OrcadoXRealizado.tsx` e extrair o TIPO das linhas agregadas que ele consome (a agregação e o CRUD são intocáveis — decisão da Task 19 da fase anterior); `OrcadoCompacto` consome o MESMO dado, renderiza no máx. 4 centros (os de maior % usado), barra fina, estouro em `--negative` hachurado, rodapé "N de M dentro do orçado".
- [ ] **Step 2 (teste primeiro):** spec: com o mock, Mini-DRE mostra receita/despesa/resultado/margem do mês ativo (valores exatos do mock via `formatBRL`); clique navega à DRE; `OrcadoCompacto` só renderiza se houver orçamento no mês (mock sem orçamento → bloco ausente); clique navega ao Orçamento. FAIL → implementar → PASS.
- [ ] **Step 3:** `MiniDre`: 4 números (`font-dado`), margem = `saldo/receita` (receita 0 → "—"), cores `text-positive`/`text-negative`; cartão `GlassCard` com eyebrow `2.3 · resultado do mês`; o cartão INTEIRO é clicável (`role="link"`, teclado).
- [ ] **Step 4:** montar os dois no `PainelPage` (linha nova entre o hero e a agenda; grid 2 col ≥`md`, empilha no mobile). As queries REUSAM `useTransacoes` do período que a página já tem — nenhuma query nova de transações.
- [ ] **Step 5:** Commit `feat(empresa): Painel-hub etapa 1 — mini-DRE e orçado x realizado compacto (spec §6)`

### Task 6: Visão por setor e o vazio que explica o recorte

**Files:** Create `paineis/GastoPorSetor.tsx` · Create `components/EstadoVazioRecorte.tsx` · Create `app/src/lib/services/vinculo.ts` + `app/src/lib/hooks/useMeuVinculo.ts` · Modify `PainelPage.tsx` · Test: Create `app/tests/visual-empresa/recorte-visivel.spec.ts` + caso unit para a agregação

**Interfaces:**
- Produces:
  ```ts
  // lib/services/vinculo.ts
  export interface MeuVinculo { papel: 'dono' | 'membro' | null; setorId: UUID | null;
    setorNome: string | null; cargoNome: string | null; escopo: 'tudo' | 'setor' | 'proprios' | null }
  export async function lerMeuVinculo(espacoId: UUID): Promise<MeuVinculo>
  // consulta: espaco_membros!inner com embed setor:setores(nome) e cargo:cargos(nome,escopo),
  // filtrada por usuario_id = auth.uid() (usar supabase.auth.getUser() ou a sessão do cache) e espaco_id.
  // hooks/useMeuVinculo.ts — useQuery(['vinculo', espacoId], staleTime 5min)
  export function useMeuVinculo(): { vinculo: MeuVinculo | null; isPending: boolean }
  // agregação pura (em lib/agregacao.ts):
  export interface GastoSetor { setorId: string | null; total: number /* reais */ }
  export function gastoPorSetor(itens: ReadonlyArray<Pick<Transacao, 'valor'|'tipo'|'setor_id'>>): GastoSetor[]
  // EstadoVazioRecorte
  export function EstadoVazioRecorte({ setorNome, mensagem }: { setorNome: string | null; mensagem: string }): JSX.Element
  ```

- [ ] **Step 1 (teste primeiro, unit):** `gastoPorSetor` soma SÓ saídas, em centavos por dentro (caso `0.1+0.2`), agrupa por `setor_id` com balde `null`, ordena desc por total. FAIL → implementar → PASS.
- [ ] **Step 2:** `lerMeuVinculo` + hook; devolver `null`s quando a linha não vem (mesma disciplina defensiva de `obterPerfilAcesso`). ATENÇÃO: um usuário pode ter 2 vínculos no mesmo espaço? Não — PK é (espaco, usuario); `maybeSingle`.
- [ ] **Step 3:** `GastoPorSetor`: precisa dos NOMES dos setores — consulta `setores` do espaço (service novo `listarSetores(espacoId)` em `vinculo.ts`, `select id, nome`); barras horizontais (% do total, `font-dado`), balde nulo rotulado "Sem setor"; eyebrow `1.2 · por setor`. Se o usuário só enxerga 1 setor (RLS já recortou as transações), o bloco mostra esse setor e o rodapé diz "você vê o setor X" — honestidade do recorte.
- [ ] **Step 4:** `EstadoVazioRecorte`: usado no `GastoPorSetor` vazio e EXPORTADO para as Tasks 8/11 usarem nas listas — texto padrão: `Você está vendo só o setor {setorNome}. {mensagem}` (sem setor/escopo amplo: só a `mensagem`). Spec visual: com mock de vínculo escopo `setor`, o vazio mostra o nome do setor. Integrar no `PainelPage`.
- [ ] **Step 5:** Commit `feat(empresa): visão por setor no Painel + vazio que explica o recorte (spec §6, achado A2)`

### Task 7: Forecast aritmético

**Files:** Modify `app/src/lib/agregacao.ts` · Modify `graficos/RioFluxo.tsx` · Modify `PainelPage.tsx` (hero) · Test: unit no spec de agregação existente + ampliar `painel-hub.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface ProjecaoMes { saldoProjetado: number; aReceber: number; aPagar: number } // reais
  export function projecaoFimDoMes(
    pendentes: ReadonlyArray<Pick<Transacao, 'valor'|'tipo'|'data'|'efetivada'>>,
    saldoAtual: number,           // reais (o número do hero de hoje)
    fimDoMes: string,             // 'AAAA-MM-DD' — periodo.dataFim do useMesAtivo
  ): ProjecaoMes
  // RioFluxo ganha prop opcional: projecao?: { entradas: number; saidas: number } — desenha
  // um 7º "mês" tracejado com esses valores; ausente => gráfico idêntico ao atual.
  ```

- [ ] **Step 1 (teste primeiro, unit):** ignora `efetivada: true`; ignora pendente com `data > fimDoMes`; **INCLUI pendente vencida** (data < hoje — decisão do spec §11.4: caixa que ainda vai sair conta); soma em centavos; caso completo com os dois tipos. FAIL → implementar → PASS.
- [ ] **Step 2:** hero do Painel: abaixo do saldo, linha `projetado p/ fim do mês: {formatBRL}` (`font-dado`, `text-text-secondary`; positivo/negativo colore) com `title`/`aria-label` "saldo atual + a receber − a pagar do mês". Rótulo literal **"projetado"** — não prometer certeza.
- [ ] **Step 3:** `RioFluxo` com `projecao`: último segmento tracejado (`stroke-dasharray`), rótulo do mês em itálico; reduced-motion não é afetado (sem animação nova). Sem a prop, ZERO hunk de diferença no SVG renderizado (os specs existentes de RioFluxo continuam passando sem edição — é a prova).
- [ ] **Step 4:** specs PASS; Commit `feat(empresa): forecast aritmético — saldo projetado no hero e trecho futuro no rio (spec §6, decisão h)`

**PORTÃO DA ONDA B:** `lint` + `build` + `unit` + `visual-empresa`.

---

# ONDA C — Setor visível, nav por permissão, perfil

### Task 8: Chip de setor nas listas

**Files:** Modify `ListaDeLancamentos.tsx` · Modify `LancamentosPage.tsx` + `PendenciasPage.tsx` (passam os setores) · Test: ampliar `recorte-visivel.spec.ts`

**Interfaces:**
- Consumes: `listarSetores(espacoId)` (Task 6). Produces: `ListaDeLancamentos` ganha `setores?: Array<{id: string; nome: string}>` — presente, cada linha com `setor_id` não-nulo mostra chip com o nome (token `bg-accent-soft`/`text-accent-strong`, `font-size` menor); ausente => render idêntico (mesma família opt-in das Tasks 3/4).

- [ ] **Step 1 (teste primeiro):** spec: com setores no mock, a linha mostra o chip com o NOME (não o uuid); linha com `setor_id` nulo não mostra chip; consumidor sem a prop não mostra nada. FAIL → implementar → PASS.
- [ ] **Step 2:** ligar nas duas páginas (hook `useQuery(['setores', espacoId])` — criar em `useMeuVinculo.ts` ao lado, `useSetores()`). Commit `feat(empresa): chip de setor nas listas — criar setor agora aparece (spec §6, dor 4 do dono)`

### Task 9: Avatar com contexto e Perfil simples

**Files:** Modify `MenuAvatar.tsx` · Create `PerfilDialog.tsx` · Test: ampliar `menu-avatar-foco.spec.ts` (existente da fase 3)

**Interfaces:**
- Consumes: `useMeuVinculo()` (Task 6), `salvarNome(usuarioId, nome)` de `lib/services/identidade.ts` (já existe — update direto permitido pela 0021), `useSessao()` para o uid/e-mail.
- Produces: `MenuAvatar` mostra no topo do menu (não clicável): nome + `setor · cargo` (dono: "dona da empresa"); item novo "Perfil" (`UserRound`) antes de "Sair" abre `PerfilDialog`.

- [ ] **Step 1 (teste primeiro):** spec: hover no avatar mostra o bloco de contexto com setor/cargo do mock; item Perfil abre o diálogo; salvar nome dispara PATCH em `perfis` com o corpo `{nome}` e nada mais; Esc fecha. FAIL.
- [ ] **Step 2:** bloco de contexto no topo do menu (`role="presentation"`, `text-text-secondary`, `font-size` menor) — dados do `useMeuVinculo`; papel `dono` → "dona da empresa" (sem setor/cargo).
- [ ] **Step 3:** `PerfilDialog`: `role="dialog"` `aria-modal`, foco preso, Esc/backdrop fecham (mesma disciplina da `PaletaComandos`); campos: nome (editável, salvar habilita se mudou), e-mail + setor + cargo (só leitura). Invalidar a query do perfil/saudação após salvar (levantar a queryKey: `grep -rn "perfis" app/src/lib/hooks --include=*.ts | grep -i "querykey\|useQuery" | head`).
- [ ] **Step 4:** specs PASS (incluindo os 2 de foco da fase 3 — o item novo não pode quebrar a ordem de foco). Commit `feat(empresa): avatar com setor·cargo e Perfil simples (spec §7, decisões c/d)`

### Task 10: Hierarquia recolhida — nav por permissão

**Files:** Modify `AppShellEmpresa.tsx` (ITENS `:45`, filtragem) · Modify `app/src/lib/services/vinculo.ts` (+`espacosOndeGerencio`) · Modify `app/src/routes/router.tsx` (guarda da rota) · Test: Create `app/tests/visual-empresa/nav-por-permissao.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  // lib/services/vinculo.ts
  export async function espacosOndeGerencio(): Promise<UUID[]>
  // supabase.rpc('espacos_onde_posso', { p_permissao: 'gerir_pessoas' }) — a RPC (0032) devolve
  // os espaços onde sou DONO ou tenho o verbo; papel dono curto-circuita lá dentro.
  ```

- [ ] **Step 1 (teste primeiro):** spec: mock da RPC devolvendo [] → nav SEM Hierarquia (6 itens) e deep link em `/empresa/hierarquia` redireciona ao Painel sem disparar as queries da tela (assert: a rota da Hierarquia não fez GET de membros); mock devolvendo o espaço → nav com 7 e a tela abre. FAIL.
- [ ] **Step 2:** `AppShellEmpresa`: a consulta da RPC entra no MESMO bloco de resolução que já decide `empresaDoUsuario` (`:301-306`) — a nav só renderiza depois que ambas resolvem, então a aba **não pisca** (risco §11.3; enquanto pende, nav renderiza os 6 itens estáveis + skeleton no lugar da 7ª? NÃO — renderizar 6 e acrescentar a 7ª quando confirmar é piscar ao contrário; a decisão: segurar a nav inteira no estado de carregamento que o shell JÁ tem para espaço). ITENS vira função `itensParaNav(podeGerirPessoas: boolean)`.
- [ ] **Step 3:** guarda na rota (router.tsx): componente fino `RotaHierarquia` que consulta o MESMO cache (`useQuery(['gerencio'])` compartilhada) e faz `<Navigate to={paths.empresaPainel} replace/>` se não pode — a tela nunca monta.
- [ ] **Step 4:** specs PASS + `visual-empresa` inteiro (os specs existentes de Hierarquia precisam do mock da RPC devolvendo o espaço — ajustar em lote). Commit `feat(empresa): Hierarquia só para dono e gerir_pessoas — nav por permissão (spec §7, decisão g)`

### Task 11: Identidade por papel + fecho da fase

**Files:** Modify `LancamentosPage.tsx`, `PendenciasPage.tsx`, `DrePage.tsx`, `OrcamentoPage.tsx`, `PainelPage.tsx` (eyebrows/subtítulos) · Modify `RETOMAR-AQUI.md` (⚠️ CRLF — python binário) · Test: lote final

- [ ] **Step 1:** subtítulo de papel sob o eyebrow existente de cada aba (padrão visual do `Eyebrow` da fase 3): Painel "ver tudo" · Lançamentos "registrar" · Pendências "cobrar e pagar" · DRE "apurar" · Orçamento "planejar". Uma linha, `text-text-muted`.
- [ ] **Step 2: portão completo em série** (portas livres): `lint`, `build`, `unit`, `visual-empresa`, `visual --workers=1`. Consertar qualquer vermelho antes de seguir.
- [ ] **Step 3:** `RETOMAR-AQUI.md`: topo reescrito — fase 4 entregue, portão medido, gates do dono que ficaram pendentes (deploy da function se ainda não autorizado; Storage se negado). Registrar as dívidas novas da fase: observação no drawer (exige migration), edição inline em Pendências, e o que o portão apontar.
- [ ] **Step 4: Commit** `docs: fase Empresa 4 fechada — planilha viva, painel-hub, setor visível, nav por permissão`

**PORTÃO DA ONDA C:** o do Step 2 acima (completo, com `visual` isolado).

---

## Portões (resumo)

| Onda | Comando |
|---|---|
| 0 | `lint` + `build` + `unit` |
| A | os da 0 + `visual-empresa` + **`visual` ISOLADO** |
| B | `lint` + `build` + `unit` + `visual-empresa` |
| C (fecho) | tudo, `visual --workers=1`, contagens registradas |

## Seleção de modelo por task (ordem do dono: Sonnet em tudo)

| Task | Modelo | Nota |
|---|---|---|
| 1-11 | sonnet | implementadores e revisores |
| revisão final | opus | convenção da skill — branch inteira |

## Fora do plano (não fazer sem palavra do dono)

Migrations de schema · merge/push em master · observação no lançamento · edição inline em Pendências · régua de cobrança · forecast estatístico · categorias por setor (Dívida 22) · fusão de abas · 2FA (proibido).
