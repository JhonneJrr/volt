import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Button, Input } from '../../../components/ui';
import { useCriarEmpresa } from '../../../lib/hooks';
import { normalizarDocumento, validarCNPJ } from '../../../lib/documento';
import { MSG_CNPJ_OBRIGATORIO, MSG_DV_INVALIDO, mensagemDoBanco } from '../../../lib/onboarding';
import type { UUID } from '../../../types';
import { Dialog } from '../../gastos/components/Dialog';
import { CampoDocumento } from '../../auth/components/CampoDocumento';

const ID = { nome: 'empresa-nome', cnpj: 'empresa-cnpj' } as const;

const MSG_NOME_OBRIGATORIO = 'Informe o nome da empresa.';

export interface CriarEmpresaDialogProps {
  open: boolean;
  onClose: () => void;
  /** Chamado com o id do espaço recém-criado — a tela troca para ele. */
  aoCriar: (espacoId: UUID) => void;
}

/**
 * Criar empresa DEPOIS do onboarding — a porta de quem já tem conta pessoal.
 *
 * Os mesmos dois campos do onboarding (nome da empresa, CNPJ). CNPJ agora é
 * OBRIGATÓRIO (decisão do dono, task 6b / migration `0029`): MEI sem CNPJ e
 * empresa em abertura ficam fora por ora. Em branco BLOQUEIA (mensagem
 * própria), DV inválido BLOQUEIA (é erro de digitação) — os dois ANTES da
 * rede, para o formulário nunca convidar quem preenche a valer o que o banco
 * recusaria depois. O documento vai ao servidor CRU — com máscara,
 * "A1.B2C.3D4/E5F6-68" e "A1B2C3D4E5F668" seriam duas empresas diferentes no
 * índice único.
 *
 * CPF não é pedido aqui; a razão está em `useCriarEmpresa`.
 */
export function CriarEmpresaDialog({ open, onClose, aoCriar }: CriarEmpresaDialogProps) {
  const criar = useCriarEmpresa();
  const [nome, setNome] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [erroNome, setErroNome] = useState<string | null>(null);
  const [erroCnpj, setErroCnpj] = useState<string | null>(null);
  const [erroServidor, setErroServidor] = useState<string | null>(null);

  // Fechar e reabrir começa limpo — inclusive o erro do servidor, que senão
  // reapareceria acusando um CNPJ que a pessoa nem digitou ainda.
  useEffect(() => {
    if (!open) return;
    setNome('');
    setCnpj('');
    setErroNome(null);
    setErroCnpj(null);
    setErroServidor(null);
  }, [open]);

  async function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErroServidor(null);

    const nomeLimpo = nome.trim();
    const cnpjCru = normalizarDocumento(cnpj);
    const problemaNome = nomeLimpo === '' ? MSG_NOME_OBRIGATORIO : null;
    // CNPJ obrigatório (task 6b): vazio bloqueia com mensagem própria — a
    // mesma que o banco usaria, mas nunca chega a sair daqui. DV só é
    // conferido quando há algo digitado.
    const problemaCnpj =
      cnpjCru === '' ? MSG_CNPJ_OBRIGATORIO : !validarCNPJ(cnpj) ? MSG_DV_INVALIDO : null;

    setErroNome(problemaNome);
    setErroCnpj(problemaCnpj);
    if (problemaNome) {
      document.getElementById(ID.nome)?.focus();
      return;
    }
    if (problemaCnpj) {
      document.getElementById(ID.cnpj)?.focus();
      return;
    }

    try {
      // Depois das checagens acima, `cnpjCru` é garantidamente não-vazio.
      const espacoId = await criar.mutateAsync({ nome: nomeLimpo, cnpj: cnpjCru });
      aoCriar(espacoId);
    } catch (e) {
      // A colisão de CNPJ tem mensagem própria no banco, escrita para o
      // usuário, e é exibida como veio.
      setErroServidor(mensagemDoBanco(e));
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo="Criar empresa"
      descricao="O caixa da empresa nasce vazio: seu histórico pessoal continua no espaço Pessoal."
    >
      <form onSubmit={aoEnviar} className="flex flex-col gap-4" noValidate>
        <Input
          id={ID.nome}
          label="Nome da empresa"
          name="empresa"
          autoComplete="organization"
          placeholder="Padaria do João"
          value={nome}
          onChange={(e) => {
            setNome(e.target.value);
            if (erroNome) setErroNome(null);
          }}
          hint="Pode ser o nome informal — o que você usa no dia a dia."
          error={erroNome ?? undefined}
        />

        <CampoDocumento
          tipo="cnpj"
          id={ID.cnpj}
          name="cnpj"
          label="CNPJ"
          value={cnpj}
          onChange={(v) => {
            setCnpj(v);
            if (erroCnpj) setErroCnpj(null);
          }}
          error={erroCnpj ?? undefined}
        />

        {erroServidor && (
          <p
            role="alert"
            className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative"
          >
            {erroServidor}
          </p>
        )}

        <Button type="submit" fullWidth disabled={criar.isPending} aria-busy={criar.isPending}>
          {criar.isPending ? 'Aguarde…' : 'Criar empresa'}
        </Button>
      </form>
    </Dialog>
  );
}
