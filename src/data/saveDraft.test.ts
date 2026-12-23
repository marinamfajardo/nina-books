import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import { db } from '../db';
import { createFromDraft } from './saveDraft';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

it('livro lido no passado guarda só o mês/ano informado', async () => {
  const a = await createFromDraft({ title: 'A', authors: [], status: 'lido', readYear: 2023, readMonth: 3 });
  const b = await createFromDraft({ title: 'B', authors: [], status: 'lido', readYear: 2021 });
  const ra = await db.readings.where('bookId').equals(a).first();
  const rb = await db.readings.where('bookId').equals(b).first();
  expect([ra?.finishedAt, ra?.approx]).toEqual(['2023-03-31', 'mes']);
  expect([rb?.finishedAt, rb?.approx]).toEqual(['2021-12-31', 'ano']);
});

it('começa num mês e termina em outro, sem dia', async () => {
  const a = await createFromDraft({ title: 'C', authors: [], status: 'lido', startYear: 2023, startMonth: 1, readYear: 2023, readMonth: 3 });
  const r = await db.readings.where('bookId').equals(a).first();
  expect([r?.startedAt, r?.startApprox, r?.finishedAt, r?.approx]).toEqual(['2023-01-01', 'mes', '2023-03-31', 'mes']);
});
