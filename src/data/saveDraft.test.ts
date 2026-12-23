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
