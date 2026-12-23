import { editionLabel, otherEditions } from '../domain/editions';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { Book, Format, Status } from '../db';
import { useLibrary, useList, type BookMeta } from '../data/hooks';
import { FORMAT_LABEL, STATUS_LABEL, STATUSES } from '../domain/constants';
import { applyFilters, countActive, seriesBooks, SORT_LABEL, sortBooks, type Filters, type SortKey } from '../domain/filters';
import { ChipSelect, Cover, Icon, Modal, Stars } from './ui';
import { BulkBar } from './BulkActions';
import { isRated, ratingSections } from '../domain/rating';

const VIEW_KEY = 'nina.view';
const SORT_KEY = 'nina.sort';

const loadPref = <T,>(key: string, fallback: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T) ?? fallback;
  } catch {
    return fallback;
  }
};

/** Seleção de vários livros (modo "Selecionar"). */
export interface Selection { ids: Set<string>; toggle: (id: string) => void }

/** Item que vira um botão com ✓ quando está selecionando, ou um link para o livro. */
function Item({ book, sel, className, children }: { book: Book; sel?: Selection; className: string; children: React.ReactNode }) {
  if (!sel) return <Link to={`/livro/${book.id}`} className={className}>{children}</Link>;
  const on = sel.ids.has(book.id);
  return (
    <button type="button" className={`${className} pick${on ? ' on' : ''}`} aria-pressed={on} onClick={() => sel.toggle(book.id)}>
      <span className="check">{on ? '✓' : ''}</span>
      {children}
    </button>
  );
}

export function BookGrid({ books, meta, sel }: { books: Book[]; meta: Map<string, BookMeta>; sel?: Selection }) {
  return (
    <div className="shelf-grid">
      {books.map((b) => (
        <Item key={b.id} book={b} sel={sel} className="shelf-item">
          <Cover book={b} pct={meta.get(b.id)?.pct} />
          <div className="t">{b.title}</div>
          <div className="a ellipsis">{b.authors.join(', ')}</div>
        </Item>
      ))}
    </div>
  );
}

export function BookList({ books, meta, sel }: { books: Book[]; meta: Map<string, BookMeta>; sel?: Selection }) {
  return (
    <div>
      {books.map((b) => {
        const m = meta.get(b.id);
        return (
          <Item key={b.id} book={b} sel={sel} className="list-item">
            <Cover book={b} showFav={false} />
            <div className="grow">
              <div style={{ fontWeight: 700 }}>{b.favorite && <span style={{ color: 'var(--accent)' }}>♥ </span>}{b.title}</div>
              <div className="small muted ellipsis">{b.authors.join(', ')}{b.pageCount ? ` · ${b.pageCount} p.` : ''}</div>
              <div className="row" style={{ gap: 6, marginTop: 4 }}>
                <span className="badge">{STATUS_LABEL[b.status]}</span>
                {b.editionLanguage && <span className="badge">🌐 {b.editionLanguage}</span>}
                {isRated(b.rating) && <Stars value={b.rating} />}
                {b.feelings?.length ? <span>{b.feelings.slice(0, 4).join('')}</span> : null}
                {m && m.pct > 0 && m.pct < 100 && <span className="small muted">{m.pct}%</span>}
              </div>
              {b.location && <div className="small muted ellipsis" style={{ marginTop: 2 }}>📍 {b.location}</div>}
            </div>
          </Item>
        );
      })}
    </div>
  );
}

/** Estante com filtros combináveis, ordenação e alternância grade/lista. */
export function BookBrowser({ base = {}, hide = [], queueLink = false }: { base?: Filters; hide?: (keyof Filters)[]; queueLink?: boolean }) {
  const navigate = useNavigate();
  const lib = useLibrary();
  const languages = useList('language');
  const [view, setView] = useState<'grade' | 'lista'>(() => loadPref(VIEW_KEY, 'grade'));
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>(() => loadPref(SORT_KEY, { key: 'adicao', desc: true }));
  const [filters, setFilters] = useState<Filters>({});
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const sel: Selection | undefined = picked ? {
    ids: picked,
    toggle: (id) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; }),
  } : undefined;

  const years = useMemo(() => [...new Set([...lib.meta.values()].flatMap((m) => m.years))].sort().reverse(), [lib.meta]);
  const shown = useMemo(
    () => sortBooks(applyFilters(lib.books, lib.meta, { ...filters, ...base }), lib.meta, sort.key, sort.desc),
    [lib.books, lib.meta, filters, base, sort],
  );

  const save = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };
  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));
  const active = countActive(filters);

  return (
    <div className={picked ? 'selecting' : undefined}>
      <div className="row between" style={{ marginBottom: 10 }}>
        <ChipSelect
          scroll
          options={STATUSES.filter(() => !hide.includes('status'))}
          labels={STATUS_LABEL}
          value={filters.status}
          // na estante, "Quero ler" abre a fila (com a roleta)
          onChange={(status) => (queueLink && status === 'quero_ler' ? navigate('/quero-ler') : set({ status }))}
        />
      </div>
      <div className="row between nowrap" style={{ marginBottom: 12 }}>
        <span className="small muted">{shown.length} {shown.length === 1 ? 'livro' : 'livros'}</span>
        <div className="row nowrap" style={{ gap: 4 }}>
          <button className={picked ? 'small' : 'secondary small'} onClick={() => setPicked(picked ? null : new Set())}>{picked ? 'Cancelar' : 'Selecionar'}</button>
          <button className="secondary small" onClick={() => setOpen(true)}>Filtros{active ? ` (${active})` : ''}</button>
          <button
            className="icon"
            aria-label={view === 'grade' ? 'Ver em lista' : 'Ver em grade'}
            onClick={() => { const v = view === 'grade' ? 'lista' : 'grade'; setView(v); save(VIEW_KEY, v); }}
          >
            {view === 'grade' ? Icon.list() : Icon.grid()}
          </button>
        </div>
      </div>

      {lib.loaded && shown.length === 0 && (
        <div className="empty">
          <div className="big">📚</div>
          {lib.books.length === 0 ? (
            <>
              <p>Sua estante está vazia.</p>
              <Link className="btn" to="/adicionar">Adicionar o primeiro livro</Link>
            </>
          ) : <p>Nenhum livro com esses filtros.</p>}
        </div>
      )}
      {(base.status ?? filters.status) === 'lido' ? (
        // livros lidos: agrupados pela nota, da maior para a menor
        ratingSections(shown).map((sec) => (
          <div key={sec.rating} className="rating-section">
            <div className="row between rating-head">
              <h3 style={{ margin: 0 }}>{sec.title}</h3>
              {isRated(sec.rating) && <Stars value={sec.rating} />}
            </div>
            {view === 'grade' ? <BookGrid books={sec.items} meta={lib.meta} sel={sel} /> : <BookList books={sec.items} meta={lib.meta} sel={sel} />}
          </div>
        ))
      ) : view === 'grade' ? <BookGrid books={shown} meta={lib.meta} sel={sel} /> : <BookList books={shown} meta={lib.meta} sel={sel} />}

      {picked && (
        <BulkBar
          ids={shown.filter((b) => picked.has(b.id)).map((b) => b.id)}
          total={shown.length}
          onAll={() => setPicked(picked.size >= shown.length && shown.every((b) => picked.has(b.id)) ? new Set() : new Set(shown.map((b) => b.id)))}
          onDone={() => setPicked(null)}
        />
      )}

      {open && (
        <Modal title="Filtros e ordem" onClose={() => setOpen(false)}>
          <div className="stack">
            <label className="row"><input type="checkbox" checked={!!filters.favorite} onChange={(e) => set({ favorite: e.target.checked || undefined })} /> Só favoritos ♥ (e 5★ ou mais)</label>
            {!hide.includes('language') && (
              <label className="field"><span>Idioma de leitura</span>
                <select value={filters.language ?? ''} onChange={(e) => set({ language: e.target.value || undefined })}>
                  <option value="">Todos</option>
                  {languages.map((l) => <option key={l}>{l}</option>)}
                </select>
              </label>
            )}
            <label className="field"><span>Nota mínima</span>
              <select value={filters.minRating ?? 0} onChange={(e) => set({ minRating: Number(e.target.value) || undefined })}>
                <option value={0}>Qualquer</option>
                {[2, 4, 6, 8, 9, 10].map((r) => <option key={r} value={r}>{r / 2}★ ou mais</option>)}
              </select>
            </label>
            {!hide.includes('format') && (
              <label className="field"><span>Formato</span>
                <select value={filters.format ?? ''} onChange={(e) => set({ format: (e.target.value || undefined) as Format | undefined })}>
                  <option value="">Todos</option>
                  {(Object.keys(FORMAT_LABEL) as Format[]).map((f) => <option key={f} value={f}>{FORMAT_LABEL[f]}</option>)}
                </select>
              </label>
            )}
            {!hide.includes('year') && (
              <label className="field"><span>Ano de leitura</span>
                <select value={filters.year ?? ''} onChange={(e) => set({ year: e.target.value || undefined })}>
                  <option value="">Todos</option>
                  {years.map((y) => <option key={y}>{y}</option>)}
                </select>
              </label>
            )}
            {!hide.includes('status') && (
              <label className="field"><span>Status</span>
                <select value={filters.status ?? ''} onChange={(e) => set({ status: (e.target.value || undefined) as Status | undefined })}>
                  <option value="">Todos</option>
                  {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                </select>
              </label>
            )}
            <div className="grid2">
              <label className="field"><span>Ordenar por</span>
                <select value={sort.key} onChange={(e) => { const s = { ...sort, key: e.target.value as SortKey }; setSort(s); save(SORT_KEY, s); }}>
                  {(Object.keys(SORT_LABEL) as SortKey[]).map((k) => <option key={k} value={k}>{SORT_LABEL[k]}</option>)}
                </select>
              </label>
              <label className="field"><span>Ordem</span>
                <select value={sort.desc ? 'desc' : 'asc'} onChange={(e) => { const s = { ...sort, desc: e.target.value === 'desc' }; setSort(s); save(SORT_KEY, s); }}>
                  <option value="asc">Crescente (A→Z, menor→maior)</option>
                  <option value="desc">Decrescente (Z→A, mais recente)</option>
                </select>
              </label>
            </div>
            <div className="row">
              <button className="secondary grow" onClick={() => setFilters({})}>Limpar filtros</button>
              <button className="grow" onClick={() => setOpen(false)}>Ver {shown.length} livros</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** Faixa com os livros da mesma saga (capas pequenas, com estrelas). */
export function SeriesStrip({ book, books }: { book: Book; books: Book[] }) {
  // o mesmo livro em vários idiomas aparece uma vez só (o que está aberto, se for dele)
  const seen = new Set<string>();
  const list = seriesBooks(books, book.series)
    .sort((a, b) => (a.id === book.id ? -1 : b.id === book.id ? 1 : 0))
    .filter((b) => {
      const k = b.workId ?? b.id;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => (a.seriesNumber ?? 999) - (b.seriesNumber ?? 999) || a.title.localeCompare(b.title, 'pt-BR'));
  if (!book.series || list.length < 2) return null;
  return (
    <div className="card mt series-strip">
      <div className="row between">
        <h3 style={{ margin: 0 }}>📚 Saga {book.series}</h3>
        <Link to={`/grupo/serie/${encodeURIComponent(book.series)}`} className="small">ver todos</Link>
      </div>
      <div className="strip">
        {list.map((b) => (
          <Link key={b.id} to={`/livro/${b.id}`} className={`strip-item${b.id === book.id ? ' current' : ''}`} aria-current={b.id === book.id}>
            <Cover book={b} />
            <div className="small" style={{ fontWeight: 700, marginTop: 4 }}>{b.seriesNumber ? `Vol. ${b.seriesNumber}` : ''}</div>
            <div className="small ellipsis">{b.title}</div>
            {isRated(b.rating) ? <Stars value={b.rating} /> : <span className="small muted">{STATUS_LABEL[b.status]}</span>}
          </Link>
        ))}
      </div>
    </div>
  );
}

/** Faixa com o mesmo livro em outras edições/idiomas (igual à da saga). */
export function EditionsStrip({ book, books, onUnlink }: { book: Book; books: Book[]; onUnlink: () => void }) {
  const others = otherEditions(book, books);
  if (!others.length) return null;
  const list = [book, ...others];
  return (
    <div className="card mt series-strip">
      <div className="row between">
        <h3 style={{ margin: 0 }}>🌐 Outros idiomas</h3>
        <button className="ghost small" onClick={onUnlink}>desligar</button>
      </div>
      <div className="strip">
        {list.map((b) => (
          <Link key={b.id} to={`/livro/${b.id}`} className={`strip-item${b.id === book.id ? ' current' : ''}`} aria-current={b.id === book.id}>
            <Cover book={b} />
            <div className="small" style={{ fontWeight: 700, marginTop: 4 }}>{editionLabel(b) ?? 'Sem idioma'}</div>
            <div className="small ellipsis">{b.title}</div>
            {isRated(b.rating) ? <Stars value={b.rating} /> : <span className="small muted">{STATUS_LABEL[b.status]}</span>}
          </Link>
        ))}
      </div>
    </div>
  );
}
