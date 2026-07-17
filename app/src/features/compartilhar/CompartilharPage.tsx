import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, Zap } from 'lucide-react';
import { GlassCard } from '../../components/ui';
import { useCategorias, useContas, useCriarTransacao } from '../../lib/hooks';
import { AddGastoDialog } from '../gastos/components/AddGastoDialog';
import type { NovoGastoInput } from '../gastos/useGastosData';
import { paths } from '../../routes/paths';

/** Mesmo nome de cache usado pelo service worker (src/sw.ts). */
const SHARE_CACHE = 'share-target-v1';

/** Data de hoje em YYYY-MM-DD no horário LOCAL (evita o −1 dia por UTC). */
function hojeLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

type Compartilhado = {
  texto: string;
  arquivoUrl?: string;
  arquivoNome?: string;
  ehImagem: boolean;
};

/**
 * Aterrissagem do **Web Share Target**: o usuário compartilhou um boleto (imagem/
 * PDF) ou um texto (linha digitável) COM o app. O service worker guardou o payload
 * num cache e redirecionou para cá. Lemos o payload, mostramos uma prévia e abrimos
 * o "Adicionar gasto" já pré-preenchido (origem = 'boleto'). Salvar cria a despesa;
 * fechar volta para os Gastos. Rota protegida (exige sessão).
 */
export function CompartilharPage() {
  const navigate = useNavigate();
  const categoriasQuery = useCategorias();
  const contasQuery = useContas();
  const criar = useCriarTransacao();

  const [compartilhado, setCompartilhado] = useState<Compartilhado | null>(null);
  const [lido, setLido] = useState(false);

  // Lê (uma vez) o payload compartilhado do cache do SW.
  useEffect(() => {
    let objectUrl: string | undefined;
    (async () => {
      try {
        const cache = await caches.open(SHARE_CACHE);
        const respTexto = await cache.match('shared-text');
        const texto = (respTexto ? await respTexto.text() : '').trim();

        const respArquivo = await cache.match('shared-file');
        let arquivoUrl: string | undefined;
        let arquivoNome: string | undefined;
        let ehImagem = false;
        if (respArquivo) {
          const blob = await respArquivo.blob();
          arquivoNome = decodeURIComponent(respArquivo.headers.get('x-filename') || 'boleto');
          ehImagem = (blob.type || '').startsWith('image/');
          objectUrl = URL.createObjectURL(blob);
          arquivoUrl = objectUrl;
        }

        // Consumir-e-apagar: o payload (boleto de banco) não deve ficar residente
        // no cache do SW após ser lido. O objectUrl em memória mantém a prévia viva;
        // Salvar/Fechar não dependem mais do cache. Um reload perde o compartilhado
        // de propósito (privacidade — o fluxo é de uso único).
        await Promise.all([cache.delete('shared-file'), cache.delete('shared-text')]);

        setCompartilhado({ texto, arquivoUrl, arquivoNome, ehImagem });
      } catch {
        setCompartilhado({ texto: '', ehImagem: false });
      } finally {
        setLido(true);
      }
    })();
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, []);

  const categorias = useMemo(
    () => (categoriasQuery.data ?? []).filter((c) => c.tipo === 'despesa'),
    [categoriasQuery.data],
  );
  const contas = contasQuery.data ?? [];

  // Linha digitável de boleto é um número longo — não vira boa descrição.
  const descricaoInicial = useMemo(() => {
    const t = compartilhado?.texto ?? '';
    const soDigitos = t.replace(/\D/g, '').length;
    if (t && soDigitos <= 20) return t.slice(0, 80);
    return 'Boleto';
  }, [compartilhado?.texto]);

  function limparCache() {
    caches.open(SHARE_CACHE).then((c) => {
      c.delete('shared-file');
      c.delete('shared-text');
    });
  }

  function fechar() {
    limparCache();
    navigate(paths.gastos, { replace: true });
  }

  function salvar(input: NovoGastoInput) {
    criar.mutate({
      conta_id: input.conta_id,
      categoria_id: input.categoria_id,
      valor: input.valor,
      tipo: 'saida',
      descricao: input.descricao,
      data: input.data,
      origem: 'boleto',
      origem_metadata: compartilhado?.texto ? { texto: compartilhado.texto } : null,
      boleto_url: null,
      efetivada: true,
    });
    limparCache();
    navigate(paths.gastos, { replace: true });
  }

  const carregando = !lido || categoriasQuery.isLoading || contasQuery.isLoading;

  return (
    <main className="min-h-svh bg-canvas px-4 py-8">
      <div className="mx-auto flex w-full max-w-md flex-col gap-5">
        <header className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-glass-sm bg-accent-soft text-accent-strong shadow-glass-sm">
            <Zap size={20} strokeWidth={2.25} aria-hidden />
          </span>
          <div>
            <h1 className="text-base font-bold tracking-tight text-text-primary">Meus Gastos</h1>
            <p className="text-xs text-text-muted">Boleto compartilhado</p>
          </div>
        </header>

        {/* Prévia do que foi compartilhado. */}
        <GlassCard className="flex flex-col gap-3">
          <p className="text-sm font-semibold text-text-primary">Recebido para lançar</p>
          {compartilhado?.ehImagem && compartilhado.arquivoUrl ? (
            <img
              src={compartilhado.arquivoUrl}
              alt={compartilhado.arquivoNome ?? 'Boleto compartilhado'}
              className="max-h-56 w-full rounded-glass-sm object-contain"
            />
          ) : compartilhado?.arquivoNome ? (
            <div className="flex items-center gap-2.5 rounded-glass-sm border border-border-glass bg-surface p-3">
              <FileText size={20} strokeWidth={2} aria-hidden className="shrink-0 text-accent-strong" />
              <span className="truncate text-sm text-text-secondary">{compartilhado.arquivoNome}</span>
            </div>
          ) : null}
          {compartilhado?.texto ? (
            <p className="break-words rounded-glass-sm border border-border-glass bg-surface p-3 text-xs text-text-secondary">
              {compartilhado.texto}
            </p>
          ) : null}
          {!compartilhado?.arquivoNome && !compartilhado?.texto ? (
            <p className="text-sm text-text-secondary">
              Preencha os dados abaixo para registrar este gasto.
            </p>
          ) : null}
        </GlassCard>
      </div>

      {/* Formulário reutilizado; abre já sobre esta tela. */}
      {carregando ? null : (
        <AddGastoDialog
          open
          onClose={fechar}
          onSalvar={salvar}
          categorias={categorias}
          contas={contas}
          dataPadrao={hojeLocal()}
          descricaoInicial={descricaoInicial}
        />
      )}
    </main>
  );
}
