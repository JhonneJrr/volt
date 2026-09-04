import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, CLASSE_SELECT_VIDRO, Input } from '../../../components/ui';
import { Dialog } from '../../gastos/components/Dialog';
import { BotaoDestrutivo } from '../../gastos/components/ConfirmDialog';
import { CHAVE_CLIENTES, CHAVE_DOCUMENTO_CLIENTE, useDocumentoDoCliente } from '../../../lib/hooks';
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
import { estadoDoDocumento, normalizarCep } from '../../../lib/vendas';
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
 * ── `ehDono` controla os CAMPOS, nao o acesso (spec §9.4.1) ─────────────────
 * A FICHA ABRE PARA TODO MEMBRO, em leitura: `ClientesDoEspaco.tsx` monta este
 * dialogo para qualquer um que clicar no nome (fase 2 tirou o `ehDono` que
 * escondia o botao). Aqui dentro, quem NAO e dono ve os mesmos campos em
 * `readOnly`/`disabled` e SEM botao de salvar nem de excluir -- escrever
 * continua sendo so do dono (`clientes_insert`/`_update`, 0052; divida 121,
 * esta fase nao abre isso). E o MESMO molde que `PoliticaDoEspaco.tsx` usa:
 * mesma tela, dois modos.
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
 * `23505` (documento duplicado no espaco) ganha texto proprio, nao o erro cru.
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

/**
 * Traduz o erro de `salvarDocumento`/`apagarDocumento`. Dois casos proprios
 * desta tabela, ANTES da tradução genérica: `23505` (indice
 * `uq_cliente_documento_por_espaco`) e `22023` (o gatilho recusou o DV -- a
 * validacao da tela e conveniencia, a do banco e a que vale). O resto cai em
 * `mensagemDoBanco`, a fonte unica do projeto.
 */
function mensagemErroDocumento(erro: unknown): string {
  const codigo =
    typeof erro === 'object' && erro !== null && 'code' in erro
      ? String((erro as { code: unknown }).code ?? '')
      : '';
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
  espacoId,
}: {
  open: boolean;
  onClose: () => void;
  onSalvar: (entrada: EntradaDeCliente) => void;
  onExcluir?: () => void;
  registroEmEdicao?: Cliente | null;
  clientes: readonly Cliente[];
  erro?: string | null;
  /** Controla os CAMPOS (readOnly/disabled) e a existencia dos botoes de escrita -- nao o acesso ao dialogo. */
  ehDono: boolean;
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
  const [erros, setErros] = useState<Erros>({});

  const [docTipo, setDocTipo] = useState<DocumentoDeCliente['tipo']>('cpf');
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
    }
    setErros({});
    setDocCarregado(false);
    setDocErro(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, registroEmEdicao?.id]);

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
      setDocTipo('cpf');
      setDocTexto('');
    }
  }

  const chave = chaveDeNome(nome);
  const colisao =
    chave === ''
      ? null
      : (clientes.find((c) => c.id !== registroEmEdicao?.id && chaveDeNome(c.nome) === chave) ?? null);

  const docEstado = registroEmEdicao ? estadoDoDocumento(registroEmEdicao.tem_documento, documento.data ?? null) : null;

  const salvarDocMutation = useMutation({
    mutationFn: () => salvarDocumento(espacoId as UUID, clienteId as UUID, docTexto, docTipo),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...CHAVE_DOCUMENTO_CLIENTE, clienteId] });
      queryClient.invalidateQueries({ queryKey: [...CHAVE_CLIENTES, espacoId] });
      setDocErro(null);
      avisar.sucesso('Documento salvo');
    },
    onError: (erroMutacao) => setDocErro(mensagemErroDocumento(erroMutacao)),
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
    onError: (erroMutacao) => setDocErro(mensagemErroDocumento(erroMutacao)),
  });

  function submeterDocumento() {
    setDocErro(null);
    if (docTexto.trim() === '') {
      setDocErro('Informe um número de documento.');
      return;
    }
    const valido = docTipo === 'cpf' ? validarCPF(docTexto) : validarCNPJ(docTexto);
    if (!valido) {
      setDocErro(MSG_DV_INVALIDO);
      return;
    }
    salvarDocMutation.mutate();
  }

  function handleSubmit(evento: FormEvent) {
    evento.preventDefault();
    if (!ehDono) return;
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
    });
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo={editando ? 'Editar cliente' : 'Novo cliente'}
      descricao={
        !ehDono
          ? 'Dados cadastrais deste cliente.'
          : editando
            ? 'Ajuste os dados de contato deste cliente.'
            : 'Quem a empresa atende. É o cliente que amarra as oportunidades do funil.'
      }
      footer={
        ehDono ? (
          <div className="flex flex-col gap-3">
            <div className="flex gap-3">
              <Button variant="secondary" fullWidth onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" form={formId} fullWidth>
                {editando ? 'Salvar alterações' : 'Salvar cliente'}
              </Button>
            </div>
            {editando && onExcluir ? (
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
            readOnly={!ehDono}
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
          {ehDono && colisao ? (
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
            readOnly={!ehDono}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Input
            label="Telefone"
            value={telefone}
            autoComplete="off"
            placeholder="(11) 90000-0000"
            readOnly={!ehDono}
            onChange={(e) => setTelefone(e.target.value)}
          />
        </div>

        <Input
          label="Observações"
          value={observacoes}
          autoComplete="off"
          placeholder="O que ficou combinado, o que o cliente precisa"
          readOnly={!ehDono}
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
              readOnly={!ehDono}
              onChange={(e) => setLogradouro(e.target.value)}
            />
            <Input
              label="Número"
              value={numero}
              autoComplete="off"
              placeholder="123 ou s/n"
              readOnly={!ehDono}
              onChange={(e) => setNumero(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Complemento"
              value={complemento}
              autoComplete="off"
              placeholder="Sala 2"
              readOnly={!ehDono}
              onChange={(e) => setComplemento(e.target.value)}
            />
            <Input
              label="Bairro"
              value={bairro}
              autoComplete="off"
              placeholder="Centro"
              readOnly={!ehDono}
              onChange={(e) => setBairro(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input
              label="Município"
              value={municipio}
              autoComplete="off"
              placeholder="São Paulo"
              readOnly={!ehDono}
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
                disabled={!ehDono}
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
              readOnly={!ehDono}
              onChange={(e) => setCep(formatarCepParcial(e.target.value))}
            />
          </div>
        </div>

        {/* ── Documento (`5.5`) -- grava em `cliente_documentos`, nao em `clientes` ── */}
        <div className="flex flex-col gap-2 border-t border-border-glass pt-4">
          <span className="text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">Documento</span>

          {!registroEmEdicao ? (
            ehDono ? (
              <p className="text-sm text-text-muted">Salve o cliente para cadastrar o documento.</p>
            ) : null
          ) : documento.isLoading ? (
            <p className="text-sm text-text-muted">Carregando…</p>
          ) : docEstado === 'sem-acesso' ? (
            <p className="text-sm text-text-muted">sem acesso a este dado</p>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-[140px_1fr]">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={`${formId}-doc-tipo`} className="text-sm font-medium text-text-secondary">
                    Tipo
                  </label>
                  <select
                    id={`${formId}-doc-tipo`}
                    className={CLASSE_SELECT_VIDRO}
                    value={docTipo}
                    disabled={!ehDono}
                    onChange={(e) => {
                      const tipo = e.target.value as DocumentoDeCliente['tipo'];
                      setDocTipo(tipo);
                      setDocTexto('');
                      setDocErro(null);
                    }}
                  >
                    <option value="cpf">CPF</option>
                    <option value="cnpj">CNPJ</option>
                  </select>
                </div>
                <Input
                  label="Número"
                  value={docTexto}
                  autoComplete="off"
                  placeholder={docEstado === 'sem-cadastro' ? 'sem documento cadastrado' : undefined}
                  readOnly={!ehDono}
                  onChange={(e) => {
                    setDocTexto(docTipo === 'cpf' ? formatarCPFParcial(e.target.value) : formatarCNPJParcial(e.target.value));
                    if (docErro) setDocErro(null);
                  }}
                  error={docErro ?? undefined}
                />
              </div>
              {ehDono ? (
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
                  {docEstado === 'visivel' ? (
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
