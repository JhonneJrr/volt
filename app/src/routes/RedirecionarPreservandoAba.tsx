import { Navigate, useLocation } from 'react-router-dom';
import { destinoPreservandoAba } from '../features/empresa/destinoDeTitulo';
import type { AbaDeTitulos } from '../features/empresa/destinoDeTitulo';

/**
 * Redirect que leva a BUSCA junto (T23, ruling R2). Serve o quarto deep link
 * antigo — `/empresa/pendencias` e o par de preview —, que já carregava
 * `?aba=pagar|receber|conferir` e `?baixa=<id>`. Um `<Navigate>` de aba fixa
 * mandaria todo favorito para "Pagar"; este repassa a aba válida e o resto
 * dos parâmetros, e só cai em `abaPadrao` quando não há aba (ou ela é lixo).
 * O `#hash` também viaja (é a âncora de bloco da tela única); sem hash, cai
 * na âncora do bloco de títulos.
 */
export function RedirecionarPreservandoAba({ para, abaPadrao }: { para: string; abaPadrao: AbaDeTitulos }) {
  const { search, hash } = useLocation();
  return <Navigate to={destinoPreservandoAba(para, search, abaPadrao, hash)} replace />;
}
