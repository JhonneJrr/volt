import { useCallback, useState } from 'react';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { conversarComConsultor } from '../../../lib/services/consultor';
import type { RespostaConsultor } from '../../consultor/types';
import { assinaturaDosFatos, type FatosDoPeriodo } from './fatosDoPeriodo';
import { mensagemDaLeitura } from './promptDaLeitura';

export type EstadoDaLeitura =
  | { fase: 'ociosa' }
  | { fase: 'gerando' }
  | { fase: 'pronta'; texto: string; hora: string; assinatura: string }
  | { fase: 'falhou'; mensagem: string };

const FALHA_GENERICA = 'Não consegui gerar a leitura agora.';

/**
 * O estado da leitura da IA — Fase C, Task 4.
 *
 * ⚠️ **Não existe `useEffect` neste arquivo, e isso é a regra, não descuido.**
 * Spec D4, decisão do dono: nenhuma chamada de IA acontece ao abrir a aba,
 * porque o app não tem controle de quota nenhum (dívida 44) e a única defesa
 * contra custo é o rate limit do Gemini. Quem não clica, não gasta. Um efeito
 * que "gera na primeira renderização" desfaz a decisão inteira em uma linha.
 *
 * **Uma chamada, uma resposta** (spec D7): `messages` de um item só,
 * `conversaId: null` — a leitura é um parecer sobre um retrato fechado, não
 * uma conversa. E `data.acoes` **não é lido**: a Análises não aplica proposta
 * nenhuma, e mapear `acoes` aqui reintroduziria o laço agêntico pela porta
 * dos fundos.
 *
 * `desatualizada` compara a assinatura guardada na geração com a atual. Se
 * nenhum NÚMERO mudou, a leitura continua verdadeira e não há por que pedir
 * para gastar de novo — ver `assinaturaDosFatos`.
 */
export function useLeituraDaIA(fatos: FatosDoPeriodo | null) {
  const { espacoId } = useEspacoAtivo();
  const [estado, setEstado] = useState<EstadoDaLeitura>({ fase: 'ociosa' });
  const [ultimoRotulo, setUltimoRotulo] = useState<string | null>(null);

  // Achado 3 da revisão final: `desatualizada` compara a ASSINATURA dos
  // números, que também muda quando o mês ativo muda -- então trocar de mês
  // fazia o aviso continuar mostrando o texto do mês anterior com o motivo
  // ERRADO ("entraram lançamentos depois desta leitura", quando na verdade
  // foi o usuário que navegou). Ajuste de estado durante a renderização
  // (padrão documentado do React para resetar estado quando uma prop muda),
  // não `useEffect` -- a regra do arquivo continua valendo: nenhuma geração
  // acontece sozinha, só o reset para `ociosa`.
  if (fatos !== null && fatos.rotuloPeriodo !== ultimoRotulo) {
    setUltimoRotulo(fatos.rotuloPeriodo);
    if (estado.fase !== 'ociosa') setEstado({ fase: 'ociosa' });
  }

  const desatualizada =
    estado.fase === 'pronta' && fatos !== null && estado.assinatura !== assinaturaDosFatos(fatos);

  const gerar = useCallback(() => {
    // `fatos` nulo = as consultas ainda não resolveram. Gerar aqui produziria
    // uma leitura sobre zeros — e cobrada.
    if (fatos === null || espacoId === null) return;
    const assinatura = assinaturaDosFatos(fatos);
    setEstado({ fase: 'gerando' });

    void (async () => {
      try {
        const { data, error } = await conversarComConsultor<RespostaConsultor>({
          messages: [{ role: 'user', content: mensagemDaLeitura(fatos) }],
          espacoId,
          conversaId: null,
        });
        // A MESMA ordem de `useConsultor.ts:241-265`: falha de transporte,
        // depois erro de negócio da function, depois a resposta.
        if (error) return setEstado({ fase: 'falhou', mensagem: error.message || FALHA_GENERICA });
        if (data?.erro) return setEstado({ fase: 'falhou', mensagem: data.erro });
        const texto = data?.reply?.trim();
        if (!texto) return setEstado({ fase: 'falhou', mensagem: FALHA_GENERICA });
        setEstado({
          fase: 'pronta',
          texto,
          hora: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
          assinatura,
        });
      } catch {
        setEstado({ fase: 'falhou', mensagem: FALHA_GENERICA });
      }
    })();
  }, [fatos, espacoId]);

  return { estado, desatualizada, gerar };
}
