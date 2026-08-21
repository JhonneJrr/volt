import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Zap } from 'lucide-react';
import { Button, GlassCard, Input, LinhaDagua } from '../../../components/ui';
import { useConcluirOnboarding, useModo } from '../../../lib/hooks';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import {
  AJUDA_CPF_EMPRESA,
  CAMPOS_VAZIOS,
  ehCaminho,
  limparOnboarding,
  mensagemDoBanco,
  validarOnboarding,
} from '../../../lib/onboarding';
import type { CaminhoCadastro, CamposOnboarding, ErrosOnboarding } from '../../../lib/onboarding';
import { raizDoModo } from '../../../routes/paths';
import { CampoDocumento } from '../components/CampoDocumento';

/** Ids fixos: o foco vai para o primeiro campo inválido depois de validar. */
const ID = {
  nome: 'onb-nome',
  cpf: 'onb-cpf',
  nascimento: 'onb-nascimento',
  empresa: 'onb-empresa',
  cnpj: 'onb-cnpj',
} as const;

/** Ordem de foco por caminho — a mesma ordem em que os campos aparecem na tela. */
const ORDEM: Record<CaminhoCadastro, ReadonlyArray<keyof typeof ID>> = {
  pessoal: ['nome', 'cpf', 'nascimento'],
  'criar-empresa': ['nome', 'cpf', 'nascimento', 'empresa', 'cnpj'],
};

const TITULO: Record<CaminhoCadastro, { titulo: string; sub: string; acao: string }> = {
  pessoal: {
    titulo: 'Quase lá',
    sub: 'Conte quem você é. Dá para pular e preencher depois.',
    acao: 'Continuar',
  },
  'criar-empresa': {
    titulo: 'Vamos abrir sua empresa',
    sub: 'Primeiro você, depois a empresa.',
    acao: 'Criar empresa',
  },
};

/**
 * A LINHA D'ÁGUA (`components/ui/LinhaDagua`) separa a pessoa do espaço: de um
 * lado "quem é você", do outro "de quem é o dinheiro". Por isso ela só aparece
 * quando existem os dois lados — no caminho Pessoal não há espaço a separar e a
 * linha não é desenhada. A T8 reusa a mesma marca nas telas de espaço.
 */
function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-text-secondary">{titulo}</h2>
      {children}
    </div>
  );
}

/**
 * Onboarding pós-cadastro (rota AUTENTICADA, dentro do `ProtectedRoute` e
 * portanto atrás do gate de MFA).
 *
 * Coleta identidade e — no caminho de empresa — cria o espaço. Nenhum documento
 * passou pelo `signUp`: colisão de índice único dentro do cadastro seria
 * oráculo de enumeração para quem nem confirmou o e-mail (decisão 2 da spec).
 * Aqui a sessão já existe.
 *
 * ── O gate ─────────────────────────────────────────────────────────────────
 * Quem manda esta tela aparecer é o `ProtectedRoute`, lendo a marca
 * `volt.onboarding` deixada pelo cadastro. NUNCA `perfis.cpf is null` — ver o
 * cabeçalho de `lib/onboarding.ts`. A marca é consumida no primeiro render
 * desta página (efeito abaixo): fechar a aba no meio não prende ninguém.
 *
 * ── O garfo "pessoal × criar-empresa" foi removido (T9b) ───────────────────
 * Até aqui esta tela oferecia um RADIOGROUP (`EscolhaCaminho`) para escolher
 * entre os dois na hora do cadastro. Ele saiu — junto do mesmo componente em
 * `LoginPage.tsx` — porque a fase Empresa 2A criou uma porta PRÓPRIA para
 * quem quer abrir empresa (`LoginEmpresaPage`/`CadastroEmpresaPage`, servidas
 * em `volt-empresa.vercel.app`): o cadastro pela porta PESSOAL não pergunta
 * mais nada, é sempre conta pessoal. `EscolhaCaminho.tsx` ficou sem
 * importador nenhum e foi apagado junto.
 *
 * O branch `caminho === 'criar-empresa'` abaixo FICA, mas fechado ao público:
 * `caminho` não é mais estado alterável por clique, só o que veio no
 * parâmetro `?caminho=` da URL no momento em que a tela montou. Ninguém no
 * app pessoal produz mais essa URL — o único emissor hoje é o handoff da
 * Recepção (`CadastroEmpresaPage`, T9b) quando o `signUp` volta sem sessão
 * (confirmação de e-mail pendente): ela chama `marcarOnboarding('criar-
 * empresa')` e deixa esta tela recolher CPF/nascimento/CNPJ de novo depois
 * que a pessoa confirma o e-mail e entra — mesma mecânica que já existia,
 * agora com um único emissor em vez de um menu público. Ver
 * `.superpowers/sdd/2026-08-15-empresa2a-portas-e-provisionamento/task-9b-revisao.md`
 * para a decisão completa.
 *
 * Desde a rodada de correção da T9b há um SEGUNDO emissor desta URL, e ele
 * existe porque a marca do handoff pode se perder (vale 24h, é presa à origem,
 * e o link de confirmação de e-mail aterrissa sempre na porta pessoal): o botão
 * "Continuar o cadastro" de `EstadoEmpresaPorCriar`
 * (`features/empresa/AppShellEmpresa.tsx`), a saída do admin master que chegou
 * em `/empresa/*` sem empresa nenhuma. É a MESMA tela e o MESMO ramo, de
 * propósito — um terceiro formulário de criar empresa seria a terceira cópia
 * das mesmas validações de CNPJ.
 *
 * ── Estética ───────────────────────────────────────────────────────────────
 * Mesma casca da `LoginPage` (canvas com blobs + uma boia de vidro): é
 * literalmente a tela seguinte à do cadastro e tem de parecer o mesmo produto.
 * Fica FORA do `AppShell`, logo fora da Maré — igual a Login, MFA e
 * Compartilhar (§6.6 do spec da MARÉ). O que amarra à identidade são dois
 * detalhes: a linha d'água acima e os documentos em `--font-display` com
 * `tabular-nums`, o mesmo tratamento que a MARÉ dá a todo número que é
 * instrumento (Reservatório, tiles, donut).
 */
export function OnboardingPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { setEspacoId } = useEspacoAtivo();
  const concluir = useConcluirOnboarding();
  // Raiz do MODO, não `/gastos` fixo (achado C1b da revisão da T9a): o
  // caminho 'criar-empresa' chama a MESMA `criarEspacoEmpresa` que a 0033
  // promove para `tipo_conta = 'trabalho'` — mandar essa conta para
  // `/gastos` sem checar o modo é o mesmo defeito que o item 3 já fechou em
  // `LoginPage`/`router.tsx`, só que por um caminho que a auditoria original
  // não tinha visto. Hoje, na porta pessoal (única com UI de cadastro), quem
  // passa por aqui sempre tem espaço pessoal (o `handle_new_user` semeou
  // antes do onboarding) — a correção C1 de `podeEntrarComEspaco` cobriria
  // mesmo sem isto — mas usar `raizDoModo` é a resposta estruturalmente
  // certa, não uma dependência de outra correção.
  const modo = useModo();
  const destino = raizDoModo(modo);

  // Fixo no que veio na URL ao montar — não é mais alterável por clique (ver o
  // cabeçalho acima). O valor inicial do `useState` é lido UMA vez por
  // montagem: a expressão abaixo é reavaliada a cada render (não é
  // inicializador preguiçoso — para isso seria `useState(() => …)`), mas o
  // React descarta o resultado depois do primeiro. Barato o bastante para não
  // valer a closure; o que importa aqui é que `caminho` não muda depois.
  const doParam = params.get('caminho');
  const [caminho] = useState<CaminhoCadastro>(ehCaminho(doParam) ? doParam : 'pessoal');
  const [campos, setCampos] = useState<CamposOnboarding>(CAMPOS_VAZIOS);
  const [erros, setErros] = useState<ErrosOnboarding>({});
  const [erroServidor, setErroServidor] = useState<string | null>(null);

  // A marca morre assim que a tela aparece, não quando ela é concluída: se a
  // pessoa fechar a aba agora, o próximo login entra direto no app.
  useEffect(() => {
    limparOnboarding();
  }, []);

  function editar(campo: keyof CamposOnboarding, valor: string) {
    setCampos((atual) => ({ ...atual, [campo]: valor }));
    if (erros[campo]) setErros((atual) => ({ ...atual, [campo]: undefined }));
  }

  function irParaApp() {
    limparOnboarding();
    navigate(destino, { replace: true });
  }

  async function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErroServidor(null);

    const encontrados = validarOnboarding(caminho, campos);
    setErros(encontrados);
    const primeiro = ORDEM[caminho].find((campo) => encontrados[campo] !== undefined);
    if (primeiro) {
      document.getElementById(ID[primeiro])?.focus();
      return;
    }

    try {
      const { espacoId } = await concluir.mutateAsync({ caminho, campos });
      if (espacoId !== null) setEspacoId(espacoId);
      irParaApp();
    } catch (e) {
      // A mensagem do banco é exibida COMO VEIO quando é mensagem de usuário —
      // inclusive as genéricas de colisão, que são genéricas de propósito.
      setErroServidor(mensagemDoBanco(e));
    }
  }

  const enviando = concluir.isPending;
  const { titulo, sub, acao } = TITULO[caminho];
  const ehEmpresa = caminho === 'criar-empresa';

  const blocoVoce = (
    <Secao titulo="Você">
      <Input
        id={ID.nome}
        label="Seu nome"
        name="nome"
        autoComplete="name"
        placeholder="Como podemos te chamar?"
        value={campos.nome}
        onChange={(e) => editar('nome', e.target.value)}
        hint={caminho === 'pessoal' ? undefined : 'É este nome que seus colegas veem na lista de membros.'}
        error={erros.nome}
      />

      <CampoDocumento
        tipo="cpf"
        id={ID.cpf}
        name="cpf"
        label={caminho === 'pessoal' ? 'CPF (opcional)' : 'Seu CPF'}
        value={campos.cpf}
        onChange={(v) => editar('cpf', v)}
        hint={ehEmpresa ? AJUDA_CPF_EMPRESA : undefined}
        error={erros.cpf}
      />

      <Input
        id={ID.nascimento}
        label={caminho === 'pessoal' ? 'Data de nascimento (opcional)' : 'Data de nascimento'}
        type="date"
        name="nascimento"
        autoComplete="bday"
        value={campos.nascimento}
        onChange={(e) => editar('nascimento', e.target.value)}
        error={erros.nascimento}
      />
    </Secao>
  );

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-canvas px-4 py-10">
      {/* Mesmos brilhos da tela de cadastro — esta é a tela seguinte, não outro app. */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-32 -left-24 h-80 w-80 rounded-full bg-accent/25 blur-[120px]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-32 -right-24 h-80 w-80 rounded-full bg-accent/15 blur-[120px]"
      />

      <GlassCard strong padding="lg" className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-glass border border-border-glass bg-surface shadow-accent-glow">
            <Zap className="h-6 w-6 text-accent" strokeWidth={2} aria-hidden />
          </span>
          <h1 className="mt-4 text-2xl font-semibold text-text-primary">{titulo}</h1>
          <p className="mt-1 text-sm text-text-secondary">{sub}</p>
        </div>

        <form onSubmit={aoEnviar} className="flex flex-col gap-4" noValidate>
          {blocoVoce}

          {ehEmpresa && (
            <>
              <LinhaDagua />
              <Secao titulo="A empresa">
                <Input
                  id={ID.empresa}
                  label="Nome da empresa"
                  name="empresa"
                  autoComplete="organization"
                  placeholder="Padaria do João"
                  value={campos.empresa}
                  onChange={(e) => editar('empresa', e.target.value)}
                  hint="Pode ser o nome informal — o que você usa no dia a dia."
                  error={erros.empresa}
                />

                <CampoDocumento
                  tipo="cnpj"
                  id={ID.cnpj}
                  name="cnpj"
                  label="CNPJ"
                  value={campos.cnpj}
                  onChange={(v) => editar('cnpj', v)}
                  error={erros.cnpj}
                />
              </Secao>
            </>
          )}

          {erroServidor && (
            <p
              role="alert"
              className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative"
            >
              {erroServidor}
            </p>
          )}

          <Button type="submit" fullWidth size="lg" disabled={enviando} aria-busy={enviando}>
            {enviando ? 'Aguarde…' : acao}
          </Button>

          <Button type="button" variant="ghost" fullWidth onClick={irParaApp} disabled={enviando}>
            Pular por agora
          </Button>
        </form>
      </GlassCard>
    </main>
  );
}
