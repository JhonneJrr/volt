# Perfil do usuário — página própria (Volt Empresa)

**Data:** 2026-09-02 · **Microprocesso:** `14.2` cadastro e cargo
(`docs/MAPA-DE-PROCESSOS.md`) · **Caminho:** arquitetural (rota e tela novas),
brainstorm feito em 02/09 com o dono, decisões via AskUserQuestion.

## 1. Por que

O "Perfil" de hoje é um diálogo de quatro campos (`PerfilDialog.tsx`, Task 9
da Onda C): nome editável, e-mail/setor/cargo só leitura. O dono chamou de
"abandonado". O menu do avatar já promete "Perfil", e o botão do avatar na
topbar é um círculo de gradiente sem nome nem iniciais.

## 2. Decisões do dono (02/09)

| Pergunta | Decisão |
|---|---|
| Ordem das fases | Perfil primeiro; gráfico da DRE e FitaCaixa depois, cada um em fase própria |
| Escopo | contexto de trabalho rico + troca de senha; **foto NÃO** ("iniciais é mais profissional") |
| Formato | página própria `/empresa/perfil`, aberta pelo menu do avatar; o diálogo some |
| Troca de e-mail | **adiada** — vira dívida no ROADMAP; a página mostra o e-mail e diz com quem falar |
| Bloco do cargo | verbos em linguagem de gente, com os rótulos de `ROTULO_PERMISSAO` |
| Iniciais fora da página | topbar (avatar) e, se couber numa tarefa, Pessoas/Hierarquia com o componente único |

**Backend: zero.** Tudo que a página lê já existe e já é liberado pelo RLS:
`perfis.nome` (grant de update por coluna, 0021), `espacos` (nome, `cnpj`,
`razao_social`), `cargos.permissoes`/`escopo` (via `useCargos`),
`espaco_membros.criado_em` (policy `espaco_membros_select`, 0022 — só falta
pedir a coluna no `select` de `vinculosDoEspaco`). Senha: `useTrocarSenha`
(`supabase.auth.updateUser`). Nenhuma migration, nenhum SQL em produção.

## 3. A página `/empresa/perfil`

Rota nova em `routes/paths.ts` (`empresaPerfil: '/empresa/perfil'` +
`previewEmpresaPerfil`), registrada em `router.tsx` dentro de
`RequerModoEmpresa`, componente `PerfilPage` com `lazy()` próprio em
`features/empresa/lazy.ts` (mesmo regime de code-splitting das outras).
**Não** entra em `itensDeNavegacao.ts`: chega-se pelo menu do avatar. Como a
`TopbarEmpresa` deriva o título dos itens da nav, ela ganha um fallback
explícito para esta rota ("Perfil", ícone `UserRound`) em vez do genérico
"Empresa" — sem isso a topbar mentiria o nome da tela.

Layout no vocabulário terminal-financeiro das outras abas (`GlassCard`,
`RotuloDeMicroprocesso codigo="14.2" texto="perfil"`, `p-6 lg:p-8`). Três
cartões empilhados, um por seção, largura máxima confortável (`max-w-3xl`)
porque é tela de leitura, não de grade.

### 3.1 Identidade

- **`Avatar`** (componente novo em `features/empresa/components/Avatar.tsx`):
  círculo com as iniciais do nome sobre o gradiente do Volt (o mesmo do botão
  da topbar), tamanhos `sm` (28px, listas), `md` (44px, topbar) e `lg` (72px,
  esta página). A função `iniciais(nome)` sai de `CartaoDePessoa.tsx` e
  `ListaHierarquia.tsx` (hoje **duplicada** nos dois) para
  `lib/nomes.ts`, pura e testada: "Maria da Silva" → "MS"; "Ana" → "A"; vazio
  → "?"; ignora espaços extras. Os dois arquivos passam a importar dela.
- **Nome**: `Input` com Salvar, exatamente a lógica de `PerfilDialog`
  (`salvarNome`, invalida `CHAVE_MEMBROS`, botão só habilita quando mudou).
  Sucesso avisa por toast (`avisar.sucesso('Nome salvo')`, regra da fase
  Avisos §3.4); erro fica inline via `mensagemDoBanco`.
- **E-mail**: só leitura (`useSessao`). Texto abaixo: "Para trocar o e-mail,
  fale com quem gere pessoas na empresa." — honesto sobre o que a tela não faz.

### 3.2 Onde você está

Só leitura. Fonte: `useMeuVinculo()` + `useEspacos()` (o espaço ativo) +
`useCargos(espacoId)` para as permissões do MEU cargo + `criado_em` do meu
vínculo (`useVinculos`).

- **Empresa**: `nome` do espaço; abaixo, `razao_social` e CNPJ formatado com
  `formatarCNPJ` (`lib/documento.ts`) quando existirem.
- **Setor · Cargo**: como no menu do avatar. Dono: "Dona da empresa", sem cargo.
- **O que você vê**: `ROTULO_ESCOPO[escopo]` ("Vê só os lançamentos do setor
  dela"). Dono: "Vê os lançamentos de toda a empresa".
- **O que você pode**: lista dos verbos do cargo, `ROTULO_PERMISSAO[p]`, na
  ordem de `PERMISSOES`, cada um com ícone de check. Verbo ausente **não
  aparece** (não é lista de checkboxes; é o que a pessoa pode). Dono: uma linha
  só, "Pode tudo — é a dona da empresa". Cargo sem verbo nenhum: "Este cargo
  ainda não tem permissões. Fale com quem gere pessoas."
- **Na empresa desde**: `formatMesAno(criado_em)` do vínculo ("agosto de 2026").

Enquanto `useMeuVinculo().isPending`: skeleton do cartão (`animate-pulse`,
`role="status"`). `isError`: mensagem "Não consegui carregar seus dados agora."
— nunca um cartão pela metade com "—" lido como fato (mesma disciplina de
`MenuAvatar`/`GastoPorSetor`).

### 3.3 Segurança

Cartão com o título "Senha" e um botão "Trocar senha" que **expande** um
formulário inline (não navega para `/trocar-senha` — aquela tela é o gate de
senha provisória, com redirect próprio e sem link de volta). O formulário é o
mesmo trecho de `TrocarSenhaPage` (campo `Nova senha`, `DICA_POLITICA_SENHA`,
`senhaAtendePolitica` antes da rede, `useTrocarSenha`), extraído para
`features/auth/components/FormularioNovaSenha.tsx` e consumido pelos dois
lugares — `TrocarSenhaPage` passa a usá-lo também, para não haver duas cópias
da mesma política. Sucesso: toast "Senha trocada", formulário recolhe. Erro:
inline, como hoje.

## 4. Iniciais fora da página

- **Topbar**: o botão de `MenuAvatar` renderiza `<Avatar nome={meuNome} tamanho="md" />`
  em vez do gradiente vazio. O nome já vem de `useMembros` (hoje só busca com
  o menu aberto — passa a buscar sempre que há `espacoId`, para as iniciais
  aparecerem sem abrir o menu; é a mesma query que `PessoasPage` já dispara).
  Sem nome resolvido: gradiente sem letra, como hoje (nunca "?" na topbar).
- **Pessoas e Hierarquia**: `CartaoDePessoa` e `ListaHierarquia` trocam o
  círculo próprio por `<Avatar tamanho="sm">`. **Corte previsto**: se isso
  passar de uma tarefa (os dois têm anel de cor por setor e `aria-hidden`
  próprios), fica só a topbar e o resto vira dívida no ROADMAP.

## 5. O que sai

- `PerfilDialog.tsx` é apagado; o item "Perfil" do `MenuAvatar` navega para
  `paths.empresaPerfil`. O teste que cobria o diálogo migra para a página.
- Fora de escopo, registrados como dívida: troca de e-mail; foto (com o SQL
  do bucket `avatares` descrito no brainstorm de 02/09: bucket público de
  leitura, escrita só na pasta `<usuario_id>/`); tema e moeda.

## 6. Testes (enxuto, regra desta temporada)

- **Unit**: `iniciais()` (4 casos acima); função pura
  `descreverCargo(vinculo, permissoesDoCargo)` que devolve as linhas do bloco
  "onde você está" (dono / cargo com verbos / cargo vazio), para a página só
  renderizar o que ela devolve.
- **Browser** (`tests/visual-empresa/perfil.spec.ts`, rede mockada como
  `recorte-visivel.spec.ts`): (1) funcionário com cargo `editar_proprio` +
  `lancar`, escopo `setor` — a página mostra empresa, setor, os DOIS verbos e
  não mostra "Editar o lançamento dos outros" (âncora positiva + negativa na
  mesma prova); (2) dono — "Pode tudo"; (3) trocar senha: senha fraca barra
  sem rede, senha válida chega ao `updateUser` mockado e o toast aparece;
  (4) topbar mostra as iniciais do nome mockado.
- Portão de fecho: `lint`, `build`, três suítes em série, pisos atuais
  (unit 841, visual-empresa 493, visual 219+2 skip) mais os novos.

## 7. Riscos

- `useMembros` sempre ligado na topbar: uma query a mais por página de
  empresa. É a RPC `membros_do_espaco`, leve, e já cacheada pelo React Query
  com a mesma chave que Pessoas usa — custo aceitável; medir no plano.
- `TrocarSenhaPage` passa a compartilhar componente com o perfil: qualquer
  mudança de política de senha agora tem UM lugar, mas o teste
  `troca-senha.spec.ts` precisa continuar verde depois da extração.
