# Troca de Input por InputMoeda nos 6 formulários — relatório

## Status

Concluído. Todos os checks verdes: `unit`, `visual`, `lint` (baseline 34, zero
`jsx-a11y` novos) e `build`.

## Hash do commit

(preencher após o commit — ver mensagem final da sessão)

## Testes

- `npx playwright test --project=unit`: **67 passed** (12.9s).
- `npx playwright test --project=visual`: **55 passed, 2 skipped** (2.5min) —
  os 2 skipped já eram pré-existentes (`mare.spec.ts`, não relacionados a esta
  mudança).

## Arquivos alterados (produção)

- `app/src/features/gastos/components/AddGastoDialog.tsx` — campo `Valor`
  (2 seeds: `registroEmEdicao.valor` e `valorInicial`, este último vindo da
  nota fiscal lida).
- `app/src/features/gastos/components/AddOrcamentoDialog.tsx` — campo
  `Limite mensal`. Como esse era o único `<Input>` do arquivo, o import
  `Input` ficou sem uso após a troca e foi removido (lint reprovaria por
  `no-unused-vars`).
- `app/src/features/carteira/components/AddMovimentacaoDialog.tsx` — campo
  `Valor`.
- `app/src/features/metas/components/AddAporteDialog.tsx` — campo `Valor`.
- `app/src/features/metas/components/AddMetaDialog.tsx` — campo `Valor-alvo`.
- `app/src/features/ajustes/components/AddContaDialog.tsx` — campo
  `Saldo inicial` (a lógica "em branco = R$ 0,00" no submit não mudou, só o
  componente de digitação).

Em cada um: `Input` → `InputMoeda` no campo de dinheiro (removendo
`inputMode`/`autoComplete`, que o `InputMoeda` já fixa), e
`valorParaInput` → `numeroParaMascara` nos seeds de edição/pré-preenchimento.
`format.ts` e `InputMoeda.tsx` não foram tocados (já existiam e estão
testados).

## Teste ajustado por causa da máscara

- `app/tests/visual/nota-fiscal.spec.ts` — teste **"gasto lançado manualmente
  (Novo gasto) grava origem_metadata nulo"**: o `.fill('42')` no campo Valor
  preenchia "42" reais quando o campo era texto livre. Com a máscara, dígitos
  digitados viram CENTAVOS, então `'42'` passaria a virar R$ 0,42 (ainda um
  valor válido > 0 para o teste, mas não é mais o valor pretendido). Trocado
  para `.fill('4200')` → R$ 42,00, preservando a intenção original do teste
  sem afrouxar nenhuma asserção.

Nenhum outro teste em `app/tests/` preenche campo de dinheiro digitando
dígitos — os demais usos de `Valor`/`Limite`/`Saldo` nos testes são só
asserções de leitura (`toHaveValue`, `toContainText`), que continuam batendo
porque `numeroParaMascara` gera exatamente o mesmo formato que os testes
esperavam (ex.: `numeroParaMascara(54.45)` → `"54,45"`, igual ao
`toHaveValue('54,45')` de `nota-fiscal.spec.ts`).
