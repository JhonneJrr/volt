import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Badge, Button, Input } from '../../../components/ui';
import { useCadastrarComEmail, useModo, useSessao } from '../../../lib/hooks';
import { normalizarDocumento, validarCNPJ, validarCPF } from '../../../lib/documento';
import { marcarOnboarding, MSG_DV_INVALIDO, hojeISO, mensagemDoBanco } from '../../../lib/onboarding';
import { servicoIdentidade } from '../../../lib/services';
import type { ResultadoCnpj } from '../../../lib/services';
import { decidirPorSituacaoCnpj, mensagemBloqueio } from '../../../lib/situacaoCnpj';
import { DICA_POLITICA_SENHA, senhaAtendePolitica } from '../../auth/senhaPolitica';
import { mensagemDeErro } from '../../auth/erroAuth';
import { paths, raizDoModo } from '../../../routes/paths';
import { CampoDocumento } from '../../auth/components/CampoDocumento';
import { PainelRecepcao } from '../components/PainelRecepcao';

const ID = {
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
 *    lacuna nova) — registrado no relatório da T9b.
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
  const consultaEmVoo = useRef(0);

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
  const podeAvancar =
    cnpjValido && razaoSocial.trim() !== '' && estadoCnpj !== 'bloqueado' && estadoCnpj !== 'consultando';

  function irParaPasso2() {
    if (!podeAvancar) return;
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
    let resultado: Awaited<ReturnType<typeof cadastrar.mutateAsync>>;
    try {
      resultado = await cadastrar.mutateAsync({
        email: email.trim(),
        senha,
        metadados: { tipo_conta: 'trabalho', nome: nomeLimpo },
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
        await servicoIdentidade.salvarNome(resultado.user.id, nomeLimpo);
        await servicoIdentidade.definirCpf(cpfCru, nascimento || null);
        await servicoIdentidade.criarEspacoEmpresa(nomeEmpresa, cnpjCru);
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
        <PainelRecepcao variante="cadastro" passoAtivo={passo} />

        <div className="flex flex-1 flex-col gap-5 p-7 sm:p-9">
          {passo === 1 ? (
            <>
              <div>
                <h1 className="text-[19px] font-bold tracking-[-0.01em] text-text-primary">A empresa</h1>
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
                  {estadoCnpj === 'confere' && (
                    <div className="mt-1.5">
                      <Badge variant="positive">✓ Encontrado na Receita</Badge>
                    </div>
                  )}
                </div>

                {mensagemCnpj && estadoCnpj === 'aviso' && (
                  <p
                    role="status"
                    className="rounded-control border border-negative/30 bg-negative/5 px-3 py-2 text-sm text-text-secondary"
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
                  onChange={(e) => setRazaoSocial(e.target.value)}
                  readOnly={razaoTravada}
                  // "Travado + tracejado" sem conflitar com a base do Input
                  // (`border-border-glass`, que não declara `border-style`):
                  // mesmo precedente de `DialogoCriarFuncionario.tsx`.
                  className={razaoTravada ? 'border-dashed border-border-glass-strong bg-surface-strong' : undefined}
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
                  <Button type="submit" fullWidth size="lg" disabled={!podeAvancar}>
                    Continuar →
                  </Button>
                </div>
              </form>
            </>
          ) : (
            <>
              <div>
                <h1 className="text-[19px] font-bold tracking-[-0.01em] text-text-primary">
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
