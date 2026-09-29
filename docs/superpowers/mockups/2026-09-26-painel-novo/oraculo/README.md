# Oráculo visual do Painel (proposta B2)

Capturas do `../proposta-B2.html` com os números FINAIS: "Menos movimento"
ligado, a barra PROTÓTIPO escondida, 2,5 s de espera depois do clique (contadores
parados), Chromium headless, `deviceScaleFactor 1`. Nomes:
`b2-<claro|escuro>-<1280|1440|1920>-<topo|full>.png`. As medidas de cada captura
(posição e tamanho de cada bloco, do rio e da faixa Hoje) estão em `medidas.json`.

## Largura de projeto

- `.app{max-width:1480px; padding:0 24px}` (`proposta-B2.html:108`): a grade dos
  blocos tem 1232 px em 1280, 1392 px em 1440 e 1432 px em 1920 (trava em 1480 - 48).
- O app real tem shell (sidebar de 256 px): a largura útil é ≈ 1137 px em 1440
  (1185 - 2 x 24 de padding), ≈ 977 em 1280 e 1432 em 1920 (mesma trava do B2).

## Alturas por viewport (tema claro; o escuro é idêntico)

`scrollHeight` inclui 150 px de padding-inferior do `.app` (reserva da barra
PROTÓTIPO); a meta de altura usa o **fim do último bloco**.

| viewport | scrollHeight | fim do último bloco | grade | rio (LxA) | Hoje (A) |
|---|---|---|---|---|---|
| 1280 | 2691 | 2541 | 1232 | 866x299 | 381 |
| 1440 | 2709 | 2559 | 1392 | 1026x354 | 370 |
| 1920 | 2722 | 2572 | 1432 | 1066x367 | 370 |

## Colunas por linha (iguais nos três viewports)

1. Resultado e caixa (linha inteira)
2. Caixa + Resultado
3. Comercial + Vendas + Contratos
4. Faturamento + Suporte + Orçamento
5. Consultor (linha inteira)
6. Últimos lançamentos (linha inteira)

## Metas do Contrato visual

- Altura da página (fim do último bloco): oráculo +-5 % por viewport.
- Colunas por linha: as da lista acima (onde a largura útil do app não deixa, o
  bloco ocupa a linha inteira; a divergência vai para o relatório).
- Gráfico do rio do hero: >= 220 px de altura (oráculo: 299 / 354 / 367).
- Vazio à direita de cada linha do mosaico <= 24 px.
- Texto de 1 linha no B2 continua em 1 linha; número-líder sem corte.

## O app contra o oráculo (medido em 29/09, dados do B2 em `app/tests/helpers/painelB2.ts`)

Fim do último bloco / colunas por linha / rio / maior vazio à direita:

| viewport | oráculo | app | delta | linhas do app | rio (A) | vazio |
|---|---|---|---|---|---|---|
| 1280 (útil 977) | 2541 | 2920 | +14,9 % | 1,2,2,2,2,1,1 | 210 | 0 px |
| 1440 (útil 1137) | 2559 | 2570 | +0,4 % | 1,2,3,3,1,1 | 265 | 0 px |
| 1920 (útil 1432) | 2572 | 2590 | +0,7 % | 1,2,3,3,1,1 | 367 | 0 px |

Em 1280 o shell aberto deixa 977 px (o B2 foi desenhado para 1232): os pisos de largura por bloco
(`ListaDeBlocos.tsx`, `MOSAICO.minimo`) impedem número e título cortados, então Faturamento, Suporte e
Orçamento descem para duas por linha e o rio fica com 210 px (< 220).
