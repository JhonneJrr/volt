# BRIEF -- Tela de permissoes de um cargo (PROPOSTA B: "uma linha por modulo, a acao aparece quando precisa")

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

## 6. A DIRECAO DESTA PROPOSTA (B) -- "uma linha por modulo, a acao aparece quando precisa"

Esta e a direcao que voce vai levar ate o fim. Nao invente outra.

A aposta aqui e oposta a de partir de um modelo pronto: a tela comeca **simples
de verdade** e so fica complexa onde a pessoa pediu.

Tres elementos, nesta hierarquia:

1. **Uma linha por modulo, e so o "Ver" a vista.** Doze linhas, um controle
   cada. Quem quer "esse cargo so olha Vendas e Contratos" resolve em dois
   cliques e sai. Referencia real: a Vercel mostra um seletor de papel e so
   revela o segundo controle quando a escolha exige.
2. **A acao nasce na propria linha, ao ligar o "Ver".** As zero a tres acoes do
   modulo aparecem ali, na mesma linha, a direita -- nao num painel separado,
   nao numa segunda coluna sempre presente e vazia em metade das linhas. A
   animacao de revelar e o que ensina a regra de coerencia, e o caminho de volta
   (desligar o "Ver" e ver as acoes sumirem) precisa ser igualmente legivel.
   Sua melhor ideia deve ser gasta em **como uma linha cresce sem quebrar o
   ritmo da lista** -- e o risco central desta direcao, porque Lancamentos tem
   cinco acoes e Orcamento nao tem nenhuma.
3. **As ferramentas de massa, no cabecalho da lista.** "Ligar tudo" e "Desligar
   tudo" com o terceiro estado (parcial) quando a marcacao esta pela metade -- e
   um botao **"copiar permissoes de outro cargo"**, que traz a grade inteira de
   um cargo existente para edicao. Referencias reais: o "Copy Role" do Microsoft
   Power Platform e o "Duplicate" da Adobe; o estado indeterminado no cabecalho e
   diretriz do Nielsen Norman Group para caixa pai/filho.

Acrescente, no alto, **uma frase-resumo curta em linguagem de gente** que muda a
cada clique ("Ve Contas, Contratos e Faturamento. Pode emitir faturas."). Ela e
secundaria nesta proposta -- uma linha, nao um bloco -- mas precisa existir.

O preco desta direcao, que voce deve assumir e nao esconder: quem monta um cargo
cheio clica mais do que na proposta que parte de um modelo. Faca com que o
caminho do cargo cheio nao pareca castigo -- e para isso que servem as
ferramentas de massa.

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
   meio montado": tres modulos ligados, um deles com acoes reveladas, os outros
   nove ainda fechados. Este e o centro da entrega.
3. **A MESMA TELA em largura de celular (~390px)**, desenhada de verdade, nao
   apenas estreitada. Mostre-a dentro de uma moldura de telefone simples.
4. **Os estados, lado a lado, em recortes pequenos da lista:** (a) linha
   fechada, so o "Ver", (b) a mesma linha aberta com as acoes reveladas, (c) a
   linha de Lancamentos, que nunca fecha e carrega o escopo, (d) a linha de
   Orcamento, que abre e nao tem acao nenhuma -- resolva esse caso, ele e o
   ponto fraco da direcao, (e) o cabecalho de massa no estado parcial, (f) um
   dos dois avisos no lugar dele, (g) foco de teclado visivel num controle.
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
- Cargo-modelo pronto (Administrador, Financeiro, ...) -- isso e a OUTRA
  proposta; aqui a tela comeca vazia e o atalho e copiar de um cargo existente.
- Secao de marketing de qualquer especie.
