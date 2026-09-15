import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, CLASSE_SELECT_VIDRO, Input } from '../../../components/ui';
import { Dialog } from '../../gastos/components/Dialog';
import { BotaoDestrutivo } from '../../gastos/components/ConfirmDialog';
import { CHAVE_CLIENTES, CHAVE_DOCUMENTO_CLIENTE, useDocumentoDoCliente } from '../../../lib/hooks';
import { ContatosDoCliente } from './suporte/ContatosDoCliente';
import { avisar } from '../../../lib/avisos';
import { mensagemDoBanco, MSG_DV_INVALIDO } from '../../../lib/onboarding';
import {
  apagarDocumento,
  salvarDocumento,
  type Cliente,
  type DocumentoDeCliente,
  type EntradaDeCliente,
} from '../../../lib/services/clientes';
import {
  formatarCNPJ,
  formatarCNPJParcial,
  formatarCPF,
  formatarCPFParcial,
  validarCNPJ,
  validarCPF,
} from '../../../lib/documento';
import { estadoDoDocumento, modoDoCampoDeDocumento, normalizarCep } from '../../../lib/vendas';
import type { ModoDoCampoDeDocumento } from '../../../lib/vendas';
import type { UUID } from '../../../types';

/**
 * Cadastro e edicao de um cliente (fase 1 de Comercial, `4.1`) mais o
 * cadastro DEFINITIVO (fase 2 de Vendas, `5.5`, migration 0055): endereco e
 * documento.
 *
 * ── O AVISO DE COLISAO, que e o elemento memoravel da fase 1 ────────────────
 * Nome de cliente NAO e unico (decisao do conselho, 03/09): duas "Padaria
 * Central" reais coexistem, e um `unique` transformaria um fato do mundo em
 * erro sem conserto pelo produto. Entao, ao digitar um nome que ja existe, o
 * formulario mostra um AVISO abaixo do campo -- em tom de aviso, nunca de erro
 * -- e O BOTAO DE SALVAR CONTINUA HABILITADO. E a diferenca entre um sistema
 * que ajuda e um que manda: quem sabe qual e qual e quem esta digitando.
 *
 * A comparacao e LOCAL, sobre a lista ja carregada -- nenhuma consulta nova,
 * nenhuma corrida com o servidor. Ela ignora caixa e espacos nas pontas, que e
 * exatamente o que o indice `idx_clientes_nome_por_espaco` (sobre
 * `lower(nome)`) serve do lado do banco.
 *
 * Em EDICAO, o proprio registro nao conta como colisao (senao todo salvar
 * viria com o aviso ligado).
 *
 * ── `podeEditarCliente` controla os CAMPOS, nao o acesso (spec §9.4.1) ──────
 * A FICHA ABRE PARA TODO MEMBRO, em leitura: `ClientesDoEspaco.tsx` monta este
 * dialogo para qualquer um que clicar no nome (fase 2 tirou o `ehDono` que
 * escondia o botao). Aqui dentro, quem NAO pode editar ve os mesmos campos em
 * `readOnly`/`disabled` e SEM botao de gravar. E o MESMO molde que
 * `PoliticaDoEspaco.tsx` usa: mesma tela, dois modos.
 *
 * ── 🔴 DUAS PROPS DE PODER, e elas NAO se colapsam (fase Fiscal, 0062) ──────
 * `podeEditarCliente` e a regua de ESCRITA (`insert`/`update` em `clientes` e
 * em `cliente_documentos`): a `0062` republicou as QUATRO policies abrindo-as
 * a quem tem o verbo `gerir_clientes`, e uma tela que continuasse perguntando
 * "e dono?" deixaria o verbo INALCANCAVEL PELA INTERFACE -- o defeito do
 * `editar_alheio`, de novo.
 * `ehDono` sobrou para os DOIS PONTOS DE APAGAR -- "Excluir cliente"
 * (`delete` em `clientes`) e "Remover documento" (`delete` em
 * `cliente_documentos`) --, porque `clientes_delete` e
 * `cliente_documentos_delete` NAO foram republicadas e continuam exigindo
 * `espacos_meus_como_dono()`. ⚠️ E a RLS de `delete` FILTRA e nao levanta:
 * oferecer o botao a quem a policy recusa devolve ZERO LINHAS E SUCESSO, a
 * mutation resolve, e a tela comemora um apagamento que nao aconteceu -- pior
 * que nao oferecer o botao.
 *
 * ── 🔴 Os CINCO MODOS do campo de documento (§8.7) ──────────────────────────
 * `sem-registro` · `edicao` · `leitura` · `cega` · `oculto`, e quem os decide
 * e a pura `modoDoCampoDeDocumento` (T1, `lib/vendas.ts`) -- NUNCA um `if`
 * escrito aqui. So `cega` e comportamento novo: quem tem `gerir_clientes` e
 * NAO tem escopo `tudo` grava o CPF/CNPJ sem nunca ver o valor. Nenhum campo
 * novo nasce nesta fase -- o que muda e o MODO do campo que ja estava aqui.
 *
 * ── Endereco: sete colunas em `clientes`, tudo opcional ─────────────────────
 * UF e um `<select>` das 27 unidades -- nao campo livre: o `check` do banco
 * exige duas maiusculas, e "sp" minusculo devolveria `23514`, erro por uma
 * coisa que a tela sabia evitar. CEP tem mascara na EXIBICAO e e gravado SEM
 * mascara, por `normalizarCep` (T3, `lib/vendas.ts`).
 *
 * ── Documento: grava em `cliente_documentos`, NUNCA em `clientes` ──────────
 * Tabela irma, RLS recortada por escopo `tudo` (§8.2) -- e por isso so existe
 * quando ha um cliente ja salvo (`registroEmEdicao`); na CRIACAO nao ha
 * `cliente_id` para a FK, entao a secao fica de fora e diz para salvar
 * primeiro. Os TRES ESTADOS vem de `estadoDoDocumento` (T3), cruzando a marca
 * `tem_documento` com a linha efetivamente lida (que a RLS pode ter
 * recortado) -- esta tela NAO inspeciona cargo para escolher entre eles. A
 * validacao de digito verificador (`lib/documento.ts`) roda ANTES de enviar,
 * por conveniencia; a do gatilho do banco e a que vale e NAO sai (divida 135).
 * O erro do servidor passa por `mensagemErroDocumento(erro, modo)`, e o MODO
 * decide ANTES dos casos proprios desta tabela -- ver o docblock daquela
 * funcao.
 */

type Erros = { nome?: string };

/** Normaliza como o indice do banco compara: sem caixa, sem espacos nas pontas. */
function chaveDeNome(nome: string): string {
  return nome.trim().toLocaleLowerCase('pt-BR');
}

/** Mascara PARCIAL de CEP, para digitacao: `01310-100`. So digitos, corta em 8. */
function formatarCepParcial(texto: string): string {
  const d = texto.replace(/\D/g, '').slice(0, 8);
  if (d.length <= 5) return d;
  return `${d.slice(0, 5)}-${d.slice(5)}`;
}

/** As 27 unidades federativas -- valor enviado e a SIGLA, que e o que o `check` do banco exige. */
const UNIDADES_FEDERATIVAS: readonly { sigla: string; nome: string }[] = [
  { sigla: 'AC', nome: 'Acre' },
  { sigla: 'AL', nome: 'Alagoas' },
  { sigla: 'AP', nome: 'Amapá' },
  { sigla: 'AM', nome: 'Amazonas' },
  { sigla: 'BA', nome: 'Bahia' },
  { sigla: 'CE', nome: 'Ceará' },
  { sigla: 'DF', nome: 'Distrito Federal' },
  { sigla: 'ES', nome: 'Espírito Santo' },
  { sigla: 'GO', nome: 'Goiás' },
  { sigla: 'MA', nome: 'Maranhão' },
  { sigla: 'MT', nome: 'Mato Grosso' },
  { sigla: 'MS', nome: 'Mato Grosso do Sul' },
  { sigla: 'MG', nome: 'Minas Gerais' },
  { sigla: 'PA', nome: 'Pará' },
  { sigla: 'PB', nome: 'Paraíba' },
  { sigla: 'PR', nome: 'Paraná' },
  { sigla: 'PE', nome: 'Pernambuco' },
  { sigla: 'PI', nome: 'Piauí' },
  { sigla: 'RJ', nome: 'Rio de Janeiro' },
  { sigla: 'RN', nome: 'Rio Grande do Norte' },
  { sigla: 'RS', nome: 'Rio Grande do Sul' },
  { sigla: 'RO', nome: 'Rondônia' },
  { sigla: 'RR', nome: 'Roraima' },
  { sigla: 'SC', nome: 'Santa Catarina' },
  { sigla: 'SP', nome: 'São Paulo' },
  { sigla: 'SE', nome: 'Sergipe' },
  { sigla: 'TO', nome: 'Tocantins' },
];

/** §8.7, literal -- o aviso de EXISTENCIA do modo cego. Ele nao diz NADA sobre o valor: so que existe. */
const AVISO_EXISTENCIA_CEGA =
  'Este cliente tem documento cadastrado, e você não tem acesso ao valor. Você pode gravar um documento novo; ver o que está lá, não.';

/** §8.7, literal -- o aviso de existencia quando o cliente ainda nao tem documento. */
const AVISO_SEM_CADASTRO = 'Este cliente ainda não tem documento cadastrado.';

/**
 * §8.7, literal -- o alerta de SUBSTITUICAO, so no modo `cega`, ao lado do
 * botao e ANTES de salvar. Ele fala do DANO, nao do risco: "apagado", "voce
 * nao vai ve-lo", "nao ha como desfazer", nessa ordem. Quem VE o valor nao
 * precisa ser avisado de que vai troca-lo -- por isso ele nao aparece nos
 * outros modos.
 */
const ALERTA_SUBSTITUICAO_CEGA =
  'Salvar substitui o documento que já está cadastrado. O valor antigo é apagado, você não vai vê-lo, e não há como desfazer. Confira o número na nota que o cliente enviou antes de salvar.';

/** §8.7, literal -- o colapso de erro do modo cego, para qualquer codigo que nao seja `22023`. */
const ERRO_SERVIDOR_MODO_CEGO = 'Não foi possível salvar este documento. Fale com o dono da empresa.';

/**
 * As politicas fiscais do TOMADOR (§8.1, migration 0062 Bloco D) -- os
 * rotulos dizem o que cada valor FAZ, nunca o nome tecnico: `automatico`,
 * `nunca` e `sempre` sao vocabulario de banco, e quem cadastra cliente nao
 * fala essa lingua.
 *
 * ⚠️ NULO no banco e LIDO COMO `'automatico'` pelo `coalesce` da funcao de
 * calculo, entao a coluna nula aparece aqui ja como "automatico": mostrar um
 * quarto estado vazio afirmaria uma indefinicao que o servidor nao tem.
 */
type PoliticaFiscal = NonNullable<Cliente['retencao_federal']>;

const POLITICAS_RETENCAO_FEDERAL: readonly { valor: PoliticaFiscal; rotulo: string }[] = [
  { valor: 'automatico', rotulo: 'Decidir pelo documento — retém quando o cliente é pessoa jurídica' },
  { valor: 'nunca', rotulo: 'Nunca reter — este cliente não retém IRRF nem CSRF' },
  { valor: 'sempre', rotulo: 'Sempre reter — mesmo quando a lei dispensaria' },
];

const POLITICAS_ISS_RETIDO: readonly { valor: PoliticaFiscal; rotulo: string }[] = [
  { valor: 'automatico', rotulo: 'Seguir os parâmetros fiscais da empresa' },
  { valor: 'nunca', rotulo: 'Nunca — o ISS é recolhido pela empresa' },
  { valor: 'sempre', rotulo: 'Sempre — este cliente retém o ISS no pagamento' },
];

/**
 * So digitos, cortado no comprimento do codigo do IBGE (7). Formata o que a
 * PESSOA ACABOU DE DIGITAR -- molde de `formatarCepParcial`, acima --, nunca
 * recorta valor vindo do banco.
 */
function soDigitosDoIbge(texto: string): string {
  return texto.replace(/\D/g, '').slice(0, 7);
}

/**
 * Traduz o erro de `salvarDocumento`/`apagarDocumento`, e o MODO decide ANTES
 * dos dois casos proprios desta tabela (§8.7, regra 3).
 *
 * ── 🔴 No modo `cega` os erros do servidor COLAPSAM num texto so ────────────
 * Quem escreve as cegas nao pode receber uma mensagem que descreva o que ja
 * esta no banco: "ja existe um cliente com este documento" conta, a quem nao
 * pode ler, que o numero que ele digitou e o numero de outro cliente. Desde a
 * decisao da RPC (§4.5) isso e a SEGUNDA REDE, nao a unica -- o servidor ja
 * escolhe a frase pelo alcance de leitura de quem chamou e a devolve como
 * `22023`, entao o `23505` cru nao chega mais aqui. ⚠️ O colapso continua
 * obrigatorio assim mesmo: defesa em profundidade so protege enquanto as duas
 * camadas existirem.
 *
 * `22023` e a EXCECAO em todos os modos, o modo cego inclusive: ele fala do
 * numero que a pessoa ACABOU DE DIGITAR (o digito verificador, ou a colisao
 * que a RPC ja traduziu), nunca do que esta na base.
 */
function mensagemErroDocumento(erro: unknown, modo: ModoDoCampoDeDocumento): string {
  const codigo =
    typeof erro === 'object' && erro !== null && 'code' in erro
      ? String((erro as { code: unknown }).code ?? '')
      : '';
  if (modo === 'cega') {
    return codigo === '22023' ? MSG_DV_INVALIDO : ERRO_SERVIDOR_MODO_CEGO;
  }
  if (codigo === '23505') return 'Já existe um cliente com este documento nesta empresa.';
  if (codigo === '22023') return MSG_DV_INVALIDO;
  return mensagemDoBanco(erro);
}

export function AddClienteDialog({
  open,
  onClose,
  onSalvar,
  onExcluir,
  registroEmEdicao = null,
  clientes,
  erro = null,
  ehDono,
  podeEditarCliente,
  espacoId,
}: {
  open: boolean;
  onClose: () => void;
  onSalvar: (entrada: EntradaDeCliente) => void;
  onExcluir?: () => void;
  registroEmEdicao?: Cliente | null;
  clientes: readonly Cliente[];
  erro?: string | null;
  /**
   * 🔴 SO os dois pontos de APAGAR: "Excluir cliente" (`delete` em
   * `clientes`) e "Remover documento" (`delete` em `cliente_documentos`). A
   * `0062` republicou QUATRO policies de escrita e deixou os DOIS `delete`
   * intocados -- eles continuam exigindo `espacos_meus_como_dono()`.
   * ⚠️ E a RLS de `delete` FILTRA, nao levanta: um botao oferecido a quem a
   * policy recusa devolveria ZERO LINHAS E SUCESSO, e a tela diria
   * "Documento removido" sobre um dado pessoal que continua no banco.
   */
  ehDono: boolean;
  /**
   * 🔴 A regua de ESCRITA (`insert`/`update` em `clientes` e em
   * `cliente_documentos`): dono OU o verbo `gerir_clientes`, que a `0062`
   * abriu. Controla os CAMPOS (readOnly/disabled) e a existencia dos botoes
   * de gravar -- nao o acesso ao dialogo, que continua abrindo para todo
   * membro em leitura.
   * ⚠️ NAO se colapsa com `ehDono` numa variavel so: sao DOIS PODERES
   * diferentes agora, e colapsa-los e como o botao de apagar volta a mentir.
   */
  podeEditarCliente: boolean;
  espacoId: UUID | null;
}) {
  const formId = useId();
  const editando = registroEmEdicao !== null;
  const clienteId = registroEmEdicao?.id ?? null;

  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [telefone, setTelefone] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [logradouro, setLogradouro] = useState('');
  const [numero, setNumero] = useState('');
  const [complemento, setComplemento] = useState('');
  const [bairro, setBairro] = useState('');
  const [municipio, setMunicipio] = useState('');
  const [uf, setUf] = useState('');
  const [cep, setCep] = useState('');
  const [municipioIbge, setMunicipioIbge] = useState('');
  const [retencaoFederal, setRetencaoFederal] = useState<PoliticaFiscal>('automatico');
  const [issRetido, setIssRetido] = useState<PoliticaFiscal>('automatico');
  const [erros, setErros] = useState<Erros>({});

  /**
   * 🔴 `''` E UM ESTADO DE VERDADE, e ele so existe por causa do modo `cega`
   * (§8.7): la o select comeca SEM ESCOLHA. Cair em `'cpf'` seria a tela
   * AFIRMANDO que o tomador e pessoa fisica sobre um documento que ela nao
   * leu -- e e o `tipo` que decide a retencao federal (§4.5). Meia verdade
   * inventada e vazamento com o sinal trocado.
   */
  const [docTipo, setDocTipo] = useState<DocumentoDeCliente['tipo'] | ''>('cpf');
  const [docTexto, setDocTexto] = useState('');
  const [docErro, setDocErro] = useState<string | null>(null);
  const [docCarregado, setDocCarregado] = useState(false);

  const documento = useDocumentoDoCliente(clienteId);
  const queryClient = useQueryClient();

  // Sincroniza os campos ao abrir: pre-preenche em edicao, limpa em criacao.
  // Mesma forma de `AddProjetoDialog.tsx:60-77`.
  useEffect(() => {
    if (!open) return;
    if (registroEmEdicao) {
      setNome(registroEmEdicao.nome);
      setEmail(registroEmEdicao.email ?? '');
      setTelefone(registroEmEdicao.telefone ?? '');
      setObservacoes(registroEmEdicao.observacoes ?? '');
      setLogradouro(registroEmEdicao.logradouro ?? '');
      setNumero(registroEmEdicao.numero ?? '');
      setComplemento(registroEmEdicao.complemento ?? '');
      setBairro(registroEmEdicao.bairro ?? '');
      setMunicipio(registroEmEdicao.municipio ?? '');
      setUf(registroEmEdicao.uf ?? '');
      setCep(formatarCepParcial(registroEmEdicao.cep ?? ''));
      setMunicipioIbge(registroEmEdicao.municipio_ibge ?? '');
      // Nulo no banco e LIDO COMO 'automatico' pelo coalesce da funcao de
      // calculo (0062, Bloco D) -- a tela mostra a mesma leitura.
      setRetencaoFederal(registroEmEdicao.retencao_federal ?? 'automatico');
      setIssRetido(registroEmEdicao.iss_retido ?? 'automatico');
    } else {
      setNome('');
      setEmail('');
      setTelefone('');
      setObservacoes('');
      setLogradouro('');
      setNumero('');
      setComplemento('');
      setBairro('');
      setMunicipio('');
      setUf('');
      setCep('');
      setMunicipioIbge('');
      setRetencaoFederal('automatico');
      setIssRetido('automatico');
    }
    setErros({});
    setDocCarregado(false);
    setDocErro(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, registroEmEdicao?.id]);

  const docEstado = registroEmEdicao ? estadoDoDocumento(registroEmEdicao.tem_documento, documento.data ?? null) : null;

  /**
   * 🔴 QUEM DECIDE O MODO E A PURA (T1, `lib/vendas.ts`), NUNCA um `if` novo
   * neste arquivo. Os cinco modos sao `sem-registro` · `edicao` · `leitura` ·
   * `cega` · `oculto`, e so `cega` e comportamento novo -- as outras quatro
   * pernas descrevem o que esta tela ja fazia, e estao aqui para que a
   * mudanca nao as reescreva por acidente. ⚠️ `oculto` e a perna que preserva
   * a tela de hoje para quem NAO tem o verbo: sem ela o nao-editor passaria a
   * ver campo que nao pode usar.
   */
  const modo = modoDoCampoDeDocumento(docEstado, podeEditarCliente);

  // Sincroniza o documento com o servidor UMA VEZ por abertura -- sem
  // otimismo (a linha e do banco). `documento.isSuccess` fica `true` mesmo
  // quando a RLS recortou (devolve `null`, nao erro): e exatamente isso que
  // distingue "sem-acesso" de "ainda carregando".
  if (open && registroEmEdicao && documento.isSuccess && !docCarregado) {
    setDocCarregado(true);
    if (documento.data) {
      setDocTipo(documento.data.tipo);
      setDocTexto(
        documento.data.tipo === 'cpf' ? formatarCPF(documento.data.documento) : formatarCNPJ(documento.data.documento),
      );
    } else {
      // 🔴 No modo cego o select nasce SEM ESCOLHA -- ver o comentario do
      // estado `docTipo`.
      setDocTipo(modo === 'cega' ? '' : 'cpf');
      setDocTexto('');
    }
  }

  const chave = chaveDeNome(nome);
  const colisao =
    chave === ''
      ? null
      : (clientes.find((c) => c.id !== registroEmEdicao?.id && chaveDeNome(c.nome) === chave) ?? null);

  /**
   * 🔴 E ASSIM QUE O OPERADOR CEGO SABE QUE GRAVOU, sem ver nada: o campo
   * VOLTA A FICAR VAZIO e o aviso de existencia vira o de "tem documento
   * cadastrado" -- porque o gatilho da `0055` acendeu `tem_documento` e as
   * duas invalidacoes abaixo releem a lista de clientes e a linha do
   * documento. ⚠️ NAO existe `toast` com o valor dentro, e nao existe tela de
   * confirmacao com o numero: o sinal de que gravou e o aviso mudar.
   */
  const salvarDocMutation = useMutation({
    mutationFn: (tipo: DocumentoDeCliente['tipo']) => salvarDocumento(clienteId as UUID, docTexto, tipo),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...CHAVE_DOCUMENTO_CLIENTE, clienteId] });
      queryClient.invalidateQueries({ queryKey: [...CHAVE_CLIENTES, espacoId] });
      if (modo === 'cega') {
        setDocTexto('');
        setDocTipo('');
      }
      setDocErro(null);
      avisar.sucesso('Documento salvo');
    },
    onError: (erroMutacao) => setDocErro(mensagemErroDocumento(erroMutacao, modo)),
  });

  const apagarDocMutation = useMutation({
    mutationFn: () => apagarDocumento(clienteId as UUID),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...CHAVE_DOCUMENTO_CLIENTE, clienteId] });
      queryClient.invalidateQueries({ queryKey: [...CHAVE_CLIENTES, espacoId] });
      setDocTipo('cpf');
      setDocTexto('');
      setDocErro(null);
      avisar.sucesso('Documento removido');
    },
    onError: (erroMutacao) => setDocErro(mensagemErroDocumento(erroMutacao, modo)),
  });

  function submeterDocumento() {
    setDocErro(null);
    // 🔴 No modo cego o select comeca sem escolha, e e o `tipo` que decide a
    // retencao federal: exigir a escolha aqui e o que impede a tela de
    // inventar "pessoa fisica" sobre um documento que ela nao leu (§8.7).
    if (docTipo === '') {
      setDocErro('Escolha se o documento é CPF ou CNPJ.');
      return;
    }
    if (docTexto.trim() === '') {
      setDocErro('Informe um número de documento.');
      return;
    }
    const valido = docTipo === 'cpf' ? validarCPF(docTexto) : validarCNPJ(docTexto);
    if (!valido) {
      setDocErro(MSG_DV_INVALIDO);
      return;
    }
    // `docTipo` ja esta ESTREITADO para `'cpf' | 'cnpj'` pela guarda acima --
    // e por isso que a mutation recebe o tipo por argumento, e nao por `as`.
    salvarDocMutation.mutate(docTipo);
  }

  function handleSubmit(evento: FormEvent) {
    evento.preventDefault();
    // `insert`/`update` em `clientes` -- a `0062` abriu os dois a quem tem
    // `gerir_clientes`, e a policy permite este `onSalvar`.
    if (!podeEditarCliente) return;
    if (nome.trim() === '') {
      setErros({ nome: 'Dê um nome ao cliente.' });
      return;
    }
    // A colisao NAO barra o envio -- de proposito. Ver o docblock.
    onSalvar({
      nome: nome.trim(),
      email: email.trim() === '' ? null : email.trim(),
      telefone: telefone.trim() === '' ? null : telefone.trim(),
      observacoes: observacoes.trim() === '' ? null : observacoes.trim(),
      logradouro: logradouro.trim() === '' ? null : logradouro.trim(),
      numero: numero.trim() === '' ? null : numero.trim(),
      complemento: complemento.trim() === '' ? null : complemento.trim(),
      bairro: bairro.trim() === '' ? null : bairro.trim(),
      municipio: municipio.trim() === '' ? null : municipio.trim(),
      uf: uf === '' ? null : uf,
      cep: normalizarCep(cep),
      municipio_ibge: municipioIbge === '' ? null : municipioIbge,
      retencao_federal: retencaoFederal,
      iss_retido: issRetido,
    });
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo={editando ? 'Editar cliente' : 'Novo cliente'}
      descricao={
        !podeEditarCliente
          ? 'Dados cadastrais deste cliente.'
          : editando
            ? 'Ajuste os dados de contato deste cliente.'
            : 'Quem a empresa atende. É o cliente que amarra as oportunidades do funil.'
      }
      footer={
        // 🔴 DOIS PODERES, DOIS GATES. "Salvar" e `insert`/`update` em
        // `clientes` (a `0062` abriu a quem tem `gerir_clientes`); "Excluir
        // cliente" e `delete`, e `clientes_delete` NAO foi republicada --
        // continua exigindo `espacos_meus_como_dono()`, entao fica em
        // `ehDono` PURO, no seu proprio `if`.
        podeEditarCliente ? (
          <div className="flex flex-col gap-3">
            <div className="flex gap-3">
              <Button variant="secondary" fullWidth onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" form={formId} fullWidth>
                {editando ? 'Salvar alterações' : 'Salvar cliente'}
              </Button>
            </div>
            {ehDono && editando && onExcluir ? (
              <BotaoDestrutivo onClick={onExcluir}>Excluir cliente</BotaoDestrutivo>
            ) : null}
          </div>
        ) : (
          <Button variant="secondary" fullWidth onClick={onClose}>
            Fechar
          </Button>
        )
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <div className="flex flex-col gap-1.5">
          <Input
            label="Nome"
            value={nome}
            autoComplete="off"
            placeholder="Padaria Central"
            readOnly={!podeEditarCliente}
            onChange={(e) => {
              setNome(e.target.value);
              if (erros.nome) setErros({});
            }}
            error={erros.nome}
          />
          {/* O AVISO -- abaixo do campo, em tom de aviso, e o salvar segue
              habilitado. `aria-live="polite"` porque ele aparece enquanto a
              pessoa digita; `role="status"`, NUNCA `role="alert"`: isto nao e
              erro, e informacao. So faz sentido para quem digita. */}
          {podeEditarCliente && colisao ? (
            <p
              data-testid="cliente-colisao"
              role="status"
              aria-live="polite"
              className="rounded-control border border-border-glass bg-surface px-3 py-2 text-sm text-text-secondary"
            >
              já existe um cliente com esse nome — confira se não é o mesmo{' '}
              <strong className="text-text-primary">({colisao.nome})</strong>
            </p>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="E-mail"
            type="email"
            value={email}
            autoComplete="off"
            placeholder="contato@empresa.com.br"
            readOnly={!podeEditarCliente}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Input
            label="Telefone"
            value={telefone}
            autoComplete="off"
            placeholder="(11) 90000-0000"
            readOnly={!podeEditarCliente}
            onChange={(e) => setTelefone(e.target.value)}
          />
        </div>

        <Input
          label="Observações"
          value={observacoes}
          autoComplete="off"
          placeholder="O que ficou combinado, o que o cliente precisa"
          readOnly={!podeEditarCliente}
          onChange={(e) => setObservacoes(e.target.value)}
        />

        {/* ── Endereco (`5.5`) -- sete colunas em `clientes`, tudo opcional ── */}
        <div className="flex flex-col gap-4 border-t border-border-glass pt-4">
          <span className="text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">Endereço</span>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Logradouro"
              value={logradouro}
              autoComplete="off"
              placeholder="Rua das Flores"
              readOnly={!podeEditarCliente}
              onChange={(e) => setLogradouro(e.target.value)}
            />
            <Input
              label="Número"
              value={numero}
              autoComplete="off"
              placeholder="123 ou s/n"
              readOnly={!podeEditarCliente}
              onChange={(e) => setNumero(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Complemento"
              value={complemento}
              autoComplete="off"
              placeholder="Sala 2"
              readOnly={!podeEditarCliente}
              onChange={(e) => setComplemento(e.target.value)}
            />
            <Input
              label="Bairro"
              value={bairro}
              autoComplete="off"
              placeholder="Centro"
              readOnly={!podeEditarCliente}
              onChange={(e) => setBairro(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input
              label="Município"
              value={municipio}
              autoComplete="off"
              placeholder="São Paulo"
              readOnly={!podeEditarCliente}
              onChange={(e) => setMunicipio(e.target.value)}
            />
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${formId}-uf`} className="text-sm font-medium text-text-secondary">
                UF
              </label>
              <select
                id={`${formId}-uf`}
                className={CLASSE_SELECT_VIDRO}
                value={uf}
                disabled={!podeEditarCliente}
                onChange={(e) => setUf(e.target.value)}
              >
                <option value="">—</option>
                {UNIDADES_FEDERATIVAS.map((u) => (
                  <option key={u.sigla} value={u.sigla}>
                    {u.sigla} — {u.nome}
                  </option>
                ))}
              </select>
            </div>
            <Input
              label="CEP"
              value={cep}
              autoComplete="off"
              placeholder="01310-100"
              inputMode="numeric"
              readOnly={!podeEditarCliente}
              onChange={(e) => setCep(formatarCepParcial(e.target.value))}
            />
          </div>
        </div>

        {/* ── Dados fiscais (§8.1) -- TRES campos, e NENHUM deles e o documento.
            O CPF/CNPJ ja existe na secao abaixo, gravado em
            `cliente_documentos`; PF x PJ e DERIVADO do `tipo` daquele
            documento (§4.5), e a tela nao pergunta duas vezes o que ja sabe.
            Um campo novo de documento aqui criaria a segunda fonte da verdade
            que a decisao desta fase existe para evitar. ── */}
        <div className="flex flex-col gap-4 border-t border-border-glass pt-4" data-testid="cliente-dados-fiscais">
          <span className="text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">Dados fiscais</span>

          <Input
            label="Município do cliente (código IBGE)"
            value={municipioIbge}
            autoComplete="off"
            placeholder="3550308"
            inputMode="numeric"
            hint="7 dígitos — é o município do tomador que decide o ISS, não o endereço acima"
            readOnly={!podeEditarCliente}
            onChange={(e) => setMunicipioIbge(soDigitosDoIbge(e.target.value))}
          />

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${formId}-retencao-federal`} className="text-sm font-medium text-text-secondary">
              Retenção de IRRF e CSRF
            </label>
            <select
              id={`${formId}-retencao-federal`}
              className={CLASSE_SELECT_VIDRO}
              value={retencaoFederal}
              disabled={!podeEditarCliente}
              onChange={(e) => setRetencaoFederal(e.target.value as PoliticaFiscal)}
            >
              {POLITICAS_RETENCAO_FEDERAL.map((politica) => (
                <option key={politica.valor} value={politica.valor}>
                  {politica.rotulo}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${formId}-iss-retido`} className="text-sm font-medium text-text-secondary">
              Retenção de ISS
            </label>
            <select
              id={`${formId}-iss-retido`}
              className={CLASSE_SELECT_VIDRO}
              value={issRetido}
              disabled={!podeEditarCliente}
              onChange={(e) => setIssRetido(e.target.value as PoliticaFiscal)}
            >
              {POLITICAS_ISS_RETIDO.map((politica) => (
                <option key={politica.valor} value={politica.valor}>
                  {politica.rotulo}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* ── Contatos (§9.4, `8.1`) -- SÓ EM EDIÇÃO: um cliente ainda não
            salvo não tem `id` para `cliente_contatos.cliente_id` apontar. ── */}
        {registroEmEdicao && espacoId ? (
          <ContatosDoCliente espacoId={espacoId} clienteId={registroEmEdicao.id} podeEditar={podeEditarCliente} />
        ) : null}

        {/* ── Documento (`5.5`) -- grava em `cliente_documentos`, nao em
            `clientes`, e pela RPC `gravar_documento_de_cliente` (§4.5) desde a
            T7. O MODO vem da pura da T1 (`modoDoCampoDeDocumento`), NUNCA de
            um `if` escrito aqui. ── */}
        <div className="flex flex-col gap-2 border-t border-border-glass pt-4">
          <span className="text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">Documento</span>

          {modo === 'sem-registro' ? (
            podeEditarCliente ? (
              <p className="text-sm text-text-muted">Salve o cliente para cadastrar o documento.</p>
            ) : null
          ) : documento.isLoading ? (
            <p className="text-sm text-text-muted">Carregando…</p>
          ) : modo === 'oculto' ? (
            // A perna que PRESERVA a tela de hoje para quem nao tem o verbo --
            // sem ela o nao-editor passaria a ver campo que nao pode usar.
            <p className="text-sm text-text-muted">sem acesso a este dado</p>
          ) : (
            <>
              {/* 🔴 O AVISO DE EXISTENCIA (§8.7). Ele nao diz NADA sobre o
                  valor -- nem os ultimos digitos, nem se e CPF ou CNPJ, nem o
                  comprimento. So a EXISTENCIA, que e publica para todo membro
                  do espaco desde a `0055` (`clientes.tem_documento`). A
                  tentacao e "ajudar" com uma mascara, e uma mascara e o
                  vazamento que a tabela irma da `0055` existe para impedir. */}
              {modo === 'cega' ? (
                <p data-testid="doc-aviso-cega" className="text-sm text-text-secondary">
                  {AVISO_EXISTENCIA_CEGA}
                </p>
              ) : modo === 'edicao' && docEstado === 'sem-cadastro' ? (
                <p data-testid="doc-aviso-sem-cadastro" className="text-sm text-text-muted">
                  {AVISO_SEM_CADASTRO}
                </p>
              ) : null}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-[140px_1fr]">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={`${formId}-doc-tipo`} className="text-sm font-medium text-text-secondary">
                    Tipo
                  </label>
                  <select
                    id={`${formId}-doc-tipo`}
                    className={CLASSE_SELECT_VIDRO}
                    value={docTipo}
                    disabled={!podeEditarCliente}
                    onChange={(e) => {
                      const tipo = e.target.value as DocumentoDeCliente['tipo'] | '';
                      setDocTipo(tipo);
                      setDocTexto('');
                      setDocErro(null);
                    }}
                  >
                    {/* 🔴 A opcao sem escolha so existe no modo cego, e ela e a
                        razao de o estado aceitar `''`: cair em "CPF" seria a
                        tela AFIRMANDO que o tomador e pessoa fisica sobre um
                        documento que ela nao leu. */}
                    {modo === 'cega' ? <option value="">escolha o tipo</option> : null}
                    <option value="cpf">CPF</option>
                    <option value="cnpj">CNPJ</option>
                  </select>
                </div>
                <Input
                  label="Número"
                  value={docTexto}
                  autoComplete="off"
                  placeholder={docEstado === 'sem-cadastro' ? 'sem documento cadastrado' : undefined}
                  readOnly={!podeEditarCliente}
                  onChange={(e) => {
                    setDocTexto(
                      docTipo === 'cpf'
                        ? formatarCPFParcial(e.target.value)
                        : docTipo === 'cnpj'
                          ? formatarCNPJParcial(e.target.value)
                          : e.target.value,
                    );
                    if (docErro) setDocErro(null);
                  }}
                  error={docErro ?? undefined}
                />
              </div>

              {/* 🔴 O ALERTA DE SUBSTITUICAO (§8.7), so no modo `cega`, ao lado
                  do botao e ANTES de salvar. Ele fala do DANO, nao do risco.
                  Quem VE o valor nao precisa ser avisado de que vai troca-lo. */}
              {modo === 'cega' ? (
                <p data-testid="doc-alerta-substituicao" className="text-sm text-warning">
                  {ALERTA_SUBSTITUICAO_CEGA}
                </p>
              ) : null}

              {/* 🔴 O INVOLUCRO E `podeEditarCliente` -- senao o operador com
                  `gerir_clientes` fica sem o botao de SALVAR, que e justamente
                  o que o verbo veio dar, e o verbo nasce inerte de novo. */}
              {podeEditarCliente ? (
                <div className="flex gap-3 pt-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={salvarDocMutation.isPending || apagarDocMutation.isPending}
                    onClick={submeterDocumento}
                  >
                    Salvar documento
                  </Button>
                  {/* 🔴 "Remover documento" e `delete` em `cliente_documentos`,
                      e `cliente_documentos_delete` NAO foi republicada pela
                      `0062`: continua exigindo `espacos_meus_como_dono()`.
                      Fica no SEU PROPRIO `if`, em `ehDono` PURO -- o `delete`
                      de um nao-dono seria FILTRADO EM SILENCIO (zero linhas e
                      SUCESSO), a mutation resolveria e a tela diria "Documento
                      removido" sobre um dado pessoal que continua no banco.
                      ⚠️ A condicao e `ehDono && docEstado === 'visivel'`, nao
                      uma das duas sozinha. */}
                  {ehDono && docEstado === 'visivel' ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={salvarDocMutation.isPending || apagarDocMutation.isPending}
                      onClick={() => apagarDocMutation.mutate()}
                    >
                      Remover documento
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </div>

        {erro ? (
          <p
            role="alert"
            className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative"
          >
            {erro}
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}
