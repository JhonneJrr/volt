import { useId, useState } from 'react';
import { Check } from 'lucide-react';
import { Button, Input, cn } from '../../../components/ui';
import { mensagemDoBanco } from '../../../lib/onboarding';
import { ESCOPOS, PERMISSOES, ROTULO_ESCOPO, ROTULO_PERMISSAO } from '../../../lib/permissoes';
import type { Escopo, Permissao } from '../../../lib/permissoes';
import type { Cargo, EntradaDeCargo } from '../../../lib/services/hierarquia';

export interface EditorDeCargoProps {
  /** O cargo sendo editado. Trocar de cargo troca a `key` no chamador — este
   *  componente não precisa reagir a `cargo` mudando embaixo dele. */
  cargo: Cargo;
  /** Assíncrona de propósito (achado Importante 6 da revisão da Task 7): o
   *  editor precisa saber se a mutação FALHOU para mostrar erro, não só
   *  disparar e esquecer. Rejeitar propaga para o `catch` deste componente. */
  aoSalvar: (entrada: EntradaDeCargo) => Promise<void>;
  salvando: boolean;
  /** "Duplicar" (mockup `aba-hierarquia.html:120`) — cria um cargo novo com o
   *  MESMO escopo/permissões deste, para o admin ajustar a partir dali em vez
   *  de montar a matriz do zero. Também assíncrona, mesmo motivo de `aoSalvar`. */
  aoDuplicar: () => Promise<void>;
  duplicando: boolean;
  /**
   * Menor nível que ESTE usuário pode atribuir. 1 para o dono; `meuNivel + 1`
   * para quem gere cargos por delegação — a policy `cargos_insert`/`_update`
   * (0045) exige `nivel > meu_nivel`, e oferecer o que o RLS recusaria é o
   * mesmo defeito de "+ Novo oferecido a quem o RLS recusa" que esta tela já
   * evita no recorte de leitura.
   */
  nivelMinimo: number;
  /**
   * Os verbos que ESTE usuário pode atribuir a outro cargo. `null` para o
   * dono (sem restrição — ele nunca precisou de mirror aqui). Para quem gere
   * cargos por delegação, os PRÓPRIOS verbos: a policy `cargos_insert`/
   * `_update` (0045) exige `permissoes <@ verbos_do_meu_cargo`, e um
   * checkbox que marca um verbo fora do alcance de quem edita seria
   * recusado pelo RLS no Salvar seguinte — a mesma classe de "oferece o que
   * o servidor recusa" que o `nivelMinimo` acima já evita no outro eixo
   * (achado Critical da revisão da Task 7: faltava este terceiro eixo).
   */
  permissoesPermitidas: Permissao[] | null;
  /**
   * Os escopos que ESTE usuário pode atribuir a outro cargo. `null` para o
   * dono (sem restrição). Para quem gere cargos por delegação, os que não são
   * mais largos que o dele (`escoposAoAlcance`, em `lib/permissoes.ts`) — a
   * policy `cargos_insert`/`_update` (0047) exige
   * `rank_escopo(escopo) <= rank_escopo(meu_escopo_de_cargo(espaco_id))`.
   *
   * É o mesmo mirror de `permissoesPermitidas` acima, no eixo que faltava:
   * antes da 0047 este editor oferecia os TRÊS radios a qualquer um, e um
   * gerente que só vê o próprio setor podia alargar um cargo subordinado até
   * "toda a empresa" — quem ocupasse aquele cargo passava a ver transação que
   * o próprio gerente nunca viu (achado Critical da revisão final).
   */
  escoposPermitidos: Escopo[] | null;
}

/**
 * Divergência 4 do plano (brief da Task 7, seção 5): `anexar_nota` é o único
 * dos 7 verbos SEM ponto de aplicação real — a Edge Function `ler-nota` é
 * chamada por qualquer pessoa logada, sem checar cargo nenhum. Desmarcar este
 * checkbox NÃO impede ninguém de fotografar nota hoje. Isso precisa estar
 * escrito NA TELA, não só no código (`lib/permissoes.ts` já documenta o
 * porquê) — daí este aviso, e o teste que o cobra.
 */
const AVISO_ANEXAR_NOTA =
  'Ainda sem controle no banco: qualquer pessoa logada consegue anexar nota hoje, mesmo com este item desmarcado.';

/** Alvo tocável do próprio design system (`AddContaDialog.tsx`), com o campo
 *  de RÁDIO/CHECKBOX escondido (`sr-only`) e o `<label>` como caixa clicável
 *  de verdade — é o `<label>`, não o `<input>` cru, que `medirAlvosTocaveis`
 *  mede quando o input tem caixa colapsada de propósito (brief da Task 7,
 *  seção 3). */
const CLASSE_LINHA = cn(
  'flex min-h-11 cursor-pointer items-center gap-2.5 rounded-glass-sm border px-3.5 py-2.5',
  'transition-colors duration-[var(--duration-fast)] ease-glass',
  'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent has-[:focus-visible]:outline-offset-2',
);

function LinhaEscopo({
  valor,
  marcado,
  desabilitado,
  aoEscolher,
}: {
  valor: Escopo;
  marcado: boolean;
  /** Mais largo que o escopo de quem edita (achado Critical da revisão final)
   *  — a 0047 recusaria no Salvar. `disabled` no `<input>` nativo já impede a
   *  escolha; a opacidade é só o sinal visual, mesmo padrão de
   *  `LinhaPermissao`. */
  desabilitado?: boolean;
  aoEscolher: () => void;
}) {
  return (
    <label
      title={desabilitado ? 'Fora do seu alcance: você mesmo não vê tudo isso.' : undefined}
      className={cn(
        CLASSE_LINHA,
        'flex-1 min-w-[220px]',
        // Só `opacity-50`, pela mesma razão de `LinhaPermissao`: `cn()` deste
        // projeto não faz merge, e uma classe de cursor por fora não venceria
        // o `cursor-pointer` da base.
        desabilitado && 'opacity-50',
        marcado
          ? 'border-accent bg-accent-soft text-accent-strong'
          : 'border-border-glass bg-surface text-text-secondary hover:bg-surface-hover',
      )}
    >
      <input type="radio" checked={marcado} disabled={desabilitado} onChange={aoEscolher} className="sr-only" />
      <span
        aria-hidden
        className={cn(
          'flex size-4 shrink-0 items-center justify-center rounded-pill border-2',
          marcado ? 'border-accent-strong bg-accent-strong' : 'border-border-glass-strong',
        )}
      >
        {marcado && <span className="size-1.5 rounded-pill bg-white" />}
      </span>
      <span className="text-sm">{ROTULO_ESCOPO[valor]}</span>
    </label>
  );
}

function LinhaPermissao({
  valor,
  marcado,
  desabilitado,
  aoAlternar,
}: {
  valor: Permissao;
  marcado: boolean;
  /** Fora do alcance de quem edita (achado Critical da revisão da Task 7) —
   *  verbo que ULTRAPASSA os que o próprio editor tem. `disabled` no
   *  `<input>` nativo já impede o toggle (nem precisa checar no `onChange`);
   *  a opacidade é só o sinal visual de que a caixa não responde. */
  desabilitado?: boolean;
  aoAlternar: (marcado: boolean) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label
        title={desabilitado ? 'Fora do seu alcance: você não tem este verbo.' : undefined}
        className={cn(
          CLASSE_LINHA,
          // Só `opacity-50` — nada de `cursor-*` aqui: `CLASSE_LINHA` já
          // fixa `cursor-pointer`, e `cn()` deste projeto não faz merge
          // (mesma armadilha do CLAUDE.md); uma classe de cursor por fora
          // não teria garantia de vencer a da base.
          desabilitado && 'opacity-50',
          marcado
            ? 'border-accent bg-accent-soft text-text-primary'
            : 'border-border-glass bg-surface text-text-primary hover:bg-surface-hover',
        )}
      >
        <input
          type="checkbox"
          checked={marcado}
          disabled={desabilitado}
          onChange={(e) => aoAlternar(e.target.checked)}
          className="sr-only"
        />
        <span
          aria-hidden
          className={cn(
            'flex size-4 shrink-0 items-center justify-center rounded-[4px] border-2',
            marcado ? 'border-accent-strong bg-accent-strong text-white' : 'border-border-glass-strong',
          )}
        >
          {marcado && <Check size={12} strokeWidth={3} />}
        </span>
        <span className="text-sm">{ROTULO_PERMISSAO[valor]}</span>
      </label>
      {valor === 'anexar_nota' && (
        <p className="pl-[34px] text-xs leading-snug text-text-muted">{AVISO_ANEXAR_NOTA}</p>
      )}
    </div>
  );
}

/**
 * O editor de UM cargo (mockup `aba-hierarquia.html`, painel "Cargos") — nome,
 * o que ele vê (escopo, escolha única) e o que ele pode fazer (permissões,
 * múltipla escolha). `aoSalvar` recebe os três campos sempre preenchidos
 * (nunca omitidos): diferente da criação inline de `DialogoCriarFuncionario`
 * (que deixa o banco aplicar o default), aqui o admin está editando um cargo
 * que já existe — omitir um campo em `atualizarCargo` significaria "não mexe
 * nele", que não é a intenção de quem preencheu o formulário inteiro.
 */
export function EditorDeCargo({
  cargo,
  aoSalvar,
  salvando,
  aoDuplicar,
  duplicando,
  nivelMinimo,
  permissoesPermitidas,
  escoposPermitidos,
}: EditorDeCargoProps) {
  const idNome = useId();
  const idNivel = useId();
  const [nome, setNome] = useState(cargo.nome);
  const [escopo, setEscopo] = useState<Escopo>(cargo.escopo);
  const [nivel, setNivel] = useState(cargo.nivel);
  const [permissoes, setPermissoes] = useState<ReadonlySet<Permissao>>(() => new Set(cargo.permissoes));
  // Falha em silêncio é a assinatura desta fase (brief da Task 7) — achado
  // Importante 6 da revisão: `aoSalvar`/`aoDuplicar` eram disparadas com
  // `void` no chamador e uma rejeição virava unhandled rejection, sem texto
  // nenhum na tela. `erro`/`salvo` vivem AQUI (não no chamador) para reiniciar
  // sozinhos ao trocar de cargo — o `key={cargo.id}` do chamador remonta este
  // componente inteiro.
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);

  function limparFeedback() {
    if (erro) setErro(null);
    if (salvo) setSalvo(false);
  }

  function alternarPermissao(valor: Permissao, marcado: boolean) {
    limparFeedback();
    setPermissoes((atual) => {
      const proximo = new Set(atual);
      if (marcado) proximo.add(valor);
      else proximo.delete(valor);
      return proximo;
    });
  }

  async function salvar() {
    setErro(null);
    setSalvo(false);
    try {
      await aoSalvar({ nome, escopo, nivel, permissoes: PERMISSOES.filter((p) => permissoes.has(p)) });
      setSalvo(true);
    } catch (e) {
      setErro(mensagemDoBanco(e));
    }
  }

  async function duplicar() {
    setErro(null);
    setSalvo(false);
    try {
      await aoDuplicar();
    } catch (e) {
      setErro(mensagemDoBanco(e));
    }
  }

  const nomeMudou = nome.trim() !== cargo.nome;
  const escopoMudou = escopo !== cargo.escopo;
  const permissoesMudaram =
    permissoes.size !== cargo.permissoes.length || cargo.permissoes.some((p) => !permissoes.has(p));
  const nivelMudou = nivel !== cargo.nivel;
  const hasMudanca = nomeMudou || escopoMudou || permissoesMudaram || nivelMudou;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-xs flex-1">
          <Input
            id={idNome}
            label="Nome do cargo"
            value={nome}
            onChange={(e) => {
              limparFeedback();
              setNome(e.target.value);
            }}
          />
        </div>
        <div className="w-32">
          <Input
            id={idNivel}
            type="number"
            min={nivelMinimo}
            label="Grau"
            hint="1 é o mais forte. Um cargo só mexe em graus maiores que o dele."
            value={String(nivel)}
            onChange={(e) => {
              limparFeedback();
              setNivel(Number(e.target.value));
            }}
          />
        </div>
        <Button type="button" variant="ghost" onClick={() => void duplicar()} disabled={duplicando}>
          {duplicando ? 'Duplicando…' : 'Duplicar'}
        </Button>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-xs font-semibold tracking-wide text-text-muted uppercase">
          O que ela vê
        </legend>
        <div className="flex flex-wrap gap-2">
          {ESCOPOS.map((valor) => (
            <LinhaEscopo
              key={valor}
              valor={valor}
              marcado={escopo === valor}
              // `null` (dono) nunca desabilita nada. Para quem edita por
              // delegação, um escopo mais largo que o dele fica desabilitado —
              // mirror da perna de escopo da 0047.
              desabilitado={escoposPermitidos !== null && !escoposPermitidos.includes(valor)}
              aoEscolher={() => {
                limparFeedback();
                setEscopo(valor);
              }}
            />
          ))}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-xs font-semibold tracking-wide text-text-muted uppercase">
          O que ela pode fazer
        </legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {PERMISSOES.map((valor) => (
            <LinhaPermissao
              key={valor}
              valor={valor}
              marcado={permissoes.has(valor)}
              // `null` (dono) nunca desabilita nada. Para quem edita por
              // delegação, um verbo fora dos MEUS próprios verbos fica
              // desabilitado — mirror completo da 0045 (achado Critical).
              desabilitado={permissoesPermitidas !== null && !permissoesPermitidas.includes(valor)}
              aoAlternar={(marcado) => alternarPermissao(valor, marcado)}
            />
          ))}
        </div>
      </fieldset>

      <div className="flex items-center justify-end gap-3">
        {erro && (
          <p role="alert" className="text-sm text-negative">
            {erro}
          </p>
        )}
        {salvo && !erro && (
          <p className="text-sm text-positive" role="status">
            Cargo salvo.
          </p>
        )}
        <Button type="button" onClick={() => void salvar()} disabled={salvando || !hasMudanca}>
          {salvando ? 'Salvando…' : 'Salvar'}
        </Button>
      </div>
    </div>
  );
}
