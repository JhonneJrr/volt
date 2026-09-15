import { useState } from 'react';
import { Button, GlassCard, Input } from '../../../../components/ui';
import { useAtualizarContato, useContatosDoCliente, useCriarContato } from '../../../../lib/hooks';
import { traduzirErroDeSuporte } from '../../../../lib/services/suporte';
import type { UUID } from '../../../../types';

/**
 * Contatos do cliente (§9.4, `8.1`). **Inativar, NUNCA apagar** — não há
 * `delete` em `cliente_contatos` (grant de coluna, migration 0064), então
 * este componente não tem botão de apagar nem chamada de remoção. `podeEditar`
 * é a MESMA régua `podeEditarCliente` do diálogo pai (`ClientesDoEspaco.tsx:88`)
 * — conveniência de exibição, nunca segurança: quem decide é o RLS.
 *
 * ── Erro de mutação, PERTO da ação (determinação do controlador) ────────────
 * `criar`/`atualizar` não têm `onMutate` (`useComercial.ts`, docblock):
 * o erro passa por `traduzirErroDeSuporte` e aparece aqui, com `role="alert"`
 * — o toast (`avisar.erro`, dentro do hook) fica de reforço, nunca a única
 * pista de por que o cargo sem `gerir_clientes` não conseguiu salvar.
 */
export function ContatosDoCliente({
  espacoId,
  clienteId,
  podeEditar,
}: {
  espacoId: UUID | null;
  clienteId: UUID;
  podeEditar: boolean;
}) {
  const contatos = useContatosDoCliente(clienteId);
  const criar = useCriarContato(espacoId, clienteId);
  const atualizar = useAtualizarContato(clienteId);
  const [novo, setNovo] = useState({ nome: '', email: '', telefone: '', cargo: '' });
  const [editandoId, setEditandoId] = useState<UUID | null>(null);
  const [edicao, setEdicao] = useState({ nome: '', email: '', telefone: '', cargo: '' });

  function iniciarEdicao(c: { id: UUID; nome: string; email: string | null; telefone: string | null; cargo: string | null }) {
    setEditandoId(c.id);
    setEdicao({ nome: c.nome, email: c.email ?? '', telefone: c.telefone ?? '', cargo: c.cargo ?? '' });
  }

  function salvarEdicao() {
    if (editandoId === null) return;
    atualizar.mutate(
      { id: editandoId, alteracao: { nome: edicao.nome, email: edicao.email || null, telefone: edicao.telefone || null, cargo: edicao.cargo || null } },
      { onSuccess: () => setEditandoId(null) },
    );
  }

  function salvarNovo() {
    criar.mutate(
      { nome: novo.nome, email: novo.email || null, telefone: novo.telefone || null, cargo: novo.cargo || null, principal: false },
      { onSuccess: () => setNovo({ nome: '', email: '', telefone: '', cargo: '' }) },
    );
  }

  return (
    <section data-testid="cliente-contatos" className="flex flex-col gap-3 border-t border-border-glass pt-4">
      <span className="text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">Contatos</span>

      {(contatos.data ?? []).length === 0 ? (
        <p className="text-sm text-text-secondary">Nenhum contato cadastrado.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {(contatos.data ?? []).map((c) =>
            editandoId === c.id ? (
              <li key={c.id} className="flex flex-col gap-3 rounded-glass-sm border border-border-glass bg-surface-sunken p-3.5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input label="Nome" value={edicao.nome} onChange={(e) => setEdicao({ ...edicao, nome: e.target.value })} />
                  <Input label="Cargo" value={edicao.cargo} onChange={(e) => setEdicao({ ...edicao, cargo: e.target.value })} />
                  <Input label="E-mail" type="email" value={edicao.email} onChange={(e) => setEdicao({ ...edicao, email: e.target.value })} />
                  <Input label="Telefone" value={edicao.telefone} onChange={(e) => setEdicao({ ...edicao, telefone: e.target.value })} />
                </div>
                {atualizar.isError ? (
                  <p role="alert" className="text-sm text-negative">{traduzirErroDeSuporte(atualizar.error)}</p>
                ) : null}
                <div className="flex gap-2">
                  <Button onClick={salvarEdicao} disabled={atualizar.isPending || edicao.nome.trim() === ''}>
                    Salvar contato
                  </Button>
                  <Button variant="ghost" onClick={() => setEditandoId(null)}>Voltar</Button>
                </div>
              </li>
            ) : (
              <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-glass-sm border border-border-glass bg-surface-sunken px-3.5 py-2.5 text-sm">
                <span className="font-semibold text-text-primary">{c.nome}</span>
                {c.cargo ? <span className="text-text-secondary">{c.cargo}</span> : null}
                <span className="text-text-secondary">{c.email ?? '—'}</span>
                <span className="text-text-secondary">{c.telefone ?? '—'}</span>
                {c.principal ? <span className="text-xs font-semibold text-accent-strong">Principal</span> : null}
                {!c.ativo ? <span className="text-xs font-semibold text-text-muted">Inativo</span> : null}
                {podeEditar ? (
                  <span className="ml-auto flex gap-2">
                    <Button variant="ghost" size="sm" onClick={() => iniciarEdicao(c)}>Editar</Button>
                    <Button variant="ghost" size="sm" onClick={() => atualizar.mutate({ id: c.id, alteracao: { ativo: !c.ativo } })}>
                      {c.ativo ? 'Inativar' : 'Reativar'}
                    </Button>
                  </span>
                ) : null}
              </li>
            ),
          )}
        </ul>
      )}

      {podeEditar ? (
        <GlassCard padding="sm" className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input label="Nome" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} />
            <Input label="Cargo" value={novo.cargo} onChange={(e) => setNovo({ ...novo, cargo: e.target.value })} />
            <Input label="E-mail" type="email" value={novo.email} onChange={(e) => setNovo({ ...novo, email: e.target.value })} />
            <Input label="Telefone" value={novo.telefone} onChange={(e) => setNovo({ ...novo, telefone: e.target.value })} />
          </div>
          {criar.isError ? (
            <p role="alert" className="text-sm text-negative">{traduzirErroDeSuporte(criar.error)}</p>
          ) : null}
          <Button variant="secondary" onClick={salvarNovo} disabled={criar.isPending || novo.nome.trim() === ''}>
            Adicionar contato
          </Button>
        </GlassCard>
      ) : null}
    </section>
  );
}
