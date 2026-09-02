# Ajustes pós-teste em produção (02/09/2026) — nota de retomada

Origem: o dono testou o Volt Empresa em produção (como dono e como funcionário)
depois da fase Avisos e trouxe 5 itens. Brainstorm feito em 02/09, classificado
**bounded** (todo item mexe em fluxo que já existe) — **não há plano SDD**;
implementar direto, item a item, com TDD **enxuto** (decisão do dono: "corta os
testes exagerados"). Regra de teste desta fase: unit nas funções puras; **um**
teste de browser por item visual; nada de cobertura extra.

Decisões do dono (via AskUserQuestion, 02/09): tudo junto num brainstorm;
aprovado A+B+C+D como abaixo; C na terceira via do conselho; lixo de dados
apagado direto no banco (pooler), mostrando o registro antes.

Contexto que o levantamento fixou (não redescobrir):
- Como dono, DRE e Painel **trocam de mês corretamente** (reproduzido em
  produção 02/09: agosto mostra -R$ 2,3 bi, setembro R$ 11.200). O "absurdo"
  era o selo de variação + o dado sujo, não o período.
- Contagem nos dados reais (sem o lixo): 8 pares de meses, **6 inversões de
  sinal**, 0 anterior-zero, 0 módulo > 10×, 0 margem fora de ±100%.
- Lixo apagado em 02/09: `36d63b83-5a24-43a7-b594-f063da2356c6`
  ("okopkpokpok", -R$ 2.301.293.213,12, 30/08/2026). Segundo lixo (data em
  set/2000, saldo -R$ 230 mi no espaço da empresa) — ver RETOMAR-AQUI.
- Dados de teste criados no teste do dia (podem ser apagados pelo dono):
  orçamento R$ 500 "Aluguel e contas" set/2026; funcionário "Teste Toast QA"
  (`volt.teste.toast.qa@gmail.com`, CPF 987.654.321-00, Comercial, cargo
  "dasdadadadsa").

---

## A. Senha mínima 6 (mantendo maiúscula + minúscula + número)

- `app/src/features/auth/senhaPolitica.ts:7` — `SENHA_MIN_CARACTERES = 12` → `6`;
  atualizar o docblock (linha 2-3 cita "mínimo 12"). `DICA_POLITICA_SENHA`,
  `TrocarSenhaPage.tsx:186` e `LoginPage.tsx:200` derivam da constante.
- **Servidor também trava em 12** (medido 02/09 via Management API,
  `GET /v1/projects/ngqebrprfnxbkrcbptns/config/auth` → `password_min_length: 12`,
  `password_required_characters: "abc…:ABC…:0123456789"`). Aprovado pelo dono:
  `PATCH` do mesmo endpoint com `{ "password_min_length": 6 }` (manter
  `password_required_characters`). Token: `credenciais-supabase.secret.txt`,
  **segundo** `sbp_` (`tail -1`). Reler com GET depois — "200" não é prova.
- Teste: `app/tests/senha-provisoria.spec.ts` já usa a constante — só confirmar
  que segue verde. Sem teste novo.

## B. Erro "Cannot coerce…" do funcionário (PGRST116)

Causa raiz (levantamento 02/09): funcionário com escopo `setor` **vê** o
lançamento do colega (`transacoes_select`, `0032:285-296`, perna
`setor_id in meus_setores()`), mas o UPDATE (`0032:368-398`) exige
`editar_alheio` **ou** `criado_por = auth.uid()`; cargo padrão não tem
`editar_alheio` (`0030:87`). Postgres afeta 0 linhas sem erro; o
`.select().single()` de `app/src/lib/services/transacoes.ts:55-56` vira
`PGRST116`; `mensagemDoBanco` (`app/src/lib/onboarding.ts:285-318`) não tem
caso e devolve o inglês cru. Mesmo caminho em `LancamentosPage` (edição inline,
`:253` → `useGastosData.editarGasto`) e `anexos.ts:61,85`.

Decisão do dono: funcionário **deve** poder conferir/receber lançamentos do
setor — **ele dá `editar_alheio` ao cargo pela tela de Cargo** (zero código).
O código só: (1) traduz o erro, (2) esconde a ação de quem não pode.

1. `app/src/lib/onboarding.ts` — em `mensagemDoBanco`, antes de ler `bruta`:
   `if (codigo === 'PGRST116') return 'Você não tem permissão para alterar este lançamento.';`
   Teste unit em `app/tests/onboarding.spec.ts` (o arquivo já testa
   `mensagemDoBanco`, ~linhas 255-276): `{ code: 'PGRST116', message: 'Cannot coerce…' }`
   → a frase em PT.
2. `app/src/lib/permissoes.ts` — nova função pura:
   ```ts
   export function podeEditarTransacao(
     t: { criado_por: UUID | null },
     vinculo: { papel: PapelEspaco | null; permissoes: Permissao[] | null } | null,
     usuarioId: UUID | null,
   ): boolean
   ```
   dono → `true`; `permissoes` inclui `editar_alheio` → `true`; autor
   (`t.criado_por === usuarioId`) com `editar_proprio` → `true`; senão `false`;
   `vinculo === null` → `false`. Espelho de EXIBIÇÃO da policy (a defesa é o
   RLS) — mesma família de `cargoNaoMaiorQue`/`podeOutorgar` no mesmo arquivo.
   Teste unit: `app/tests/permissoes.spec.ts` (existe; acrescentar 4 casos).
3. `app/src/features/empresa/components/ListaDeLancamentos.tsx` — prop
   opcional `podeEditar?: (t: Transacao) => boolean` (default `() => true`,
   opt-in como `edicaoInline`/`anexos`). Quando `false` para a linha: renderiza
   o ramo **não-editável** de descrição/categoria/data/valor (os `: (` já
   existentes, `:372-376`, `:399-401`, `:434-440`), **não** renderiza o par
   tipo/switch (`:441-501`) nem a `acao` (`:525-529`); o clipe de anexo
   (`:508-524`) também some (mesmo UPDATE por baixo).
4. `app/src/features/empresa/pages/PendenciasPage.tsx` e
   `LancamentosPage.tsx` — `const { vinculo } = useMeuVinculo(); const { usuarioId } = useEspacoAtivo();`
   e passar `podeEditar={(t) => podeEditarTransacao(t, vinculo, usuarioId)}`
   à lista. Enquanto `vinculo` está `isPending`, o predicado devolve `false`
   (nunca oferecer o que pode ser recusado).
5. **Um** teste de browser (`app/tests/visual-empresa/`): funcionário
   (`espaco_membros` com cargo `editar_proprio` sem `editar_alheio`) em
   Pendências vê "Conferir" **só** na linha com `criado_por` igual ao dele;
   dono vê em todas. Rede mockada como `pendencias`/`checkbox-pendente.spec.ts`.

## C. Selo da DRE — inversão de sinal vira texto (terceira via do conselho)

Conselho (Crítico + Advogado do Diabo + Sintetizador, 02/09): "—" já significa
"anterior era zero" **e** "consulta falhou" na mesma tela — não empilhar um
terceiro sentido; inversão de sinal é o caso mais informativo pro dono e o mais
frequente na base (6 de 8). Limiares 10×/±100% **não entram** (zero
ocorrências reais; YAGNI).

1. `app/src/lib/agregacao.ts` — ao lado de `variacao()`:
   ```ts
   export type Comparacao =
     | { tipo: 'sem-base' }                      // anterior === 0
     | { tipo: 'inversao'; de: number; para: number } // sinais opostos, ambos ≠ 0
     | { tipo: 'percentual'; fracao: number };  // variacao() de sempre
   export function compararPeriodos(atual: number, anterior: number): Comparacao
   ```
   Teste unit em `app/tests/dre-agregacao.spec.ts` (já testa `variacao`,
   ~38-51): 3 casos (zero, inversão -1150→324202, percentual normal).
   `variacao()` **não muda** (csv, `fatosDoPeriodo`, `MatrizPorSetor` continuam).
2. `app/src/features/empresa/dre/MedidoresDaDre.tsx` — `SeloVariacao` ganha o
   caso `inversao`: texto **"SAIU DO VERMELHO"** (de<0<para, verde) /
   **"ENTROU NO VERMELHO"** (de>0>para, vermelho), sem seta nem %; a `nota` do
   medidor Resultado mostra `VS. AGOSTO -R$ 1.150,00` como hoje (a diferença
   já está ali). Só o medidor **Resultado** usa `compararPeriodos` (receita e
   despesa nunca invertem sinal). Margem: nada muda.
3. `app/src/features/empresa/dre/Demonstrativo.tsx:213` — a linha
   **Resultado** usa `compararPeriodos` no `SeloPill` (mesmos dois textos);
   linhas de receita/despesa seguem com `variacao`.
4. **Um** teste de browser em `dre-medidores.spec.ts`: anterior -1.150,
   atual +324.202 → selo contém "SAIU DO VERMELHO" e **não** contém "%".

## D. "Acumulado no ano" no hero do Painel

`app/src/features/empresa/pages/PainelPage.tsx`, coluna esquerda do hero
(`:187-253`), **abaixo** do bloco "Saídas do mês" (`:235-251`), mesmo desenho
(ícone 36px em `rounded-glass-sm` + rótulo `text-xs text-text-muted` + valor
`num font-dado text-sm font-semibold`):

- Query: `useTransacoes({ dataInicio: periodoDoMes(ano, 1).dataInicio, dataFim: periodo.dataFim })`
  (1º de janeiro do ano ativo → fim do mês ativo). `resultado()` dela.
- Rótulo: `Acumulado em ${ano} (jan–${mesCurto})`; valor = saldo (verde/vermelho
  por sinal); linha secundária `entradas R$ X · saídas R$ Y` em `text-[11px] text-text-muted`.
- Mesmo gate `isPending`/`isError` → "—" (nunca R$ 0,00 fabricado).
- Ícone Lucide `CalendarRange` em `bg-accent-soft text-accent-strong`.
- **Carregar `frontend-design` antes de codar** (regra do projeto) — só acabamento.
- **Um** teste de browser em `tests/visual-empresa/` (Painel com transações
  mockadas em 3 meses do ano): o bloco existe e soma os 3 meses, não só o mês
  ativo. `data-testid="painel-acumulado-ano"`.

## Fecho

`lint`, `build`, e as três suítes **uma vez**, em série (pisos atuais: `unit`
832, `visual-empresa` 488, `visual` 219+2 skip). Commit por item, direto no
branch do worktree, push pra `origin/master` (autorização permanente do dono,
28/08) com portão verde. Atualizar `RETOMAR-AQUI.md`.
