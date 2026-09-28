/**
 * Consultor (Volt Empresa, `/empresa/consultor`) -- divisor de dia + hora ao
 * lado da bolha (pedido do dono, modelo WhatsApp/iMessage/Slack).
 *
 * Mocka `conversas` (uma conversa ativa) e `mensagens` (duas de ONTEM, duas de
 * HOJE) e prova: aparece um separador "Ontem" e um "Hoje", NESSA ordem, e a
 * hora (`HH:mm`) aparece ao lado das bolhas. As datas de "ontem"/"hoje" são
 * calculadas em relação ao `new Date()` do momento em que o teste roda -- não
 * há dia fixo cravado no mock, então o teste não expira.
 *
 * Mesmo setup de vínculo/espaço de `consultor-empresa.spec.ts` (irmão deste
 * arquivo): a rota `/empresa/consultor` exige vínculo (`RotaPorModulo`) desde
 * a fase Hierarquia, e sem o mock de `espaco_membros` o catch-all `[]` faz a
 * guarda redirecionar ao Painel antes da tela montar.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const UID = 'funcionario-consultor-divisor';
const EMPRESA_ID = 'empresa-consultor-divisor-1';
const CONVERSA_ID = 'conversa-divisor-1';

/** `HH:mm` local -- mesma formatação de `horaDaMensagem` (datasDoChat.ts). */
function horaLocal(d: Date): string {
  return new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(d);
}

test.beforeEach(async ({ page }) => {
  // Rede de contenção -- registrada PRIMEIRO (LIFO: quem registra depois vence).
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
});

test('separa a conversa por dia (Ontem / Hoje) e mostra a hora ao lado de cada bolha', async ({ page }) => {
  await injetarSessaoFake(page, UID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [
    { id: EMPRESA_ID, nome: 'Empresa Consultor Divisor', pessoal: false },
  ]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: UID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);

  const agora = new Date();
  const em = (diasAtras: number, hora: number, minuto: number) => {
    const d = new Date(agora);
    d.setDate(d.getDate() - diasAtras);
    d.setHours(hora, minuto, 0, 0);
    return d;
  };

  const ontemCedo = em(1, 9, 0);
  const ontemTarde = em(1, 18, 30);
  const hojeCedo = em(0, 8, 15);
  const hojeTarde = em(0, 14, 5);

  // `obterConversaAtiva` usa `.maybeSingle()`: o corpo tem de ser um OBJETO,
  // nunca um array (mesma ressalva do mock de `perfis` em mock-rest.ts).
  await page.route('**/rest/v1/conversas*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: CONVERSA_ID,
        usuario_id: UID,
        titulo: null,
        arquivada: false,
        permite_historico_antigo: true,
        ultima_mensagem_em: hojeTarde.toISOString(),
        criado_em: ontemCedo.toISOString(),
        atualizado_em: hojeTarde.toISOString(),
      }),
    }),
  );

  // `listarMensagens` faz `.select('*')` normal -- array, como qualquer lista.
  const linha = (id: string, papel: 'user' | 'assistant', conteudo: string, criadoEm: Date) => ({
    id,
    usuario_id: UID,
    conversa_id: CONVERSA_ID,
    papel,
    conteudo,
    propostas: [],
    criado_em: criadoEm.toISOString(),
    atualizado_em: criadoEm.toISOString(),
  });
  await interceptarRest(page, 'mensagens', [
    linha('m1', 'user', 'Como fechou o caixa ontem de manhã?', ontemCedo),
    linha('m2', 'assistant', 'Fechou positivo, dá uma olhada nas Análises.', ontemTarde),
    linha('m3', 'user', 'E hoje cedo, como estamos?', hojeCedo),
    linha('m4', 'assistant', 'Ainda sem lançamentos hoje.', hojeTarde),
  ]);

  await page.goto('/empresa/consultor');
  await expect(page.locator('header').getByRole('heading', { level: 2, name: 'Consultor' })).toBeVisible();

  const chat = page.getByRole('log', { name: 'Conversa com o consultor' });
  await expect(chat.getByText('Ainda sem lançamentos hoje.')).toBeVisible();

  const separadores = chat.getByRole('separator');
  await expect(separadores).toHaveCount(2);
  // A ordem importa: "Ontem" vem ANTES de "Hoje" na conversa.
  await expect(separadores.nth(0)).toHaveAccessibleName('Ontem');
  await expect(separadores.nth(1)).toHaveAccessibleName('Hoje');
  // Negativa: não há um terceiro divisor (ex.: um por mensagem, por engano).
  await expect(chat.getByText('Ontem', { exact: true })).toHaveCount(1);
  await expect(chat.getByText('Hoje', { exact: true })).toHaveCount(1);

  // A hora aparece ao lado de CADA bolha (as quatro mensagens têm horário).
  await expect(chat.locator('time')).toHaveCount(4);
  await expect(chat.locator('time').nth(0)).toHaveText(horaLocal(ontemCedo));
  await expect(chat.locator('time').nth(3)).toHaveText(horaLocal(hojeTarde));
});
