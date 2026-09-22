import type { ReactNode } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { Button, GlassCard, Icone, Recolhivel, cn } from '../../../../components/ui';
import { formatBRL } from '../../../../lib/format';
import type { Conta } from '../../../../types';
import { TELA_CONTAS } from '../../blocosDeContas';
import { CabecalhoDeBloco } from './CabecalhoDeBloco';
import { resumoDoCadastro, TEXTO_CADASTRO_VAZIO } from './resumosDeBloco';

const ICONE_PADRAO: Record<Conta['tipo'], string> = {
  carteira: 'wallet',
  banco: 'landmark',
  cartao: 'credit-card',
};

const NOME_DO_TIPO: Record<Conta['tipo'], string> = {
  carteira: 'Dinheiro',
  banco: 'Conta bancária',
  cartao: 'Cartão de crédito',
};

/**
 * Bloco "Contas e cartão" — o CADASTRO das contas da empresa (`12.4`/`12.5`),
 * bloco (b) do mockup aprovado
 * (`docs/superpowers/mockups/2026-09-16-contas-fusao-aprovado.html:385-423`).
 *
 * 🔴 ESTE BLOCO NÃO MOSTRA SALDO (T23, ruling R1 — uma fonte por número). A
 * `ContasPage` provisória desenhava aqui um `CartaoConta` com o saldo somado
 * NO NAVEGADOR (`useTransacoes()` sem filtro, que cai calado no teto de 1.000
 * linhas do PostgREST), ao lado do bloco 1, que já diz o saldo efetivado de
 * cada conta a partir de `posicao_de_caixa`. Duas somas do mesmo número, uma
 * delas errada em volume. O saldo por conta mora no bloco 1; aqui mora o que é
 * CADASTRO: nome, tipo, instituição, se entra no saldo geral e o saldo
 * INICIAL (um campo da conta, não uma apuração). O mockup repete o efetivado
 * dentro do cartão; a ruling vence o mockup nesse ponto.
 *
 * As ações ficam SEMPRE visíveis (o `CartaoConta` antigo as escondia até o
 * hover, que não existe no toque) e têm 44px de alvo. Remover é gated a
 * `souDono` (a policy `contas_delete`, 0032, é dono-only): nunca um botão que o
 * banco vai recusar.
 *
 * Estados honestos: carregando é esqueleto; erro e lista vazia dizem "não
 * consegui carregar" — toda empresa nasce com a conta "Caixa" do seed, então
 * vazio aqui nunca é "você não tem contas". Erro de rede de verdade é
 * `role="alert"`; lista vazia sem erro é tom NEUTRO, no corpo E no resumo
 * recolhido (achado de revisão — o resumo não escala a severidade sozinho).
 */
export function CadastroDeContas({
  contas,
  carregando,
  erro,
  souDono,
  removendo,
  aoCriar,
  aoEditar,
  aoRemover,
}: {
  contas: Conta[] | undefined;
  carregando: boolean;
  erro: boolean;
  souDono: boolean;
  removendo: boolean;
  aoCriar: () => void;
  aoEditar: (conta: Conta) => void;
  aoRemover: (conta: Conta) => void;
}) {
  //  O resumo sai da MESMA lista que o bloco desenha aberto: só contagem, sem
  //  dinheiro (o saldo mora no bloco 1). Erro e carregando nunca viram "0 contas".
  //  🔴 Lista VAZIA sem erro real é NEUTRA, não erro: toda empresa nasce com a
  //  conta "Caixa" do seed, e o corpo aberto diz `TEXTO_CADASTRO_VAZIO` em tom
  //  neutro (`text-text-secondary`, sem `role`). Mandar `erro: true` para esse
  //  caso escalava a severidade do resumo recolhido (`role="alert"`,
  //  `text-negative`) além do que a tela aberta comunica — achado de revisão.
  //  `vazio` é o sinalizador distinto que resolve isso: mesma frase, mesmo tom,
  //  nos dois lugares (`resumoDoCadastro`, `resumosDeBloco.ts`).
  const vazio = !erro && !carregando && (contas?.length ?? 0) === 0;
  const resumo = resumoDoCadastro({
    erro,
    carregando,
    vazio,
    ativas: (contas ?? []).filter((c) => !c.arquivada).length,
    arquivadas: (contas ?? []).filter((c) => c.arquivada).length,
  });

  const cabecalho = (
    <CabecalhoDeBloco
      id="t-contas"
      titulo="Contas e cartão"
      legenda="cadastro"
      codigo="12.4–12.5"
      texto="cadastro de contas"
      acoes={
        <Button type="button" size="md" onClick={aoCriar}>
          Nova conta
        </Button>
      }
    />
  );

  //  A seta envolve TODOS os estados (risco R9 da spec): nenhuma frase mudou, e
  //  o `role="alert"`/`role="status"` ficou onde estava.
  return (
    <section data-bloco="contas" aria-labelledby="t-contas" className="flex flex-col gap-3">
      <Recolhivel tela={TELA_CONTAS} bloco="contas" idDoCabecalho="t-contas" cabecalho={cabecalho} resumo={resumo}>
        {erro ? (
          <GlassCard padding="sm">
            <p role="alert" className="text-sm text-negative">
              Não consegui carregar as contas agora. Recarregue a página.
            </p>
          </GlassCard>
        ) : carregando ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" role="status" aria-live="polite">
            <span className="sr-only">Carregando contas…</span>
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-28 animate-pulse rounded-glass bg-surface motion-reduce:animate-none" />
            ))}
          </div>
        ) : (contas?.length ?? 0) === 0 ? (
          <GlassCard padding="sm">
            <p className="text-sm text-text-secondary">{TEXTO_CADASTRO_VAZIO}</p>
          </GlassCard>
        ) : (
          <ul aria-label="Contas cadastradas" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {contas?.map((conta) => (
              <li key={conta.id} data-conta={conta.id}>
                <FichaDaConta
                  conta={conta}
                  souDono={souDono}
                  removendo={removendo}
                  aoEditar={() => aoEditar(conta)}
                  aoRemover={() => aoRemover(conta)}
                />
              </li>
            ))}
          </ul>
        )}
      </Recolhivel>
    </section>
  );
}

function FichaDaConta({
  conta,
  souDono,
  removendo,
  aoEditar,
  aoRemover,
}: {
  conta: Conta;
  souDono: boolean;
  removendo: boolean;
  aoEditar: () => void;
  aoRemover: () => void;
}) {
  const cor = conta.cor ?? '#8A90A6';
  return (
    <GlassCard padding="sm" className="flex h-full flex-col gap-3">
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="flex size-10 shrink-0 items-center justify-center rounded-glass-sm"
          style={{ backgroundColor: `${cor}24`, boxShadow: `inset 0 0 0 1px ${cor}45` }}
        >
          <Icone nome={conta.icone ?? ICONE_PADRAO[conta.tipo]} size={20} style={{ color: cor }} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-semibold text-text-primary">{conta.nome}</h3>
          <p className="truncate text-xs text-text-secondary">
            {NOME_DO_TIPO[conta.tipo]}
            {conta.instituicao ? ` · ${conta.instituicao}` : ''}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Selo>{conta.arquivada ? 'Arquivada' : conta.incluir_no_saldo_geral ? 'No saldo geral' : 'Fora do saldo geral'}</Selo>
        <p className="font-dado text-[11px] text-text-secondary">
          saldo inicial <span className="num text-text-primary">{formatBRL(conta.saldo_inicial)}</span>
        </p>
      </div>

      <div className="mt-auto flex items-center justify-end gap-1 border-t border-border-glass pt-2">
        <AcaoDaFicha rotulo={`Editar conta ${conta.nome}`} aoClicar={aoEditar} tom="neutro">
          <Pencil size={16} aria-hidden />
        </AcaoDaFicha>
        {souDono ? (
          <AcaoDaFicha rotulo={`Remover conta ${conta.nome}`} aoClicar={aoRemover} tom="perigo" desabilitado={removendo}>
            <Trash2 size={16} aria-hidden />
          </AcaoDaFicha>
        ) : null}
      </div>
    </GlassCard>
  );
}

function Selo({ children }: { children: string }) {
  return (
    <span className="inline-flex items-center rounded-[2px] border border-border-glass px-1.5 py-0.5 font-dado text-[10px] font-semibold tracking-[0.08em] text-text-secondary uppercase">
      {children}
    </span>
  );
}

function AcaoDaFicha({
  rotulo,
  aoClicar,
  tom,
  desabilitado = false,
  children,
}: {
  rotulo: string;
  aoClicar: () => void;
  tom: 'neutro' | 'perigo';
  desabilitado?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={aoClicar}
      disabled={desabilitado}
      aria-label={rotulo}
      title={rotulo}
      className={cn(
        'flex size-11 items-center justify-center rounded-glass-sm text-text-secondary',
        'transition-colors duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none',
        'focus-visible:outline-2 focus-visible:outline-offset-2',
        tom === 'perigo'
          ? 'hover:bg-negative-soft hover:text-negative focus-visible:outline-negative'
          : 'hover:bg-surface-hover hover:text-text-primary focus-visible:outline-accent',
        'disabled:opacity-60',
      )}
    >
      {children}
    </button>
  );
}
