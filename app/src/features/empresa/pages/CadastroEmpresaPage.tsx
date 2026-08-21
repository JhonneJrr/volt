import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Badge, Button, Input } from '../../../components/ui';
import { useCadastrarComEmail, useModo, useSessao } from '../../../lib/hooks';
import { normalizarDocumento, validarCNPJ, validarCPF } from '../../../lib/documento';
import { marcarOnboarding, MSG_DV_INVALIDO, hojeISO, mensagemDoBanco } from '../../../lib/onboarding';
import { metadadosDoCadastro } from '../../../lib/cadastroEmpresa';
import { servicoIdentidade } from '../../../lib/services';
import type { ResultadoCnpj } from '../../../lib/services';
import type { UUID } from '../../../types';
import { decidirPorSituacaoCnpj, mensagemBloqueio } from '../../../lib/situacaoCnpj';
import { DICA_POLITICA_SENHA, senhaAtendePolitica } from '../../auth/senhaPolitica';
import { mensagemDeErro } from '../../auth/erroAuth';
import { paths, raizDoModo } from '../../../routes/paths';
import { CampoDocumento } from '../../auth/components/CampoDocumento';
import { FaixaRecepcaoCompacta, PainelRecepcao } from '../components/PainelRecepcao';

const ID = {
  passoAtual: 'rec-passo-atual',
  cnpj: 'rec-cnpj',
  razaoSocial: 'rec-razao-social',
  apelido: 'rec-apelido',
  nome: 'rec-nome',
  cpf: 'rec-cpf',
  nascimento: 'rec-nascimento',
  email: 'rec-email',
  senha: 'rec-senha',
} as const;

type EstadoCnpj = 'ocioso' | 'consultando' | 'confere' | 'aviso' | 'bloqueado';

interface ErrosPasso2 {
  nome?: string;
  cpf?: string;
  nascimento?: string;
  email?: string;
  senha?: string;
}

const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Cadastro da empresa em DOIS PASSOS (T9b, direção "Recepção" / spec D12) —
 * o "paredão de seis campos" que o mockup mata. Passo 1: a empresa (CNPJ,
 * razão social travada, apelido). Passo 2: o responsável (CPF, nascimento,
 * e-mail, senha). Os campos do passo 2 não existem no DOM durante o passo 1
 * — são desmontados, não escondidos (o piso de alvo tocável do teste (A)
 * conta sobre isso).
 *
 * A tela do mockup, não uma interpretação dela:
 * `docs/superpowers/mockups/2026-08-15-empresa/recepcao-clara-desktop.html`.
 *
 * ── O fluxo do CNPJ ──────────────────────────────────────────────────────────
 * Assim que o CNPJ completa 14 caracteres com DV válido, `consultarCnpj` é
 * chamada. Três desfechos, e os três têm tela:
 *  · `decidirPorSituacaoCnpj` = 'bloqueia' (baixada/inapta/nula) → BLOQUEIA o
 *    avanço, mostra `mensagemBloqueio` em `role="alert"`.
 *  · = 'avisa' (`nao-verificado`: fonte fora do ar, CNPJ ausente da base,
 *    sessão expirada — o contrato de `consultar-cnpj` é 200 sempre) → AVISA
 *    em `role="status"` e LIBERA a razão social para digitação. Não bloqueia.
 *  · = 'segue' com razão social presente → trava o campo (`readOnly`, dado da
 *    Receita) e sugere o apelido (só se o apelido ainda estiver vazio — nunca
 *    sobrescreve o que a pessoa já digitou).
 * O apelido ("Nome que aparece no app") NÃO é obrigatório para avançar — só a
 * razão social precisa estar preenchida (por consulta OU por digitação no
 * ramo "avisa"). Se ficar vazio, o envio final usa a razão social como nome.
 *
 * ── Decisão de desenho: o que acontece depois do `signUp` do passo 2 ────────
 * Com confirmação de e-mail ATIVA (o caso de produção hoje), `signUp` volta
 * SEM sessão — e sem `auth.uid()` a RPC `criar_espaco_empresa` não pode ser
 * chamada. Duas saídas, cobertas aqui:
 *  · Sessão já existe (ex.: confirmação desligada em dev/teste) → completa o
 *    cadastro NA HORA com os dados dos dois passos (`salvarNome`,
 *    `definirCpf`, `criarEspacoEmpresa`) e vai direto para `/empresa`.
 *  · Sessão não existe → `marcarOnboarding('criar-empresa')` e mostra aviso
 *    pedindo para confirmar o e-mail. A marca reaproveita o MESMO mecanismo
 *    que já existia para o cadastro pessoal (`OnboardingPage`, ramo
 *    'criar-empresa', que ficou de propósito — ver o cabeçalho dela): depois
 *    de confirmar e entrar, a pessoa RECOLOCA CNPJ/CPF ali. É o mesmo
 *    trade-off que já existia neste código antes desta task (não é uma
 *    lacuna nova) — registrado em
 *    `.superpowers/sdd/2026-08-15-empresa2a-portas-e-provisionamento/task-9b-revisao.md`.
 *
 *    ⚠️ A marca vale 24h e é PRESA À ORIGEM que a gravou, e o link de
 *    confirmação de e-mail aterrissa sempre na porta pessoal — então ela pode
 *    se perder. Quem a perde cai em `EstadoEmpresaPorCriar`
 *    (`AppShellEmpresa`), que reabre este mesmo ramo do onboarding à mão. Foi
 *    o achado B-I2b; antes dele, esse caminho não tinha saída nenhuma.
 */
export function CadastroEmpresaPage() {
  const { data: sessao, isLoading: carregandoSessao } = useSessao();
  const navigate = useNavigate();
  const modo = useModo();
  const destino = raizDoModo(modo);

  const [passo, setPasso] = useState<1 | 2>(1);

  // Passo 1 — a empresa.
  const [cnpj, setCnpj] = useState('');
  const [razaoSocial, setRazaoSocial] = useState('');
  const [apelido, setApelido] = useState('');
  const [estadoCnpj, setEstadoCnpj] = useState<EstadoCnpj>('ocioso');
  const [mensagemCnpj, setMensagemCnpj] = useState<string | null>(null);
  const [erroCnpjDv, setErroCnpjDv] = useState<string | null>(null);
  const [erroRazao, setErroRazao] = useState<string | null>(null);
  const consultaEmVoo = useRef(0);

  // Achado D-I1: a transição de passo desmonta a árvore inteira, e com ela o
  // botão que tinha o foco — que cai em `document.body`. Para quem usa leitor
  // de tela o clique produzia SILÊNCIO (o `h1` mudava e nada anunciava); para
  // quem usa teclado, o Tab seguinte recomeçava do topo do documento.
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const passoAnterior = useRef(passo);
  useEffect(() => {
    // Na montagem não se rouba o foco de ninguém — só quando o passo MUDA.
    if (passoAnterior.current === passo) return;
    passoAnterior.current = passo;
    tituloRef.current?.focus();
  }, [passo]);

  // Passo 2 — o administrador.
  const [nome, setNome] = useState('');
  const [cpf, setCpf] = useState('');
  const [nascimento, setNascimento] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erros2, setErros2] = useState<ErrosPasso2>({});
  const [erroServidor, setErroServidor] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const cadastrar = useCadastrarComEmail();

  const cnpjNormalizado = normalizarDocumento(cnpj);
  const cnpjValido = cnpjNormalizado.length === 14 && validarCNPJ(cnpjNormalizado);

  // Consulta a `consultar-cnpj` assim que o CNPJ completa com DV válido.
  // `consultaEmVoo` descarta respostas obsoletas (o CNPJ mudou de novo antes
  // da resposta anterior voltar).
  useEffect(() => {
    if (cnpjNormalizado.length !== 14) {
      setEstadoCnpj('ocioso');
      setMensagemCnpj(null);
      setErroCnpjDv(null);
      return;
    }
    if (!validarCNPJ(cnpjNormalizado)) {
      setEstadoCnpj('ocioso');
      setMensagemCnpj(null);
      setErroCnpjDv(MSG_DV_INVALIDO);
      return;
    }
    setErroCnpjDv(null);

    const minhaVez = ++consultaEmVoo.current;
    setEstadoCnpj('consultando');
    setMensagemCnpj(null);

    void servicoIdentidade.consultarCnpj(cnpjNormalizado).then((resultado: ResultadoCnpj) => {
      if (consultaEmVoo.current !== minhaVez) return;

      if (resultado.situacao === 'nao-verificado') {
        setEstadoCnpj('aviso');
        setMensagemCnpj('Não conseguimos confirmar este CNPJ na Receita agora. Você pode digitar a razão social.');
        return;
      }

      const decisao = decidirPorSituacaoCnpj(resultado.situacao);

      if (decisao === 'bloqueia') {
        setEstadoCnpj('bloqueado');
        setMensagemCnpj(mensagemBloqueio(resultado.situacao));
        if (resultado.razaoSocial) setRazaoSocial(resultado.razaoSocial);
        return;
      }

      if (resultado.razaoSocial) {
        setEstadoCnpj('confere');
        setMensagemCnpj(null);
        setRazaoSocial(resultado.razaoSocial);
        if (resultado.nomeSugerido) {
          const sugestao = resultado.nomeSugerido;
          setApelido((atual) => (atual.trim() === '' ? sugestao : atual));
        }
      } else {
        // 'segue', mas sem razão social utilizável (fonte respondeu incompleta):
        // mesma UX de "não verificado" — não trava nada que não temos.
        setEstadoCnpj('aviso');
        setMensagemCnpj('Não encontramos os dados deste CNPJ agora. Você pode digitar a razão social.');
      }
    });
  }, [cnpjNormalizado]);

  if (!carregandoSessao && sessao) return <Navigate to={destino} replace />;

  const razaoTravada = estadoCnpj === 'confere' || estadoCnpj === 'bloqueado';

  /**
   * Achado D-I6: "Continuar" NASCIA `disabled`, e o caminho mais provável em
   * produção é justamente o que o deixava morto — no ramo `nao-verificado`
   * (que a `consultar-cnpj` produz em toda falha) a razão social chega vazia.
   * Pior que a espera: `disabled` **sai do tour de Tab**, então quem navega
   * por teclado nem encontrava o botão para descobrir que ele existe.
   *
   * O padrão da casa — e o do passo 2 desta mesma página (`aoEnviarPasso2`) —
   * é o oposto: botão sempre habilitado, validação no submit, foco no primeiro
   * campo que impede o avanço. É o que este handler faz agora.
   */
  function irParaPasso2() {
    // A consulta decide em ~1s e reescreve os dois campos; avançar no meio
    // dela mostraria um estado que a resposta ainda vai mudar.
    if (estadoCnpj === 'consultando') return;

    if (!cnpjValido) {
      setErroCnpjDv(MSG_DV_INVALIDO);
      document.getElementById(ID.cnpj)?.focus();
      return;
    }
    // Situação cadastral impeditiva: a explicação já está num `role="alert"`
    // logo abaixo do campo — levar o foco até lá é o que falta.
    if (estadoCnpj === 'bloqueado') {
      document.getElementById(ID.cnpj)?.focus();
      return;
    }
    if (razaoSocial.trim() === '') {
      setErroRazao('Informe a razão social da empresa.');
      document.getElementById(ID.razaoSocial)?.focus();
      return;
    }

    setErroRazao(null);
    setPasso(2);
  }

  function validarPasso2(): ErrosPasso2 {
    const erros: ErrosPasso2 = {};
    if (nome.trim() === '') erros.nome = 'Informe seu nome completo.';

    const cpfCru = normalizarDocumento(cpf);
    if (cpfCru === '') erros.cpf = 'Informe seu CPF.';
    else if (!validarCPF(cpfCru)) erros.cpf = MSG_DV_INVALIDO;

    const hoje = hojeISO();
    if (nascimento.trim() === '') {
      erros.nascimento = 'Informe sua data de nascimento.';
    } else if (!/^\d{4}-\d{2}-\d{2}$/.test(nascimento) || nascimento < '1900-01-01') {
      erros.nascimento = 'Data de nascimento inválida.';
    } else if (nascimento > hoje) {
      erros.nascimento = 'A data de nascimento não pode estar no futuro.';
    }

    const emailLimpo = email.trim();
    if (emailLimpo === '') erros.email = 'Informe o e-mail.';
    else if (!RE_EMAIL.test(emailLimpo)) erros.email = 'Este e-mail não parece válido.';

    if (!senhaAtendePolitica(senha)) erros.senha = DICA_POLITICA_SENHA;

    return erros;
  }

  async function aoEnviarPasso2(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErroServidor(null);
    setAviso(null);

    const encontrados = validarPasso2();
    setErros2(encontrados);
    const ordem: Array<keyof ErrosPasso2> = ['nome', 'cpf', 'nascimento', 'email', 'senha'];
    const primeiro = ordem.find((campo) => encontrados[campo] !== undefined);
    if (primeiro) {
      document.getElementById(ID[primeiro])?.focus();
      return;
    }

    const nomeLimpo = nome.trim();
    const cpfCru = normalizarDocumento(cpf);
    const cnpjCru = normalizarDocumento(cnpj);
    const nomeEmpresa = apelido.trim() !== '' ? apelido.trim() : razaoSocial.trim();

    // Dois tradutores de erro, porque duas fontes diferentes: o `signUp` fala
    // o vocabulário do Supabase Auth (`mensagemDeErro`, o mesmo de
    // `LoginEmpresaPage`); as RPCs de identidade falam o vocabulário do banco
    // (`mensagemDoBanco`, já escrito para o usuário pela 0021/0022/0024).
    // Tudo o que a Recepção coletou vai JUNTO no `signUp`, preso à conta no
    // servidor. É o que faz o primeiro login concluir sozinho, em vez de pedir
    // os mesmos cinco campos de novo — ver `lib/cadastroEmpresa.ts`.
    const pendente = { nome: nomeLimpo, cpf: cpfCru, nascimento, cnpj: cnpjCru, nomeEmpresa };

    let resultado: Awaited<ReturnType<typeof cadastrar.mutateAsync>>;
    try {
      resultado = await cadastrar.mutateAsync({
        email: email.trim(),
        senha,
        metadados: metadadosDoCadastro(pendente),
      });
    } catch (e) {
      setErroServidor(mensagemDeErro(e, 'cadastrar'));
      return;
    }

    // Proteção anti-enumeração do Supabase: e-mail já existente devolve
    // "sucesso" sem sessão e com `identities` vazio.
    if (resultado.user && !resultado.session && resultado.user.identities?.length === 0) {
      setErroServidor('Já existe uma conta com este e-mail. Tente entrar.');
      return;
    }

    if (resultado.session && resultado.user) {
      try {
        // A MESMA sequência que o primeiro login usa quando a confirmação de
        // e-mail está ligada. Uma função só, para os dois caminhos não
        // divergirem — e a ordem lá dentro não é livre.
        await servicoIdentidade.concluirCadastroEmpresa(resultado.user.id as UUID, pendente);
        navigate(paths.empresaPainel, { replace: true });
      } catch (e) {
        setErroServidor(mensagemDoBanco(e));
      }
      return;
    }

    // Confirmação de e-mail pendente (o caso de produção hoje): a marca
    // leva ao onboarding 'criar-empresa' já existente, que recoleta os
    // dados depois do login — ver o cabeçalho desta página.
    marcarOnboarding('criar-empresa');
    setAviso(
      'Conta criada! Confira seu e-mail para confirmar o cadastro. Depois de confirmar, entre para concluir o cadastro da empresa.',
    );
  }

  return (
    <main
      data-recepcao
      className="relative flex min-h-dvh items-center justify-center bg-canvas px-4 py-10"
    >
      <div
        data-recepcao-cartao
        className="flex w-full max-w-[860px] flex-col overflow-hidden rounded-[10px] border border-border-glass bg-surface-strong shadow-glass-lg lg:flex-row"
      >
        <FaixaRecepcaoCompacta variante="cadastro" passoAtivo={passo} />
        <PainelRecepcao variante="cadastro" passoAtivo={passo} />

        <div className="flex flex-1 flex-col gap-5 p-7 sm:p-9">
          {passo === 1 ? (
            <>
              <div>
                {/* Numeração que carrega informação real: o cadastro É uma
                    sequência de dois passos, e sem isto o celular não diz em
                    qual deles a pessoa está (o painel que mostra a trilha é
                    `hidden lg:flex`). No desktop vira `sr-only` porque lá a
                    trilha já está visível — mas continua sendo a descrição do
                    `h1`, então quem usa leitor de tela ouve o passo junto do
                    título quando o foco chega nele. */}
                <p
                  id={ID.passoAtual}
                  className="mb-1 text-[11px] font-semibold tracking-[0.14em] text-accent-strong uppercase lg:sr-only"
                >
                  Passo 1 de 2
                </p>
                <h1
                  ref={tituloRef}
                  tabIndex={-1}
                  aria-describedby={ID.passoAtual}
                  className="text-[19px] font-bold tracking-[-0.01em] text-text-primary outline-none"
                >
                  A empresa
                </h1>
                <p className="mt-1 text-sm text-text-secondary">Digite o CNPJ — o resto a gente busca.</p>
              </div>

              <form
                onSubmit={(evento) => {
                  evento.preventDefault();
                  irParaPasso2();
                }}
                className="flex flex-1 flex-col gap-4"
                noValidate
              >
                <div>
                  <CampoDocumento
                    tipo="cnpj"
                    id={ID.cnpj}
                    name="cnpj"
                    label="CNPJ"
                    value={cnpj}
                    onChange={setCnpj}
                    error={erroCnpjDv ?? undefined}
                    hint={estadoCnpj === 'consultando' ? 'Consultando a Receita…' : undefined}
                  />
                  {/* Achado D-I5: a falha tinha `role="status"` e o bloqueio
                      tinha `role="alert"` — o SUCESSO não tinha nada. Quem não
                      vê a tela digitava o CNPJ e não ficava sabendo nem que
                      deu certo, nem que um campo acabou de travar. O texto
                      anunciado inclui a razão social justamente porque é ela
                      que a pessoa precisa conferir. */}
                  {estadoCnpj === 'confere' && (
                    <div role="status" className="mt-1.5">
                      <Badge variant="positive">✓ Encontrado na Receita</Badge>
                      <span className="sr-only">
                        {` — razão social preenchida automaticamente: ${razaoSocial}. O campo ficou travado.`}
                      </span>
                    </div>
                  )}
                </div>

                {/* Este aviso é o ramo que NÃO bloqueia — ele existe para
                    dizer "siga em frente". Estava pintado com os tokens
                    `negative`, a mesma família do bloqueio logo abaixo
                    (achado M8, levantado por dois revisores): vermelho para
                    "está tudo bem" empurra a pessoa a desistir. Tokens
                    neutros dizem a mesma coisa sem o susto. */}
                {mensagemCnpj && estadoCnpj === 'aviso' && (
                  <p
                    role="status"
                    className="rounded-control border border-border-glass bg-surface px-3 py-2 text-sm text-text-secondary"
                  >
                    {mensagemCnpj}
                  </p>
                )}

                {mensagemCnpj && estadoCnpj === 'bloqueado' && (
                  <p
                    role="alert"
                    className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative"
                  >
                    {mensagemCnpj}
                  </p>
                )}

                <Input
                  id={ID.razaoSocial}
                  label="Razão social"
                  name="razaoSocial"
                  value={razaoSocial}
                  onChange={(e) => {
                    setRazaoSocial(e.target.value);
                    if (erroRazao) setErroRazao(null);
                  }}
                  readOnly={razaoTravada}
                  error={erroRazao ?? undefined}
                  // Achado D-I4: aqui havia `bg-surface-strong`, que é branco a
                  // 74% — MAIS CLARO que o `bg-surface` (55%) dos campos
                  // editáveis, e idêntico ao `focus:bg-surface-strong` da base
                  // do `Input`. O campo travado parecia o campo em foco. O
                  // mockup manda `#f5f6fa`, mais ESCURO: campo preenchido pela
                  // Receita afunda, não sobe. Daí o token `surface-sunken`
                  // (`index.css`), que é a única superfície do sistema que vai
                  // para baixo.
                  //
                  // E `cn()` não usa tailwind-merge: quem vence é a ordem no
                  // CSS emitido, não a ordem dos argumentos. Por isso o teste
                  // desta trava mede `getComputedStyle`, não classe.
                  className={razaoTravada ? 'border-dashed border-border-glass-strong bg-surface-sunken' : undefined}
                />

                <Input
                  id={ID.apelido}
                  label="Nome que aparece no app"
                  name="apelido"
                  placeholder="Ex.: Torres Consultoria"
                  value={apelido}
                  onChange={(e) => setApelido(e.target.value)}
                />

                <div className="mt-auto flex gap-3 pt-2">
                  {/* Sem `disabled` (achado D-I6): `aria-busy` comunica a
                      consulta em voo sem tirar o botão do tour de Tab, e o
                      handler valida e leva o foco ao campo que impede. */}
                  <Button type="submit" fullWidth size="lg" aria-busy={estadoCnpj === 'consultando'}>
                    Continuar →
                  </Button>
                </div>
              </form>
            </>
          ) : (
            <>
              <div>
                <p
                  id={ID.passoAtual}
                  className="mb-1 text-[11px] font-semibold tracking-[0.14em] text-accent-strong uppercase lg:sr-only"
                >
                  Passo 2 de 2
                </p>
                <h1
                  ref={tituloRef}
                  tabIndex={-1}
                  aria-describedby={ID.passoAtual}
                  className="text-[19px] font-bold tracking-[-0.01em] text-text-primary outline-none"
                >
                  Você, o administrador
                </h1>
                <p className="mt-1 text-sm text-text-secondary">
                  Essa conta cria os acessos dos funcionários depois.
                </p>
              </div>

              <form onSubmit={aoEnviarPasso2} className="flex flex-1 flex-col gap-4" noValidate>
                <Input
                  id={ID.nome}
                  label="Seu nome"
                  name="nome"
                  autoComplete="name"
                  placeholder="Como podemos te chamar?"
                  value={nome}
                  onChange={(e) => {
                    setNome(e.target.value);
                    if (erros2.nome) setErros2((atual) => ({ ...atual, nome: undefined }));
                  }}
                  error={erros2.nome}
                />

                {/* `flex-col` até `sm:` — o par CPF+Nascimento lado a lado só
                    tem espaço de verdade a partir de ~640px. Medido: a 320px
                    o `flex-[1.3]`/`flex-1` fracionário encolhia o CPF a 41px
                    de largura (abaixo do piso de 44px) — o `min-width: auto`
                    padrão do item flex disputava espaço com o conteúdo antes
                    de as proporções entrarem em jogo. Empilhar resolve na
                    raiz, sem depender de aritmética de flex-grow. */}
                <div className="flex flex-col gap-3 sm:flex-row">
                  <div className="sm:flex-[1.3]">
                    <CampoDocumento
                      tipo="cpf"
                      id={ID.cpf}
                      name="cpf"
                      label="CPF"
                      value={cpf}
                      onChange={(v) => {
                        setCpf(v);
                        if (erros2.cpf) setErros2((atual) => ({ ...atual, cpf: undefined }));
                      }}
                      error={erros2.cpf}
                    />
                  </div>
                  <div className="sm:flex-1">
                    <Input
                      id={ID.nascimento}
                      label="Data de nascimento"
                      name="nascimento"
                      type="date"
                      autoComplete="bday"
                      value={nascimento}
                      onChange={(e) => {
                        setNascimento(e.target.value);
                        if (erros2.nascimento) setErros2((atual) => ({ ...atual, nascimento: undefined }));
                      }}
                      error={erros2.nascimento}
                    />
                  </div>
                </div>

                <Input
                  id={ID.email}
                  label="E-mail"
                  name="email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  placeholder="voce@suaempresa.com.br"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (erros2.email) setErros2((atual) => ({ ...atual, email: undefined }));
                  }}
                  error={erros2.email}
                />

                <Input
                  id={ID.senha}
                  label="Senha"
                  name="senha"
                  type="password"
                  autoComplete="new-password"
                  placeholder="••••••••"
                  value={senha}
                  onChange={(e) => {
                    setSenha(e.target.value);
                    if (erros2.senha) setErros2((atual) => ({ ...atual, senha: undefined }));
                  }}
                  hint={erros2.senha ? undefined : DICA_POLITICA_SENHA}
                  error={erros2.senha}
                />

                {erroServidor && (
                  <p
                    role="alert"
                    className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative"
                  >
                    {erroServidor}
                  </p>
                )}

                {aviso && (
                  <p
                    role="status"
                    className="rounded-control border border-positive/40 bg-positive/10 px-3 py-2 text-sm text-positive"
                  >
                    {aviso}
                  </p>
                )}

                {/* `flex-1` no botão de submit, NÃO `fullWidth` (`w-full`): os
                    dois juntos numa linha `flex` com um vizinho de largura
                    natural (`Voltar`) deixariam o flex-basis de 100% brigando
                    com o do vizinho — resultado imprevisível de encolhimento.
                    `flex-1` é o jeito determinístico de "um do tamanho do
                    conteúdo, o outro ocupa o resto". */}
                <div className="mt-auto flex gap-3 pt-2">
                  <Button type="button" variant="secondary" size="lg" onClick={() => setPasso(1)} disabled={cadastrar.isPending}>
                    Voltar
                  </Button>
                  <Button
                    type="submit"
                    size="lg"
                    className="flex-1"
                    disabled={cadastrar.isPending}
                    aria-busy={cadastrar.isPending}
                  >
                    {cadastrar.isPending ? 'Aguarde…' : 'Criar empresa'}
                  </Button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
