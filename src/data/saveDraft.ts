import { toStored, type MonthYear } from '../domain/readDate';
import type { BookDraft } from '../components/BookForm';
import { db, type Book } from '../db';
import { downloadCover } from '../services/bookLookup';
import { today } from '../domain/stats';
import { changeStatus, createBook, saveMedia, updateBook } from './actions';

async function resolveCover(d: BookDraft, previous?: Book) {
  if (d.coverBlob) return { coverId: await saveMedia(d.coverBlob, 'capa'), coverUrl: undefined };
  if (d.coverUrl && d.coverUrl !== previous?.coverUrl && !d.coverId) {
    const blob = await downloadCover(d.coverUrl);
    if (blob) return { coverId: await saveMedia(blob, 'capa'), coverUrl: d.coverUrl };
  }
  return { coverId: d.coverId, coverUrl: d.coverUrl };
}

/** Data de conclusão de um livro lido no passado: último dia do mês, ou 31/12 se só houver o ano. */
export function pastReadingDate(year?: number, month?: number) {
  if (!year || year < 1900 || year > 2100) return undefined;
  const now = today();
  if (month) {
    const last = new Date(year, month, 0).getDate();
    const date = `${year}-${String(month).padStart(2, '0')}-${last}`;
    return { date: date > now ? now : date, approx: 'mes' as const };
  }
  const date = `${year}-12-31`;
  return { date: date > now ? now : date, approx: 'ano' as const };
}

/** O livro escolhido como "o mesmo livro" também passa a fazer parte do grupo. */
async function linkTarget(d: BookDraft) {
  if (!d.linkTo || !d.workId) return;
  const target = await db.books.get(d.linkTo);
  if (target && target.workId !== d.workId) await updateBook(target.id, { workId: d.workId });
}

export async function createFromDraft(d: BookDraft) {
  const { coverBlob: _, id: _id, readYear, readMonth, startYear, startMonth, linkTo: _l, ...rest } = d;
  const cover = await resolveCover(d);
  const now = today();
  const ends = d.status === 'lido' || d.status === 'desisti';
  const finished = ends ? toStored({ year: readYear, month: readMonth }, now, true) : undefined;
  const id = await createBook({ ...rest, ...cover }, finished);
  if (d.status && d.status !== 'quero_ler') {
    // início só com mês/ano (ou "não lembro"), nunca depois do fim
    const start = toStored({ year: startYear, month: startMonth }, now, false, finished?.date ?? now);
    const r = await db.readings.where('bookId').equals(id).first();
    if (r) await db.readings.update(r.id, {
      startedAt: finished && start.date > finished.date ? finished.date : start.date,
      startApprox: start.approx,
    });
  }
  await linkTarget(d);
  return id;
}

export async function updateFromDraft(id: string, d: BookDraft) {
  const prev = await db.books.get(id);
  if (!prev) return;
  const { coverBlob: _, id: _id, createdAt: _c, status, readYear: _y, readMonth: _m, startYear: _sy, startMonth: _sm, linkTo: _l, ...rest } = d;
  const cover = await resolveCover(d, prev);
  if (cover.coverId !== prev.coverId && prev.coverId) await db.media.delete(prev.coverId);
  await updateBook(id, { ...rest, ...cover, workId: d.workId, editionLanguage: d.workId ? d.editionLanguage : undefined });
  await linkTarget(d);
  if (status && status !== prev.status) await changeStatus(id, status);
}

/** Liga dois livros já cadastrados como o mesmo livro em idiomas diferentes. */
export async function linkBooks(aId: string, bId: string) {
  const [a, b] = await Promise.all([db.books.get(aId), db.books.get(bId)]);
  if (!a || !b) return;
  const wid = a.workId ?? b.workId ?? a.id;
  const old = new Set([a.workId, b.workId].filter(Boolean));
  const group = (await db.books.toArray()).filter((x) => x.id === a.id || x.id === b.id || (x.workId && old.has(x.workId)));
  for (const x of group) if (x.workId !== wid) await updateBook(x.id, { workId: wid });
}

/** Grava início e conclusão de uma leitura só com mês/ano (ou "não lembro"). */
export async function setReadingDates(readingId: string, start: MonthYear, end?: MonthYear) {
  const r = await db.readings.get(readingId);
  if (!r) return;
  const now = today();
  const f = end && r.outcome !== 'andamento' ? toStored(end, now, true, r.finishedAt ?? now) : undefined;
  const s = toStored(start, now, false, f?.date ?? r.finishedAt ?? r.startedAt);
  await db.readings.update(r.id, {
    startedAt: f && s.date > f.date ? f.date : s.date,
    startApprox: s.approx,
    ...(f ? { finishedAt: f.date, approx: f.approx } : {}),
  });
}
