-- Reversao da 0030. Ordem inversa: tabelas antes dos tipos que elas usam.
drop table if exists public.cargos;
drop table if exists public.setores;
drop type  if exists public.permissao_cargo;
drop type  if exists public.escopo_cargo;
