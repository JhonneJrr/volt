import { useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { Button, Input, cn } from '../../../components/ui';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import {
  CHAVE_MEMBROS,
  CHAVE_VINCULOS,
  useCargos,
  useCriarCargo,
  useCriarSetor,
  useSetores,
  useVinculos,
} from '../../../lib/hooks';
import { avisar } from '../../../lib/avisos';
import { normalizarDocumento, validarCPF } from '../../../lib/documento';
import { MSG_DV_INVALIDO, mensagemDoBanco } from '../../../lib/onboarding';
import { cargoNaoMaiorQue } from '../../../lib/permissoes';
import { criarFuncionario } from '../../../lib/services/funcionarios';
import type { UUID } from '../../../types';
import { Dialog } from '../../gastos/components/Dialog';
import { CampoDocumento } from '../../auth/components/CampoDocumento';

const ID = {
  nome: 'funcionario-nome',
  email: 'funcionario-email',
  cpf: 'funcionario-cpf',
  nascimento: 'funcionario-nascimento',
  setor: 'funcionario-setor',
  cargo: 'funcionario-cargo',
} as const;

/** Mesmo vidro do `<select>` de `AddContaDialog` — não há Select no design system. */
const CLASSE_SELECT = cn(
  'h-11 w-full rounded-control border border-border-glass bg-surface px-4 backdrop-blur-xl',
  'text-text-primary transition-[border-color,box-shadow,background-color]',
  'duration-[var(--duration-fast)] ease-glass',
  'outline-none focus:border-accent focus:bg-surface-strong focus:ring-2 focus:ring-accent/40',
);

type OpcaoHierarquia = { id: UUID; nome: string };

/**
 * Um `<select>` de hierarquia com criação INLINE ao lado.
 *
 * Existe como componente porque Setor e Cargo são o MESMO gesto duas vezes, e
 * o gesto tem partes fáceis de errar uma vez só: o nome acessível de cada botão
 * é único ("Novo setor", não "+ Novo" duas vezes na mesma tela), e o Enter
 * dentro do campo inline é INTERCEPTADO — sem isso ele submeteria o formulário
 * de fora e criaria a CONTA em vez do setor.
 */
function CampoDeHierarquia({
  id,
  rotulo,
  rotuloVazio,
  opcoes,
  valor,
  aoEscolher,
  aoCriar,
  criando,
}: {
  id: string;
  /** "Setor" ou "Cargo" — vira o `<label>` e o nome dos botões da criação. */
  rotulo: string;
  /** Primeira opção, de valor vazio: `— sem setor —`. */
  rotuloVazio: string;
  opcoes: OpcaoHierarquia[];
  valor: string;
  aoEscolher: (valor: string) => void;
  aoCriar: (nome: string) => Promise<{ id: UUID }>;
  criando: boolean;
}) {
  const minusculo = rotulo.toLowerCase();
  const campoRef = useRef<HTMLInputElement>(null);
  const [aberto, setAberto] = useState(false);
  const [nomeNovo, setNomeNovo] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (aberto) campoRef.current?.focus();
  }, [aberto]);

  async function salvar() {
    // Trava de voo: o Enter no campo (`aoTeclar` abaixo) chama `salvar()`
    // direto, sem passar pelo `disabled={criando}` do botão — sem esta guarda,
    // apertar Enter várias vezes rápido dispara `aoCriar` mais de uma vez
    // ANTES da primeira mutação resolver, criando o mesmo setor/cargo em
    // duplicidade.
    if (criando) return;
    const limpo = nomeNovo.trim();
    if (limpo === '') {
      setErro(`Informe o nome do ${minusculo}.`);
      return;
    }
    try {
      const criado = await aoCriar(limpo);
      // Quem acabou de criar não deveria ter de procurar na lista: o novo já
      // vem escolhido. Neste ponto a lista JÁ foi revalidada — o `onSuccess`
      // do hook espera a invalidação antes de resolver a mutação.
      aoEscolher(criado.id);
      setNomeNovo('');
      setAberto(false);
      setErro(null);
    } catch (e) {
      setErro(mensagemDoBanco(e));
    }
  }

  function aoTeclar(evento: KeyboardEvent<HTMLInputElement>) {
    if (evento.key !== 'Enter') return;
    // O campo vive DENTRO do formulário de criar conta (nada de `<form>`
    // aninhado, que é HTML inválido): sem este `preventDefault`, o Enter aqui
    // submeteria aquele formulário.
    evento.preventDefault();
    void salvar();
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-text-secondary">
        {rotulo}
      </label>
      <div className="flex items-center gap-2">
        <select
          id={id}
          value={valor}
          onChange={(e) => aoEscolher(e.target.value)}
          className={CLASSE_SELECT}
        >
          <option value="">{rotuloVazio}</option>
          {opcoes.map((o) => (
            <option key={o.id} value={o.id}>
              {o.nome}
            </option>
          ))}
        </select>
        {!aberto && (
          <Button type="button" variant="secondary" size="sm" onClick={() => setAberto(true)}>
            <Plus size={14} aria-hidden />
            Novo {minusculo}
          </Button>
        )}
      </div>

      {aberto && (
        <div className="flex flex-col gap-2 rounded-control border border-border-glass bg-surface p-3">
          <Input
            ref={campoRef}
            id={`${id}-novo`}
            label={`Nome do ${minusculo}`}
            value={nomeNovo}
            autoComplete="off"
            disabled={criando}
            onChange={(e) => {
              setNomeNovo(e.target.value);
              if (erro) setErro(null);
            }}
            onKeyDown={aoTeclar}
            error={erro ?? undefined}
          />
          <div className="flex gap-2">
            <Button type="button" size="sm" disabled={criando} onClick={() => void salvar()}>
              {criando ? 'Salvando…' : `Salvar ${minusculo}`}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setAberto(false);
                setNomeNovo('');
                setErro(null);
              }}
            >
              Cancelar {minusculo}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

const MSG_NOME_OBRIGATORIO = 'Informe o nome completo.';
const MSG_EMAIL_OBRIGATORIO = 'Informe o e-mail.';
const MSG_EMAIL_INVALIDO = 'Este e-mail não parece válido.';
const MSG_CPF_OBRIGATORIO = 'Informe o CPF.';
const MSG_NASCIMENTO_OBRIGATORIO = 'Informe a data de nascimento.';

/** Bem permissivo de propósito: só recusa o que claramente não tem cara de e-mail. */
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface DialogoCriarFuncionarioProps {
  open: boolean;
  onClose: () => void;
  /** Espaço de empresa em que a conta nasce — sempre não-nulo (quem chama garante). */
  espacoId: UUID;
  /**
   * Setor e cargo já preenchidos pela POSIÇÃO de onde o diálogo foi aberto
   * (spec A3, "criar é onde você clica" — Tarefa 2 do plano A3a): a célula da
   * grade sabe os dois, e perguntar de novo o que o clique já respondeu é
   * exatamente o que o A3 proíbe. Ausentes (a aba Pessoas, cujo botão fica no
   * topo da tela e não representa posição nenhuma) o formulário abre vazio,
   * como sempre abriu.
   *
   * São valores INICIAIS, não controlados: quem abriu escolhe o ponto de
   * partida, e a partir daí o `<select>` é do usuário. Quem passa o cargo é
   * responsável por passar um que o próprio `cargosOfertados` abaixo
   * ofereceria — `<select>` com `value` fora das `<option>` não seleciona nada
   * na tela e mandaria ao servidor um cargo que ele recusa
   * (`HierarquiaPage.cargoOfertavel` faz esse filtro, onde a lista de cargos
   * já está carregada).
   */
  setorInicialId?: UUID | null;
  cargoInicialId?: UUID | null;
}

/**
 * Criar conta de funcionário — e a entrega da senha provisória (mockup
 * `entrevista-e-criar-conta.html`, telas 2 e 3, Task 7 do plano Empresa 2A).
 *
 * Dois estados dentro do MESMO diálogo — `criado === null` (formulário) e
 * `criado !== null` (senha) — porque a senha só existe depois da resposta da
 * Edge Function `criar-funcionario`, e reabrir um diálogo novo para mostrá-la
 * separaria a entrega da criação sem necessidade nenhuma.
 *
 * ── A senha nunca é persistida ──────────────────────────────────────────────
 * `criado.senhaProvisoria` vive SÓ neste `useState`. Não há `localStorage`,
 * não há cache do React Query (a chamada não usa `useMutation` guardando
 * `data` — é `await` direto, e só a lista de membros é invalidada) e nenhum
 * `console.*` a toca. O `Dialog` compartilhado desmonta o PAINEL ao fechar,
 * mas este componente (o dono do estado) continua vivo entre aberturas.
 *
 * Achado da revisão da T7 (Importante 1): o efeito que zera o estado rodava
 * SÓ ao abrir (`if (!open) return;`) — então criar a conta da Carla, fechar
 * e reabrir para o Pedro deixava `criado` (com a senha da Carla) vivo até o
 * efeito de abertura rodar, DEPOIS da primeira pintura: um quadro em que a
 * senha errada podia aparecer. O efeito abaixo agora zera tudo — senha
 * incluída — nas DUAS transições de `open`, então o estado já está limpo ao
 * FECHAR, bem antes de o usuário conseguir reabrir (que exige um clique novo,
 * sempre posterior a este efeito já ter rodado).
 *
 * ── Setor e Cargo (Task 5, Empresa 2B) ──────────────────────────────────────
 * Os dois são OPCIONAIS: a spec D7 manda que todo passo da entrevista seja
 * pulável, e `setorId || null` / `cargoId || null` mandam `null` de verdade
 * para a Edge Function — nunca string vazia. Cargo nulo é o MENOR PRIVILÉGIO:
 * `espacos_onde_posso` (0032) não devolve o espaço para verbo nenhum enquanto
 * ele for nulo, então a pessoa entra sem poder nada até o admin dar um cargo.
 *
 * O cargo criado aqui pelo "+ Novo cargo" não manda `escopo` nem `permissoes`
 * — é o BANCO quem aplica o default (`escopo: 'proprios'`,
 * `permissoes: {lancar,anexar_nota,editar_proprio}`, migration 0030:80-87).
 * Ajustar para outra coisa é na aba Hierarquia; um cargo que nasce SEM
 * default (permissões vazias) seria mais restritivo que a spec (D6) e um
 * beco sem saída para quem só quer lançar o próprio gasto.
 *
 * O painel lateral de permissões do mockup (`aba-hierarquia.html`) continua
 * fora daqui — ele é a aba Hierarquia (Onda 2), não este diálogo.
 *
 * ── O seletor é recortado por quem outorga (Task 7, achado Importante 4) ───
 * Um NÃO-dono com `gerir_pessoas` só outorga o PRÓPRIO setor (ou nulo) e um
 * cargo não maior que o dele — regra da Edge Function (onda de correção das
 * Tasks 4+5). `setoresOfertados`/`cargosOfertados` filtram ANTES de chegar em
 * `CampoDeHierarquia`, para o formulário nunca oferecer uma opção que a
 * MESMA chamada recusaria com 400. O dono continua vendo tudo — a leitura de
 * `cargos_select`/`setores_select` (0030) já libera a lista inteira a
 * qualquer membro; o recorte aqui é só sobre o que É OFERECIDO, não sobre o
 * que pode ser LIDO.
 */
export function DialogoCriarFuncionario({
  open,
  onClose,
  espacoId,
  setorInicialId = null,
  cargoInicialId = null,
}: DialogoCriarFuncionarioProps) {
  const queryClient = useQueryClient();
  const copiarRef = useRef<HTMLButtonElement>(null);

  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [cpf, setCpf] = useState('');
  const [nascimento, setNascimento] = useState('');
  // `''` (e não `null`) porque é o valor de um `<select>` — a opção vazia é a
  // primeira de cada lista, e a conversão para `null` acontece no envio.
  const [setorId, setSetorId] = useState('');
  const [cargoId, setCargoId] = useState('');

  // As listas só são buscadas com o diálogo ABERTO (`null` desabilita a
  // query): a página de Pessoas não deve gastar requisições por pintura para
  // alimentar um formulário que talvez ninguém abra.
  const setores = useSetores(open ? espacoId : null);
  const cargos = useCargos(open ? espacoId : null);
  const criarSetor = useCriarSetor(espacoId);
  const criarCargo = useCriarCargo(espacoId);

  // ── O seletor não oferece o que o servidor vai recusar (achado Importante
  // 4 da revisão da Task 7) ──────────────────────────────────────────────────
  // A Edge Function `criar-funcionario` (onda de correção das Tasks 4+5) só
  // deixa um NÃO-dono outorgar setor igual ao dele (ou nulo) e cargo com
  // `permissoes`/`escopo` não maiores que os dele. `cargos_select`/
  // `setores_select` (0030) liberam a LEITURA da lista inteira a qualquer
  // membro — então sem este filtro o formulário oferecia cargo/setor que a
  // MESMA chamada de outorga (não a leitura) recusaria com 400. `useVinculos`
  // (não `useMembros`) é quem dá `cargo_id`/`setor_id` do PRÓPRIO chamador.
  const { usuarioId } = useEspacoAtivo();
  const vinculos = useVinculos(open ? espacoId : null);
  const meuVinculo = vinculos.data?.find((v) => v.usuario_id === usuarioId) ?? null;
  const souDono = meuVinculo?.papel === 'dono';
  const meuCargo = cargos.data?.find((c) => c.id === meuVinculo?.cargo_id) ?? null;

  const setoresOfertados = souDono
    ? (setores.data ?? [])
    : (setores.data ?? []).filter((s) => s.id === meuVinculo?.setor_id);
  const cargosOfertados = souDono
    ? (cargos.data ?? [])
    : (cargos.data ?? []).filter((c) => cargoNaoMaiorQue(c, meuCargo));

  const [erroNome, setErroNome] = useState<string | null>(null);
  const [erroEmail, setErroEmail] = useState<string | null>(null);
  const [erroCpf, setErroCpf] = useState<string | null>(null);
  const [erroNascimento, setErroNascimento] = useState<string | null>(null);
  const [erroServidor, setErroServidor] = useState<string | null>(null);

  const [enviando, setEnviando] = useState(false);
  const [criado, setCriado] = useState<{ nome: string; senhaProvisoria: string } | null>(null);
  const [copiado, setCopiado] = useState(false);

  // Zera TUDO — inclusive a senha de uma criação anterior — tanto ao ABRIR
  // quanto ao FECHAR (ver o comentário da senha acima). SEM guarda de `open`
  // de propósito: rodar nas duas transições é o que garante que o estado já
  // está limpo antes de o usuário conseguir reabrir o diálogo.
  //
  // "Zerar" setor/cargo passou a significar VOLTAR AO INICIAL, não à string
  // vazia (Tarefa 2 do A3a): abrir pela célula da grade já traz os dois da
  // posição. Sem pré-preenchimento os iniciais são `null` e o efeito faz o que
  // sempre fez. Os dois entram nas dependências porque o valor inicial muda de
  // uma abertura para a outra (cada célula tem o seu) — e só muda junto com
  // `open`, então nenhum formulário meio preenchido é zerado no caminho.
  useEffect(() => {
    setNome('');
    setEmail('');
    setCpf('');
    setNascimento('');
    setSetorId(setorInicialId ?? '');
    setCargoId(cargoInicialId ?? '');
    setErroNome(null);
    setErroEmail(null);
    setErroCpf(null);
    setErroNascimento(null);
    setErroServidor(null);
    setEnviando(false);
    setCriado(null);
    setCopiado(false);
  }, [open, setorInicialId, cargoInicialId]);

  // O `Dialog` compartilhado foca o primeiro elemento FOCÁVEL DO PAINEL
  // INTEIRO — que é o botão "Fechar" do cabeçalho, porque ele vem antes do
  // formulário no DOM (ver `features/gastos/components/Dialog.tsx`). Como
  // React roda o efeito de um filho (o `Dialog`) antes do efeito do pai (este
  // componente) na mesma comutação, este segundo `useEffect` — também
  // dependente só de `open` — corrige o alvo para o primeiro CAMPO depois.
  useEffect(() => {
    if (!open) return;
    document.getElementById(ID.nome)?.focus();
  }, [open]);

  // Depois de criada a conta, o foco vai para o botão "Copiar" — é a ação que
  // importa nesse instante, e sem isto o leitor de tela não anuncia nada novo.
  useEffect(() => {
    if (criado) copiarRef.current?.focus();
  }, [criado]);

  async function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErroServidor(null);

    const nomeLimpo = nome.trim();
    const emailLimpo = email.trim();
    const cpfCru = normalizarDocumento(cpf);

    const problemaNome = nomeLimpo === '' ? MSG_NOME_OBRIGATORIO : null;
    const problemaEmail =
      emailLimpo === ''
        ? MSG_EMAIL_OBRIGATORIO
        : !RE_EMAIL.test(emailLimpo)
          ? MSG_EMAIL_INVALIDO
          : null;
    // DV conferido ANTES da rede — o mesmo dado que o servidor recusaria
    // depois, mas sem gastar a chamada (e sem o teto de 20/hora sofrer por isso).
    // Mensagem reaproveitada de `lib/onboarding.ts` (mesma do CNPJ na criação
    // de empresa): de propósito NÃO repete "CPF" no texto — o rótulo do campo
    // já diz isso, e um texto genérico evita competir com o próprio `<label>`
    // em qualquer busca por "cpf" na tela (leitor de tela e teste incluídos).
    const problemaCpf = cpfCru === '' ? MSG_CPF_OBRIGATORIO : !validarCPF(cpf) ? MSG_DV_INVALIDO : null;
    const problemaNascimento = nascimento === '' ? MSG_NASCIMENTO_OBRIGATORIO : null;

    setErroNome(problemaNome);
    setErroEmail(problemaEmail);
    setErroCpf(problemaCpf);
    setErroNascimento(problemaNascimento);

    if (problemaNome) {
      document.getElementById(ID.nome)?.focus();
      return;
    }
    if (problemaEmail) {
      document.getElementById(ID.email)?.focus();
      return;
    }
    if (problemaCpf) {
      document.getElementById(ID.cpf)?.focus();
      return;
    }
    if (problemaNascimento) {
      document.getElementById(ID.nascimento)?.focus();
      return;
    }

    setEnviando(true);
    try {
      const resultado = await criarFuncionario({
        espacoId,
        nome: nomeLimpo,
        email: emailLimpo,
        cpf: cpfCru,
        dataNascimento: nascimento,
        // `|| null`: o valor do `<select>` vazio é `''`, e string vazia no
        // corpo seria um uuid torto para a Edge Function, não "pulei o passo".
        setorId: setorId || null,
        cargoId: cargoId || null,
      });
      // A lista de Pessoas precisa enxergar o novo membro — e Setor/Cargo/
      // Situação na `PessoasPage` vêm de `CHAVE_VINCULOS` (`useVinculos`),
      // não de `CHAVE_MEMBROS` (Task 7). Invalidar só a primeira deixa a
      // linha nova presa em "Sem cargo atribuído" até recarregar a página —
      // mesmo padrão de `useDefinirCargoDoMembro`/`useDefinirAtivoDoMembro`
      // em `lib/hooks/useEspacoGestao.ts`. O QUE invalida é só a query,
      // nunca algo que guarde a senha.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [...CHAVE_MEMBROS, espacoId] }),
        queryClient.invalidateQueries({ queryKey: [...CHAVE_VINCULOS, espacoId] }),
      ]);
      setCriado({ nome: nomeLimpo, senhaProvisoria: resultado.senhaProvisoria });
      // Toast de sucesso (spec avisos §3.4, "caso à parte"): criar pessoa não
      // passa por hook. O erro continua em `setErroServidor` — inline, com o
      // formulário aberto. NUNCA passe a senha para o aviso.
      avisar.sucesso('Pessoa adicionada');
    } catch (e) {
      // `mensagemDoBanco` devolve a mensagem como veio — inclusive as quatro
      // específicas da function (409 e-mail, 409 CPF, 429 teto, 403 não-admin),
      // já escritas para o admin em `criar-funcionario/index.ts`.
      setErroServidor(mensagemDoBanco(e));
    } finally {
      setEnviando(false);
    }
  }

  async function copiar() {
    if (!criado) return;
    try {
      await navigator.clipboard.writeText(criado.senhaProvisoria);
      setCopiado(true);
    } catch {
      setErroServidor('Não consegui copiar. Selecione o texto e copie manualmente.');
    }
  }

  const primeiroNome = criado?.nome.trim().split(/\s+/)[0] ?? '';

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo={criado ? `Conta de ${primeiroNome} criada` : 'Criar conta de funcionário'}
      descricao={criado ? undefined : 'Nenhum e-mail é enviado. Você recebe a senha para entregar.'}
    >
      {criado ? (
        <div className="flex flex-col gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-text-muted">
              Senha provisória
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <code className="flex-1 select-all rounded-control border border-dashed border-border-glass-strong bg-surface px-3.5 py-3 font-mono text-base tracking-wide text-text-primary">
                {criado.senhaProvisoria}
              </code>
              <Button ref={copiarRef} type="button" onClick={() => void copiar()}>
                {copiado ? 'Copiado!' : 'Copiar'}
              </Button>
            </div>
          </div>

          {/* Sem token de "warning" no design system (só accent/positive/negative
              existem hoje — ver index.css). Âmbar do próprio Tailwind, só aqui,
              para reproduzir o aviso laranja do mockup sem inventar um token
              novo fora do escopo desta task.

              "obrigada a trocar" é uma promessa de SEGURANÇA, e hoje ela é
              CUMPRIDA nos dois lados: no BANCO (`perfis.senha_provisoria`,
              migration 0026 — a marca só cai por gatilho, quando o hash da
              senha muda de verdade) e no CLIENTE (Task 8 —
              `routes/ProtectedRoute.tsx` barra o app inteiro até a troca, e
              `features/auth/pages/TrocarSenhaPage.tsx` é a única tela que ele
              deixa passar). Era uma promessa só de banco quando a T7 escreveu
              esta frase (achado da revisão da T7, Importante 2); a T8 fechou o
              lado do cliente.

              A frase continua amarrada ao mecanismo pelo tripwire
              `app/tests/promessa-troca-senha.spec.ts`, HOJE VERDE: enquanto o
              texto existir aqui, `paths.trocarSenha` precisa existir. Ele não
              está mais esperando nada — está montado para o FUTURO, e acende
              sozinho se a rota do gate for renomeada ou removida sem que esta
              frase saia junto. NÃO apague esta frase sem também resolver (ou
              apagar) o tripwire: é para isso que ele existe. */}
          <div className="border-l-[3px] border-amber-500 bg-amber-50 px-3.5 py-2.5 text-sm leading-relaxed text-amber-900 dark:border-amber-400 dark:bg-amber-500/10 dark:text-amber-200">
            <strong>Anote agora.</strong> Esta senha não é mostrada de novo e não vai por e-mail —
            entregue a {primeiroNome} pessoalmente ou por mensagem. No primeiro acesso, ela é
            obrigada a trocar, e a partir daí nem você conhece a senha dela.
          </div>

          {/* "Perdeu? Gere outra na lista de Pessoas" foi removido daqui
              (achado da revisão da T7, Menor): a regeneração de senha ainda
              não existe — nem endpoint, nem botão na tabela. Volta junto com
              a ação, quando ela existir. */}

          <Button type="button" fullWidth onClick={onClose}>
            Concluir
          </Button>
        </div>
      ) : (
        <form onSubmit={aoEnviar} className="flex flex-col gap-4" noValidate>
          <Input
            id={ID.nome}
            label="Nome completo"
            name="nome"
            autoComplete="name"
            value={nome}
            onChange={(e) => {
              setNome(e.target.value);
              if (erroNome) setErroNome(null);
            }}
            error={erroNome ?? undefined}
          />

          <Input
            id={ID.email}
            label="E-mail"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (erroEmail) setErroEmail(null);
            }}
            error={erroEmail ?? undefined}
          />

          <div className="flex gap-3">
            <div className="flex-[1.3]">
              <CampoDocumento
                tipo="cpf"
                id={ID.cpf}
                name="cpf"
                label="CPF"
                value={cpf}
                onChange={(v) => {
                  setCpf(v);
                  if (erroCpf) setErroCpf(null);
                }}
                error={erroCpf ?? undefined}
              />
            </div>
            <div className="flex-1">
              <Input
                id={ID.nascimento}
                label="Nascimento"
                name="nascimento"
                type="date"
                value={nascimento}
                onChange={(e) => {
                  setNascimento(e.target.value);
                  if (erroNascimento) setErroNascimento(null);
                }}
                error={erroNascimento ?? undefined}
              />
            </div>
          </div>

          <CampoDeHierarquia
            id={ID.setor}
            rotulo="Setor"
            rotuloVazio="— sem setor —"
            opcoes={setoresOfertados}
            valor={setorId}
            aoEscolher={setSetorId}
            aoCriar={(nomeNovo) => criarSetor.mutateAsync({ nome: nomeNovo })}
            criando={criarSetor.isPending}
          />

          <CampoDeHierarquia
            id={ID.cargo}
            rotulo="Cargo"
            rotuloVazio="— sem cargo —"
            opcoes={cargosOfertados}
            valor={cargoId}
            aoEscolher={setCargoId}
            // MENOR PRIVILÉGIO na criação inline (0030): nem `escopo` nem
            // `permissoes` vão no corpo — é o BANCO quem aplica o default
            // (`escopo: 'proprios'`, `permissoes: {lancar,anexar_nota,
            // editar_proprio}`, migration 0030:80-87), não este diálogo.
            // Mandar `permissoes: []` explícito seria MAIS restritivo que a
            // spec (D6) e criaria um beco sem saída para quem só quer lançar
            // o próprio gasto. Quem quiser mais ajusta na aba Hierarquia —
            // aqui não há espaço para explicar sete verbos.
            aoCriar={(nomeNovo) => criarCargo.mutateAsync({ nome: nomeNovo })}
            criando={criarCargo.isPending}
          />

          {erroServidor && (
            <p
              role="alert"
              className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative"
            >
              {erroServidor}
            </p>
          )}

          <Button type="submit" fullWidth disabled={enviando} aria-busy={enviando}>
            {enviando ? 'Criando…' : 'Criar conta'}
          </Button>
        </form>
      )}
    </Dialog>
  );
}
