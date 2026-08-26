-- ============================================================================
-- 0042 -- Dois verbos novos em `permissao_cargo`, e SO isso.
--
-- ## Por que uma migration so para isto
-- O Postgres NAO permite USAR um valor de enum na MESMA transacao em que ele
-- foi acrescentado (erro 55P04, "unsafe use of new value of enum type"). Como
-- as policies que consomem estes dois verbos vivem nas migrations 0043 e 0045,
-- os `alter type` tem de ficar sozinhos, numa migration anterior. Nao
-- acrescente NADA a este arquivo: qualquer policy, funcao ou update que
-- mencione 'gerir_categorias' ou 'gerir_cargos' aqui quebra a aplicacao.
--
-- ## Os dois verbos
-- `gerir_categorias` -- fecha o I3 da revisao final da Fase Empresa 5: a 0040
-- deixou a escrita de `categorias` gateada SO por escopo, sem nenhuma perna de
-- verbo, entao qualquer membro com escopo `setor`/`tudo` cria e apaga
-- categoria do setor. A 0043 exige este verbo junto do escopo.
-- `gerir_cargos` -- o verbo que a 0045 exige (junto com o nivel do cargo) para
-- criar, editar ou apagar cargo. Hoje isso e dono-only, sem verbo nenhum.
--
-- Idempotente (`if not exists`). PG 17.6 (Supabase); provado no PGlite via
-- app/tests/permissoes.spec.ts.
-- ============================================================================

alter type public.permissao_cargo add value if not exists 'gerir_categorias';
alter type public.permissao_cargo add value if not exists 'gerir_cargos';
