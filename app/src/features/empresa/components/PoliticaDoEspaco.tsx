import { useState } from 'react';
import type { FormEvent } from 'react';
import { Button, GlassCard, Input } from '../../../components/ui';
import { RotuloDeMicroprocesso } from './RotuloDeMicroprocesso';
import {
  useApagarComissionado,
  useComissionados,
  useMembros,
  useMeuVinculo,
  usePolitica,
  useSalvarComissionado,
  useSalvarPolitica,
} from '../../../lib/hooks';
import { ehTabelaAusente } from '../../../lib/services/comissoes';
import { percentualDoCampo } from '../../../lib/vendas';
import type { UUID } from '../../../types';

/**
 * A aba Política -- `5.2` conferência da política comercial (fase 2 de
 * Vendas, 04/09/2026). Casco reusado de `ComissoesDoEspaco.tsx`, sua irmã na
 * mesma página.
 *
 * ── Dois campos, um `upsert` por `espaco_id` ─────────────────────────────────
 * Teto de desconto e comissão padrão vivem em `vendas_politica` (PK =
 * `espaco_id`, uma linha por empresa). Só o dono escreve; os demais veem os
 * mesmos campos em leitura -- o vendedor precisa saber qual é o teto e qual
 * é o percentual dele, não esconder é a regra (§9.3).
 *
 * ── Campo vazio vira `null`, NUNCA `0` (§9.3, §4.2) ──────────────────────────
 * `percentualDoCampo` (T3) faz essa conversão nos DOIS campos da política.
 * Zero não é "sem teto": é "nenhum desconto é permitido", carimbando toda
 * venda futura como violação, retroativamente. Nenhum `Number(e.target.value)`
 * cru aparece neste arquivo.
 *
 * ── MAS o percentual da PESSOA segue outra regra ─────────────────────────────
 * `vendas_comissionados.percentual` é `not null` (§4.3) -- mandar `null`
 * devolve `23502`. Limpar aquele campo significa "esta pessoa volta ao padrão
 * da empresa", e a operação certa é `useApagarComissionado` (apaga a LINHA),
 * nunca gravar `0`, que diria "esta pessoa não ganha comissão" -- uma
 * terceira coisa. `salvarLinhaDeComissionado` abaixo é o único lugar que
 * decide entre as duas.
 *
 * ── A lista de linhas depende de QUEM olha (§9.3) ────────────────────────────
 * Para o DONO, a tabela itera sobre `useMembros` -- quem ainda não tem
 * percentual aparece com o campo vazio, porque é assim que se atribui o
 * PRIMEIRO percentual a alguém. Para os DEMAIS, a tabela itera sobre as
 * linhas que `useComissionados` de fato devolveu (no máximo a dele, pela
 * RLS) -- iterar sobre `useMembros` aqui listaria colegas em branco,
 * sugerindo "ninguém tem comissão" onde a verdade é "você não pode ver".
 */
export function PoliticaDoEspaco({ espacoId }: { espacoId: UUID | null }) {
  const { vinculo } = useMeuVinculo();
  const ehDono = vinculo?.papel === 'dono';

  const politica = usePolitica(espacoId);
  const salvarPolitica = useSalvarPolitica(espacoId);
  const membros = useMembros(espacoId);
  const comissionados = useComissionados(espacoId);
  const salvarComissionado = useSalvarComissionado(espacoId);
  const apagarComissionado = useApagarComissionado(espacoId);

  const [tetoTexto, setTetoTexto] = useState('');
  const [comissaoTexto, setComissaoTexto] = useState('');
  // Guarda DE QUAL espaço os campos foram carregados, não um booleano.
  //
  // Com booleano, trocar de empresa no seletor NÃO remontava o componente: os
  // campos seguiam com o teto da empresa anterior, e "Salvar política" gravava
  // a política de uma empresa em cima da outra. Achado da revisão externa da
  // branch (04/09) -- e é corrupção de dado silenciosa, não incômodo visual.
  //
  // ⚠️ Sincroniza na TROCA DE ESPAÇO, e só. Não re-sincroniza a cada refetch
  // de propósito: o TanStack revalida ao focar a janela, e sobrescrever o
  // campo enquanto a pessoa digita seria pior que o problema que resolve.
  const [carregadoDe, setCarregadoDe] = useState<string | null>(null);

  if (politica.isSuccess && carregadoDe !== espacoId) {
    setCarregadoDe(espacoId);
    setTetoTexto(politica.data?.desconto_teto_pct === null || politica.data?.desconto_teto_pct === undefined ? '' : String(politica.data.desconto_teto_pct));
    setComissaoTexto(politica.data?.comissao_pct_padrao === null || politica.data?.comissao_pct_padrao === undefined ? '' : String(politica.data.comissao_pct_padrao));
  }

  const tabelaAusente =
    (politica.isError && ehTabelaAusente(politica.error)) ||
    (comissionados.isError && ehTabelaAusente(comissionados.error));

  const carregando = espacoId === null || politica.isLoading || membros.isLoading || comissionados.isLoading;
  const comErro = politica.isError || membros.isError || comissionados.isError;

  function nomeDoMembro(usuarioId: string): string {
    const nome = (membros.data ?? []).find((m) => m.usuario_id === usuarioId)?.nome;
    return nome !== null && nome !== undefined && nome.trim() !== '' ? nome : 'Sem nome ainda';
  }

  function submeterPolitica(e: FormEvent) {
    e.preventDefault();
    salvarPolitica.mutate({
      desconto_teto_pct: percentualDoCampo(tetoTexto),
      comissao_pct_padrao: percentualDoCampo(comissaoTexto),
    });
  }

  /**
   * O único lugar que decide entre "gravar percentual" e "voltar ao padrão"
   * (§9.3): campo vazio (ou só espaços, ou texto que não é número) chama
   * `apagarComissionado` -- NUNCA `salvarComissionado` com `0`.
   */
  function salvarLinhaDeComissionado(usuarioId: UUID, texto: string) {
    const valor = percentualDoCampo(texto);
    if (valor === null) {
      apagarComissionado.mutate(usuarioId);
    } else {
      salvarComissionado.mutate({ usuarioId, percentual: valor });
    }
  }

  const linhasParaEditar = ehDono
    ? (membros.data ?? []).map((m) => ({
        usuarioId: m.usuario_id as UUID,
        nome: nomeDoMembro(m.usuario_id),
        percentual: comissionados.data?.find((c) => c.usuario_id === m.usuario_id)?.percentual ?? null,
      }))
    : [];

  const linhasParaLer = ehDono
    ? []
    : (comissionados.data ?? []).map((c) => ({
        usuarioId: c.usuario_id,
        nome: nomeDoMembro(c.usuario_id),
        percentual: c.percentual,
      }));

  return (
    <GlassCard padding="none" data-testid="politica" className="overflow-x-auto">
      <div className="flex flex-col gap-1 px-5 pt-5 sm:px-6 sm:pt-6">
        <RotuloDeMicroprocesso codigo="5.2" texto="conferência da política" />
        <h2 className="text-lg font-semibold text-text-primary">Política</h2>
      </div>

      {carregando ? (
        <div className="p-5 sm:p-6" role="status" aria-live="polite">
          <span className="sr-only">Carregando a política…</span>
          <div className="h-24 animate-pulse rounded-glass-sm bg-surface-sunken" />
        </div>
      ) : comErro ? (
        <p role="alert" className="p-5 text-sm text-negative sm:p-6">
          {tabelaAusente
            ? 'Esta área ainda não foi publicada nesta empresa. Fale com quem cuida do sistema.'
            : 'Não consegui carregar a política agora.'}
        </p>
      ) : (
        <div className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-reduce:transition-none">
          <form
            onSubmit={submeterPolitica}
            className="grid gap-4 border-b border-border-glass px-5 py-6 sm:grid-cols-2 sm:px-6"
          >
            <Input
              label="Teto de desconto (%)"
              data-testid="politica-teto"
              type="text"
              inputMode="decimal"
              readOnly={!ehDono}
              value={tetoTexto}
              placeholder="—"
              hint={ehDono ? 'Vazio = sem teto configurado.' : undefined}
              onChange={(e) => setTetoTexto(e.target.value)}
            />
            <Input
              label="Comissão padrão (%)"
              data-testid="politica-comissao-padrao"
              type="text"
              inputMode="decimal"
              readOnly={!ehDono}
              value={comissaoTexto}
              placeholder="—"
              hint={ehDono ? 'Vazio = sem padrão configurado.' : undefined}
              onChange={(e) => setComissaoTexto(e.target.value)}
            />
            {ehDono ? (
              <div className="sm:col-span-2">
                <Button type="submit" size="sm" disabled={salvarPolitica.isPending}>
                  Salvar política
                </Button>
              </div>
            ) : null}
          </form>

          <div className="p-5 sm:p-6">
            <span className="text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">
              Percentual por pessoa
            </span>

            {ehDono ? (
              linhasParaEditar.length === 0 ? (
                <p className="pt-2 text-sm text-text-muted">Nenhum membro nesta empresa ainda.</p>
              ) : (
                <table data-testid="comissionados" className="mt-2 w-full min-w-[480px] border-collapse text-sm">
                  <caption className="sr-only">
                    O percentual de comissão de cada pessoa da empresa, com campo vazio para quem ainda
                    não tem percentual próprio.
                  </caption>
                  <thead>
                    <tr className="num border-b border-border-glass text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">
                      <th scope="col" className="px-0 py-3 text-left">Pessoa</th>
                      <th scope="col" className="px-3 py-3 text-right">Percentual</th>
                      <th scope="col" className="px-3 py-3 text-right">
                        <span className="sr-only">Ação</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {linhasParaEditar.map((linha) => (
                      <LinhaEditavel
                        key={`${linha.usuarioId}-${linha.percentual ?? 'vazio'}`}
                        usuarioId={linha.usuarioId}
                        nome={linha.nome}
                        percentualAtual={linha.percentual}
                        salvando={salvarComissionado.isPending || apagarComissionado.isPending}
                        onSalvar={salvarLinhaDeComissionado}
                      />
                    ))}
                  </tbody>
                </table>
              )
            ) : linhasParaLer.length === 0 ? (
              <p className="pt-2 text-sm text-text-muted">
                Você ainda não tem percentual próprio -- vale o padrão da empresa.
              </p>
            ) : (
              <table data-testid="comissionados" className="mt-2 w-full min-w-[480px] border-collapse text-sm">
                <caption className="sr-only">O seu percentual de comissão.</caption>
                <tbody>
                  {linhasParaLer.map((linha) => (
                    <tr key={linha.usuarioId} className="border-b border-border-glass/60 last:border-0">
                      <th scope="row" className="px-0 py-3 text-left font-medium text-text-primary">
                        {linha.nome}
                      </th>
                      <td className="num font-dado px-3 py-3 text-right text-text-secondary">
                        {linha.percentual}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </GlassCard>
  );
}

/**
 * Uma linha editável (dono) da tabela de percentual por pessoa. `texto`
 * nasce do valor atual e é remontado (via `key` no chamador) sempre que o
 * servidor confirmar um novo valor -- sem sincronização manual no efeito.
 */
function LinhaEditavel({
  usuarioId,
  nome,
  percentualAtual,
  salvando,
  onSalvar,
}: {
  usuarioId: UUID;
  nome: string;
  percentualAtual: number | null;
  salvando: boolean;
  onSalvar: (usuarioId: UUID, texto: string) => void;
}) {
  const [texto, setTexto] = useState(percentualAtual === null ? '' : String(percentualAtual));

  return (
    <tr className="border-b border-border-glass/60 last:border-0">
      <th scope="row" className="px-0 py-3 text-left font-medium text-text-primary">
        {nome}
      </th>
      <td className="px-3 py-3 text-right">
        <Input
          aria-label={`Percentual de comissão de ${nome}`}
          type="text"
          inputMode="decimal"
          value={texto}
          placeholder="—"
          onChange={(e) => setTexto(e.target.value)}
          className="ms-auto h-9 w-24 text-right"
        />
      </td>
      <td className="px-3 py-3 text-right">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={salvando}
          onClick={() => onSalvar(usuarioId, texto)}
        >
          Salvar
        </Button>
      </td>
    </tr>
  );
}
