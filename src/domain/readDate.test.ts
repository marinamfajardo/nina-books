import { expect, it } from 'vitest';
import { fromStored, readDateLabel, startApproxOf, toStored } from './readDate';

it('guarda e mostra só mês/ano ou não lembro', () => {
  const t = '2026-12-23';
  expect(toStored({ year: 2023, month: 3 }, t, true)).toEqual({ date: '2023-03-31', approx: 'mes' });
  expect(toStored({ year: 2023, month: 3 }, t, false)).toEqual({ date: '2023-03-01', approx: 'mes' });
  expect(toStored({ year: 2021 }, t, true)).toEqual({ date: '2021-12-31', approx: 'ano' });
  expect(toStored({}, t, true)).toEqual({ date: t, approx: 'nao' });
  expect(toStored({ year: 2026, month: 12 }, t, true).date).toBe(t);
  expect(readDateLabel('2023-03-31', 'mes')).toBe('março de 2023');
  expect(readDateLabel('2026-12-23')).toBe('dezembro de 2026');
  expect(readDateLabel('2021-12-31', 'ano')).toBe('2021');
  expect(readDateLabel('2026-12-23', 'nao')).toBe('Não lembro');
  expect(fromStored('2023-03-31', 'mes')).toEqual({ year: 2023, month: 3 });
  expect(fromStored('2026-12-23', 'nao')).toEqual({});
  expect(startApproxOf({ startedAt: '2023-03-31', finishedAt: '2023-03-31', approx: 'mes' })).toBe('nao');
});
