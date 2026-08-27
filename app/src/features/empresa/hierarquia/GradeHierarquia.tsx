/**
 * A grade: setores nas colunas, graus nas faixas, pessoas nas células.
 *
 * `<table>` de propósito — é uma matriz de verdade, e a semântica de tabela dá
 * de graça a navegação por leitor de tela (cabeçalho de linha e de coluna
 * anunciados junto da célula) que uma malha de `<div>` só simularia.
 *
 * A escala de autoridade (spec A2) vive aqui: grau mais forte tem numeral
 * maior e barra mais espessa. **Cor não participa** — ela é do setor (A1). A
 * placa de cargo é a opção C aprovada pelo dono: fundo `accent-soft`, texto
 * `accent-strong`, tamanho variando com o grau. O `<button>` que a contém leva
 * o piso de 44px; a placa, menor, vive dentro dele.
 */
import { cn } from '../../../components/ui/utils';
import { CartaoDePessoa } from './CartaoDePessoa';
import { corDoSetor } from './corDoSetor';
import type { FaixaDeGrau, MatrizDaHierarquia } from './montarMatriz';
import type { UUID } from '../../../types';

/** Escala por rank denso — nunca pelo número cru do grau. */
function escalaDaFaixa(faixa: FaixaDeGrau): { numeral: string; placa: string; barra: string } {
  if (faixa.nivel === null) {
    return {
      numeral: 'text-sm text-text-muted',
      placa: 'text-[11px] font-medium',
      barra: 'w-[3px] opacity-15',
    };
  }
  const fracao = faixa.totalDeFaixas <= 1 ? 0 : (faixa.posicao - 1) / (faixa.totalDeFaixas - 1);
  if (fracao < 0.25) {
    return { numeral: 'text-2xl', placa: 'text-[13.5px] font-bold', barra: 'w-[5px] opacity-100' };
  }
  if (fracao < 0.5) {
    return { numeral: 'text-xl', placa: 'text-[13px] font-semibold', barra: 'w-1 opacity-75' };
  }
  if (fracao < 0.75) {
    return { numeral: 'text-lg', placa: 'text-xs font-semibold', barra: 'w-1 opacity-50' };
  }
  return { numeral: 'text-base', placa: 'text-[11.5px] font-medium', barra: 'w-[3px] opacity-30' };
}

export function GradeHierarquia({
  matriz,
  aoAbrirSetor,
  aoAbrirCargo,
  aoAbrirPessoa,
}: {
  matriz: MatrizDaHierarquia;
  aoAbrirSetor: (setorId: UUID) => void;
  aoAbrirCargo: (cargoId: UUID) => void;
  aoAbrirPessoa: (usuarioId: UUID) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[860px] border-separate border-spacing-0">
        <caption className="sr-only">
          Pessoas da empresa por setor e por grau. Cada coluna é um setor, cada linha é um grau.
        </caption>
        <thead>
          <tr>
            <th scope="col" className="w-52 pr-3 pb-3 text-left align-bottom">
              <span className="text-[10px] font-bold tracking-[0.11em] text-text-muted uppercase">
                Grau · Setor
              </span>
            </th>
            {matriz.colunas.map((coluna) => (
              <th key={coluna.setorId ?? 'sem-setor'} scope="col" className="px-1 pb-3 align-bottom">
                {coluna.setorId === null ? (
                  <div className="rounded-glass-sm border border-dashed border-border-glass-strong px-3 py-2 text-left">
                    <span className="block text-[13px] font-semibold text-text-secondary">
                      {coluna.nome}
                    </span>
                    <span className="text-[10.5px] text-text-muted">
                      {coluna.quantidade === 1 ? '1 pessoa' : `${coluna.quantidade} pessoas`}
                    </span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => aoAbrirSetor(coluna.setorId as UUID)}
                    aria-label={`Setor ${coluna.nome}, ${coluna.quantidade} pessoas`}
                    className={cn(
                      'relative flex min-h-11 w-full flex-col justify-center overflow-hidden',
                      'rounded-glass-sm border border-border-glass bg-surface py-2 pr-3 pl-4',
                      'text-left shadow-glass-sm transition-colors',
                      'duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
                      'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                    )}
                  >
                    <span
                      aria-hidden
                      className="absolute inset-y-0 left-0 w-1"
                      style={{ backgroundColor: corDoSetor({ id: coluna.setorId, cor: coluna.cor }) }}
                    />
                    <span className="block truncate text-[13px] font-semibold text-text-primary">
                      {coluna.nome}
                    </span>
                    <span className="text-[10.5px] text-text-muted">
                      {coluna.quantidade === 1 ? '1 pessoa' : `${coluna.quantidade} pessoas`}
                    </span>
                  </button>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matriz.faixas.map((faixa) => {
            const escala = escalaDaFaixa(faixa);
            const rotuloFaixa = faixa.nivel === null ? 'Sem cargo definido' : `Grau ${faixa.nivel}`;
            return (
              <tr key={faixa.nivel ?? 'sem-cargo'}>
                <th scope="row" aria-label={rotuloFaixa} className="py-1.5 pr-3 text-left align-top">
                  <div className="flex items-start gap-2.5 pt-1">
                    <span
                      aria-hidden
                      className={cn('shrink-0 self-stretch rounded-sm bg-accent', escala.barra)}
                    />
                    <span
                      aria-hidden
                      className={cn(
                        'w-7 shrink-0 text-right font-numero leading-none font-bold text-text-primary',
                        escala.numeral,
                      )}
                    >
                      {faixa.nivel ?? '—'}
                    </span>
                    <span className="min-w-0">
                      <span className="sr-only">{rotuloFaixa}</span>
                      {faixa.cargos.map((cargo) => (
                        <button
                          key={cargo.id}
                          type="button"
                          onClick={() => aoAbrirCargo(cargo.id)}
                          aria-label={`Cargo ${cargo.nome}, ${rotuloFaixa}, ${
                            (faixa.quantidadePorCargo.get(cargo.id) ?? 0) === 1
                              ? '1 pessoa'
                              : `${faixa.quantidadePorCargo.get(cargo.id) ?? 0} pessoas`
                          }`}
                          className={cn(
                            'mr-1.5 mb-0.5 inline-flex min-h-11 items-center rounded-glass-sm',
                            'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                          )}
                        >
                          <span
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-glass-sm bg-accent-soft',
                              'px-2.5 py-1 font-display text-accent-strong',
                              escala.placa,
                            )}
                          >
                            {cargo.nome}
                            <span className="font-numero text-[10px] font-semibold opacity-60">
                              {faixa.quantidadePorCargo.get(cargo.id) ?? 0}
                            </span>
                          </span>
                        </button>
                      ))}
                    </span>
                  </div>
                </th>

                {matriz.colunas.map((coluna) => (
                  <td key={coluna.setorId ?? 'sem-setor'} className="px-1 py-1 align-top">
                    <div className="flex min-h-[52px] flex-col gap-1 rounded-glass-sm bg-accent-soft/25 p-1">
                      {matriz.pessoasEm(coluna.setorId, faixa.nivel).map((pessoa) => (
                        <CartaoDePessoa
                          key={pessoa.usuarioId}
                          pessoa={pessoa}
                          nomeDoSetor={coluna.nome}
                          corDoAnel={corDoSetor({ id: coluna.setorId, cor: coluna.cor })}
                          aoAbrir={aoAbrirPessoa}
                        />
                      ))}
                    </div>
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
