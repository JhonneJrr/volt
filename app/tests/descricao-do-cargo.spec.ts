import { expect, test } from 'playwright/test';
import { descreverCargo } from '../src/lib/descricaoDoCargo';
import type { MeuVinculo } from '../src/lib/hooks/useMeuVinculo';

const BASE: MeuVinculo = {
  papel: 'lancador',
  setorId: 's1',
  setorNome: 'Comercial',
  cargoNome: 'Vendedor',
  escopo: 'setor',
  permissoes: ['lancar', 'editar_proprio'],
  desde: '2026-08-10T12:00:00Z',
};

test('descreverCargo: dono pode tudo; funcionario ve so os verbos que tem, na ordem do enum; cargo vazio explica', () => {
  const dono = descreverCargo({
    ...BASE,
    papel: 'dono',
    setorNome: null,
    cargoNome: null,
    escopo: 'tudo',
    permissoes: null,
  });
  expect(dono.setor).toBe('Dona da empresa');
  expect(dono.cargo).toBe('—');
  expect(dono.visibilidade).toBe('Vê os lançamentos de toda a empresa');
  expect(dono.verbos).toEqual([]);
  expect(dono.resumo).toBe('Pode tudo — é a dona da empresa');

  const func = descreverCargo(BASE);
  expect(func.setor).toBe('Comercial');
  expect(func.cargo).toBe('Vendedor');
  expect(func.visibilidade).toBe('Vê só os lançamentos do setor dela');
  expect(func.verbos).toEqual(['Lançar despesa e receita', 'Editar o que ela lançou']);
  expect(func.verbos).not.toContain('Editar o lançamento dos outros');
  expect(func.resumo).toBeNull();

  const vazio = descreverCargo({ ...BASE, cargoNome: null, escopo: null, permissoes: null });
  expect(vazio.cargo).toBe('—');
  expect(vazio.visibilidade).toBe('—');
  expect(vazio.verbos).toEqual([]);
  expect(vazio.resumo).toBe('Este cargo ainda não tem permissões. Fale com quem gere pessoas.');
});
