import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Input } from '../../../components/ui';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { CHAVE_MEMBROS, useMembros, useMeuVinculo, useSessao } from '../../../lib/hooks';
import { mensagemDoBanco } from '../../../lib/onboarding';
import { salvarNome } from '../../../lib/services/identidade';
import { Dialog } from '../../gastos/components/Dialog';

/**
 * Perfil simples — Task 9 (Onda C). Só o que o brief pede: nome editável,
 * e-mail/setor/cargo só leitura.
 *
 * ── Disciplina do diálogo ────────────────────────────────────────────────────
 * Reusa o `Dialog` compartilhado (`features/gastos/components/Dialog.tsx`) em
 * vez de reimplementar foco/Esc/backdrop na mão: é o MESMO chassi acessível
 * que `PaletaComandos.tsx` também segue (role="dialog", aria-modal, foco
 * preso, Esc e clique no backdrop fecham) — só que aqui, em vez de duas
 * cópias do mesmo mecanismo, o componente compartilhado é reaproveitado
 * como já faz `DialogoCriarFuncionario.tsx`.
 *
 * ── De onde vem cada campo ───────────────────────────────────────────────────
 * - `nome`: da PRÓPRIA linha em `useMembros` (RPC `membros_do_espaco`,
 *   filtrada por `usuario_id === usuarioId`) — a MESMA fonte que a
 *   `PessoasPage` já lê para mostrar nome de membro, e por isso a MESMA que
 *   este diálogo invalida (`CHAVE_MEMBROS`) depois de salvar: sem isso o
 *   bloco de contexto do `MenuAvatar` e a lista de `PessoasPage` ficariam
 *   com o nome velho até outro motivo disparar um refetch.
 * - `e-mail`: de `useSessao()` — não há coluna de e-mail editável aqui, é
 *   só leitura mesmo.
 * - `setor`/`cargo`: de `useMeuVinculo()` (Task 6) — "Dona da empresa" no
 *   campo Setor e "—" em Cargo quando `papel === 'dono'` (0029/0032: o dono
 *   nunca tem cargo).
 *
 * ── `salvarNome` e SÓ `{nome}` ──────────────────────────────────────────────
 * `salvarNome` (`lib/services/identidade.ts`) já é um UPDATE direto de UMA
 * coluna — não há corpo composto a montar aqui. O botão "Salvar" só habilita
 * quando o nome (aparado) mudou de verdade, para não gastar uma chamada de
 * rede reescrevendo o mesmo valor.
 */

export interface PerfilDialogProps {
  open: boolean;
  onClose: () => void;
}

export function PerfilDialog({ open, onClose }: PerfilDialogProps) {
  const queryClient = useQueryClient();
  const { espacoId, usuarioId } = useEspacoAtivo();
  const { data: sessao } = useSessao();
  const { vinculo } = useMeuVinculo();
  // Só busca com o diálogo ABERTO — mesmo padrão de `DialogoCriarFuncionario`.
  const membros = useMembros(open ? espacoId : null);
  const meuMembro = membros.data?.find((m) => m.usuario_id === usuarioId) ?? null;
  const nomeAtual = meuMembro?.nome ?? '';

  const [nome, setNome] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  // Sincroniza o campo com o nome de verdade toda vez que o diálogo abre (ou
  // que o dado chega depois de aberto) — não zera para vazio, como o
  // `DialogoCriarFuncionario` faz com um formulário de criação: aqui é
  // EDIÇÃO, o campo começa com o valor atual.
  useEffect(() => {
    if (open) {
      setNome(nomeAtual);
      setErro(null);
    }
  }, [open, nomeAtual]);

  const salvar = useMutation({
    mutationFn: async (nomeNovo: string) => {
      if (usuarioId === null) throw new Error('Sessão não encontrada.');
      await salvarNome(usuarioId, nomeNovo);
    },
    onSuccess: async () => {
      // Prefixo, não a chave inteira com `espacoId`: invalida TODOS os
      // espaços em cache de uma vez, mesmo padrão de `useDefinirCargoDoMembro`.
      await queryClient.invalidateQueries({ queryKey: CHAVE_MEMBROS });
      onClose();
    },
    onError: (e) => setErro(mensagemDoBanco(e)),
  });

  const nomeLimpo = nome.trim();
  const mudou = nomeLimpo !== '' && nomeLimpo !== nomeAtual.trim();

  const textoSetor = vinculo?.papel === 'dono' ? 'Dona da empresa' : (vinculo?.setorNome ?? '—');
  const textoCargo = vinculo?.papel === 'dono' ? '—' : (vinculo?.cargoNome ?? '—');

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo="Perfil"
      footer={
        <Button
          type="button"
          disabled={!mudou || salvar.isPending}
          onClick={() => void salvar.mutateAsync(nomeLimpo)}
        >
          {salvar.isPending ? 'Salvando…' : 'Salvar'}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Input
          id="perfil-nome"
          label="Nome"
          value={nome}
          autoComplete="off"
          disabled={salvar.isPending}
          onChange={(e) => {
            setNome(e.target.value);
            if (erro) setErro(null);
          }}
          error={erro ?? undefined}
        />
        <Input id="perfil-email" label="E-mail" value={sessao?.user?.email ?? ''} readOnly disabled />
        <Input id="perfil-setor" label="Setor" value={textoSetor} readOnly disabled />
        <Input id="perfil-cargo" label="Cargo" value={textoCargo} readOnly disabled />
      </div>
    </Dialog>
  );
}
