# BRIEF -- Tela de permissoes de um cargo (PROPOSTA A: "cargo pronto, depois ajusta")

## 0. O que isto NAO e

Isto NAO e uma landing page de marketing. Nao ha heroi, nao ha depoimento, nao ha
preco, nao ha rodape institucional. Se voce escrever secao de marketing, a
entrega e descartada.

O que voce entrega e **UMA TELA DE PRODUTO**, desenhada em codigo, mostrada em
varios estados. Toda a sua energia vai para essa tela.

## 1. O produto e quem usa

Volt Empresa: ERP web brasileiro, em portugues, para pequena e media empresa.
Tema CLARO. A tela em questao vive dentro da aba "Equipe", na sub-aba
"Hierarquia": e o editor de um CARGO.

Quem usa: o dono da empresa, ou um gestor com alcada. Ele abre esta tela para
dizer **o que uma funcao pode fazer no sistema** -- "Financeiro", "Vendedor",
"Auxiliar administrativo". Ele faz isso poucas vezes por ano, com pressa, e nao
quer ler um tratado.

## 2. O que existe hoje e por que foi reprovado

Hoje e uma tabela de 12 linhas por 3 colunas (Modulo | Ver | Pode), caixas de
selecao de 18px, texto de 13px, e paragrafos de ajuda de 11px espremidos entre
as linhas. O dono olhou e disse, literalmente: **"o front ficou horrivel"**.

O pedido dele, tambem literal: **fluxo rapido**. Marcar as permissoes de um
cargo em poucos segundos, sem ler tudo.

## 3. A REGRA QUE DECIDE -- desenhe a tela em codigo

Esta e a secao mais importante do briefing. A tela do produto tem de ser
**DESENHADA EM CODIGO** -- HTML, CSS e SVG -- com dados plausiveis em portugues
do Brasil, com acentuacao correta. Nada de imagem externa, nada de placeholder,
nada de "aqui entraria a tabela". Invista nesta secao mais do que em qualquer
outra.

## 4. A MATERIA-PRIMA -- os 12 modulos, exatos

Use exatamente estes rotulos, nesta ordem. Cada modulo tem um verbo de LEITURA
("Ver") e de zero a tres ACOES.

| # | Modulo | Verbo de leitura | Acoes (rotulo que o usuario le) |
|---|---|---|---|
| 1 | Lancamentos | NENHUM -- modulo base, sempre visivel | Lancar despesa e receita; Anexar nota fiscal; Editar o que ela lancou; Editar o lancamento dos outros; Apagar lancamento |
| 2 | Contas | Ver contas, saldos e titulos | Dar baixa em titulo a pagar ou a receber; Importar extrato e conciliar com o banco |
| 3 | Orcamento | Ver orcamento | (nenhuma) |
| 4 | DRE e Analises | Ver DRE e analises | (nenhuma) |
| 5 | Comercial | Ver clientes e oportunidades | Cadastrar e editar clientes |
| 6 | Vendas | Ver pedidos | Aprovar pedido com desconto |
| 7 | Contratos | Ver contratos | Criar e aprovar contratos |
| 8 | Faturamento | Ver faturas | Emitir faturas; Anular faturas e emitir notas de credito |
| 9 | Suporte | Ver chamados | Atender chamados de suporte; Configurar o suporte (expediente, SLA e hora avulsa) |
| 10 | Fiscal | Definir os parametros fiscais da empresa (o mesmo verbo e o ver e o agir) | (nenhuma) |
| 11 | Consultor | Falar com o Consultor | (nenhuma) |
| 12 | Equipe | Gerir pessoas e cargos | Criar e apagar cargos abaixo do dela; Criar e apagar categorias do setor |

## 5. As REGRAS DE NEGOCIO que a tela nao pode quebrar

1. **Coerencia em cascata.** Marcar uma acao marca sozinho o "Ver" do modulo
   dela. Desmarcar o "Ver" apaga as acoes daquele modulo. O usuario tem de VER
   isso acontecer -- e o feedback que ensina a regra. Excecao unica: "Criar e
   apagar categorias do setor" nao depende de "Gerir pessoas e cargos".
2. **Modulo so de leitura e estado valido.** Marcar "Ver contratos" sem nenhuma
   acao e legitimo e comum.
3. **Lancamentos e o chao.** Todo cargo o ve. Ele nao tem caixa de "Ver"; em
   vez disso ele carrega o **ESCOPO**, que e uma escolha unica entre tres:
   - "Ve os lancamentos de toda a empresa"
   - "Ve so os lancamentos do setor dela"
   - "Ve so os lancamentos que ela mesma fez"
   O escopo e o controle mais consequente da tela inteira e hoje ele esta
   escondido num bloco separado no topo. Trate-o com o peso que ele tem.
4. **Dois avisos que precisam aparecer no lugar certo, nao num rodape:**
   - Na acao "Anexar nota fiscal": ela e a unica permissao que hoje nao impede
     ninguem de nada -- fica gravada, mas nao bloqueia. Isso e assumido e tem de
     estar dito onde a pessoa marca.
   - Na acao "Emitir faturas": "Para faturar cobrancas de contrato, o cargo
     tambem precisa de Ver contratos."
5. **Acessibilidade e piso, nao enfeite.** Todo controle com rotulo de verdade,
   foco de teclado visivel, contraste AA. A tela e operavel so com Tab e Espaco.

## 6. A DIRECAO DESTA PROPOSTA (A) -- "cargo pronto, depois ajusta"

Esta e a direcao que voce vai levar ate o fim. Nao invente outra.

O trabalho real de quem usa esta tela e **"isso aqui e quase um Financeiro, so
que sem anular fatura"**. Entao a tela parte de um **cargo pronto** e o resto e
ajuste.

Tres elementos, nesta hierarquia:

1. **Os pontos de partida, no topo.** Um conjunto de cargos-modelo que, com um
   clique, marcam o grosso da grade. Sugestao de nomes (adapte se achar melhor,
   mas continuam sendo funcao de negocio, nunca nome tecnico): Administrador,
   Financeiro, Comercial, Suporte, Somente leitura. Ao lado deles, a opcao de
   **partir de um cargo que ja existe na empresa** ("copiar de: Vendedor Jr").
   Referencia real: Conta Azul tem seis perfis nativos com as caixas ja
   marcadas e destravaveis antes de salvar; Bling faz o mesmo; o GitHub usa um
   papel-base a que voce so soma.
2. **A frase-resumo viva**, logo abaixo, em linguagem de gente, que muda a cada
   clique. Algo como: "Este cargo ve Contas, Contratos e Faturamento. Pode
   emitir faturas e dar baixa em titulo. Ve so os lancamentos do setor dela."
   Este e o elemento que responde ao pedido do dono de nao precisar reler a
   grade. Ele merece peso visual real -- e o unico texto longo que sobrevive na
   tela.
3. **A grade dos 12 modulos, SEMPRE VISIVEL abaixo.** Nunca escondida atras de
   um clique, nunca num acordeao fechado: a regra de coerencia em cascata so
   ensina se a pessoa ve o efeito. O que voce tem de resolver visualmente e
   distinguir **o que veio do modelo** do **que a pessoa mudou a mao** -- essa
   distincao e o coracao desta proposta e e onde voce deve gastar sua melhor
   ideia.

O preco desta direcao, que voce deve assumir e nao esconder: o modelo pode nao
encaixar, e a grade continua ali inteira. Faca com que descer do modelo para a
grade seja natural, nao uma punicao.

## 7. A PALETA -- os tokens reais do produto

Use estes valores. Tema claro, sem alternativa escura.

```
fundo da pagina   #eef1f7   (com manchas radiais suaves de roxo/verde por tras)
superficie        rgba(255,255,255,0.74) sobre o fundo, com borda rgba(255,255,255,0.9)
sombra da superficie   0 8px 32px -8px rgba(23,26,45,0.18)
texto principal   #12131c
texto secundario  #565a72
texto apagado     #5f637b
ACENTO (roxo do Volt)  #6d5efc   forte: #584bec   suave: rgba(109,94,252,0.14)
positivo / entrada     #047857
negativo / saida       #be123c
alerta / atencao       #e79a1f
raio de canto     12px nas superficies, 5px nas caixas de selecao, pill nos radios
```

A identidade visual aprovada do produto e **"terminal financeiro, tema claro,
roxo do Volt"**: densidade de informacao alta, tipografia sobria, numeros e
rotulos alinhados, nada de ilustracao decorativa, nada de gradiente gritante.

## 8. O QUE ENTREGAR -- a pagina, secao por secao

Uma unica pagina HTML, autossuficiente (CSS embutido, SVG inline, sem rede),
contendo, nesta ordem:

1. **Uma linha de titulo** com o nome da proposta. Sem heroi.
2. **A TELA, em largura de desktop (~1120px)**, no estado "cargo Financeiro
   meio ajustado": partiu de um modelo, a pessoa ja mexeu em duas coisas.
   Este e o centro da entrega.
3. **A MESMA TELA em largura de celular (~390px)**, desenhada de verdade, nao
   apenas estreitada. Mostre-a dentro de uma moldura de telefone simples.
4. **Os estados, lado a lado, em recortes pequenos da grade:** (a) caixa marcada
   pelo modelo, (b) caixa marcada a mao, (c) "Ver" ligado sem nenhuma acao,
   (d) modulo inteiro desligado, (e) o momento da cascata -- uma acao acabou de
   ser marcada e o "Ver" do modulo acendeu sozinho, (f) um dos dois avisos no
   lugar dele, (g) foco de teclado visivel num controle.
5. **No maximo oito linhas de texto** explicando as tres decisoes de desenho que
   voce tomou e por que. Em portugues. Sem adjetivo de vendedor.

Como e HTML estatico, desenhe cada estado como uma COPIA marcada do jeito certo.
Nao dependa de JavaScript para o avaliador ver os estados.

## 9. PROIBIDO

- Framework de CSS por CDN (nada de Tailwind, Bootstrap, Material). CSS a mao.
- Imagem externa, fonte externa, qualquer requisicao de rede.
- Emoji como icone. Se precisar de icone, desenhe em SVG inline, traco fino.
- Texto em ingles na tela do produto.
- Inventar modulo, acao ou verbo que nao esta na tabela da secao 4.
- Esconder a grade atras de um acordeao fechado.
- Secao de marketing de qualquer especie.
