import { useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Plus, Minus } from 'lucide-react';
import { Input, cn } from '../../../components/ui';
import { hojeLocalISO, mascaraCentavos, parseValorBRL } from '../../../lib/format';
import type { NovoGastoInput } from '../../gastos/useGastosData';
import type { Categoria, Conta, TipoTransacao } from '../../../types';

export interface LinhaRapidaProps {
  categorias: Categoria[];
  contas: Conta[];
  aoCriar: (input: NovoGastoInput) => void;
  /** setores para o seletor; ausente/vazio esconde a coluna (funcionário não escolhe setor — o gatilho do banco carimba). */
  setores?: Array<{ id: string; nome: string }>;
}

type CampoInvalido = 'descricao' | 'valor' | 'categoria';

/**
 * Id estável do campo Descrição — o primeiro campo de digitação (Data já
 * vem preenchida). `LancamentosPage` usa isto para focar a linha quando
 * chega com `?novo=1` (contrato com `PaletaComandos.tsx`, que antes abria o
 * `AddGastoDialog`; a criação virou esta linha, então o contrato agora é
 * "focar o primeiro campo", não "abrir diálogo").
 */
export const ID_LINHA_RAPIDA_DESCRICAO = 'linha-rapida-lancamento-descricao';

/**
 * Linha rápida de lançamento (Task 2, spec §5 decisão e) — a criação de um
 * lançamento deixa de ser um diálogo modal e vira "digitação corrida": uma
 * linha SEMPRE visível acima da lista, com o mesmo formato de dado que
 * `ListaDeLancamentos` lê (`NovoGastoInput`, o mesmo tipo que
 * `useGastosData.adicionarGasto` já consome — nada muda na camada de dados).
 *
 * Grade de colunas: data · descrição · categoria · valor · tipo (± ) ·
 * pendente. SEM modal, SEM navegação — Tab percorre os campos na ordem do
 * DOM (nenhum truque de `tabIndex`), Enter em qualquer campo tenta gravar, e
 * Esc limpa a linha (mantendo data e tipo, para não atrapalhar o próximo
 * lançamento do lote).
 *
 * A CONTA não vira coluna: nenhuma tela desta fase (`ListaDeLancamentos`)
 * mostra conta por lançamento, e o brief não pediu a coluna — a linha manda
 * `contas[0]?.id` em silêncio (única conta é o caso comum hoje). Se a
 * empresa crescer para múltiplas contas relevantes aqui, isso vira uma
 * decisão de produto para uma task própria, não um ajuste silencioso deste
 * componente.
 *
 * `setores`: plumbing para uma consumidora futura (o gatilho do banco já
 * carimba o setor do autor — `preencher_setor_da_transacao`, 0031). Como
 * `NovoGastoInput` não carrega `setor_id` hoje, a coluna, quando presente,
 * ainda não tem como alterar o que é gravado — ausente/vazio (o caso da
 * `LancamentosPage` nesta task) simplesmente não desenha a coluna.
 */
export function LinhaRapidaLancamento({ categorias, contas, aoCriar, setores }: LinhaRapidaProps) {
  const [data, setData] = useState(hojeLocalISO());
  const [descricao, setDescricao] = useState('');
  const [categoriaId, setCategoriaId] = useState('');
  const [valor, setValor] = useState('');
  const [tipo, setTipo] = useState<TipoTransacao>('saida');
  const [pendente, setPendente] = useState(false);
  const [setorId, setSetorId] = useState('');
  const [campoInvalido, setCampoInvalido] = useState<CampoInvalido | null>(null);

  const descricaoRef = useRef<HTMLInputElement>(null);
  const valorRef = useRef<HTMLInputElement>(null);
  const categoriaRef = useRef<HTMLSelectElement>(null);

  const ehEntrada = tipo === 'entrada';
  const categoriasDoTipo = categorias.filter((c) => c.tipo === (ehEntrada ? 'receita' : 'despesa'));
  const mostrarSetor = Boolean(setores && setores.length > 0);

  function limpar() {
    setDescricao('');
    setCategoriaId('');
    setValor('');
    setPendente(false);
    setCampoInvalido(null);
    // `data` e `tipo` NÃO são limpos de propósito: lançamento em lote —
    // várias linhas do mesmo dia e do mesmo eixo (saída/entrada) seguidas.
  }

  function trocarTipo(novo: TipoTransacao) {
    if (novo === tipo) return;
    setTipo(novo);
    // A categoria escolhida pertence ao outro conjunto (despesa × receita) —
    // mesma cautela de `AddGastoDialog.trocarTipo`.
    setCategoriaId('');
  }

  function tentarSalvar() {
    if (!descricao.trim()) {
      setCampoInvalido('descricao');
      descricaoRef.current?.focus();
      return;
    }
    const valorNum = parseValorBRL(valor);
    if (!Number.isFinite(valorNum) || valorNum <= 0) {
      setCampoInvalido('valor');
      valorRef.current?.focus();
      return;
    }
    if (!categoriaId) {
      setCampoInvalido('categoria');
      categoriaRef.current?.focus();
      return;
    }
    const contaId = contas[0]?.id;
    if (!contaId) return; // sem conta cadastrada — nada a gravar.

    aoCriar({
      valor: valorNum,
      descricao: descricao.trim(),
      categoria_id: categoriaId,
      conta_id: contaId,
      data,
      tipo,
      ...(pendente ? { pendente: true } : {}),
    });

    limpar();
    descricaoRef.current?.focus();
  }

  function aoTeclar(e: KeyboardEvent) {
    if (e.key === 'Enter') {
      e.preventDefault();
      tentarSalvar();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      limpar();
    }
  }

  return (
    <div
      data-linha-rapida-lancamento
      className="flex flex-wrap items-end gap-3 rounded-glass-sm border-t-2 border-accent bg-accent-soft p-3"
    >
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-text-secondary">Data</span>
        <input
          type="date"
          aria-label="Data"
          value={data}
          onChange={(e) => setData(e.target.value)}
          onKeyDown={aoTeclar}
          className="h-11 rounded-control border border-border-glass bg-surface px-3 text-text-primary outline-none focus:border-accent focus:bg-surface-strong focus:ring-2 focus:ring-accent/40"
        />
      </div>

      <div className="min-w-40 flex-1">
        <Input
          ref={descricaoRef}
          id={ID_LINHA_RAPIDA_DESCRICAO}
          aria-label="Descrição"
          placeholder={ehEntrada ? 'Ex.: Venda, cliente, recebimento…' : 'Ex.: Mercado, Uber, farmácia…'}
          autoComplete="off"
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
          onKeyDown={aoTeclar}
          error={campoInvalido === 'descricao' ? 'Descreva o lançamento.' : undefined}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="linha-rapida-categoria" className="text-sm font-medium text-text-secondary">
          Categoria
        </label>
        <select
          id="linha-rapida-categoria"
          ref={categoriaRef}
          aria-label="Categoria"
          value={categoriaId}
          onChange={(e) => setCategoriaId(e.target.value)}
          onKeyDown={aoTeclar}
          className={cn(
            'h-11 min-w-40 rounded-control border bg-surface px-3 text-text-primary outline-none',
            'focus:bg-surface-strong focus:ring-2 focus:ring-accent/40',
            campoInvalido === 'categoria' ? 'border-negative focus:border-negative' : 'border-border-glass focus:border-accent',
          )}
        >
          <option value="">Selecione…</option>
          {categoriasDoTipo.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-text-secondary">Valor</span>
        <Input
          ref={valorRef}
          aria-label="Valor"
          leadingSlot="R$"
          placeholder="0,00"
          inputMode="numeric"
          autoComplete="off"
          value={valor}
          onChange={(e) => setValor(mascaraCentavos(e.target.value))}
          onKeyDown={aoTeclar}
          error={campoInvalido === 'valor' ? 'Informe um valor maior que zero.' : undefined}
          className="w-32"
        />
      </div>

      <div role="group" aria-label="Tipo de lançamento" className="flex gap-1.5">
        <button
          type="button"
          aria-pressed={!ehEntrada}
          aria-label="Saída"
          onClick={() => trocarTipo('saida')}
          onKeyDown={aoTeclar}
          className={cn(
            'flex h-11 w-11 items-center justify-center rounded-control border text-sm font-semibold',
            'transition-colors duration-[var(--duration-fast)] ease-glass',
            'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
            !ehEntrada
              ? 'border-transparent bg-negative-soft text-negative'
              : 'border-border-glass bg-surface text-text-secondary hover:bg-surface-hover hover:text-text-primary',
          )}
        >
          <Minus size={16} strokeWidth={2.5} aria-hidden />
        </button>
        <button
          type="button"
          aria-pressed={ehEntrada}
          aria-label="Entrada"
          onClick={() => trocarTipo('entrada')}
          onKeyDown={aoTeclar}
          className={cn(
            'flex h-11 w-11 items-center justify-center rounded-control border text-sm font-semibold',
            'transition-colors duration-[var(--duration-fast)] ease-glass',
            'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
            ehEntrada
              ? 'border-transparent bg-positive-soft text-positive'
              : 'border-border-glass bg-surface text-text-secondary hover:bg-surface-hover hover:text-text-primary',
          )}
        >
          <Plus size={16} strokeWidth={2.5} aria-hidden />
        </button>
      </div>

      {mostrarSetor ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="linha-rapida-setor" className="text-sm font-medium text-text-secondary">
            Setor
          </label>
          <select
            id="linha-rapida-setor"
            aria-label="Setor"
            value={setorId}
            onChange={(e) => setSetorId(e.target.value)}
            onKeyDown={aoTeclar}
            className="h-11 min-w-32 rounded-control border border-border-glass bg-surface px-3 text-text-primary outline-none focus:border-accent focus:bg-surface-strong focus:ring-2 focus:ring-accent/40"
          >
            <option value="">Selecione…</option>
            {(setores ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {/* Alvo tocável de 44px de verdade (piso desta suíte): `role="switch"`
          num `<button>`, mesmo padrão de `ThemeToggle.tsx`/`ToggleTemaEmpresa.tsx`
          — um `<input type="checkbox">` de 16px aqui dentro (nem sr-only, o
          rótulo textual "Pendente" precisa ficar visível ao lado) reprovaria
          o piso da lista, que mede a CAIXA renderizada, não a classe. */}
      <button
        type="button"
        role="switch"
        aria-checked={pendente}
        aria-label={ehEntrada ? 'Ainda não foi recebido' : 'Ainda não foi pago'}
        onClick={() => setPendente((v) => !v)}
        onKeyDown={aoTeclar}
        className={cn(
          'flex h-11 items-center gap-2 rounded-control border px-3 text-sm',
          'transition-colors duration-[var(--duration-fast)] ease-glass',
          'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
          pendente
            ? 'border-transparent bg-accent-soft text-accent-strong'
            : 'border-border-glass bg-surface text-text-secondary hover:bg-surface-hover',
        )}
      >
        Pendente
      </button>
    </div>
  );
}
