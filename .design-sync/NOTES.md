# Notas do design-sync (Volt Empresa)

- O Volt e um app Vite privado, sem Storybook e sem dist/ de biblioteca: a conversao padrao da skill nao se aplica.
- Decisao do dono (29/09): design system ENXUTO, montado a mao (tokens.json, tokens.css, README.md, cards estaticos com `<!-- @dsCard group="..." -->`), sem bundle React compilado.
- Escopo: so o produto Empresa (`.tema-empresa`, claro e escuro). O Pessoal (vidro) fica de fora.
- Nunca subir: `.env`, credenciais, ref do Supabase, `lib/supabase.ts`, `lib/services`, `lib/hooks`, mocks com dado real.
- Oraculo visual: `docs/superpowers/mockups/2026-09-26-painel-novo/proposta-B2.html` e o canvas do Claude Design "Painel Volt Empresa B2".
- Sem `_ds_sync.json`: o proximo sync nao tem ancora e reverifica tudo.
