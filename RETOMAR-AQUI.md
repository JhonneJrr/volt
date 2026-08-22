# RETOMAR AQUI — Volt, modo empresa

> Escrito em **2026-08-21**, antes de um `/clear`. Meta: **app funcional até 25/08**.

## Onde exatamente parou

**HEAD = `9b4f05e`, em `origin/master`, portão VERDE e no ar.**
Cópia de segurança na branch `wip-empresa-2a`.

| Suíte | |
|---|---|
| `unit` | **478 passed** |
| `visual-empresa` | **67 passed** |
| `visual` | **153 passed**, 2 skipped |
| lint | 37 warnings (baseline), 0 erro, 0 `jsx-a11y` |

`mare.spec.ts` e `fluxo-visual.spec.ts` falham **sob carga** e passam isolados
(14/14 conferido). Documentado em `playwright.config.ts:5-7`.

## ⏭️ A PRÓXIMA COISA: revisar a Task 5, e entrar PELA SKILL

A Task 5 (`9b4f05e`) está commitada e **NÃO foi revisada** — eu parei o workflow
no meio da revisão para o dono limpar o contexto.

**Retome com `superpowers:subagent-driven-development`**, não com brief à mão.
Os scripts dela estão em
`~/.claude/plugins/cache/claude-plugins-official/superpowers/6.2.0/skills/subagent-driven-development/scripts/`
— `sdd-workspace`, `task-brief`, `review-package`. (Eles NÃO ficam no repo; eu
procurei no lugar errado uma vez e chamei de defeito do projeto. Não é.)

Range da revisão: `8e5fb24..9b4f05e`.

## O que está feito e no ar

- **Login e Recepção**, revisados em 3 lentes: 1 Crítico + 11 Importantes, todos
  corrigidos (`4e60e31`, `1543618`, `c4b41e9`, `7165f9a`).
- **Cadastro sem redigitação** — os 5 campos viajam no `user_metadata` e a
  empresa nasce sozinha no primeiro login (`0559a64`, `bce28b5`).
- **Camada "A primeira pessoa"** — a cerimônia do admin master (`2b2b7af`).
- **Migrations 0030, 0031 e 0032 APLICADAS em produção**, catálogo relido.
- **Task 4** — camada `lib`, os 7 verbos (`f3cfb88`, `8e5fb24`).
- **Task 5** — funcionário com setor e cargo (`9b4f05e`) — **falta revisar**.
- **Portas do Playwright parametrizadas** (`VOLT_PORTA`, `VOLT_PORTA_EMPRESA`) —
  é o que destrava rodar teste em paralelo.

## Falta

1. **Revisar a Task 5** (acima).
2. **Task 7** — a aba Hierarquia. Seção extraída em
   `.superpowers/sdd/2026-08-20-empresa2b-cargos-e-permissoes/task-7-secao.md`.
3. **Task 6** (migration 0034, trocar cargo de quem já está dentro) e **Task 8**
   (0035, desligar/religar).
4. **Revisão ampla da branch**, no modelo mais capaz. A T9b foi publicada SEM
   ela e tinha 1 Crítico no ar. Não corte esta.

## 🔴 Decisões do dono que o plano NÃO tem

- **A coluna "Vê" SAI da tabela.** O escopo é propriedade do CARGO — dobrar
  dentro da célula: `Analista · vê só o setor dela`. E a linha do dono, que
  nunca terá cargo por desenho, diz **"Dono · vê e faz tudo"**, não "—". Foi a
  primeira coisa que ele estranhou ao entrar. Está em `correcoes-por-task.md`.
- **Colunas vazias ficam quietas** até o motor ter tela.

## 🪤 A armadilha do portão que a Task 4 criou

`app/tests/permissoes.spec.ts` varre `supabase/migrations`, `supabase/functions`
e `app/src/lib` procurando ponto de aplicação de cada verbo. Três não têm
mecanismo e vivem em duas listas: `INERTE_POR_DECISAO` (`anexar_nota`,
permanente) e `MOTOR_PENDENTE` (`gerir_pessoas`, `usar_consultor`).

Há uma asserção **invertida**: quando um verbo dessas listas ganhar mecanismo, o
teste fica **VERMELHO** até a entrada ser removida. **Isso é o mecanismo
funcionando** — o conserto é tirar da lista, nunca afrouxar o teste.

## 💸 Política de modelo — o dono cobrou, com razão

Implementador em **Sonnet** (piso; Haiku só quando o plano traz o código pronto
e a tarefa é transcrever — modelo barato demais gasta 2–3× mais turnos).
Revisão escalada por **risco**. Revisão ampla final no **mais capaz**.
**Sempre declare o modelo no despacho** — omitir herda o da sessão.

E o ganho maior não é o modelo: **passe brief e diff por CAMINHO DE ARQUIVO**.
Tudo que se cola num despacho fica residente no contexto do controlador e é
relido a cada turno — é isso que faz sessão longa ficar lenta.

## ⚠️ Cinco agentes caíram por erro de API nesta fase

Sempre `ECONNRESET`, sempre no meio. **Mande commitar em etapas.**

## Pendente do dono

- Produção tem **1 conta `trabalho` órfã** (11 usuários, 10 vínculos, 2 perfis
  `trabalho`, 1 empresa) — conta de empresa sem empresa. Se foi teste
  abandonado, ele decide se apaga; apagar usuário tem cascade para 7 tabelas.
- **Definir as funcionalidades novas** do app de empresa — ele disse que define
  depois que hierarquia e login fecharem. **O login já fechou.**
