import { test, expect } from 'playwright/test';
import { itensParaNav } from '../src/features/empresa/itensDeNavegacao';

test('Contas vem marcada como emDesenvolvimento; nenhum outro item vem', () => {
  const itens = itensParaNav(true); // com gerir_pessoas, pega todos os 10
  const contas = itens.find((i) => i.rotulo === 'Contas');
  expect(contas?.emDesenvolvimento).toBe(true);
  const outros = itens.filter((i) => i.rotulo !== 'Contas');
  for (const item of outros) {
    expect(item.emDesenvolvimento, item.rotulo).toBeFalsy();
  }
});
