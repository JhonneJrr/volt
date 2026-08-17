import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button, Input } from '../../../components/ui';
import { CHAVE_MEMBROS } from '../../../lib/hooks';
import { normalizarDocumento, validarCPF } from '../../../lib/documento';
import { MSG_DV_INVALIDO, mensagemDoBanco } from '../../../lib/onboarding';
import { criarFuncionario } from '../../../lib/services/funcionarios';
import type { UUID } from '../../../types';
import { Dialog } from '../../gastos/components/Dialog';
import { CampoDocumento } from '../../auth/components/CampoDocumento';

const ID = {
  nome: 'funcionario-nome',
  email: 'funcionario-email',
  cpf: 'funcionario-cpf',
  nascimento: 'funcionario-nascimento',
} as const;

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
 * ── Setor, Cargo e as permissões do mockup NÃO estão aqui ──────────────────
 * O mockup mostra um painel lateral de "cargo novo" (visibilidade + verbos).
 * Fora de escopo desta task — o brief é explícito: `PessoasPage` mostra essas
 * colunas como "—" nesta fase, e o cargo/setor nascem no Plano 2. Registrado
 * no relatório da T7 como divergência deliberada, não esquecimento.
 */
export function DialogoCriarFuncionario({ open, onClose, espacoId }: DialogoCriarFuncionarioProps) {
  const queryClient = useQueryClient();
  const copiarRef = useRef<HTMLButtonElement>(null);

  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [cpf, setCpf] = useState('');
  const [nascimento, setNascimento] = useState('');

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
  useEffect(() => {
    setNome('');
    setEmail('');
    setCpf('');
    setNascimento('');
    setErroNome(null);
    setErroEmail(null);
    setErroCpf(null);
    setErroNascimento(null);
    setErroServidor(null);
    setEnviando(false);
    setCriado(null);
    setCopiado(false);
  }, [open]);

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
      });
      // A lista de Pessoas precisa enxergar o novo membro — mas o QUE invalida
      // é só a query de membros, nunca algo que guarde a senha.
      await queryClient.invalidateQueries({ queryKey: [...CHAVE_MEMBROS, espacoId] });
      setCriado({ nome: nomeLimpo, senhaProvisoria: resultado.senhaProvisoria });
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
