import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import { Info } from 'lucide-react';
import { Button, CLASSE_SELECT_VIDRO, GlassCard, Input, InputMoeda } from '../../../components/ui';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { useDefinirParametrosFiscais, useParametrosFiscais, usePreviaFiscal } from '../../../lib/hooks';
import { ehTabelaAusente } from '../../../lib/tabelaAusente';
import {
  agruparTributos,
  formatarAliquota,
  rotuloRecolhimento,
  rotuloTributo,
  vigenciaEmVigor,
  type LinhaDeTributo,
} from '../../../lib/fiscal';
import { formatBRL, formatData, hojeLocalISO, parseValorBRL } from '../../../lib/format';
import type { ParametroFiscal, TributoApurado, ValoresFiscais } from '../../../lib/services/fiscal';
import { RodapeTributosDaPrevia } from '../components/RodapeTributosDaPrevia';
import { RotuloDeMicroprocesso } from '../components/RotuloDeMicroprocesso';

/**
 * `/empresa/perfil/fiscal` (fase Fiscal, microprocesso `11.1`, T10) — a
 * PRIMEIRA tela da fase: o contador informa o regime tributário da empresa.
 * Sub-rota de Perfil, NÃO aba nova (§8.1) — parametrização fiscal é ato do
 * contador, não rotina diária: sem lista, sem filtro por período.
 * `itensDeNavegacao.ts` fica INTOCADO.
 *
 * Spec: `docs/superpowers/specs/2026-09-07-fiscal-design.md` §5.3, §8.1, §8.3,
 * §8.4. Direção (`impeccable`): página QUIETA — tokens existentes, `GlassCard
 * cartao-terminal`, `RotuloDeMicroprocesso`. A ÚNICA cor é o aviso da reforma
 * e o estado "sem parâmetros", os dois em `text-warning` com borda tracejada.
 * Nenhum selo colorido por regime.
 *
 * ── A ordem da tela, e por quê ───────────────────────────────────────────────
 * 1. Aviso da reforma, permanente — escolhido pelo `regime` da vigência EM
 *    VIGOR (nunca os dois ao mesmo tempo, §8.4).
 * 2. A vigência em vigor (`vigenciaEmVigor`, T1, contra `hojeLocalISO()`).
 * 3. O histórico, em `<details>` recolhido, mais antigo → mais novo — que diz
 *    que vigência NÃO SE EDITA (§3.4): corrigir é criar uma vigência nova.
 * 4. O formulário de vigência nova, com "Duplicar para a competência
 *    seguinte" (§5.3) — pré-preenche com a vigência atual e a data no
 *    primeiro dia do mês seguinte, mas NÃO submete sozinho.
 * 5. O bloco "Simular" (`previa_fiscal`, `usePreviaFiscal`) com os valores
 *    JÁ DIGITADOS no formulário, antes de gravar — carimba "simulação —
 *    nenhuma vigência foi criada" ao lado do resultado.
 *
 * ── Nenhuma checagem de permissão do lado do app ─────────────────────────────
 * Quem decide é o banco. Sem o verbo `parametrizar_fiscal`, `select` sob RLS
 * FILTRA (não levanta) e `useParametrosFiscais` volta `[]` — a tela mostra o
 * MESMO estado vazio de "nenhuma vigência ainda", nunca um campo cinza. Se o
 * formulário for enviado mesmo assim, a RPC recusa com `42501`, traduzido por
 * `traduzirErroFiscal` (já encadeado nos hooks de T8).
 *
 * ── A conta não é reimplementada aqui ────────────────────────────────────────
 * O bloco Simular chama `previaFiscal` (a RPC) — nada é somado ou multiplicado
 * neste arquivo. A apresentação do resultado reusa as puras de `lib/fiscal.ts`
 * (T1) e o rodapé bruto/retenções/líquido de `RodapeTributosDaPrevia` (T9) —
 * ver o docblock daquele componente para o motivo de ele ser compartilhado.
 */
export function FiscalPage() {
  const { espacoId } = useEspacoAtivo();
  const parametros = useParametrosFiscais(espacoId);
  const definir = useDefinirParametrosFiscais(espacoId);
  const simular = usePreviaFiscal();

  const lista = parametros.data ?? [];
  const tabelaAusente = parametros.isError && ehTabelaAusente(parametros.error);
  const vigenciaAtual = vigenciaEmVigor(lista, hojeLocalISO());
  // Mais antigo primeiro no histórico -- `listarParametrosFiscais` devolve
  // mais recente primeiro (T7), então aqui é sempre o espelho.
  const historico = [...lista].reverse();

  const [form, setForm] = useState<FormularioFiscal>(FORM_VAZIO);
  const formId = useId();

  // Fora do `FormularioFiscal`/fora do `<form>` (achado Important 2 da
  // revisão): o bloco Simular é outro caso de uso -- leitura por RPC, ação
  // própria --, e viver dentro do `<form>` de gravar fazia um Enter em
  // qualquer um destes dois campos disparar a submissão IMPLÍCITA do
  // formulário (`parametros_fiscais` é selada e append-only: a gravação é
  // irreversível). Extraído, "Duplicar" também para de apagar o que estava
  // digitado aqui -- de graça, era o Minor que a revisão apontou junto.
  const [valorSimulado, setValorSimulado] = useState('');
  const [dataSimulada, setDataSimulada] = useState(hojeLocalISO());

  // R8: fora do Simples, PIS/COFINS nascem em "0" (visível), NUNCA em branco --
  // o `check` de coerência do banco recusa os dois nulos fora do Simples, e um
  // campo vazio que reza é o defeito que a spec nomeia. Só toca os campos
  // ainda intocados (string vazia), nunca sobrescreve o que o contador digitou.
  useEffect(() => {
    if (form.regime === '' || form.regime === 'simples_nacional') return;
    setForm((f) => ({
      ...f,
      pis_aliquota: f.pis_aliquota === '' ? '0' : f.pis_aliquota,
      cofins_aliquota: f.cofins_aliquota === '' ? '0' : f.cofins_aliquota,
    }));
  }, [form.regime]);

  function duplicarParaCompetenciaSeguinte() {
    if (!vigenciaAtual) return;
    setForm(formularioDaVigencia(vigenciaAtual, primeiroDiaDoMesSeguinte(vigenciaAtual.vigencia_inicio)));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (espacoId === null || form.regime === '') return;
    definir.mutate(
      {
        espaco_id: espacoId,
        vigencia_inicio: form.vigencia_inicio,
        regime: form.regime,
        valores: montarValores(form),
      },
      {
        // Os dois campos do Simular (e o resultado da última simulação) NÃO
        // fazem mais parte de `FormularioFiscal` desde a rodada anterior de
        // conserto -- por isso `setForm(FORM_VAZIO)` sozinho já não os
        // limpava, e a tela mantinha valor/data/resultado velhos na tela
        // depois de gravar uma vigência nova (achado da re-revisão: resíduo
        // visual, não informação falsa -- o carimbo continuava certo para
        // aquele resultado, mas era de uma simulação que já não corresponde
        // aos parâmetros recém-gravados). `simular.reset()` (TanStack Query)
        // limpa `simular.data` junto.
        onSuccess: () => {
          setForm(FORM_VAZIO);
          setValorSimulado('');
          setDataSimulada(hojeLocalISO());
          simular.reset();
        },
      },
    );
  }

  function handleSimular() {
    if (espacoId === null || form.regime === '' || valorSimulado.trim() === '') return;
    const total = parseValorBRL(valorSimulado);
    if (!Number.isFinite(total) || total <= 0) return;
    simular.mutate({
      espaco_id: espacoId,
      parametros: montarValores(form),
      base_por_titulo: null,
      total,
      cliente_id: null,
      data: dataSimulada || hojeLocalISO(),
    });
  }

  return (
    <div data-fiscal className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6 lg:p-8">
      <RotuloDeMicroprocesso codigo="11.1" texto="parâmetros fiscais" />

      {vigenciaAtual ? <AvisoDaReforma regime={vigenciaAtual.regime} /> : null}

      {parametros.isPending ? (
        <GlassCard className="cartao-terminal" role="status" aria-live="polite">
          <span className="sr-only">Carregando os parâmetros fiscais…</span>
          <div className="h-24 animate-pulse rounded-glass-sm bg-surface-sunken" />
        </GlassCard>
      ) : parametros.isError && lista.length === 0 ? (
        <GlassCard className="cartao-terminal">
          <p role="alert" className="text-sm text-negative">
            {tabelaAusente
              ? 'Esta área ainda não foi publicada nesta empresa. Fale com quem cuida do sistema.'
              : 'Não consegui carregar os parâmetros fiscais agora.'}
          </p>
        </GlassCard>
      ) : vigenciaAtual ? (
        <VigenciaEmVigorCard vigencia={vigenciaAtual} />
      ) : (
        <EstadoSemParametros formId={formId} />
      )}

      {lista.length > 0 ? <HistoricoDeVigencias historico={historico} /> : null}

      <GlassCard className="cartao-terminal flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-text-primary">Nova vigência</h2>
          {vigenciaAtual ? (
            <Button type="button" variant="secondary" onClick={duplicarParaCompetenciaSeguinte}>
              Duplicar para a competência seguinte
            </Button>
          ) : null}
        </div>

        <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <CampoSelecao
              label="Regime tributário"
              value={form.regime}
              onChange={(v) => setForm((f) => ({ ...f, regime: v as FormularioFiscal['regime'] }))}
            >
              <option value="">Escolha o regime…</option>
              <option value="simples_nacional">Simples Nacional</option>
              <option value="lucro_presumido">Lucro Presumido</option>
              <option value="lucro_real">Lucro Real</option>
            </CampoSelecao>

            <Input
              label="Vigência a partir de"
              type="date"
              value={form.vigencia_inicio}
              onChange={(e) => setForm((f) => ({ ...f, vigencia_inicio: e.target.value }))}
            />
          </div>

          <fieldset className="flex flex-col gap-4 border-t border-border-glass pt-4">
            <legend className="text-xs font-semibold tracking-wide text-text-muted uppercase">ISS</legend>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Input
                label="Município (código IBGE)"
                inputMode="numeric"
                maxLength={7}
                placeholder="3550308"
                value={form.iss_municipio_ibge}
                onChange={(e) => setForm((f) => ({ ...f, iss_municipio_ibge: e.target.value }))}
              />
              <Input
                label="Município (nome)"
                placeholder="São Paulo"
                value={form.iss_municipio_nome}
                onChange={(e) => setForm((f) => ({ ...f, iss_municipio_nome: e.target.value }))}
              />
              <Input
                label="Item da LC 116"
                placeholder="1.06"
                value={form.iss_item_lc116}
                onChange={(e) => setForm((f) => ({ ...f, iss_item_lc116: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <CampoFracao
                label="Alíquota do ISS"
                value={form.iss_aliquota}
                onChange={(v) => setForm((f) => ({ ...f, iss_aliquota: v }))}
              />
              <CampoSelecao
                label="ISS retido pelo tomador"
                value={form.iss_regra_retencao}
                onChange={(v) => setForm((f) => ({ ...f, iss_regra_retencao: v as FormularioFiscal['iss_regra_retencao'] }))}
              >
                <option value="nunca">Nunca (padrão da empresa)</option>
                <option value="sempre">Sempre (padrão da empresa)</option>
                <option value="pelo_cliente">Sem padrão — decide por cliente</option>
              </CampoSelecao>
            </div>
          </fieldset>

          {form.regime === 'simples_nacional' ? (
            <fieldset className="flex flex-col gap-4 border-t border-border-glass pt-4">
              <legend className="text-xs font-semibold tracking-wide text-text-muted uppercase">
                Simples Nacional
              </legend>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <CampoSelecao
                  label="Anexo (opcional)"
                  value={form.simples_anexo}
                  onChange={(v) => setForm((f) => ({ ...f, simples_anexo: v as FormularioFiscal['simples_anexo'] }))}
                >
                  <option value="">Calcular pelo Fator R</option>
                  <option value="III">Anexo III</option>
                  <option value="IV">Anexo IV</option>
                  <option value="V">Anexo V</option>
                </CampoSelecao>
                <InputMoeda
                  label="Receita bruta 12 meses (RBT12)"
                  hint="Obrigatório para o Simples Nacional"
                  leadingSlot="R$"
                  placeholder="0,00"
                  value={form.simples_rbt12}
                  onChange={(v) => setForm((f) => ({ ...f, simples_rbt12: v }))}
                />
                <InputMoeda
                  label="Folha 12 meses"
                  hint="Obrigatório para o Simples Nacional"
                  leadingSlot="R$"
                  placeholder="0,00"
                  value={form.simples_folha12}
                  onChange={(v) => setForm((f) => ({ ...f, simples_folha12: v }))}
                />
              </div>
            </fieldset>
          ) : (
            <fieldset className="flex flex-col gap-4 border-t border-border-glass pt-4">
              <legend className="text-xs font-semibold tracking-wide text-text-muted uppercase">
                Tributos incidentes e retenções
              </legend>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <CampoFracao
                  label="Alíquota do PIS"
                  hint="0,03 = 3% — 0 é opção válida (imune/isenta)"
                  value={form.pis_aliquota}
                  onChange={(v) => setForm((f) => ({ ...f, pis_aliquota: v }))}
                />
                <CampoFracao
                  label="Alíquota do COFINS"
                  hint="0,03 = 3% — 0 é opção válida (imune/isenta)"
                  value={form.cofins_aliquota}
                  onChange={(v) => setForm((f) => ({ ...f, cofins_aliquota: v }))}
                />
                <CampoFracao
                  label="Alíquota do IRRF"
                  value={form.irrf_aliquota}
                  onChange={(v) => setForm((f) => ({ ...f, irrf_aliquota: v }))}
                />
                <CampoFracao
                  label="Alíquota do CSRF"
                  value={form.csrf_aliquota}
                  onChange={(v) => setForm((f) => ({ ...f, csrf_aliquota: v }))}
                />
              </div>
            </fieldset>
          )}

          {/* CBS/IBS -- SEMPRE visíveis, em TODO regime (achado Important 1 da
              revisão): nenhum `check` da 0062 exige os dois nulos no Simples
              (só `irrf_aliquota`/`csrf_aliquota` têm essa restrição), e a
              §6.2 da spec diz que o ramo do Simples os IGNORA no cálculo --
              não que a tela deva escondê-los. Escondido, o campo virava um
              beco sem saída: uma vigência do Simples a partir de 2027 jamais
              conseguiria gravar `cbs_ibs_efeito='devido'` (guarda 11), e
              "Duplicar" perderia os dois valores em silêncio na troca de
              regime. Sem desabilitar (campo cinza não explica nada e mantém
              o mesmo beco) -- só visível, com a legenda dizendo o estado de
              2026. */}
          <fieldset className="flex flex-col gap-4 border-t border-border-glass pt-4">
            <legend className="text-xs font-semibold tracking-wide text-text-muted uppercase">
              CBS e IBS (reforma tributária)
            </legend>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <CampoFracao
                label="Alíquota do CBS (destaque informativo em 2026)"
                value={form.cbs_aliquota}
                onChange={(v) => setForm((f) => ({ ...f, cbs_aliquota: v }))}
              />
              <CampoFracao
                label="Alíquota do IBS (destaque informativo em 2026)"
                value={form.ibs_aliquota}
                onChange={(v) => setForm((f) => ({ ...f, ibs_aliquota: v }))}
              />
            </div>
            <CampoSelecao
              label="Efeito de CBS/IBS"
              value={form.cbs_ibs_efeito}
              onChange={(v) => setForm((f) => ({ ...f, cbs_ibs_efeito: v as FormularioFiscal['cbs_ibs_efeito'] }))}
            >
              <option value="informativo">Informativo — não recolhido (2026)</option>
              <option value="devido">Devido — recolhido (a partir de 2027)</option>
            </CampoSelecao>
          </fieldset>

          <fieldset className="flex flex-col gap-4 border-t border-border-glass pt-4">
            <legend className="text-xs font-semibold tracking-wide text-text-muted uppercase">
              Piso da retenção
            </legend>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <InputMoeda
                label="Valor mínimo para reter (piso legal)"
                leadingSlot="R$"
                placeholder="10,00"
                value={form.retencao_valor_minimo}
                onChange={(v) => setForm((f) => ({ ...f, retencao_valor_minimo: v }))}
              />
              {form.regime !== 'simples_nacional' ? (
                <CampoSelecao
                  label="IRRF abaixo do piso"
                  value={form.irrf_regra_minimo}
                  onChange={(v) => setForm((f) => ({ ...f, irrf_regra_minimo: v as FormularioFiscal['irrf_regra_minimo'] }))}
                >
                  <option value="dispensa">Dispensa junto com o CSRF</option>
                  <option value="acumula">Cobra mesmo assim (acumula no DARF)</option>
                </CampoSelecao>
              ) : null}
            </div>
          </fieldset>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${formId}-observacao`} className="text-xs font-semibold tracking-wide text-text-muted uppercase">
              Observação (opcional)
            </label>
            <textarea
              id={`${formId}-observacao`}
              rows={2}
              value={form.observacao}
              onChange={(e) => setForm((f) => ({ ...f, observacao: e.target.value }))}
              className="min-h-16 w-full resize-y rounded-control border border-border-glass bg-surface px-4 py-2.5 text-sm text-text-primary backdrop-blur-xl transition-[border-color,box-shadow,background-color] duration-[var(--duration-fast)] ease-glass outline-none placeholder:text-text-muted focus:border-accent focus:bg-surface-strong focus:ring-2 focus:ring-accent/40"
            />
          </div>
        </form>

        {/* ── Simular: chama previaFiscal, nunca grava -- FORA do `<form>` de
            propósito (achado Important 2 da revisão). `parametros_fiscais`
            é selada e append-only: um Enter num destes dois campos, se eles
            vivessem dentro do `<form>` de gravar, disparava a submissão
            IMPLÍCITA e gravava uma vigência que ninguém pediu para gravar.
            Fora do form, Enter aqui não submete nada -- não há form para
            submeter. */}
        <div className="flex flex-col gap-4 rounded-glass-sm border border-border-glass bg-surface-sunken p-4">
          <h3 className="text-sm font-semibold text-text-primary">Simular</h3>
          <p className="text-xs text-text-muted">
            Veja o resultado com os valores acima antes de gravar uma vigência nova.
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <InputMoeda
              label="Valor a simular"
              leadingSlot="R$"
              placeholder="0,00"
              value={valorSimulado}
              onChange={setValorSimulado}
            />
            <Input
              label="Data do fato gerador"
              type="date"
              value={dataSimulada}
              onChange={(e) => setDataSimulada(e.target.value)}
            />
          </div>
          <Button
            type="button"
            variant="secondary"
            disabled={form.regime === '' || valorSimulado.trim() === '' || simular.isPending}
            onClick={handleSimular}
          >
            {simular.isPending ? 'Simulando…' : 'Simular'}
          </Button>

          {simular.data ? <ResultadoDaSimulacao resultado={simular.data} /> : null}
        </div>

        {/* `form={formId}` -- o botão vive FORA do `<form>` (depois do bloco
            Simular, na ordem visual pedida pelo brief: preencher -> simular
            -> gravar), mas continua submetendo o MESMO formulário pelo
            atributo `form` (molde de `AddContratoDialog.tsx`, que já usa
            `form={formId}` num botão fora do `<form>` por outro motivo --
            o footer do `Dialog`). */}
        <Button type="submit" form={formId} disabled={form.regime === '' || form.vigencia_inicio === '' || definir.isPending}>
          {definir.isPending ? 'Salvando…' : 'Salvar vigência'}
        </Button>
      </GlassCard>
    </div>
  );
}

// ── Estado do formulário ──────────────────────────────────────────────────

interface FormularioFiscal {
  regime: '' | 'simples_nacional' | 'lucro_presumido' | 'lucro_real';
  vigencia_inicio: string;
  iss_municipio_ibge: string;
  iss_municipio_nome: string;
  iss_item_lc116: string;
  iss_aliquota: string;
  iss_regra_retencao: 'nunca' | 'sempre' | 'pelo_cliente';
  pis_aliquota: string;
  cofins_aliquota: string;
  cbs_aliquota: string;
  ibs_aliquota: string;
  cbs_ibs_efeito: 'informativo' | 'devido';
  irrf_aliquota: string;
  csrf_aliquota: string;
  retencao_valor_minimo: string;
  irrf_regra_minimo: 'dispensa' | 'acumula';
  simples_anexo: '' | 'III' | 'IV' | 'V';
  simples_rbt12: string;
  simples_folha12: string;
  observacao: string;
}

const FORM_VAZIO: FormularioFiscal = {
  regime: '',
  vigencia_inicio: hojeLocalISO(),
  iss_municipio_ibge: '',
  iss_municipio_nome: '',
  iss_item_lc116: '',
  iss_aliquota: '',
  iss_regra_retencao: 'nunca',
  pis_aliquota: '',
  cofins_aliquota: '',
  cbs_aliquota: '',
  ibs_aliquota: '',
  cbs_ibs_efeito: 'informativo',
  irrf_aliquota: '',
  csrf_aliquota: '',
  retencao_valor_minimo: '10,00',
  irrf_regra_minimo: 'acumula',
  simples_anexo: '',
  simples_rbt12: '',
  simples_folha12: '',
  observacao: '',
};

/** `null`/`undefined` → `''`; número ou string numérica → texto com VÍRGULA decimal (o que o contador digita), nunca ponto. */
function paraTexto(v: number | string | null | undefined): string {
  if (v === null || v === undefined) return '';
  return String(v).replace('.', ',');
}

/** Mesma ideia de `paraTexto`, mas para dinheiro -- mascarado como `InputMoeda` espera. */
function paraTextoMoeda(v: number | string | null | undefined): string {
  if (v === null || v === undefined) return '';
  const n = Number(v);
  return Number.isFinite(n) ? numeroParaMascaraSeguro(n) : '';
}

// `numeroParaMascara` (lib/format.ts) devolve string vazia para 0 -- mas "0,00"
// é um valor de verdade aqui (RBT12/folha podem ser 0 num mês sem receita), e
// string vazia leria como "não informado". Só este arquivo precisa da
// distinção -- por isso a pequena camada em vez de mudar a pura compartilhada.
function numeroParaMascaraSeguro(n: number): string {
  if (n === 0) return '0,00';
  const centavos = Math.round(Math.abs(n) * 100);
  const reais = String(centavos).padStart(3, '0');
  const inteiro = reais.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${n < 0 ? '-' : ''}${inteiro},${reais.slice(-2)}`;
}

/** Texto digitado (vírgula ou ponto) → fração numérica, ou `null` se vazio/inválido. */
function paraFracaoOuNulo(texto: string): number | null {
  const limpo = texto.trim();
  if (limpo === '') return null;
  const numero = Number(limpo.replace(',', '.'));
  return Number.isFinite(numero) ? numero : null;
}

/** Texto digitado (máscara de `InputMoeda`) → número, ou `null` se vazio. */
function paraMoedaOuNulo(texto: string): number | null {
  const limpo = texto.trim();
  if (limpo === '') return null;
  const numero = parseValorBRL(limpo);
  return Number.isFinite(numero) ? numero : null;
}

/**
 * As DEZENOVE chaves taxativas de `p_valores`/`p_parametros` (§4.9) --
 * `regime` entra aqui TAMBÉM (não só como `p_regime` de `definirParametrosFiscais`):
 * é o MESMO objeto que alimenta `previaFiscal`, onde não há `p_regime`
 * separado -- e divergir os dois é a guarda 12 do banco.
 */
function montarValores(f: FormularioFiscal): ValoresFiscais {
  // CBS/IBS/`cbs_ibs_efeito` moram em `comuns` -- SEMPRE gravados, em
  // qualquer regime (achado Important 1 da revisão: nenhum `check` da 0062
  // exige os dois nulos no Simples, e escondê-los do payload é o que
  // impedia uma vigência do Simples a partir de 2027 de gravar
  // `cbs_ibs_efeito='devido'`, travando na guarda 11 sem saída pela UI).
  const comuns: ValoresFiscais = {
    regime: f.regime,
    iss_municipio_ibge: f.iss_municipio_ibge.trim() || null,
    iss_municipio_nome: f.iss_municipio_nome.trim() || null,
    iss_item_lc116: f.iss_item_lc116.trim() || null,
    iss_aliquota: paraFracaoOuNulo(f.iss_aliquota),
    iss_regra_retencao: f.iss_regra_retencao,
    cbs_aliquota: paraFracaoOuNulo(f.cbs_aliquota),
    ibs_aliquota: paraFracaoOuNulo(f.ibs_aliquota),
    cbs_ibs_efeito: f.cbs_ibs_efeito,
    retencao_valor_minimo: paraMoedaOuNulo(f.retencao_valor_minimo) ?? 0,
    irrf_regra_minimo: f.irrf_regra_minimo,
    observacao: f.observacao.trim() || null,
  };
  if (f.regime === 'simples_nacional') {
    return {
      ...comuns,
      simples_anexo: f.simples_anexo === '' ? null : f.simples_anexo,
      simples_rbt12: paraMoedaOuNulo(f.simples_rbt12),
      simples_folha12: paraMoedaOuNulo(f.simples_folha12),
    };
  }
  return {
    ...comuns,
    pis_aliquota: paraFracaoOuNulo(f.pis_aliquota),
    cofins_aliquota: paraFracaoOuNulo(f.cofins_aliquota),
    irrf_aliquota: paraFracaoOuNulo(f.irrf_aliquota),
    csrf_aliquota: paraFracaoOuNulo(f.csrf_aliquota),
  };
}

/** `2026-09-01` → `2026-10-01`. Sem `new Date(iso)` -- aritmética de string, com o ano virando na mão. */
function primeiroDiaDoMesSeguinte(iso: string): string {
  const [ano, mes] = iso.split('-').map(Number);
  const anoSeguinte = mes === 12 ? ano + 1 : ano;
  const mesSeguinte = mes === 12 ? 1 : mes + 1;
  return `${anoSeguinte}-${String(mesSeguinte).padStart(2, '0')}-01`;
}

/** O formulário preenchido com os valores de uma vigência existente (§5.3, "Duplicar"). NÃO submete sozinho. */
function formularioDaVigencia(v: ParametroFiscal, vigenciaNova: string): FormularioFiscal {
  return {
    ...FORM_VAZIO,
    regime: v.regime,
    vigencia_inicio: vigenciaNova,
    iss_municipio_ibge: v.iss_municipio_ibge ?? '',
    iss_municipio_nome: v.iss_municipio_nome ?? '',
    iss_item_lc116: v.iss_item_lc116 ?? '',
    iss_aliquota: paraTexto(v.iss_aliquota),
    iss_regra_retencao: v.iss_regra_retencao,
    pis_aliquota: paraTexto(v.pis_aliquota),
    cofins_aliquota: paraTexto(v.cofins_aliquota),
    cbs_aliquota: paraTexto(v.cbs_aliquota),
    ibs_aliquota: paraTexto(v.ibs_aliquota),
    cbs_ibs_efeito: v.cbs_ibs_efeito,
    irrf_aliquota: paraTexto(v.irrf_aliquota),
    csrf_aliquota: paraTexto(v.csrf_aliquota),
    retencao_valor_minimo: paraTextoMoeda(v.retencao_valor_minimo) || '0,00',
    irrf_regra_minimo: v.irrf_regra_minimo,
    simples_anexo: v.simples_anexo ?? '',
    simples_rbt12: paraTextoMoeda(v.simples_rbt12),
    simples_folha12: paraTextoMoeda(v.simples_folha12),
    observacao: v.observacao ?? '',
  };
}

function rotuloRegime(regime: string): string {
  switch (regime) {
    case 'simples_nacional':
      return 'Simples Nacional';
    case 'lucro_presumido':
      return 'Lucro Presumido';
    case 'lucro_real':
      return 'Lucro Real';
    default:
      return regime;
  }
}

// ── Subcomponentes ─────────────────────────────────────────────────────────

/**
 * O aviso da reforma, permanente no cabeçalho (§8.4) -- a ÚNICA outra cor da
 * tela além do estado "sem parâmetros" (`text-warning`, borda tracejada). A
 * tela escolhe pelo `regime` da vigência EM VIGOR e NUNCA mostra os dois: o
 * texto de fora do Simples descreveria uma obrigação que o optante não tem
 * (CBS/IBS seguem dentro do DAS), e o do Simples esconderia uma que a empresa
 * fora dele tem (o destaque informativo em 2026, devido a partir de 2027).
 */
function AvisoDaReforma({ regime }: { regime: string }) {
  return (
    <div className="flex gap-3 rounded-glass-sm border border-dashed border-warning/40 bg-warning-soft p-4 text-sm text-warning">
      <Info size={18} aria-hidden className="mt-0.5 shrink-0" />
      {regime === 'simples_nacional' ? (
        <p>
          <strong>CBS e IBS não são destacados na sua nota em 2026.</strong> O optante do Simples Nacional está fora do
          ano-teste da reforma (LC 214/2025, art. 348) e os dois seguem dentro do DAS. O destaque na nota passa
          a ser exigido do Simples em 04/01/2027 (NT 2025.002). Se a empresa optar pelo regime regular de
          IBS/CBS — a janela fecha em 30/09/2026 —, fale com o contador: o Volt ainda não atende esse caso.
        </p>
      ) : (
        <p>
          <strong>2026 é o ano-teste da reforma tributária.</strong> CBS e IBS são destacados com
          alíquota-teste (0,9% e 0,1%) e o recolhimento é dispensado, desde que a empresa cumpra as obrigações
          acessórias (LC 214/2025, art. 348). O Volt não emite documento fiscal e não entrega obrigação
          acessória — quem garante a dispensa é você e o seu contador. A partir de 2027 estes valores passam a
          ser devidos: crie uma vigência nova em 01/01/2027.
        </p>
      )}
    </div>
  );
}

function VigenciaEmVigorCard({ vigencia }: { vigencia: ParametroFiscal }) {
  return (
    <GlassCard className="cartao-terminal flex flex-col gap-4" data-testid="fiscal-vigencia-atual">
      <h2 className="text-lg font-semibold text-text-primary">
        {rotuloRegime(vigencia.regime)} · vigência {formatData(vigencia.vigencia_inicio)}
      </h2>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
        {vigencia.iss_municipio_nome || vigencia.iss_item_lc116 ? (
          <Linha
            rotulo="Município · item LC 116"
            valor={[vigencia.iss_municipio_nome, vigencia.iss_item_lc116].filter(Boolean).join(' · ') || '—'}
          />
        ) : null}
        <Linha
          rotulo="ISS"
          valor={vigencia.iss_aliquota !== null ? formatarAliquota(vigencia.iss_aliquota) : 'não parametrizado'}
        />
        {vigencia.regime === 'simples_nacional' ? (
          <>
            <Linha rotulo="Anexo" valor={vigencia.simples_anexo ?? 'pelo Fator R'} />
            <Linha rotulo="Receita bruta 12 meses" valor={formatBRL(Number(vigencia.simples_rbt12 ?? 0))} />
            <Linha rotulo="Folha 12 meses" valor={formatBRL(Number(vigencia.simples_folha12 ?? 0))} />
          </>
        ) : (
          <>
            <Linha
              rotulo="PIS · COFINS"
              valor={`${formatarAliquota(vigencia.pis_aliquota ?? 0)} · ${formatarAliquota(vigencia.cofins_aliquota ?? 0)}`}
            />
            <Linha
              rotulo="CBS · IBS"
              valor={
                vigencia.cbs_aliquota !== null || vigencia.ibs_aliquota !== null
                  ? `${formatarAliquota(vigencia.cbs_aliquota ?? 0)} · ${formatarAliquota(vigencia.ibs_aliquota ?? 0)}`
                  : 'não parametrizado'
              }
            />
            <Linha
              rotulo="IRRF"
              valor={vigencia.irrf_aliquota !== null ? formatarAliquota(vigencia.irrf_aliquota) : 'não parametrizado'}
            />
            <Linha
              rotulo="CSRF"
              valor={vigencia.csrf_aliquota !== null ? formatarAliquota(vigencia.csrf_aliquota) : 'não parametrizado'}
            />
          </>
        )}
        <Linha rotulo="Piso da retenção" valor={formatBRL(Number(vigencia.retencao_valor_minimo))} />
      </dl>
      {vigencia.observacao ? <p className="text-sm text-text-secondary">{vigencia.observacao}</p> : null}
    </GlassCard>
  );
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div>
      <dt className="text-xs font-semibold tracking-wide text-text-muted uppercase">{rotulo}</dt>
      <dd className="num font-dado mt-0.5 text-sm font-medium text-text-primary">{valor}</dd>
    </div>
  );
}

/**
 * Estado vazio (§8.3), texto literal. É o segundo (e ÚLTIMO) lugar da tela
 * com cor: `text-warning` com borda tracejada -- o aviso é de verdade, sem
 * parâmetro a empresa NÃO FATURA (a guarda 13 da `0062` é fail-closed).
 */
function EstadoSemParametros({ formId }: { formId: string }) {
  return (
    <GlassCard
      className="flex flex-col gap-3 border-dashed border-warning/40 bg-warning-soft text-warning"
      data-testid="fiscal-sem-parametros"
    >
      <p className="font-semibold">Esta empresa ainda não tem parâmetros fiscais.</p>
      <p className="text-sm">
        Sem eles o Volt não calcula tributo nem retenção — e não emite fatura. Informe o regime tributário para
        começar.
      </p>
      <Button
        type="button"
        variant="secondary"
        className="w-fit"
        onClick={() => document.getElementById(formId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
      >
        Informar regime tributário
      </Button>
    </GlassCard>
  );
}

function HistoricoDeVigencias({ historico }: { historico: ParametroFiscal[] }) {
  return (
    <GlassCard className="cartao-terminal" padding="none">
      <details className="group p-5 sm:p-6">
        <summary className="cursor-pointer text-sm font-semibold text-text-primary">
          Histórico ({historico.length})
        </summary>
        <p className="mt-3 text-xs text-text-muted">
          Vigência não se edita: corrigir um valor é criar uma vigência nova. As linhas abaixo são o registro de
          tudo que já valeu — nenhuma delas pode ser mudada.
        </p>
        <ol className="mt-3 flex flex-col gap-1.5">
          {historico.map((v) => (
            <li key={v.id} className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
              <span className="text-text-secondary">
                {formatData(v.vigencia_inicio)} — {rotuloRegime(v.regime)}
              </span>
            </li>
          ))}
        </ol>
      </details>
    </GlassCard>
  );
}

function CampoFracao({
  label,
  hint = '0,03 = 3%',
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <Input
      label={label}
      inputMode="decimal"
      placeholder="0,00"
      hint={hint}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

function CampoSelecao({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-semibold tracking-wide text-text-muted uppercase">
        {label}
      </label>
      <select id={id} className={CLASSE_SELECT_VIDRO} value={value} onChange={(e) => onChange(e.target.value)}>
        {children}
      </select>
    </div>
  );
}

/**
 * O resultado do bloco Simular -- linha a linha (incidentes/retidos, pela
 * MESMA porta `agruparTributos` de T1) e o rodapé compartilhado
 * `RodapeTributosDaPrevia` (T9) para bruto/retenções/líquido. O carimbo
 * "simulação — nenhuma vigência foi criada" é texto FIXO, sem cor (a única
 * cor da tela é o aviso da reforma e o "sem parâmetros") -- ele é neutro de
 * propósito, para não competir com os dois avisos de verdade.
 *
 * `geracao ?? 1` em toda linha: `TributoApurado` não tem essa chave --
 * `previaFiscal` não persiste, não tem geração para reapurar --, mas o
 * `?? 1` (em vez de um `geracao: 1` fixo) é o MESMO molde de
 * `previaDeFatura` (`services/faturamento.ts:388`, `t.geracao ?? 1`): se o
 * servidor um dia passar a mandar `geracao`, ela vence, nunca é sobrescrita
 * em silêncio (achado Minor 2 da revisão da T10 -- a primeira versão deste
 * arquivo fixava `1` direto e a citando incorretamente como "o mesmo `?? 1`
 * de `previaDeFatura`", quando não era).
 */
function ResultadoDaSimulacao({
  resultado,
}: {
  resultado: { regime: string; simulado: boolean; tomador_ausente: boolean; tributos: TributoApurado[]; bruto: number };
}) {
  const linhas: LinhaDeTributo[] = resultado.tributos.map((t) => {
    const bruta = t as TributoApurado & { geracao?: number };
    return { ...bruta, geracao: bruta.geracao ?? 1 };
  });
  const grupos = agruparTributos(linhas);

  return (
    <div className="flex flex-col gap-3 border-t border-border-glass pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-text-primary">Resultado</span>
        {resultado.simulado ? (
          <span
            data-testid="carimbo-simulacao"
            className="rounded-pill border border-border-glass bg-surface-sunken px-3 py-1 text-[11px] font-semibold tracking-wide text-text-muted uppercase"
          >
            simulação — nenhuma vigência foi criada
          </span>
        ) : null}
      </div>

      {resultado.tomador_ausente ? (
        <p className="text-xs text-text-muted">Sem cliente selecionado — só os tributos incidentes entram na conta.</p>
      ) : null}

      {grupos.incidentes.length > 0 ? (
        <LinhasDeGrupo titulo="Tributos incidentes (a empresa recolhe)" linhas={grupos.incidentes} />
      ) : null}
      {grupos.retidos.length > 0 ? (
        <LinhasDeGrupo titulo="Retenções na fonte (o cliente retém)" linhas={grupos.retidos} />
      ) : null}

      <RodapeTributosDaPrevia resultado={{ total: resultado.bruto, tributos: linhas }} testId="rodape-simulacao-fiscal" />
    </div>
  );
}

function LinhasDeGrupo({ titulo, linhas }: { titulo: string; linhas: LinhaDeTributo[] }) {
  return (
    <div className="flex flex-col gap-1">
      <h4 className="text-xs font-semibold tracking-wide text-text-muted uppercase">{titulo}</h4>
      <ul className="flex flex-col gap-1">
        {linhas.map((t, i) => {
          const rotuloDispensa = rotuloRecolhimento(t.recolhimento);
          return (
            <li key={`${t.tributo}-${i}`} className="flex items-baseline justify-between gap-3 text-sm">
              <span className="text-text-secondary">
                {rotuloTributo(t.tributo)} {formatarAliquota(t.aliquota)}
                {rotuloDispensa ? ` · ${rotuloDispensa}` : ''}
              </span>
              <span className="num font-dado tabular-nums text-text-primary">{formatBRL(Number(t.valor))}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
