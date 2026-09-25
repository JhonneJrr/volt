import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { Copy } from 'lucide-react';
import { Button, Input } from '../../../components/ui';
import { mensagemDoBanco } from '../../../lib/onboarding';
import { PERMISSOES } from '../../../lib/permissoes';
import type { Escopo, Permissao } from '../../../lib/permissoes';
import type { Cargo, EntradaDeCargo } from '../../../lib/services/hierarquia';
import { MatrizDoCargo, StepperDeGrau } from './CamposDeCargo';

export interface EditorDeCargoProps {
  /** O cargo sendo editado. Trocar de cargo troca a `key` no chamador — este
   *  componente não precisa reagir a `cargo` mudando embaixo dele. */
  cargo: Cargo;
  /** Assíncrona de propósito (achado Importante 6 da revisão da Task 7): o
   *  editor precisa saber se a mutação FALHOU para mostrar erro, não só
   *  disparar e esquecer. Rejeitar propaga para o `catch` deste componente. */
  aoSalvar: (entrada: EntradaDeCargo) => Promise<void>;
  salvando: boolean;
  /** "Duplicar" — cria um cargo novo com o MESMO escopo/permissões deste, para
   *  o admin ajustar a partir dali em vez de montar a matriz do zero. Também
   *  assíncrona, mesmo motivo de `aoSalvar`. */
  aoDuplicar: () => Promise<void>;
  duplicando: boolean;
  /**
   * Menor nível que ESTE usuário pode atribuir. 1 para o dono; `meuNivel + 1`
   * para quem gere cargos por delegação — a policy `cargos_insert`/`_update`
   * (0045) exige `nivel > meu_nivel`, e oferecer o que o RLS recusaria é o
   * mesmo defeito de "+ Novo oferecido a quem o RLS recusa" que esta tela já
   * evita no recorte de leitura.
   *
   * ⚠️ Ele governa DUAS coisas agora: o `min` do campo (que continua um
   * `<input type="number">` de verdade, ver o docblock do `Stepper`) e o
   * `disabled` do botão "mais forte" do stepper. Um stepper sem esse
   * `disabled` seria um caminho novo para pedir ao servidor o que ele nega.
   */
  nivelMinimo: number;
  /**
   * Os verbos que ESTE usuário pode atribuir a outro cargo. `null` para o
   * dono (sem restrição). Para quem gere cargos por delegação, os PRÓPRIOS
   * verbos: a policy `cargos_insert`/`_update` (0045) exige `permissoes <@
   * verbos_do_meu_cargo`, e um checkbox que marca um verbo fora do alcance de
   * quem edita seria recusado pelo RLS no Salvar seguinte.
   */
  permissoesPermitidas: Permissao[] | null;
  /**
   * Os escopos que ESTE usuário pode atribuir a outro cargo. `null` para o
   * dono (sem restrição). Para quem gere cargos por delegação, os que não são
   * mais largos que o dele (`escoposAoAlcance`, em `lib/permissoes.ts`) — a
   * policy `cargos_insert`/`_update` (0047) exige
   * `rank_escopo(escopo) <= rank_escopo(meu_escopo_de_cargo(espaco_id))`.
   */
  escoposPermitidos: Escopo[] | null;
  /**
   * O que mais entra no RODAPÉ FIXO, abaixo de Salvar/Duplicar — hoje só o
   * "Apagar cargo" de `PainelDeCargo`, com a consequência escrita ao lado.
   *
   * Existe porque o canvas (`PainelCargo.dc.html:130-146`) desenha UM rodapé
   * com as três ações, e apagar é do PAINEL (autoridade e diálogo de
   * confirmação vivem lá), não do editor. Sem o slot seriam dois rodapés
   * empilhados, ou a régua de apagar mudaria de casa — e ela não pode: o
   * espelho de `cargos_delete` é calculado uma vez em `HierarquiaPage`.
   */
  rodapeExtra?: ReactNode;
  /** Os cargos que quem olha enxerga (`cargosVisiveis`), para "Copiar
   *  permissões de outro cargo". O próprio cargo sai aqui. */
  cargosParaCopiar?: readonly Cargo[];
}

/**
 * O editor de UM cargo — nome, grau, o que ele vê (escopo, escolha única) e o
 * que ele pode fazer (a matriz B de permissões, uma linha por módulo).
 * `aoSalvar` recebe os quatro campos sempre preenchidos (nunca omitidos):
 * diferente da criação inline de
 * `DialogoCriarFuncionario` (que deixa o banco aplicar o default), aqui o admin
 * está editando um cargo que já existe — omitir um campo em `atualizarCargo`
 * significaria "não mexe nele", que não é a intenção de quem preencheu o
 * formulário inteiro.
 *
 * ── A FORMA VEM DO CANVAS APROVADO (`PainelCargo.dc.html`, 29/08) ──────────
 * O dono reprovou o painel anterior ("sem sentido e todo mal feito"). O que
 * mudou, na ordem do quadro:
 *
 *  1. **Nome em largura inteira** — era um campo de `max-w-xs` dividindo a
 *     linha com o Grau e com "Duplicar", os três brigando por espaço num
 *     painel de 384px. ⚠️ Desde a matriz B (24/09), Nome e Grau vivem numa
 *     grade de DUAS colunas que só se forma com largura de contêiner
 *     (`@2xl`, a folha de 1120px); abaixo disso eles voltam a empilhar, cada
 *     um em largura inteira — ver o bloco 1/2 no JSX abaixo.
 *  2. **Grau na MESMA grade, como stepper de 44px** — o número era um
 *     `<input type="number">` de 128px com os spinners minúsculos do
 *     navegador. Continua sendo um input de verdade (ver `min` abaixo), agora
 *     ladeado por dois alvos de dedo.
 *  3. **"O que ela vê" com a opção ATIVA destacada** — as três eram caixas
 *     bordadas idênticas, e a marcada só se distinguia de perto.
 *  4. **"O que ela pode fazer" em DOIS GRUPOS**, sem textos de ajuda
 *     espalhados no meio (só sobrou o de `anexar_nota`, que é correção de
 *     promessa falsa, não ajuda). ⚠️ Desde a matriz B (24/09, ver abaixo), os
 *     dois grupos viraram `MatrizDoCargo` — uma linha por módulo, com o "Ver"
 *     de um lado e as ações do outro; a ação nasce ao ligar o "Ver".
 *  5. **Salvar/Duplicar num rodapé FIXO**, com "Apagar" pequeno ao lado da
 *     consequência escrita (via `rodapeExtra`).
 *
 * ── AS PEÇAS 2, 3 e 4 MORAM EM `CamposDeCargo.tsx` ─────────────────────────
 * O diálogo de "criar cargo em uma etapa" (redesign B, `CriarCargo.dc.html`)
 * desenha os MESMOS blocos — hoje a matriz B, uma linha por módulo (ver o
 * bloco abaixo) — porque a `desabilitado` deles é o mirror das policies de
 * outorga (0045/0047), e duas cópias de uma regra dessas divergem em
 * silêncio.
 *
 * ── A MATRIZ B (24/09, spec 2026-09-24-tela-de-cargo-folha) ────────────────
 * As peças 3 e 4 viraram UMA: `MatrizDoCargo`, uma linha por módulo, com o
 * escopo dentro da linha de Lançamentos. Nome e grau ficam lado a lado quando
 * o contêiner tem largura (a folha de 1120px) e empilham quando não tem.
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
  rodapeExtra,
  cargosParaCopiar = [],
}: EditorDeCargoProps) {
  const idNome = useId();
  const idNivel = useId();
  const [nome, setNome] = useState(cargo.nome);
  const [escopo, setEscopo] = useState<Escopo>(cargo.escopo);
  const [nivel, setNivel] = useState(cargo.nivel);
  const [permissoes, setPermissoes] = useState<ReadonlySet<Permissao>>(() => new Set(cargo.permissoes));
  // Falha em silêncio é a assinatura desta fase — achado Importante 6 da
  // revisão: `aoSalvar`/`aoDuplicar` eram disparadas com `void` no chamador e
  // uma rejeição virava unhandled rejection, sem texto nenhum na tela.
  // `erro` vive AQUI (não no chamador) para reiniciar sozinho ao trocar de
  // cargo — o `key={cargo.id}` do chamador remonta este componente.
  const [erro, setErro] = useState<string | null>(null);
  // Achado 2 da revisão final de branch inteiro (Task 7): a Task 6 removeu a
  // pill visível "Cargo salvo." confiando no toast, mas o toast vive FORA do
  // `role="dialog" aria-modal="true"` deste painel -- leitor de tela
  // tipicamente suprime conteúdo fora do modal focado. `anuncioSucesso`
  // reintroduz só a confirmação para quem usa AT, sem caixa visível
  // nenhuma (`sr-only`), sem repetir o texto para quem enxerga.
  const [anuncioSucesso, setAnuncioSucesso] = useState(false);
  // Achado A2 da onda final: o aviso da cópia ("… copiadas — ainda não
  // gravadas.") sobrevivia a um "Salvar alterações" bem-sucedido, porque este
  // componente não remonta (`key={cargo.id}` no chamador não muda ao salvar).
  // Este contador sobe a cada salvamento OK e desce como prop para a matriz,
  // que só mostra o aviso se a geração atual for a mesma em que ele nasceu.
  const [geracaoSalva, setGeracaoSalva] = useState(0);

  function limparFeedback() {
    if (erro) setErro(null);
    if (anuncioSucesso) setAnuncioSucesso(false);
  }

  function definirPermissoes(proximo: ReadonlySet<Permissao>) {
    limparFeedback();
    setPermissoes(proximo);
  }

  /**
   * O stepper (`StepperDeGrau`, em `CamposDeCargo.tsx`) já pergunta ao piso
   * antes de oferecer o clique — `nivelMinimo` é o MESMO espelho da 0045 que o
   * `min` do input carrega. Aqui só sobra limpar o feedback de erro.
   */
  function ajustarNivel(proximo: number) {
    limparFeedback();
    setNivel(proximo);
  }

  async function salvar() {
    setErro(null);
    try {
      await aoSalvar({ nome, escopo, nivel, permissoes: PERMISSOES.filter((p) => permissoes.has(p)) });
      setAnuncioSucesso(true);
      setGeracaoSalva((g) => g + 1);
    } catch (e) {
      setErro(mensagemDoBanco(e));
    }
  }

  async function duplicar() {
    setErro(null);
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
    <div className="@container flex flex-col gap-[18px]">
      <div className="grid grid-cols-1 gap-[18px] @2xl:grid-cols-[minmax(0,1fr)_auto] @2xl:items-end">
        {/* 1. Nome — largura inteira abaixo de @2xl; ao lado do Grau a partir
            dali (grade de duas colunas logo abaixo). */}
        <Input
          id={idNome}
          label="Nome do cargo"
          value={nome}
          onChange={(e) => {
            limparFeedback();
            setNome(e.target.value);
          }}
        />

        {/* 2. Grau — na mesma grade, stepper de 44px. */}
        <div>
          <div className="mb-1.5 flex flex-wrap items-baseline gap-2">
            <label htmlFor={idNivel} className="text-sm font-medium text-text-secondary">
              Grau
            </label>
            <span className="text-[11px] text-text-muted">1 é o mais forte</span>
          </div>
          <StepperDeGrau
            id={idNivel}
            nivel={nivel}
            min={nivelMinimo}
            aoMudar={ajustarNivel}
            ladoDireito={
              <p className="min-w-[10rem] flex-1 text-[11px] leading-relaxed text-text-muted">
                Este cargo só mexe em quem tem grau maior que {nivel}.
              </p>
            }
          />
        </div>
      </div>

      {/* 3. O que ela vê e o que ela pode fazer — a matriz B. */}
      <MatrizDoCargo
        escopo={escopo}
        escoposPermitidos={escoposPermitidos}
        aoEscolherEscopo={(valor) => {
          limparFeedback();
          setEscopo(valor);
        }}
        permissoes={permissoes}
        permissoesPermitidas={permissoesPermitidas}
        aoDefinirPermissoes={definirPermissoes}
        cargosParaCopiar={cargosParaCopiar.filter((c) => c.id !== cargo.id)}
        geracaoSalva={geracaoSalva}
      />

      {/* 5. O rodapé FIXO. `sticky bottom-0` dentro do painel (que é o
          container de rolagem) — a ação principal não fica a uma rolagem de
          distância depois de nove caixas de permissão. `bg-surface-strong` é o
          mesmo fundo do painel: sem ele o conteúdo passaria visível por baixo. */}
      <div className="sticky bottom-0 -mb-1 flex flex-col gap-2.5 border-t border-border-glass bg-surface-strong pt-3.5 pb-1">
        <div className="flex gap-2">
          <Button type="button" className="flex-1" onClick={() => void salvar()} disabled={salvando || !hasMudanca}>
            {salvando ? 'Salvando…' : 'Salvar alterações'}
          </Button>
          <Button type="button" variant="secondary" onClick={() => void duplicar()} disabled={duplicando}>
            <Copy size={13} aria-hidden />
            {duplicando ? 'Duplicando…' : 'Duplicar'}
          </Button>
        </div>

        {erro && (
          <p role="alert" className="text-sm text-negative">
            {erro}
          </p>
        )}
        {anuncioSucesso && (
          <p role="status" className="sr-only">
            Cargo salvo.
          </p>
        )}
        {rodapeExtra}
      </div>
    </div>
  );
}
