import { MonthYearPicker } from './MonthYearPicker';
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Book, type Format, type ListKind, type Ownership, type Status } from '../db';
import { ensureListItems } from '../data/actions';
import { useList } from '../data/hooks';
import { DEFAULT_WORDS_PER_PAGE, FORMAT_LABEL, OWNERSHIP_LABEL, STATUS_LABEL, STATUSES } from '../domain/constants';
import { hasApiKey, researchBook } from '../services/claude';
import { shrinkImage } from '../services/media';
import { CoverStep } from './CoverCropper';
import { FeelingPicker } from './FeelingPicker';
import { ListEditor } from './ListEditor';
import { EditionPicker } from './EditionPicker';
import { workIdFor } from '../domain/editions';
import { COUNTRY_OPTIONS, toCountryCode } from '../domain/countries';
import { CaptureButton, ChipSelect, Cover, ErrorBox, Modal, MultiChips, Stars } from './ui';

export type BookDraft = Partial<Book> & {
  title: string; authors: string[]; coverBlob?: Blob; readYear?: number; readMonth?: number; startYear?: number; startMonth?: number;
  /** livro escolhido como "o mesmo livro" (outra edição/idioma) */
  linkTo?: string;
};


const num = (s: string) => (s.trim() === '' ? undefined : Math.max(0, Number(s)) || undefined);

/** Formulário completo do livro (cadastro e edição). */
/** Escolha do resumo no cadastro: a IA pesquisa na internet, ou a pessoa escreve. */
function SummaryChooser({ d, set, authors }: { d: BookDraft; set: (p: Partial<BookDraft>) => void; authors: string[] }) {
  const [mode, setMode] = useState<'ia' | 'manual' | null>(d.summaryAI ? 'ia' : d.summaryManual ? 'manual' : null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [noWeb, setNoWeb] = useState(false);

  const search = async () => {
    setMode('ia');
    setErr(null);
    setBusy(true);
    try {
      const r = await researchBook(d.title, authors);
      setNoWeb(!r.searchedWeb);
      // só completa os campos que ainda estão vazios
      set({
        summaryAI: r.summary, summaryAISources: r.sources, summaryAIDate: new Date().toISOString(),
        publisher: d.publisher ?? r.publisher, year: d.year ?? r.year, pageCount: d.pageCount ?? r.pageCount,
        originalLanguage: d.originalLanguage ?? r.originalLanguage, synopsis: d.synopsis ?? r.synopsis,
        series: d.series ?? r.series, seriesNumber: d.seriesNumber ?? r.seriesNumber,
        country: d.country ?? toCountryCode(r.country),
      });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card" style={{ background: 'var(--surface-2)', boxShadow: 'none' }}>
      <h3>Resumo do livro</h3>
      <div className="summary-choice">
        <button type="button" className={mode === 'ia' ? '' : 'secondary'} disabled={busy || !d.title.trim() || !hasApiKey()} onClick={search}>
          {busy ? '⏳ Pesquisando…' : '✨ Buscar na internet'}
        </button>
        <button type="button" className={mode === 'manual' ? '' : 'secondary'} onClick={() => setMode('manual')}>✍️ Eu escrevo</button>
      </div>
      {!hasApiKey() && <p className="small muted mt">Para a IA buscar o resumo, cadastre a chave em Ajustes.</p>}
      <ErrorBox error={err} />
      {busy && <p className="small muted mt">A IA está pesquisando “{d.title}” na internet. Pode levar até um minuto…</p>}
      {mode === 'ia' && d.summaryAI && (
        <div className="mt">
          <span className="badge ai">✨ gerado por IA — pode editar</span>
          {noWeb && <p className="small muted" style={{ margin: '6px 0 0' }}>⚠️ Desta vez a IA não conseguiu pesquisar na internet e escreveu com o que já sabe. Confira as informações.</p>}
          <textarea className="mt" rows={10} style={{ minHeight: 220 }} value={d.summaryAI} onChange={(e) => set({ summaryAI: e.target.value })} />
          {d.summaryAISources?.length ? <p className="small muted">Fontes: {d.summaryAISources.map((s) => s.title).slice(0, 3).join(' · ')}</p> : null}
          <p className="small muted">A IA também completou editora, ano, páginas, série e país de origem quando encontrou. Confira abaixo.</p>
        </div>
      )}
      {mode === 'manual' && (
        <textarea className="mt" rows={8} autoFocus placeholder="Com suas palavras: do que o livro trata?" value={d.summaryManual ?? ''} onChange={(e) => set({ summaryManual: e.target.value || undefined })} />
      )}
    </div>
  );
}

export function BookForm({ initial, onSave, onCancel, saveLabel = 'Salvar', withSummary = false, dates = false }: {
  initial: BookDraft; onSave: (d: BookDraft) => Promise<void> | void; onCancel?: () => void; saveLabel?: string; withSummary?: boolean;
  /** mostra as datas da leitura (ao editar um livro já começado/lido) */
  dates?: boolean;
}) {
  const [newPhoto, setNewPhoto] = useState<Blob | null>(null);
  const [listEdit, setListEdit] = useState<ListKind | null>(null);
  const [picking, setPicking] = useState(false);
  const [d, setD] = useState<BookDraft>({ status: 'quero_ler', favorite: false, rating: 0, genres: [], tags: [], ...initial });
  const linkedTitle = useLiveQuery(async () => {
    if (!d.workId) return undefined;
    const others = await db.books.filter((b) => b.id !== d.id && (b.workId === d.workId || b.id === d.workId)).toArray();
    return others.map((b) => `${b.title}${b.editionLanguage ? ` (${b.editionLanguage})` : ''}`).join(', ') || undefined;
  }, [d.workId, d.id]);
  const [authors, setAuthors] = useState(initial.authors.join(', '));
  const [previewUrl, setPreviewUrl] = useState<string | undefined>(() => (initial.coverBlob ? URL.createObjectURL(initial.coverBlob) : undefined));
  const [saving, setSaving] = useState(false);
  const genres = useList('genre');
  const seriesNames = [...new Set((useLiveQuery(() => db.books.toArray(), []) ?? []).map((b) => b.series).filter(Boolean) as string[])].sort();
  const languages = useList('language');
  const tags = useList('tag');
  const locations = useList('location');
  const set = (p: Partial<BookDraft>) => setD((x) => ({ ...x, ...p }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!d.title.trim()) return;
    setSaving(true);
    try {
      await onSave({ ...d, title: d.title.trim(), authors: authors.split(',').map((a) => a.trim()).filter(Boolean) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="stack">
      <div className="row nowrap" style={{ alignItems: 'flex-start' }}>
        <div style={{ width: 96, flex: 'none' }}>
          {previewUrl ? (
            <div className="cover"><img src={previewUrl} alt="Capa" /></div>
          ) : (
            <Cover book={{ title: d.title || 'Sem título', authors: authors.split(','), coverId: d.coverId, coverUrl: d.coverUrl, favorite: false }} />
          )}
          <CaptureButton accept="image/*" capture={false} className="ghost small" onFile={async (f) => setNewPhoto(await shrinkImage(f, 1600))}>
            🖼️ {d.coverBlob || d.coverId || d.coverUrl ? 'Trocar capa' : 'Capa'}
          </CaptureButton>
        </div>
        <div className="grow stack">
          <label className="field"><span>Título *</span><input required value={d.title} onChange={(e) => set({ title: e.target.value })} /></label>
          <label className="field"><span>Subtítulo</span><input value={d.subtitle ?? ''} onChange={(e) => set({ subtitle: e.target.value || undefined })} /></label>
        </div>
      </div>
      <div className="card" style={{ background: 'var(--surface-2)', boxShadow: 'none', marginBottom: 0 }}>
        {d.workId ? (
          <div className="stack" style={{ gap: 6 }}>
            <div className="row between nowrap">
              <span className="small">📚 Mesmo livro que <b>{linkedTitle ?? 'outro exemplar'}</b></span>
              <button type="button" className="ghost small" onClick={() => set({ workId: undefined, linkTo: undefined })}>desfazer</button>
            </div>
            <label className="field"><span>🌐 Idioma deste exemplar</span>
              <select value={d.editionLanguage ?? ''} onChange={async (e) => {
                let v = e.target.value;
                if (v === '__novo') {
                  v = prompt('Nome do idioma:')?.trim() ?? '';
                  if (v) await ensureListItems('language', [v]);
                }
                set({ editionLanguage: v || undefined });
              }}>
                <option value="">Escolha…</option>
                {[...new Set([...languages, ...(d.editionLanguage ? [d.editionLanguage] : [])])].map((l) => <option key={l}>{l}</option>)}
                <option value="__novo">+ Adicionar idioma…</option>
              </select>
            </label>
          </div>
        ) : (
          <button type="button" className="ghost small" style={{ padding: 0 }} onClick={() => setPicking(true)}>📚 Tenho este livro em outra edição/idioma</button>
        )}
      </div>
      <label className="field"><span>Autor(es) / grupo — separe por vírgula</span><input value={authors} placeholder="Ex.: Machado de Assis — ou Marvel, DC, Disney" onChange={(e) => setAuthors(e.target.value)} /></label>
      <div className="grid2" style={{ gridTemplateColumns: '2fr 1fr' }}>
        <label className="field"><span>Série ou saga (opcional)</span>
          <input list="series-list" placeholder="Ex.: Harry Potter" value={d.series ?? ''} onChange={(e) => set({ series: e.target.value || undefined })} />
        </label>
        <label className="field"><span>Volume nº</span>
          <input inputMode="decimal" placeholder="1" value={d.seriesNumber ?? ''} onChange={(e) => set({ seriesNumber: Number(e.target.value.replace(',', '.')) || undefined })} />
        </label>
      </div>
      <datalist id="series-list">{seriesNames.map((n) => <option key={n} value={n} />)}</datalist>
      {withSummary && <SummaryChooser d={d} set={set} authors={authors.split(',').map((a) => a.trim()).filter(Boolean)} />}
      <div className="grid2">
        <label className="field"><span>Editora</span><input value={d.publisher ?? ''} onChange={(e) => set({ publisher: e.target.value || undefined })} /></label>
        <label className="field"><span>Ano</span><input inputMode="numeric" value={d.year ?? ''} onChange={(e) => set({ year: num(e.target.value) })} /></label>
        <label className="field"><span>ISBN</span><input inputMode="numeric" value={d.isbn ?? ''} onChange={(e) => set({ isbn: e.target.value.replace(/[^0-9Xx]/g, '') || undefined })} /></label>
        <label className="field"><span>Nº de páginas</span><input inputMode="numeric" value={d.pageCount ?? ''} onChange={(e) => set({ pageCount: num(e.target.value) })} /></label>
      </div>
      <label className="field"><span>🌍 País onde foi escrito (original)</span>
        <select value={d.country ?? ''} onChange={(e) => set({ country: e.target.value || undefined })}>
          <option value="">—</option>
          {COUNTRY_OPTIONS.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select>
      </label>
      <label className="field"><span>Idioma original</span><input value={d.originalLanguage ?? ''} onChange={(e) => set({ originalLanguage: e.target.value || undefined })} list="langs" /></label>
      <datalist id="langs">{languages.map((l) => <option key={l} value={l} />)}</datalist>
      <label className="field"><span>Sinopse da editora</span><textarea value={d.synopsis ?? ''} onChange={(e) => set({ synopsis: e.target.value || undefined })} /></label>

      <h3 className="mt">Classificação</h3>
      <div className="field"><span className="small muted" style={{ fontWeight: 700 }}>Status</span>
        <ChipSelect options={STATUSES} labels={STATUS_LABEL} value={d.status} onChange={(s) => {
          const status = (s ?? 'quero_ler') as Status;
          const now = { year: new Date().getFullYear(), month: new Date().getMonth() + 1 };
          setD((x) => ({ ...x, status,
            ...(x.startYear || status === 'quero_ler' || status === 'lido' || status === 'desisti' ? {} : { startYear: now.year, startMonth: now.month }),
            ...(x.readYear || (status !== 'lido' && status !== 'desisti') ? {} : { readYear: now.year, readMonth: now.month }) }));
        }} />
      </div>
      {(withSummary || dates) && d.status && d.status !== 'quero_ler' && (dates ? d.status === initial.status : true) && (
        <div className="card stack" style={{ background: 'var(--surface-2)', boxShadow: 'none' }}>
          <b>📅 Datas da leitura</b>
          <MonthYearPicker label="Comecei em" value={{ year: d.startYear, month: d.startMonth }} onChange={(v) => set({ startYear: v.year, startMonth: v.month })} />
          {(d.status === 'lido' || d.status === 'desisti') && (
            <MonthYearPicker label={d.status === 'lido' ? 'Terminei em' : 'Parei em'} value={{ year: d.readYear, month: d.readMonth }} onChange={(v) => set({ readYear: v.year, readMonth: v.month })} />
          )}
          <p className="small muted" style={{ margin: 0 }}>Só mês e ano, sem dia. Deixe o ano em branco se não lembrar.</p>
        </div>
      )}
      <div className="row between">
        <label className="row"><input type="checkbox" checked={!!d.favorite} onChange={(e) => set({ favorite: e.target.checked })} /> Favorito ♥</label>
        <Stars value={d.rating ?? 0} onChange={(rating) => set({ rating })} />
      </div>
      <div><span className="small muted" style={{ fontWeight: 700 }}>Como o livro me fez sentir</span>
        <FeelingPicker value={d.feelings ?? []} onChange={(feelings) => set({ feelings })} />
      </div>
      <div><span className="row between"><span className="small muted" style={{ fontWeight: 700 }}>Gêneros (pode escolher vários)</span>
        <button type="button" className="ghost small" onClick={() => setListEdit('genre')}>✎ Editar lista</button></span>
        <MultiChips options={genres} value={d.genres ?? []} onChange={(g) => set({ genres: g })}
          onCreate={async (n) => { await ensureListItems('genre', [n]); set({ genres: [...(d.genres ?? []), n] }); }} createLabel="+ Novo gênero" />
      </div>
      <label className="field"><span>Idioma em que eu li</span>
        <select value={d.readingLanguage ?? ''} onChange={async (e) => {
          let v = e.target.value;
          if (v === '__novo') {
            v = prompt('Nome do idioma:')?.trim() ?? '';
            if (v) await ensureListItems('language', [v]);
          }
          set({ readingLanguage: v || undefined });
        }}>
          <option value="">—</option>
          {[...new Set([...languages, ...(d.readingLanguage ? [d.readingLanguage] : [])])].map((l) => <option key={l}>{l}</option>)}
          <option value="__novo">+ Adicionar idioma…</option>
        </select>
      </label>
      <label className="field"><span>📍 Onde o livro está</span>
        <input
          list="location-list"
          placeholder="Ex.: Em Vitória, Em São Paulo, Emprestado para Fulana"
          value={d.location ?? ''}
          onChange={(e) => set({ location: e.target.value || undefined })}
          onBlur={(e) => set({ location: e.target.value.trim() || undefined })}
        />
      </label>
      <datalist id="location-list">{locations.map((l) => <option key={l} value={l} />)}</datalist>
      {locations.length > 0 && (
        <div className="chips" style={{ marginTop: -4 }}>
          {locations.map((l) => (
            <button key={l} type="button" className={`chip${d.location === l ? ' on' : ''}`} onClick={() => set({ location: d.location === l ? undefined : l })}>{l}</button>
          ))}
          <button type="button" className="ghost small" onClick={() => setListEdit('location')}>✎ Editar lista</button>
        </div>
      )}
      <div className="grid2">
        <label className="field"><span>Formato</span>
          <select value={d.format ?? ''} onChange={(e) => set({ format: (e.target.value || undefined) as Format | undefined })}>
            <option value="">—</option>
            {(Object.keys(FORMAT_LABEL) as Format[]).map((f) => <option key={f} value={f}>{FORMAT_LABEL[f]}</option>)}
          </select>
        </label>
        <label className="field"><span>Exemplar</span>
          <select value={d.ownership ?? ''} onChange={(e) => set({ ownership: (e.target.value || undefined) as Ownership | undefined })}>
            <option value="">—</option>
            {(Object.keys(OWNERSHIP_LABEL) as Ownership[]).map((f) => <option key={f} value={f}>{OWNERSHIP_LABEL[f]}</option>)}
          </select>
        </label>
      </div>
      <div><span className="row between"><span className="small muted" style={{ fontWeight: 700 }}>Tags</span>
        <button type="button" className="ghost small" onClick={() => setListEdit('tag')}>✎ Editar lista</button></span>
        <MultiChips options={tags} value={d.tags ?? []} onChange={(t) => set({ tags: t })}
          onCreate={async (n) => { await ensureListItems('tag', [n]); set({ tags: [...(d.tags ?? []), n] }); }} createLabel="+ Nova tag" />
      </div>
      {d.status === 'quero_ler' && (
        <label className="field"><span>Prioridade na fila “Quero ler”</span>
          <select value={d.wantPriority ?? 2} onChange={(e) => set({ wantPriority: Number(e.target.value) })}>
            <option value={1}>Alta</option><option value={2}>Média</option><option value={3}>Baixa</option>
          </select>
        </label>
      )}

      <details>
        <summary className="small" style={{ fontWeight: 700, cursor: 'pointer' }}>Contagem de palavras</summary>
        <div className="grid2 mt">
          <label className="field"><span>Palavras por página</span><input inputMode="numeric" placeholder={String(DEFAULT_WORDS_PER_PAGE)} value={d.wordsPerPage ?? ''} onChange={(e) => set({ wordsPerPage: num(e.target.value) })} /></label>
          <label className="field"><span>Total de palavras do livro</span><input inputMode="numeric" placeholder="opcional" value={d.totalWords ?? ''} onChange={(e) => set({ totalWords: num(e.target.value) })} /></label>
        </div>
        <p className="small muted">Se você informar o total de palavras, ele é usado no lugar da estimativa por página.</p>
      </details>

      {picking && (
        <EditionPicker
          excludeId={d.id}
          onClose={() => setPicking(false)}
          onPick={(b) => {
            // mesmo livro: copia o que for igual entre as edições, sem apagar o que já foi preenchido
            setD((x) => linkedDraft(x, b));
            if (!authors.trim()) setAuthors(b.authors.join(', '));
            setPicking(false);
          }}
        />
      )}
      {listEdit && (
        <ListEditor
          kind={listEdit}
          title={{ genre: 'Gêneros', tag: 'Tags', language: 'Idiomas', location: 'Locais' }[listEdit]}
          onClose={() => setListEdit(null)}
          onChange={(from, to) => setD((x) => {
            const swap = (arr?: string[]) => [...new Set((arr ?? []).map((v) => (v === from ? to : v)).filter(Boolean) as string[])];
            if (listEdit === 'genre') return { ...x, genres: swap(x.genres) };
            if (listEdit === 'tag') return { ...x, tags: swap(x.tags) };
            if (listEdit === 'location' && x.location === from) return { ...x, location: to ?? undefined };
            return x;
          })}
        />
      )}
      {newPhoto && (
        <Modal title="Recortar capa" onClose={() => setNewPhoto(null)}>
          <CoverStep
            photo={newPhoto}
            onRetake={() => setNewPhoto(null)}
            onDone={(blob) => {
              set({ coverBlob: blob });
              setPreviewUrl(URL.createObjectURL(blob));
              setNewPhoto(null);
            }}
          />
        </Modal>
      )}

      <div className="row mt">
        {onCancel && <button type="button" className="secondary grow" onClick={onCancel}>Cancelar</button>}
        <button type="submit" className="grow" disabled={saving || !d.title.trim()}>{saving ? 'Salvando…' : saveLabel}</button>
      </div>
    </form>
  );
}

/** Liga o rascunho ao livro `b` (mesmo livro, outro idioma), copiando o que é igual entre as edições. */
export function linkedDraft(x: BookDraft, b: Book): BookDraft {
  return {
    ...x,
    workId: workIdFor(b),
    linkTo: b.id,
    title: x.title || b.title,
    authors: x.authors?.length ? x.authors : b.authors,
    series: x.series ?? b.series,
    seriesNumber: x.seriesNumber ?? b.seriesNumber,
    genres: x.genres?.length ? x.genres : b.genres,
    country: x.country ?? b.country,
    originalLanguage: x.originalLanguage ?? b.originalLanguage,
  };
}
