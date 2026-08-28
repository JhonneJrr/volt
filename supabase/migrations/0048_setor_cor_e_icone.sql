-- ============================================================================
-- 0048 -- cor e icone do setor
--
-- Por que: setor e a espinha analitica do produto -- carimba `transacoes`,
-- recorta o RLS via `meus_setores()`, e e o eixo do grafico "gasto por setor"
-- e da DRE. Hoje a cor de cada barra desse grafico e acidente da posicao na
-- paleta: trocar o periodo pode trocar a cor do mesmo setor. Com cor
-- persistida, grafico, DRE, filtros e Hierarquia falam a mesma lingua.
-- Ver Parte A1 do spec 2026-08-27-reestruturacao-ui-ux-empresa-design.md.
--
-- `icone` entra junto porque resolve o setor em espaco apertado (lista,
-- celular, filtro) e e o mesmo par que `categorias` ja tem.
--
-- NAO destrutiva: as duas colunas sao nullable, sem default. Linha sem cor cai
-- num neutro deterministico calculado no cliente (`corDoSetor.ts`), entao nao
-- ha backfill obrigatorio.
--
-- Sem policy nova: as policies de `setores` (0030, 0040) recortam por espaco e
-- nao olham colunas. Sem grant novo: o grant em massa da 0016 ja cobre.
--
-- Idempotente (`if not exists`). PG 17.6 (Supabase).
--
-- APLICADA EM PRODUCAO em 27/08/2026 (autorizacao explicita do dono, no mesmo
-- dia em que este arquivo foi escrito). O cabecalho dizia "Nao aplicada por
-- esta tarefa -- aplicar exige palavra explicita do dono, em passo proprio":
-- verdade quando o commit saiu, falso horas depois. Convencao do repo
-- (0038/0041/0043/0045/0046): migration aplicada e IMUTAVEL na logica
-- executavel -- nao edite este arquivo, corrija com migration nova. Corrigido
-- aqui so o TEXTO deste comentario, mesmo padrao da NOTA da 0039.
-- ============================================================================

alter table public.setores add column if not exists cor text;

alter table public.setores add column if not exists icone text;

comment on column public.setores.cor is
  'Cor do setor em hex (#RRGGBB), escolhida no painel de setor. Nula = o cliente deriva um neutro estavel do id. Valores saem de CATEGORICAL_PALETTE (app/src/components/charts/palette.ts).';

comment on column public.setores.icone is
  'Nome de icone Lucide em kebab-case, mesma familia de ICONES_CATEGORIA (app/src/components/ui/Icone.tsx). Nulo = sem icone.';
