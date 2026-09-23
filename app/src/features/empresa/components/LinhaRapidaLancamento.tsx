import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Minus } from 'lucide-react';
import { Input, cn } from '../../../components/ui';
import { hojeLocalISO, mascaraCentavos, parseValorBRL } from '../../../lib/format';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { paths } from '../../../routes/paths';
import type { NovoGastoInput } from '../../gastos/useGastosData';
import type { Categoria, ContaParaEscolha, TipoTransacao } from '../../../types';

export interface LinhaRapidaProps {
  categorias: Categoria[];
  /**
   * A lista vem da VIEW `contas_para_escolha` (fase Hierarquia, 22/09): id,
   * nome, tipo e arquivada. O TIPO acompanha a FONTE -- medido, esta linha lê
   * exatamente esses quatro campos, e tipá-la por `Conta` obrigaria a um cast
   * que esconderia o recorte que a fase existe para expor.
   */
  contas: ContaParaEscolha[];
  aoCriar: (input: NovoGastoInput) => void;
}

type CampoInvalido = 'descricao' | 'valor' | 'categoria' | 'conta';

/**
 * Prefixo `volt.`, mesmo padrão de `CHAVE_ESPACO_ATIVO`
 * (`lib/espacoAtivoContexto.ts`) — e sufixado por espaço, porque a conta
 * preferida de uma empresa não deve vazar como padrão para outra (T24,
 * ruling 2). Guardado em `localStorage` (não em `lib/`, que é só a porta
 * pro Supabase): é preferência de NAVEGADOR, não dado de negócio.
 */
const CHAVE_ULTIMA_CONTA_LINHA_RAPIDA = 'volt.ultimaContaLinhaRapida';

function lerUltimaConta(espacoId: string | null): string | null {
  if (!espacoId || typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(`${CHAVE_ULTIMA_CONTA_LINHA_RAPIDA}.${espacoId}`);
  } catch {
    // Safari em modo privado lança ao tocar em `localStorage`. Sem
    // persistência a linha só volta a cair no padrão sem histórico.
    return null;
  }
}

function gravarUltimaConta(espacoId: string | null, contaId: string): void {
  if (!espacoId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${CHAVE_ULTIMA_CONTA_LINHA_RAPIDA}.${espacoId}`, contaId);
  } catch {
    /* ver lerUltimaConta */
  }
}

/**
 * A conta padrão da linha rápida (T24, ruling 2 — modelo de mercado; rodada
 * 1 de conserto, achado Importante — cartão NUNCA é o default quando a linha
 * MONTA, nem vindo do histórico):
 * 1. a última conta que a PESSOA usou nesta linha, NESTE espaço, SE ela
 *    ainda existir entre as ativas (não foi arquivada nem apagada) E não for
 *    cartão — comprar no cartão é um lançamento legítimo, mas nunca é o que
 *    a linha assume sozinha ao montar, mesmo que tenha sido a última usada;
 * 2. senão, a primeira conta ATIVA que NÃO seja cartão;
 * 3. se só sobrarem cartões (empresa sem conta banco/carteira ativa), a
 *    primeira ativa mesmo assim — não há alternativa a oferecer.
 *
 * A pessoa continua podendo ESCOLHER o cartão manualmente, e `limpar()`
 * preserva essa escolha entre lançamentos da mesma sessão (lote) — só o
 * DEFAULT automático é que nunca pousa nele.
 */
function contaPadrao(contasAtivas: ContaParaEscolha[], ultimaUsada: string | null): string {
  const daUltima = ultimaUsada ? contasAtivas.find((c) => c.id === ultimaUsada) : undefined;
  if (daUltima && daUltima.tipo !== 'cartao') return daUltima.id;
  const naoCartao = contasAtivas.find((c) => c.tipo !== 'cartao');
  return (naoCartao ?? contasAtivas[0])?.id ?? '';
}

/**
 * Mensagem de domínio quando a conta escolhida sai de `contasAtivas` embaixo
 * da pessoa (rodada 1, achado Crítico) — outro membro arquivou/removeu a
 * conta e o Realtime (`useRealtimeSync.ts:9`) invalidou `contas` ao vivo.
 * Distingue arquivada (ainda em `contas`, só `arquivada: true`) de removida
 * de vez (sumiu de `contas` também) — o nome só existe no primeiro caso.
 */
function mensagemContaSumiu(
  anterior: ContaParaEscolha | undefined,
  nova: ContaParaEscolha,
): string {
  const nomeAnterior = anterior?.nome ?? 'anterior';
  const motivo = anterior?.arquivada ? 'foi arquivada' : 'não está mais disponível';
  return `A conta ${nomeAnterior} ${motivo}; escolhi ${nova.nome}.`;
}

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
 * Grade de colunas: data · descrição · categoria · conta · valor · tipo (± ) ·
 * pendente. SEM modal, SEM navegação — Tab percorre os campos na ordem do
 * DOM (nenhum truque de `tabIndex`), Enter em qualquer campo tenta gravar, e
 * Esc limpa a linha (mantendo data e tipo, para não atrapalhar o próximo
 * lançamento do lote).
 *
 * A CONTA é coluna desde 16/09 (fase Contas, T24). Até aqui a linha mandava
 * `contas[0]?.id` em silêncio, e era ESTE o motivo do LED de "em
 * desenvolvimento" da aba Contas (`itensDeNavegacao.ts:38-50`): empresas com
 * mais de uma conta viam as outras paradas no `saldo_inicial` para sempre,
 * porque todo lançamento rápido caía na primeira. O padrão agora é a ÚLTIMA
 * conta que a pessoa usou nesta linha (por espaço, em `localStorage` — ver
 * `contaPadrao` acima), nunca um cartão por padrão (compra no cartão é
 * lançamento legítimo, mas não é o que a linha assume sozinha ao montar,
 * mesmo vindo do histórico — rodada 1); sem histórico salvo (ou com histórico
 * em cartão), cai na primeira conta ativa que não é cartão. A escolha fica
 * VISÍVEL e trocável, e `limpar()` a preserva, como faz com `data` e `tipo`
 * (lançamento em lote). Sem NENHUMA conta ativa, a linha não desenha o
 * formulário: mostra uma mensagem de domínio com link para cadastrar conta
 * em Contas (ruling 4 da T24) — nunca manda `conta_id` indefinido.
 *
 * **Rodada 1 (achado Crítico):** `contaId` é REVALIDADO contra `contasAtivas`
 * toda vez que a lista muda, não só no primeiro render. Outro membro pode
 * arquivar/remover a conta escolhida enquanto a linha está aberta — o
 * Realtime (`useRealtimeSync.ts:9`) invalida `contas` ao vivo, `contasAtivas`
 * muda, e sem revalidação a linha continuaria mandando um `conta_id` que já
 * não existe (o banco não impede: a FK só reprova o INSERT se a conta for
 * apagada, não se só arquivada). Quando isso acontece, o default é
 * recalculado pela MESMA regra (`contaPadrao`) e um aviso curto de domínio
 * aparece (`role="status"`, "A conta X foi arquivada; escolhi Y"). Defesa em
 * profundidade: `tentarSalvar` também confere `contaId` contra `contasAtivas`
 * antes de gravar, e recusa (mesmo tratamento de campo inválido) se alguma
 * corrida deixou passar.
 *
 * SEM coluna de setor de propósito (achado #5 da revisão final): o gatilho
 * do banco já carimba o setor do autor sozinho
 * (`preencher_setor_da_transacao`, 0031), e `NovoGastoInput` não tem campo
 * `setor_id` — uma coluna aqui nunca poderia alterar o que é gravado. Uma
 * versão anterior desta task chegou a receber um prop `setores`/estado
 * `setorId` como scaffolding para isso, mas nenhum caller jamais passou
 * `setores` — puro código morto, removido nesta rodada (YAGNI).
 */
export function LinhaRapidaLancamento({ categorias, contas, aoCriar }: LinhaRapidaProps) {
  const { espacoId } = useEspacoAtivo();

  const [data, setData] = useState(hojeLocalISO());
  const [descricao, setDescricao] = useState('');
  const [categoriaId, setCategoriaId] = useState('');
  const [contaId, setContaId] = useState('');
  const [valor, setValor] = useState('');
  const [tipo, setTipo] = useState<TipoTransacao>('saida');
  const [pendente, setPendente] = useState(false);
  const [campoInvalido, setCampoInvalido] = useState<CampoInvalido | null>(null);
  // Rodada 1 (achado Crítico): aviso curto quando `contaId` deixa de ser
  // válida embaixo da pessoa (outro membro arquivou/removeu a conta) e a
  // linha recalcula o default sozinha. `null` = nada a avisar.
  const [avisoConta, setAvisoConta] = useState<string | null>(null);

  const descricaoRef = useRef<HTMLInputElement>(null);
  const valorRef = useRef<HTMLInputElement>(null);
  const categoriaRef = useRef<HTMLSelectElement>(null);
  const contaRef = useRef<HTMLSelectElement>(null);

  const ehEntrada = tipo === 'entrada';
  const categoriasDoTipo = categorias.filter((c) => c.tipo === (ehEntrada ? 'receita' : 'despesa'));

  // Contas arquivadas somem do seletor (elas já somem de toda lista padrão —
  // `AjustesPage`/`ContasPage` seguem a mesma regra).
  const contasAtivas = useMemo(() => contas.filter((c) => !c.arquivada), [contas]);

  // Default honesto (T24, ruling 2) + revalidação ao vivo (rodada 1, achado
  // Crítico): roda tanto no primeiro render (`contaId` vazio) quanto sempre
  // que `contasAtivas` muda e a conta ESCOLHIDA some dela (arquivada ou
  // removida por outro membro, via Realtime) — nos dois casos recalcula pela
  // MESMA regra (`contaPadrao`). Só fica quieto quando `contaId` continua
  // valendo: depois que a pessoa troca (ou que `gravarUltimaConta` roda), o
  // efeito não sobrescreve uma escolha que ainda existe.
  useEffect(() => {
    if (contasAtivas.length === 0) return; // sem conta nenhuma: o render cobre (ruling 4)
    const contaAindaValida = contaId !== '' && contasAtivas.some((c) => c.id === contaId);
    if (contaAindaValida) return;

    const novoId = contaPadrao(contasAtivas, lerUltimaConta(espacoId));
    if (contaId) {
      // Havia uma conta escolhida e ela SUMIU de `contasAtivas` -- não é o
      // primeiro render, é a corrida que o achado Crítico descreveu.
      const anterior = contas.find((c) => c.id === contaId);
      const nova = contasAtivas.find((c) => c.id === novoId);
      if (nova) setAvisoConta(mensagemContaSumiu(anterior, nova));
      setCampoInvalido((atual) => (atual === 'conta' ? null : atual));
    }
    setContaId(novoId);
  }, [contasAtivas, contaId, contas, espacoId]);

  function limpar() {
    setDescricao('');
    setCategoriaId('');
    setValor('');
    setPendente(false);
    setCampoInvalido(null);
    // `data`, `tipo` e `contaId` NÃO são limpos de propósito: lançamento em
    // lote — várias linhas do mesmo dia, do mesmo eixo (saída/entrada) e da
    // mesma conta seguidas.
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
    // Rodada 1 (achado Crítico): defesa em profundidade além do efeito de
    // revalidação acima -- confere `contaId` contra `contasAtivas` na hora de
    // gravar, não só confia que o efeito já rodou. Cobre a corrida em que
    // `contas` mudou e o Enter chega antes do efeito recalcular (o efeito só
    // reage DEPOIS do commit do render).
    if (!contaId || !contasAtivas.some((c) => c.id === contaId)) {
      setCampoInvalido('conta');
      contaRef.current?.focus();
      return;
    }

    aoCriar({
      valor: valorNum,
      descricao: descricao.trim(),
      categoria_id: categoriaId,
      conta_id: contaId,
      data,
      tipo,
      ...(pendente ? { pendente: true } : {}),
    });
    gravarUltimaConta(espacoId, contaId);

    setAvisoConta(null);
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

  // Ruling 4 (T24): sem NENHUMA conta ativa não há onde gravar — a linha não
  // desenha o formulário (nunca manda `conta_id` indefinido), e mostra uma
  // mensagem de domínio com o link que resolve, para a página de Contas.
  if (contasAtivas.length === 0) {
    return (
      <div
        data-linha-rapida-lancamento
        className="flex flex-wrap items-center gap-2 rounded-glass-sm border-t-2 border-accent bg-accent-soft p-3 text-sm text-text-secondary"
      >
        <span aria-hidden>🏦</span>
        <p>
          Nenhuma conta ativa para lançar. Cadastre uma em{' '}
          <Link
            to={paths.empresaContas}
            className="font-medium text-accent-strong underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
          >
            Contas
          </Link>
          .
        </p>
      </div>
    );
  }

  return (
    <div
      data-linha-rapida-lancamento
      className="flex flex-wrap items-end gap-3 rounded-glass-sm border-t-2 border-accent bg-accent-soft p-3"
    >
      {avisoConta && (
        // Rodada 1 (achado Crítico): "status", não "alert" -- é um aviso da
        // correção automática que a própria linha já fez, não algo que
        // bloqueia a pessoa. `w-full` força quebra de linha no flex-wrap sem
        // mexer no layout dos campos abaixo.
        <p role="status" className="w-full text-xs font-medium text-warning">
          {avisoConta}
        </p>
      )}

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
        <label htmlFor="linha-rapida-conta" className="text-sm font-medium text-text-secondary">
          Conta
        </label>
        <select
          id="linha-rapida-conta"
          ref={contaRef}
          aria-label="Conta"
          value={contaId}
          onChange={(e) => {
            setContaId(e.target.value);
            setAvisoConta(null); // a pessoa assumiu o controle -- o aviso da correção automática não se aplica mais
          }}
          onKeyDown={aoTeclar}
          className={cn(
            'h-11 min-w-36 rounded-control border bg-surface px-3 text-text-primary outline-none',
            'focus:bg-surface-strong focus:ring-2 focus:ring-accent/40',
            campoInvalido === 'conta' ? 'border-negative focus:border-negative' : 'border-border-glass focus:border-accent',
          )}
        >
          {contasAtivas.map((c) => (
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
