import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Check, KeyRound, Landmark, LifeBuoy } from 'lucide-react';
import { Button, GlassCard, Input, cn } from '../../../components/ui';
import { useEspacoAtivo, useEspacos } from '../../../lib/espacoAtivoContexto';
import {
  CHAVE_MEMBROS,
  CHAVE_PERFIL_ACESSO,
  useMembros,
  useMeuVinculo,
  useSessao,
  useTrocarSenha,
} from '../../../lib/hooks';
import { avisar } from '../../../lib/avisos';
import { descreverCargo } from '../../../lib/descricaoDoCargo';
import { formatarCNPJ } from '../../../lib/documento';
import { formatMesAno } from '../../../lib/format';
import { mensagemDoBanco } from '../../../lib/onboarding';
import { salvarNome } from '../../../lib/services/identidade';
import { paths } from '../../../routes/paths';
import { FormularioNovaSenha } from '../../auth/components/FormularioNovaSenha';
import { Avatar } from '../components/Avatar';
import { RotuloDeMicroprocesso } from '../components/RotuloDeMicroprocesso';

/**
 * Perfil (fase Perfil, 02/09/2026, microprocesso `14.2` cadastro e cargo) —
 * a pessoa olhando para si. Substitui o `PerfilDialog` de quatro campos.
 * Spec: `docs/superpowers/specs/2026-09-02-perfil-design.md`.
 *
 * ── Direção visual ───────────────────────────────────────────────────────────
 * Vocabulário terminal-financeiro das outras abas (`cartao-terminal`, rótulos
 * `font-dado` em caixa alta, `RotuloDeMicroprocesso`). A ousadia mora num
 * lugar só: o primeiro cartão lê como um CRACHÁ — avatar grande com as
 * iniciais no gradiente do Volt, nome em `font-numero` (a face display dos
 * números, aqui emprestada ao nome porque é a única coisa da tela que merece
 * tamanho de número), e-mail miúdo embaixo. Os outros dois cartões são
 * quietos de propósito.
 *
 * ── De onde vem cada dado (zero backend novo) ────────────────────────────────
 * - nome: a PRÓPRIA linha de `useMembros` (RPC `membros_do_espaco`), a mesma
 *   fonte que `MenuAvatar`/`PessoasPage` leem — e a que se invalida ao salvar.
 * - e-mail: `useSessao()`, só leitura. Trocar e-mail é dívida (ROADMAP).
 * - empresa/CNPJ: `useEspacos()` (o espaço ativo; `cnpj`/`razao_social`
 *   entraram no select nesta fase).
 * - setor/cargo/escopo/verbos/desde: `useMeuVinculo()` → `descreverCargo`
 *   (pura, testada) decide o texto; esta página só renderiza.
 * - senha: `FormularioNovaSenha` (o mesmo de `/trocar-senha`) + `useTrocarSenha`.
 *
 * Gate do bloco "Onde você está": `isPending` → skeleton; `isError`/vínculo
 * nulo → mensagem. Nunca um cartão pela metade com "—" lido como fato (mesma
 * disciplina de `MenuAvatar`/`GastoPorSetor`).
 */
export function PerfilPage() {
  const queryClient = useQueryClient();
  const { espacoId, usuarioId } = useEspacoAtivo();
  const { data: sessao } = useSessao();
  const { vinculo, isPending: vinculoPending, isError: vinculoError } = useMeuVinculo();
  const espacos = useEspacos();
  const membros = useMembros(espacoId);
  // `Array.isArray`: um mock genérico pode devolver objeto no lugar da lista
  // da RPC — `.find` num objeto derruba a página inteira (medido em 02/09).
  const meuMembro = (Array.isArray(membros.data) ? membros.data : []).find((m) => m.usuario_id === usuarioId) ?? null;
  const nomeAtual = meuMembro?.nome ?? '';
  const empresa = espacos.data?.find((e) => e.id === espacoId) ?? null;

  const [nome, setNome] = useState('');
  const [erroNome, setErroNome] = useState<string | null>(null);
  // Sincroniza o campo com o nome de verdade quando ele chega (edição, não
  // criação: o campo começa com o valor atual — mesmo raciocínio do diálogo
  // que esta página substituiu).
  useEffect(() => {
    setNome(nomeAtual);
  }, [nomeAtual]);

  const salvar = useMutation({
    mutationFn: async (novo: string) => {
      if (usuarioId === null) throw new Error('Sessão não encontrada.');
      await salvarNome(usuarioId, novo);
    },
    onSuccess: async () => {
      // Prefixo, não a chave inteira: invalida todos os espaços em cache de
      // uma vez (mesmo padrão de `useDefinirCargoDoMembro`).
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: CHAVE_MEMBROS }),
        // O avatar da topbar lê `perfis.nome` pelo gate de acesso — refetch
        // para as iniciais acompanharem o nome novo sem recarregar.
        queryClient.refetchQueries({ queryKey: CHAVE_PERFIL_ACESSO }),
      ]);
      avisar.sucesso('Nome salvo');
    },
    onError: (e) => setErroNome(mensagemDoBanco(e)),
  });
  const nomeLimpo = nome.trim();
  const mudou = nomeLimpo !== '' && nomeLimpo !== nomeAtual.trim();

  const trocar = useTrocarSenha();
  const [senhaAberta, setSenhaAberta] = useState(false);

  const descricao = vinculo ? descreverCargo(vinculo) : null;
  const detalheEmpresa = [empresa?.razao_social, empresa?.cnpj ? formatarCNPJ(empresa.cnpj) : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <div data-perfil className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6 lg:p-8">
      {/* ── Identidade: o crachá ─────────────────────────────────────────── */}
      <GlassCard className="cartao-terminal flex flex-col gap-5">
        <RotuloDeMicroprocesso codigo="14.2" texto="perfil" />
        <div className="flex items-center gap-5">
          <Avatar nome={nomeAtual || null} tamanho="lg" />
          <div className="min-w-0">
            <p
              data-testid="perfil-nome-exibido"
              className="num font-numero truncate text-[26px] font-bold text-text-primary"
            >
              {nomeAtual || '—'}
            </p>
            <p className="num font-dado truncate text-xs text-text-muted">{sessao?.user?.email ?? '—'}</p>
          </div>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Input
              id="perfil-nome"
              label="Nome"
              value={nome}
              autoComplete="off"
              disabled={salvar.isPending}
              onChange={(e) => {
                setNome(e.target.value);
                if (erroNome) setErroNome(null);
              }}
              error={erroNome ?? undefined}
            />
          </div>
          <Button type="button" disabled={!mudou || salvar.isPending} onClick={() => salvar.mutate(nomeLimpo)}>
            {salvar.isPending ? 'Salvando…' : 'Salvar'}
          </Button>
        </div>
        <p className="text-xs text-text-muted">Para trocar o e-mail, fale com quem gere pessoas na empresa.</p>
      </GlassCard>

      {/* ── Onde você está ──────────────────────────────────────────────── */}
      <GlassCard className="cartao-terminal flex flex-col gap-4" data-testid="perfil-onde">
        <h2 className="num font-dado text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">
          Onde você está
        </h2>
        {vinculoPending ? (
          <div className="h-40 animate-pulse rounded-glass-sm bg-surface-sunken" role="status" aria-live="polite">
            <span className="sr-only">Carregando seus dados…</span>
          </div>
        ) : vinculoError || !descricao ? (
          <p role="alert" className="text-sm text-negative">
            Não consegui carregar seus dados agora.
          </p>
        ) : (
          <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
            <Linha rotulo="Empresa" valor={empresa?.nome ?? '—'} detalhe={detalheEmpresa || undefined} />
            <Linha rotulo="Setor" valor={descricao.setor} />
            <Linha rotulo="Cargo" valor={descricao.cargo} />
            <Linha rotulo="Na empresa desde" valor={vinculo?.desde ? formatMesAno(vinculo.desde) : '—'} />
            <Linha rotulo="O que você vê" valor={descricao.visibilidade} />
            <div className="sm:col-span-2">
              <dt className="num font-dado text-[9.5px] font-semibold tracking-[0.12em] text-text-muted uppercase">
                O que você pode
              </dt>
              <dd className="mt-1.5">
                {descricao.resumo ? (
                  <p className="text-sm text-text-secondary">{descricao.resumo}</p>
                ) : (
                  <ul data-testid="perfil-verbos" className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {descricao.verbos.map((verbo) => (
                      <li key={verbo} className="flex items-center gap-2 text-sm text-text-primary">
                        <Check size={14} aria-hidden className="shrink-0 text-positive" />
                        {verbo}
                      </li>
                    ))}
                  </ul>
                )}
              </dd>
            </div>
          </dl>
        )}
      </GlassCard>

      {/* ── Fiscal da empresa (fase Fiscal, T10) ────────────────────────────
          O cartão INTEIRO é um `<Link>` de verdade para `/empresa/perfil/fiscal`
          (molde de `MiniDre.tsx`) — é ele que torna verdadeira a mensagem de
          erro do banco ("abra Perfil da empresa › Fiscal") numa página que é,
          por origem, a da PESSOA: a lacuna está declarada no complemento do
          brief (§3 das "três coisas que a spec não pôde ver"), e a saída
          escolhida foi o rótulo deste cartão, não mudar a frase do banco. */}
      <Link
        to={paths.empresaPerfilFiscal}
        aria-label="Fiscal da empresa. Regime tributário, alíquotas e retenções — vale para a empresa inteira."
        className={cn(
          'cartao-terminal flex items-center gap-4 rounded-glass border border-border-glass bg-surface p-6',
          'text-text-primary shadow-boia',
          'transition-[transform,box-shadow,background-color,border-color] duration-[var(--duration-base)] ease-glass',
          'motion-reduce:transition-none',
          'hover:bg-surface-hover hover:border-border-glass-strong hover:shadow-glass-lg hover:-translate-y-0.5',
          'motion-reduce:hover:translate-y-0',
          'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
          'active:translate-y-0 active:scale-[0.99]',
        )}
      >
        <span
          aria-hidden
          className="flex size-11 shrink-0 items-center justify-center rounded-glass-sm bg-accent-soft text-accent-strong"
        >
          <Landmark size={20} />
        </span>
        <div className="min-w-0">
          <p className="font-semibold text-text-primary">Fiscal da empresa</p>
          <p className="text-sm text-text-secondary">
            Regime tributário, alíquotas e retenções — vale para a empresa inteira
          </p>
        </div>
      </Link>

      {/* ── Suporte da empresa (fase Suporte, T9) ────────────────────────
          Cópia estrutural do cartão de Fiscal acima -- mesmo raciocínio: ato
          raro de quem organiza o suporte, não rotina diária. */}
      <Link
        to={paths.empresaPerfilSuporte}
        aria-label="Suporte da empresa. Expediente, feriados, metas de SLA e valor da hora avulsa."
        className={cn(
          'cartao-terminal flex items-center gap-4 rounded-glass border border-border-glass bg-surface p-6',
          'text-text-primary shadow-boia',
          'transition-[transform,box-shadow,background-color,border-color] duration-[var(--duration-base)] ease-glass',
          'motion-reduce:transition-none',
          'hover:bg-surface-hover hover:border-border-glass-strong hover:shadow-glass-lg hover:-translate-y-0.5',
          'motion-reduce:hover:translate-y-0',
          'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
          'active:translate-y-0 active:scale-[0.99]',
        )}
      >
        <span
          aria-hidden
          className="flex size-11 shrink-0 items-center justify-center rounded-glass-sm bg-accent-soft text-accent-strong"
        >
          <LifeBuoy size={20} />
        </span>
        <div className="min-w-0">
          <p className="font-semibold text-text-primary">Suporte da empresa</p>
          <p className="text-sm text-text-secondary">
            Expediente, feriados, metas de SLA e valor da hora avulsa
          </p>
        </div>
      </Link>

      {/* ── Segurança ───────────────────────────────────────────────────── */}
      <GlassCard className="cartao-terminal flex flex-col gap-4">
        <h2 className="num font-dado text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">
          Senha
        </h2>
        {senhaAberta ? (
          <FormularioNovaSenha
            aoTrocar={(nova) => trocar.mutateAsync(nova)}
            aoConcluir={() => {
              setSenhaAberta(false);
              avisar.sucesso('Senha trocada');
            }}
          />
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-text-secondary">Só você conhece a sua senha. Troque quando quiser.</p>
            <Button type="button" variant="secondary" onClick={() => setSenhaAberta(true)}>
              <KeyRound size={16} aria-hidden /> Trocar senha
            </Button>
          </div>
        )}
      </GlassCard>
    </div>
  );
}

function Linha({ rotulo, valor, detalhe }: { rotulo: string; valor: string; detalhe?: string }) {
  return (
    <div>
      <dt className="num font-dado text-[9.5px] font-semibold tracking-[0.12em] text-text-muted uppercase">{rotulo}</dt>
      <dd className="mt-0.5 text-sm font-medium text-text-primary">{valor}</dd>
      {detalhe ? <dd className="num font-dado text-xs text-text-muted">{detalhe}</dd> : null}
    </div>
  );
}
