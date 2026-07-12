-- 0001_extensions.sql
-- Extensões necessárias. No Supabase o `pgcrypto` (que fornece `gen_random_uuid()`)
-- já vem habilitado; o `create extension if not exists` é idempotente e serve de
-- documentação/segurança caso o schema seja aplicado num Postgres "cru".

create extension if not exists pgcrypto;
