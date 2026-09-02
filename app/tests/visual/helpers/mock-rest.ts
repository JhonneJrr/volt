import type { Page } from 'playwright/test';

/** Faz a página importar um módulo `mock.ts` do próprio servidor de dev (Vite serve TS transformado). */
export async function importarMock<T>(page: Page, caminhoAbsoluto: string): Promise<T> {
  return page.evaluate(async (mod) => {
    const m = await import(/* @vite-ignore */ mod);
    return m as unknown;
  }, caminhoAbsoluto) as Promise<T>;
}

// Intercepta `**/rest/v1/<tabela>*` (PostgREST) devolvendo `dados` como o corpo JSON.
// (comentário de linha, não JSDoc: o glob contém "*/", que fecharia um bloco /** */ cedo demais.)
export async function interceptarRest(page: Page, tabela: string, dados: unknown[]): Promise<void> {
  await page.route(`**/rest/v1/${tabela}*`, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(dados) }),
  );
}

// `perfis` como a PRODUÇÃO a apresenta a um usuário logado: UMA linha, com as
// duas colunas do gate. Todo teste que renderiza rota atrás do `ProtectedRoute`
// precisa disto — o gate da Task 8 lê `perfis` em TODA rota protegida e, desde
// a unificação do achado N2, um corpo que ele não reconhece (o `[]` das redes
// de contenção genéricas, ou linha ausente) significa "não confirmei" e FECHA
// o portão, mandando o teste para `/trocar-senha`.
//
// Devolver `[]` a um usuário autenticado simula um mundo que a produção não
// tem: quem tem sessão tem linha em `perfis` (o trigger `handle_new_user` a
// cria no cadastro). Usar este helper é o que mantém o mock fiel — não é uma
// conveniência para calar o gate.
//
// Objeto, não array: `obterPerfilAcesso` usa `.maybeSingle()`.
//
// `aoChamar` existe para os testes que AUDITAM as chamadas a `perfis` (ver
// `espacos.spec.ts`): sem ele, registrar esta rota tiraria as chamadas do
// registro e a auditoria passaria a valer sobre uma lista vazia.
export async function interceptarPerfilAcesso(
  page: Page,
  opcoes: {
    tipoConta?: 'pessoal' | 'trabalho';
    senhaProvisoria?: boolean;
    /** `perfis.nome` (fase Perfil): as iniciais do avatar da topbar vêm daqui. */
    nome?: string | null;
    aoChamar?: (url: string) => void;
  } = {},
): Promise<void> {
  const { tipoConta = 'pessoal', senhaProvisoria = false, nome = null, aoChamar } = opcoes;
  await page.route('**/rest/v1/perfis*', (route) => {
    aoChamar?.(route.request().url());
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ tipo_conta: tipoConta, senha_provisoria: senhaProvisoria, nome }),
    });
  });
}

/** scrollWidth do documento excede a largura da janela em mais de 1px? */
export async function temOverflowHorizontal(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
}
