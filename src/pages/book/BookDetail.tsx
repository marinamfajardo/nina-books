import { MonthYearPicker } from '../../components/MonthYearPicker';
import { fromStored, readDateLabel, startApproxOf, toStored, type MonthYear } from '../../domain/readDate';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { EditionsStrip, SeriesStrip } from '../../components/BookBrowser';
import { BookForm } from '../../components/BookForm';
import { FeelingPicker } from '../../components/FeelingPicker';
import { feelingLabel } from '../../domain/feelings';
import { countryName } from '../../domain/countries';
import { CaptureButton, ChipSelect, Cover, Modal, Progress, Stars, fmtDate, useToast } from '../../components/ui';
import { CoverStep } from '../../components/CoverCropper';
import { shrinkImage } from '../../services/media';
import { db } from '../../db';
import { changeStatus, deleteBook, replaceMedia, updateBook } from '../../data/actions';
import { useBook } from '../../data/hooks';
import { linkBooks, setReadingDates, updateFromDraft } from '../../data/saveDraft';
import { EditionPicker } from '../../components/EditionPicker';
import { FORMAT_LABEL, OWNERSHIP_LABEL, STATUS_LABEL, STATUSES } from '../../domain/constants';
import { currentPage, progressPercent, today } from '../../domain/stats';
import { BookGlossaryTab } from '../Glossary';
import { NotesTab } from './NotesTab';
import { PhotosTab, QuotesTab } from './QuotesPhotos';
import { ReadingTab } from './ReadingTab';
import { SummaryTab } from './SummaryTab';

const TABS = [
  ['geral', 'Visão geral'], ['resumo', 'Resumo e resenha'], ['leitura', 'Leitura'], ['comentarios', 'Comentários'], ['citacoes', 'Citações'],
  ['glossario', 'Glossário'], ['fotos', 'Fotos'],
] as const;
type Tab = (typeof TABS)[number][0];

export default function BookDetail() {
  const { id } = useParams();
  const book = useBook(id);
  const allBooks = useLiveQuery(() => db.books.toArray(), []) ?? [];
  const nav = useNavigate();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('aba') as Tab) || 'geral';
  const [editing, setEditing] = useState(false);
  const [similar, setSimilar] = useState<'menu' | 'pick' | null>(null);
  const [coverPhoto, setCoverPhoto] = useState<Blob | null>(null);
  const [finishing, setFinishing] = useState<'lido' | 'desisti' | null>(null);
  const [finishWhen, setFinishWhen] = useState<MonthYear>(() => ({ year: new Date().getFullYear(), month: new Date().getMonth() + 1 }));
  const [finishSynopsis, setFinishSynopsis] = useState('');
  const sessions = useLiveQuery(() => (id ? db.sessions.where('bookId').equals(id).toArray() : []), [id]) ?? [];
  const readings = useLiveQuery(() => (id ? db.readings.where('bookId').equals(id).toArray() : []), [id]) ?? [];
  const loan = useLiveQuery(() => (id ? db.loans.where('bookId').equals(id).filter((l) => !l.returnedAt).first() : undefined), [id]);

  if (book === undefined) return <div className="empty">Carregando…</div>;
  if (!book) return <div className="empty">Livro não encontrado. <Link to="/">Voltar à estante</Link></div>;

  const last = [...readings].sort((a, b) => a.number - b.number).pop();
  const page = last ? currentPage(sessions, last.id) : 0;
  const pct = book.status === 'lido' ? 100 : progressPercent(page, book.pageCount);

  const setStatus = async (s: typeof book.status | undefined) => {
    if (!s || s === book.status) return;
    if (s === 'lido' || s === 'desisti') {
      setFinishWhen({ year: new Date().getFullYear(), month: new Date().getMonth() + 1 });
      setFinishSynopsis(book.synopsis ?? '');
      setFinishing(s);
      return;
    }
    await changeStatus(book.id, s);
    toast(`Status: ${STATUS_LABEL[s]}`);
  };

  return (
    <div>
      <div className="row between nowrap" style={{ marginBottom: 8 }}>
        <button className="icon" onClick={() => nav(-1)} aria-label="Voltar" style={{ fontSize: '1.4rem' }}>‹</button>
        <div className="row nowrap" style={{ gap: 2 }}>
          <button className="icon" aria-label="Favorito" style={{ color: 'var(--accent)' }} onClick={() => updateBook(book.id, { favorite: !book.favorite })}>
            {book.favorite ? '♥' : '♡'}
          </button>
          <button className="secondary small" onClick={() => setEditing(true)}>Editar</button>
        </div>
      </div>

      <div className="book-hero">
        <div>
          <Cover book={book} showFav={false} />
          <div className="row" style={{ justifyContent: 'center', gap: 0, marginTop: 4 }}>
            <CaptureButton accept="image/*" capture={false} className="ghost small" onFile={async (f) => setCoverPhoto(await shrinkImage(f, 1600))}>🖼️ Trocar capa</CaptureButton>
          </div>
        </div>
        <div>
          <h1 style={{ marginBottom: 2 }}>{book.title}</h1>
          {book.subtitle && <div className="muted" style={{ marginBottom: 4 }}>{book.subtitle}</div>}
          {book.editionLanguage && <div className="small" style={{ marginBottom: 4 }}><span className="badge">🌐 Exemplar em {book.editionLanguage}</span></div>}
          {book.series && <div className="small" style={{ marginBottom: 4 }}><Link to={`/grupo/serie/${encodeURIComponent(book.series)}`}>📚 {book.series}{book.seriesNumber ? ` · volume ${book.seriesNumber}` : ''}</Link></div>}
          <div style={{ fontWeight: 700 }}>
            {book.authors.map((a, i) => <span key={a}>{i > 0 && ', '}<Link to={`/autor/${encodeURIComponent(a)}`}>{a}</Link></span>)}
          </div>
          <div className="small muted mt" style={{ marginTop: 6 }}>
            {[book.publisher, book.year, book.pageCount && `${book.pageCount} páginas`, book.isbn && `ISBN ${book.isbn}`].filter(Boolean).join(' · ')}
          </div>
          <div className="mt"><Stars value={book.rating} onChange={(rating) => updateBook(book.id, { rating })} /></div>
          {book.feelings?.length ? <div className="feeling-row mt" title={book.feelings.map(feelingLabel).join(', ')}>{book.feelings.join(' ')}</div> : null}
          {book.pageCount ? (
            <div className="mt">
              <div className="row between small"><span>Página {book.status === 'lido' ? book.pageCount : page} de {book.pageCount}</span><b>{pct}%</b></div>
              <Progress pct={pct} />
            </div>
          ) : null}
        </div>
      </div>

      <div className="mt">
        <ChipSelect options={STATUSES} labels={STATUS_LABEL} value={book.status} onChange={setStatus} scroll />
      </div>

      <div className="tabs mt">
        {TABS.map(([k, label]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setParams({ aba: k }, { replace: true })}>{label}</button>
        ))}
      </div>

      {tab === 'geral' && (
        <div>
          <div className="card stack">
            <div className="chips">
              {book.genres.map((g) => <Link key={g} to={`/grupo/genero/${encodeURIComponent(g)}`} className="chip" style={{ textDecoration: 'none' }}>{g}</Link>)}
              {book.tags.map((t) => <Link key={t} to={`/grupo/tag/${encodeURIComponent(t)}`} className="chip" style={{ textDecoration: 'none' }}>#{t}</Link>)}
              {!book.genres.length && !book.tags.length && <span className="small muted">Sem gênero ou tags — toque em Editar para classificar.</span>}
            </div>
            <div className="grid2 small">
              <div><span className="muted">Li em</span><br /><b>{book.readingLanguage ?? '—'}</b></div>
              <div><span className="muted">Idioma original</span><br /><b>{book.originalLanguage ?? '—'}</b></div>
              <div><span className="muted">🌍 Escrito em</span><br /><b>{book.country ? countryName(book.country) : '—'}</b></div>
              <div><span className="muted">Formato</span><br /><b>{book.format ? FORMAT_LABEL[book.format] : '—'}</b></div>
              <div><span className="muted">Exemplar</span><br /><b>{book.ownership ? OWNERSHIP_LABEL[book.ownership] : '—'}</b></div>
              <div><span className="muted">📍 Onde está</span><br /><b>{loan ? `Emprestado para ${loan.person}` : book.location ?? '—'}</b></div>
              {last && <div><span className="muted">Início</span><br /><b>{readDateLabel(last.startedAt, startApproxOf(last))}</b></div>}
              {last?.finishedAt && <div><span className="muted">{last.outcome === 'abandonada' ? 'Desisti em' : 'Conclusão'}</span><br /><b>{readDateLabel(last.finishedAt, last.approx)}</b></div>}
            </div>
            {loan && <div className="alert info small">📤 Emprestado para <b>{loan.person}</b> desde {fmtDate(loan.date)}. <Link to="/emprestimos">Ver empréstimos</Link></div>}
          </div>
          <div className="card">
            <h3>💗 Como o livro me fez sentir</h3>
            <FeelingPicker value={book.feelings ?? []} onChange={(feelings) => updateBook(book.id, { feelings })} />
          </div>
          {book.synopsis ? (
            <div className="card">
              <div className="row between"><h3 style={{ margin: 0 }}>📖 Sinopse</h3><button className="ghost small" onClick={() => setParams({ aba: 'resumo' }, { replace: true })}>editar</button></div>
              <p className="pre">{book.synopsis}</p>
            </div>
          ) : (
            <button className="secondary block" style={{ marginBottom: 14 }} onClick={() => setParams({ aba: 'resumo' }, { replace: true })}>📖 Adicionar sinopse</button>
          )}
          <button className="secondary block" style={{ marginBottom: 14 }} onClick={() => setSimilar('menu')}>🌐 Adicionar similar (outro idioma)</button>
          {similar === 'menu' && (
            <Modal title="Mesmo livro em outro idioma" onClose={() => setSimilar(null)}>
              <p className="small muted">Os livros ficam separados na estante, mas ligados como uma coleção. Na página de cada um aparece o quadro “🌐 Outros idiomas”.</p>
              <div className="stack">
                <button className="block" onClick={() => nav(`/adicionar?mesmo=${book.id}`)}>📷 Cadastrar o livro agora</button>
                <button className="secondary block" onClick={() => setSimilar('pick')}>📚 Já está na minha estante</button>
              </div>
            </Modal>
          )}
          {similar === 'pick' && (
            <EditionPicker excludeId={book.id} onClose={() => setSimilar(null)} onPick={async (b) => {
              await linkBooks(book.id, b.id);
              setSimilar(null);
              toast('Livros ligados 🌐');
            }} />
          )}
          <div className="row">
            <Link to={`/emprestimos?livro=${book.id}`} className="btn secondary grow">📤 Emprestar</Link>
            <button className="danger grow" onClick={async () => {
              if (confirm(`Apagar “${book.title}” e tudo dele (anotações, fotos, sessões)? Isso não pode ser desfeito.`)) {
                await deleteBook(book.id);
                toast('Livro apagado');
                nav('/', { replace: true });
              }
            }}>Apagar livro</button>
          </div>
        </div>
      )}
      {tab === 'resumo' && <SummaryTab book={book} />}
      {tab === 'leitura' && <ReadingTab book={book} sessions={sessions} readings={readings} />}
      {(tab === 'comentarios' || (tab as string) === 'notas' || (tab as string) === 'midia') && <NotesTab bookId={book.id} mode="comentarios" />}
      {tab === 'citacoes' && <QuotesTab bookId={book.id} language={book.readingLanguage} />}
      {tab === 'fotos' && (
        <div>
          <h3>📷 Fotos do livro</h3>
          <NotesTab bookId={book.id} mode="fotos" />
          <h3 className="mt">📄 Páginas fotografadas (com texto pesquisável)</h3>
          <PhotosTab bookId={book.id} />
        </div>
      )}
      {tab === 'glossario' && <BookGlossaryTab book={book} />}

      <SeriesStrip book={book} books={allBooks} />
      <EditionsStrip book={book} books={allBooks} onUnlink={async () => {
        if (confirm('Desligar este exemplar das outras edições? Os livros continuam na estante, só deixam de aparecer juntos.')) {
          await updateBook(book.id, { workId: undefined, editionLanguage: undefined });
        }
      }} />

      {coverPhoto && (
        <Modal title="Nova capa" onClose={() => setCoverPhoto(null)}>
          <CoverStep
            photo={coverPhoto}
            onRetake={() => setCoverPhoto(null)}
            onDone={async (blob) => {
              const coverId = await replaceMedia(book.coverId, blob, 'capa');
              await updateBook(book.id, { coverId, coverUrl: undefined });
              setCoverPhoto(null);
              toast('Capa trocada 📚');
            }}
          />
        </Modal>
      )}

      {editing && (
        <Modal title="Editar livro" onClose={() => setEditing(false)}>
          <BookForm
            dates={!!last}
            initial={{
              ...book,
              ...(last ? (() => {
                const s = fromStored(last.startedAt, startApproxOf(last));
                const f = fromStored(last.finishedAt, last.approx);
                return { startYear: s.year, startMonth: s.month, readYear: f.year, readMonth: f.month };
              })() : {}),
            }}
            onCancel={() => setEditing(false)}
            onSave={async (d) => {
              if (d.status === 'lido' || d.status === 'desisti') {
                const s = d.status;
                await updateFromDraft(book.id, { ...d, status: book.status });
                if (last && s === book.status) {
                  await setReadingDates(last.id, { year: d.startYear, month: d.startMonth }, { year: d.readYear, month: d.readMonth });
                }
                setEditing(false);
                if (s !== book.status) { setFinishWhen({ year: new Date().getFullYear(), month: new Date().getMonth() + 1 }); setFinishSynopsis(d.synopsis ?? book.synopsis ?? ''); setFinishing(s); }
                return;
              }
              await updateFromDraft(book.id, d);
              if (last && d.status === book.status) {
                await setReadingDates(last.id, { year: d.startYear, month: d.startMonth }, { year: d.readYear, month: d.readMonth });
              }
              setEditing(false);
              toast('Alterações salvas');
            }}
          />
        </Modal>
      )}

      {finishing && (
        <Modal title={finishing === 'lido' ? 'Terminei! 🎉' : 'Desisti do livro'} onClose={() => setFinishing(null)}>
          <div className="stack">
            <MonthYearPicker label={finishing === 'lido' ? 'Quando terminou?' : 'Quando parou?'} value={finishWhen} onChange={setFinishWhen} />
            {finishing === 'lido' && (
              <div><span className="small muted" style={{ fontWeight: 700 }}>💗 Como o livro te fez sentir?</span>
                <FeelingPicker value={book.feelings ?? []} onChange={(feelings) => updateBook(book.id, { feelings })} />
              </div>
            )}
            {finishing === 'lido' && (
              <label className="field"><span>📖 Sinopse do livro (opcional)</span>
                <textarea rows={5} value={finishSynopsis} onChange={(e) => setFinishSynopsis(e.target.value)} placeholder="Agora que você terminou, escreva a sinopse com suas palavras…" />
              </label>
            )}
            <p className="small muted">
              {finishing === 'lido'
                ? 'As páginas que ainda não estavam registradas em sessões serão contadas nesta data.'
                : 'Só as páginas que você registrou como lidas entram nas estatísticas.'}
            </p>
            <button className="block" onClick={async () => {
              const when = toStored(finishWhen, today(), true);
              await changeStatus(book.id, finishing, when.date, when.approx);
              if (finishing === 'lido' && finishSynopsis.trim() !== (book.synopsis ?? '')) {
                await updateBook(book.id, { synopsis: finishSynopsis.trim() || undefined });
              }
              setFinishing(null);
              toast(finishing === 'lido' ? 'Parabéns pela leitura! 📖' : 'Status: Desisti');
            }}>Confirmar</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
