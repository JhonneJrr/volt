# Volt — a direção estética já decidida

Lido pelo hook `gate-frontend-design` quando nasce uma tela. Não é um resumo
do design system (esse é `app/src/index.css`): é o que NÃO se pode reinventar.

**Acento único: o violeta.** `#6d5efc` no claro, `#a79cff` no escuro. Nenhuma
paleta nova. Todo valor sai de token (`:root`, `.dark`, `@theme` no
`index.css`) — se falta algo, vira token nos DOIS temas.

**A âncora é o raio ⚡** (o produto se chama Volt, estúdio Novra).

**O elemento memorável é o Leme** — quarto-de-disco de setores ladrilhados no
canto, com letreiro que nomeia a fatia mirada. Cor nunca é o único portador de
informação. É lembrança visual barata de manter e ninguém mais tem: a ousadia
mora aí, não espalhada pela tela.

**Herança da MARÉ:** vidro nos elementos flutuantes, cartões como boias
(`shadow-boia`, sem `backdrop-blur`), números em face display com
`tabular-nums`. **A água de FUNDO está desligada por decisão do dono** — ele
gostou da água dentro do cartão (o Reservatório), não da do fundo. Não religue.

**Modo empresa — direção "Recepção" (spec D12):** painel de marca índigo à
esquerda (gradiente `#1a1636 → #2a2260 → #3f33a0`, raio grande em
`opacity: .10`), formulário à direita; o painel some abaixo de `lg`. Escolhida
pelo dono **ciente de que é a gramática que todo software B2B fala** — por isso
os itens de identidade acima são obrigatórios, são eles que impedem de virar
genérico.

**A metáfora da água NÃO sobrevive inteira no desktop.** Forçá-la numa tabela
de 40 linhas vira enfeite sem sentido — que é exatamente como um design vira
genérico. Herde a linguagem, não a metáfora literal.

## Armadilhas medidas neste projeto

- **`cn()` não usa tailwind-merge.** A classe da base do componente VENCE a que
  você passa: `hidden sm:inline-flex` num `<Button>` não esconde nada. Nunca
  prove layout por classe — prove por `boundingBox()`.
- **Contraste se mede em pixel real** (screenshot 1×1 → canvas → `getImageData`).
  `getComputedStyle` devolve transparente em toda camada translúcida da MARÉ.
- **Quem rola é a `window`**, não um container próprio.
